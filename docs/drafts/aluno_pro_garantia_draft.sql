-- DRAFT ONLY: run exclusively in isolated fixture; do not add to production migration history.
-- No existing table/function is altered. No endpoints call these functions.
-- Existing billing/trials remain unchanged; future integration must use the same lock order.
begin;
create table public.aluno_pro_garantia_config (
  id boolean primary key default true check (id),
  habilitada boolean not null default false
);
insert into public.aluno_pro_garantia_config default values;
alter table public.aluno_pro_garantia_config enable row level security;
revoke all on public.aluno_pro_garantia_config from public, anon, authenticated, service_role;
grant select on public.aluno_pro_garantia_config to service_role;
-- Activation must be a separate reviewed deployment; even service_role cannot flip it in this draft.

create table public.aluno_pro_garantia_contratos (
  pagamento_id uuid primary key references public.pagamentos(id) on delete restrict,
  assinatura_id uuid not null references public.assinaturas(id) on delete restrict,
  usuario_id uuid not null references public.perfis(id) on delete restrict,
  termos_versao text not null check (length(btrim(termos_versao)) between 1 and 100),
  aceite_em timestamptz not null,
  acesso_liberado_em timestamptz not null,
  pago_em timestamptz not null,
  valor numeric(10,2) not null check (valor > 0),
  ciclo text not null check (ciclo in ('mensal','anual')),
  gateway_id text not null check (gateway_id ~ '^[0-9]+$'),
  garantia_ate timestamptz not null,
  check (aceite_em <= pago_em and pago_em <= acesso_liberado_em),
  check (garantia_ate = acesso_liberado_em + interval '168 hours'),
  unique (assinatura_id)
);
alter table public.aluno_pro_garantia_contratos enable row level security;
create index aluno_pro_garantia_contratos_usuario_idx on public.aluno_pro_garantia_contratos(usuario_id);
revoke all on public.aluno_pro_garantia_contratos from public, anon, authenticated, service_role;
grant select(pagamento_id, assinatura_id, usuario_id, termos_versao, aceite_em, acesso_liberado_em,pago_em,valor,ciclo,garantia_ate) on public.aluno_pro_garantia_contratos to authenticated;
create policy aluno_pro_garantia_contrato_titular on public.aluno_pro_garantia_contratos
  for select to authenticated using (usuario_id=(select auth.uid()));
grant select, insert on public.aluno_pro_garantia_contratos to service_role;

-- Contract insertion is service-only and intentionally fails while rollout is off.
-- The trusted application layer will have to persist a verified consent and old-offer exclusions first.
create function public.aluno_pro_validar_garantia_contrato() returns trigger
language plpgsql security invoker set search_path='' as $$
declare a public.assinaturas%rowtype; p public.pagamentos%rowtype;
begin
  if not exists (select 1 from public.aluno_pro_garantia_config where id and habilitada) then
    raise exception 'Nova oferta desativada';
  end if;
  -- Consistent existing-row order: assinatura, pagamento.
  select * into a from public.assinaturas where id=new.assinatura_id for update;
  select * into p from public.pagamentos where id=new.pagamento_id for update;
  if a.id is null or p.id is null or
    a.usuario_id is distinct from new.usuario_id or p.pagador_id is distinct from new.usuario_id or
    p.assinatura_id is distinct from a.id or a.plano_id<>'aluno-pro' or a.cortesia or
    a.situacao<>'ativa' or a.ciclo<>new.ciclo or
    p.tipo<>'assinatura' or p.situacao<>'pago' or p.forma not in ('pix','cartao') or
    p.valor is distinct from new.valor or a.valor is distinct from new.valor or
    p.gateway_id is distinct from new.gateway_id or p.pago_em is distinct from new.pago_em or
    new.acesso_liberado_em > now()
  then raise exception 'Contrato ou pagamento não corresponde'; end if;
  return new;
end $$;
revoke all on function public.aluno_pro_validar_garantia_contrato() from public, anon, authenticated, service_role;
grant execute on function public.aluno_pro_validar_garantia_contrato() to service_role;
create trigger aluno_pro_validar_garantia_contrato before insert on public.aluno_pro_garantia_contratos
  for each row execute function public.aluno_pro_validar_garantia_contrato();

create table public.aluno_pro_garantia_estornos (
  id uuid primary key default gen_random_uuid(),
  pagamento_id uuid not null unique references public.aluno_pro_garantia_contratos(pagamento_id) on delete restrict,
  usuario_id uuid not null references public.perfis(id) on delete restrict,
  chave_idempotencia uuid not null unique default gen_random_uuid(),
  solicitado_em timestamptz not null default now(),
  estado text not null default 'solicitado' check (estado in ('solicitado','processando','revisao')),
  lease_token uuid,
  lease_ate timestamptz,
  check ((estado='processando')=(lease_token is not null and lease_ate is not null)),
  check (estado='processando' or (lease_token is null and lease_ate is null))
);
alter table public.aluno_pro_garantia_estornos enable row level security;
create index aluno_pro_garantia_estornos_usuario_idx on public.aluno_pro_garantia_estornos(usuario_id);
revoke all on public.aluno_pro_garantia_estornos from public, anon, authenticated, service_role;
grant select(id,pagamento_id,usuario_id,solicitado_em,estado) on public.aluno_pro_garantia_estornos to authenticated;
create policy aluno_pro_garantia_estorno_titular on public.aluno_pro_garantia_estornos
  for select to authenticated using (usuario_id=(select auth.uid()));
