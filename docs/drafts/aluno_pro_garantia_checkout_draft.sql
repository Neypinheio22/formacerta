-- DRAFT ONLY, stacked after aluno_pro_garantia_draft.sql in isolated database.
-- Do not add to migrations or call from production. This design creates a local
-- pending order only; gateway charge/payment confirmation/refund are still unwired.
begin;

-- Only a trusted service may classify the promise history after reviewing it; no
-- record or uncertainty means no paid-first offer. Evidence is a private workflow
-- decision; never infer from a name, ad tag alone or absence of a recorded message.
create table public.aluno_pro_garantia_elegibilidade (
  usuario_id uuid primary key references public.perfis(id) on delete restrict,
  classificacao text not null check(classificacao in ('sem_promessa_confirmado','honrar_promessa','incerto')),
  revisado_em timestamptz not null default now(),
  origem text not null check(origem in ('campanha_nova_verificada','conversa_revisada','promessa_anterior','incerto'))
);
alter table public.aluno_pro_garantia_elegibilidade enable row level security;
revoke all on public.aluno_pro_garantia_elegibilidade from public,anon,authenticated,service_role;
grant select,insert,update(classificacao,revisado_em,origem) on public.aluno_pro_garantia_elegibilidade to service_role;

-- Never erase a known earlier free promise during this staged policy.
create function public.aluno_pro_guardar_promessa_legada() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.classificacao='honrar_promessa' and new.classificacao<>'honrar_promessa' then
    raise exception 'Promessa anterior deve ser honrada';
  end if;
  return new;
end $$;
revoke all on function public.aluno_pro_guardar_promessa_legada() from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_guardar_promessa_legada() to service_role;
create trigger aluno_pro_guardar_promessa_legada before update on public.aluno_pro_garantia_elegibilidade
for each row execute function public.aluno_pro_guardar_promessa_legada();

create table public.aluno_pro_garantia_ofertas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null unique references public.perfis(id) on delete restrict,
  termos_versao text not null check(termos_versao='aluno-pro-garantia-7d-v1'),
  valor numeric(10,2) not null check(valor=24.90),
  ciclo text not null check(ciclo='mensal'),
  ofertado_em timestamptz not null default now(),
  aceito_em timestamptz,
  forma text check(forma in ('pix','cartao')),
  assinatura_id uuid unique references public.assinaturas(id) on delete restrict,
  pagamento_id uuid unique references public.pagamentos(id) on delete restrict,
  check ((aceito_em is null and forma is null and assinatura_id is null and pagamento_id is null)
      or (aceito_em is not null and forma is not null and assinatura_id is not null and pagamento_id is not null and aceito_em>=ofertado_em))
);
alter table public.aluno_pro_garantia_ofertas enable row level security;
revoke all on public.aluno_pro_garantia_ofertas from public,anon,authenticated,service_role;
grant select(id,usuario_id,termos_versao,valor,ciclo,ofertado_em,aceito_em,forma,assinatura_id,pagamento_id) on public.aluno_pro_garantia_ofertas to authenticated;
create policy aluno_pro_garantia_oferta_titular on public.aluno_pro_garantia_ofertas for select to authenticated using(usuario_id=(select auth.uid()));
grant select,insert(usuario_id,termos_versao,valor,ciclo),update(aceito_em,forma,assinatura_id,pagamento_id) on public.aluno_pro_garantia_ofertas to service_role;

-- Conservative first-paid cohort only. If any evidence of an earlier paid or
-- trial contract, existing pending payment, courtesy, personal association,
-- account lock or price mismatch, route back to original/human flow.
create function public.aluno_pro_garantia_pode_ofertar(p_usuario uuid) returns boolean
language sql stable security invoker set search_path='' as $$
select coalesce(
  exists(select 1 from public.aluno_pro_garantia_config where id and habilitada)
  and exists(select 1 from public.config_cobranca where id and gateway='mercadopago' and planos_para='todos')
  and exists(select 1 from public.planos where id='aluno-pro' and publico='aluno' and ativo and preco_mensal=24.90)
  and exists(select 1 from public.perfis where id=p_usuario and papel='aluno' and situacao='liberado' and profissional_id is null)
  and exists(select 1 from public.aluno_pro_garantia_elegibilidade where usuario_id=p_usuario and classificacao='sem_promessa_confirmado' and origem in ('campanha_nova_verificada','conversa_revisada'))
  and not exists(select 1 from public.assinaturas where usuario_id=p_usuario and (valor>0 or cortesia or situacao='teste'))
  and not exists(select 1 from public.pagamentos where pagador_id=p_usuario and tipo='assinatura' and situacao in ('pendente','pago')),false)
$$;
revoke all on function public.aluno_pro_garantia_pode_ofertar(uuid) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_garantia_pode_ofertar(uuid) to service_role;

-- Both operations require p_usuario derived from a verified token by the future
-- Edge endpoint. Lock order for new path: perfil then eligibility/offer rows.
-- Legacy RPCs do NOT yet honor this lock order; therefore default remains off.
create function public.aluno_pro_emitir_oferta_garantia(p_usuario uuid)
returns table(oferta uuid, termos text, preco numeric, periodo text)
language plpgsql security invoker set search_path='' as $$
declare o public.aluno_pro_garantia_ofertas%rowtype;
begin
  perform 1 from public.perfis where id=p_usuario for update;
  perform 1 from public.aluno_pro_garantia_elegibilidade where usuario_id=p_usuario for update;
  if not public.aluno_pro_garantia_pode_ofertar(p_usuario) then return; end if;
  insert into public.aluno_pro_garantia_ofertas(usuario_id,termos_versao,valor,ciclo)
    values(p_usuario,'aluno-pro-garantia-7d-v1',24.90,'mensal') on conflict(usuario_id) do nothing;
  select * into o from public.aluno_pro_garantia_ofertas where usuario_id=p_usuario;
  if o.id is null or o.aceito_em is not null then return; end if;
  return query select o.id,o.termos_versao,o.valor,o.ciclo;
end $$;
revoke all on function public.aluno_pro_emitir_oferta_garantia(uuid) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_emitir_oferta_garantia(uuid) to service_role;

-- Explicit consent to the exact offer, cycle, amount and version. No generic yes,
-- no user-chosen price, no card information. No external gateway call here.
-- Payment requested twice returns same still-pending ID; a cancelled/paid old
-- request is NOT recreated, since that would require another accepted offer.
create function public.aluno_pro_aceitar_oferta_garantia(
  p_usuario uuid,p_oferta uuid,p_termos text,p_valor numeric,p_ciclo text,p_forma text,p_consentiu boolean
)
returns table(assinatura uuid,pagamento uuid)
language plpgsql security invoker set search_path='' as $$
declare o public.aluno_pro_garantia_ofertas%rowtype; a uuid; pg uuid;
begin
  if p_consentiu is distinct from true or p_forma is null or p_forma not in ('pix','cartao') then
    raise exception 'Aceite explícito da oferta requerido';
  end if;
  perform 1 from public.perfis where id=p_usuario for update;
  perform 1 from public.aluno_pro_garantia_elegibilidade where usuario_id=p_usuario for update;
  select * into o from public.aluno_pro_garantia_ofertas where id=p_oferta and usuario_id=p_usuario for update;
  if o.id is null or p_termos is distinct from o.termos_versao or p_valor is distinct from o.valor or p_ciclo is distinct from o.ciclo then
    raise exception 'Oferta não disponível ou divergente';
  end if;
  if o.aceito_em is not null then
    if o.forma=p_forma and exists(select 1 from public.aluno_pro_garantia_elegibilidade where usuario_id=p_usuario and classificacao='sem_promessa_confirmado') and exists(select 1 from public.perfis where id=p_usuario and papel='aluno' and situacao='liberado' and profissional_id is null) and exists(select 1 from public.config_cobranca where id and gateway='mercadopago' and planos_para='todos') and exists(select 1 from public.pagamentos where id=o.pagamento_id and assinatura_id=o.assinatura_id and pagador_id=p_usuario and forma=o.forma and tipo='assinatura' and valor=o.valor and situacao='pendente') and
      exists(select 1 from public.assinaturas where id=o.assinatura_id and usuario_id=p_usuario and plano_id='aluno-pro' and situacao='aguardando' and valor=o.valor and ciclo=o.ciclo and not cortesia)
    then return query select o.assinatura_id,o.pagamento_id; return; end if;
    raise exception 'Pedido já existente; conferir antes de novo pedido';
  end if;
  if not public.aluno_pro_garantia_pode_ofertar(p_usuario) then raise exception 'Oferta não disponível ou divergente'; end if;
  insert into public.assinaturas(usuario_id,plano_id,ciclo,situacao,valor,valido_ate)
    values(p_usuario,'aluno-pro',o.ciclo,'aguardando',o.valor,null) returning id into a;
  insert into public.pagamentos(pagador_id,tipo,assinatura_id,descricao,valor,comissao,forma,situacao)
    values(p_usuario,'assinatura',a,'Aluno Pro (mensal)',o.valor,o.valor,p_forma,'pendente') returning id into pg;
  update public.aluno_pro_garantia_ofertas set aceito_em=now(),forma=p_forma,assinatura_id=a,pagamento_id=pg where id=o.id;
  return query select a,pg;
end $$;
revoke all on function public.aluno_pro_aceitar_oferta_garantia(uuid,uuid,text,numeric,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_aceitar_oferta_garantia(uuid,uuid,text,numeric,text,text,boolean) to service_role;

-- Replace the earlier DRAFT validation: a contract can only come from an accepted
-- immutable offer and an actual matching paid record. Disabling new offers does
-- not revoke obligations for a consented contract that pays/activates afterwards.
-- Caller must still verify the real provider response, payment ID and access.
create or replace function public.aluno_pro_validar_garantia_contrato() returns trigger
language plpgsql security invoker set search_path='' as $$
declare a public.assinaturas%rowtype; p public.pagamentos%rowtype; o public.aluno_pro_garantia_ofertas%rowtype;
begin
  select * into o from public.aluno_pro_garantia_ofertas where pagamento_id=new.pagamento_id and assinatura_id=new.assinatura_id and usuario_id=new.usuario_id;
  if o.id is null or o.aceito_em is null or o.aceito_em is distinct from new.aceite_em or
    o.valor is distinct from new.valor or o.ciclo is distinct from new.ciclo or o.termos_versao is distinct from new.termos_versao then
    raise exception 'Contrato exige oferta aceita';
  end if;
  select * into a from public.assinaturas where id=new.assinatura_id for update;
  select * into p from public.pagamentos where id=new.pagamento_id for update;
  if a.id is null or p.id is null or a.usuario_id is distinct from new.usuario_id or p.pagador_id is distinct from new.usuario_id or
    p.assinatura_id is distinct from a.id or a.plano_id<>'aluno-pro' or a.cortesia or a.situacao<>'ativa' or a.ciclo<>new.ciclo or
    p.tipo<>'assinatura' or p.situacao<>'pago' or p.forma is distinct from o.forma or
    p.valor is distinct from new.valor or a.valor is distinct from new.valor or p.gateway_id is distinct from new.gateway_id or
    p.pago_em is distinct from new.pago_em or new.acesso_liberado_em>now() then raise exception 'Contrato ou pagamento não corresponde'; end if;
  return new;
end $$;

commit;