grant select, insert(pagamento_id,usuario_id), update(estado,lease_token,lease_ate) on public.aluno_pro_garantia_estornos to service_role;

-- The service endpoint must derive p_usuario from a verified access token, NEVER
-- from input JSON. Explicit comparison prevents requests for another user's payment.
-- Existing timely requests remain available even if deadline passes or flag is toggled off.
create function public.aluno_pro_solicitar_estorno(p_usuario uuid,p_pagamento uuid)
returns table(protocolo uuid, situacao text)
language plpgsql security invoker set search_path='' as $$
declare c public.aluno_pro_garantia_contratos%rowtype; a public.assinaturas%rowtype; p public.pagamentos%rowtype; e public.aluno_pro_garantia_estornos%rowtype;
begin
  select * into c from public.aluno_pro_garantia_contratos where pagamento_id=p_pagamento and usuario_id=p_usuario;
  if c.pagamento_id is null or p_usuario is null then raise exception 'Solicitação não disponível'; end if;
  select * into a from public.assinaturas where id=c.assinatura_id for update;
  select * into p from public.pagamentos where id=c.pagamento_id for update;
  if a.id is null or p.id is null or a.usuario_id is distinct from p_usuario or p.pagador_id is distinct from p_usuario or
    p.assinatura_id is distinct from a.id or a.plano_id<>'aluno-pro' or a.cortesia then
      raise exception 'Solicitação não disponível';
  end if;
  select * into e from public.aluno_pro_garantia_estornos where pagamento_id=p_pagamento and usuario_id=p_usuario;
  if e.id is not null then return query select e.id,e.estado; return; end if;
  if now()>c.garantia_ate or p.situacao<>'pago' or p.tipo<>'assinatura' or
    p.forma not in ('pix','cartao') or p.valor is distinct from c.valor or p.gateway_id is distinct from c.gateway_id or
    p.pago_em is distinct from c.pago_em then raise exception 'Solicitação não disponível'; end if;
  insert into public.aluno_pro_garantia_estornos(pagamento_id,usuario_id) values(p_pagamento,p_usuario)
    on conflict(pagamento_id) do nothing;
  select * into e from public.aluno_pro_garantia_estornos where pagamento_id=p_pagamento and usuario_id=p_usuario;
  if e.id is null then raise exception 'Solicitação não disponível'; end if;
  return query select e.id,e.estado;
end $$;
revoke all on function public.aluno_pro_solicitar_estorno(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_solicitar_estorno(uuid,uuid) to service_role;

-- Service-only lease, no new idempotency key on lease retry. Only this immutable
-- persisted key may be passed to the refund adapter. Draft does NOT execute it.
create function public.aluno_pro_reservar_estorno(p_protocolo uuid)
returns table(protocolo uuid,pagamento uuid,gateway text,valor numeric,chave uuid,lease uuid)
language plpgsql security invoker set search_path='' as $$
declare e public.aluno_pro_garantia_estornos%rowtype; c public.aluno_pro_garantia_contratos%rowtype;
begin
  update public.aluno_pro_garantia_estornos
    set estado='processando', lease_token=gen_random_uuid(),lease_ate=now()+interval '5 minutes'
    where id=p_protocolo and (estado='solicitado' or (estado='processando' and lease_ate<now()))
    returning * into e;
  if e.id is null then return; end if;
  select * into c from public.aluno_pro_garantia_contratos where pagamento_id=e.pagamento_id and usuario_id=e.usuario_id;
  if c.pagamento_id is null then raise exception 'Solicitação não disponível'; end if;
  return query select e.id,e.pagamento_id,c.gateway_id,c.valor,e.chave_idempotencia,e.lease_token;
end $$;
revoke all on function public.aluno_pro_reservar_estorno(uuid) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_reservar_estorno(uuid) to service_role;

-- After timeout or ambiguous result, manual reconciliation; stale worker cannot overwrite a new lease.
-- No confirmed state here: requires separately tested atomic gateway reconciliation and access revocation.
create function public.aluno_pro_estorno_revisao(p_protocolo uuid,p_lease uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.aluno_pro_garantia_estornos set estado='revisao',lease_token=null,lease_ate=null
  where id=p_protocolo and estado='processando' and lease_token=p_lease;
  return found;
end $$;
revoke all on function public.aluno_pro_estorno_revisao(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_estorno_revisao(uuid,uuid) to service_role;
commit;
