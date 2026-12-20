\set ON_ERROR_STOP on
\ir aluno_pro_garantia_fixture.sql
-- Expand the minimal fixture only; no production credentials, rows or calls.
alter table public.perfis add column papel text not null default 'aluno', add column situacao text not null default 'liberado', add column profissional_id uuid;
alter table public.assinaturas alter column id set default gen_random_uuid(), add column valido_ate timestamptz;
alter table public.pagamentos alter column id set default gen_random_uuid(), add column descricao text not null default '', add column comissao numeric not null default 0;
grant insert on public.assinaturas,public.pagamentos to service_role;
grant select,update on public.perfis to service_role;
create table public.planos(id text primary key,publico text,ativo boolean,preco_mensal numeric);
insert into public.planos values ('aluno-pro','aluno',true,24.90);
create table public.config_cobranca(id boolean primary key,gateway text,planos_para text);
insert into public.config_cobranca values (true,'mercadopago','todos');
grant select on public.planos,public.config_cobranca to service_role;
insert into public.perfis(id) select ('00000000-0000-4000-8000-0000000000'||n)::uuid from generate_series(41,50) n;
update public.perfis set profissional_id='00000000-0000-4000-8000-000000000002' where id='00000000-0000-4000-8000-000000000046';
update public.perfis set papel='profissional' where id='00000000-0000-4000-8000-000000000047';
update public.perfis set situacao='pendente' where id='00000000-0000-4000-8000-000000000048';
\ir aluno_pro_garantia_checkout_draft.sql

set role service_role;
insert into public.aluno_pro_garantia_elegibilidade(usuario_id,classificacao,origem)
select id,case when id='00000000-0000-4000-8000-000000000043' then 'honrar_promessa'
when id='00000000-0000-4000-8000-000000000044' then 'incerto' else 'sem_promessa_confirmado' end,
case when id='00000000-0000-4000-8000-000000000043' then 'promessa_anterior'
when id='00000000-0000-4000-8000-000000000044' then 'incerto' else 'conversa_revisada' end
from public.perfis where id<>'00000000-0000-4000-8000-000000000045';

do $$ begin
  if exists(select 1 from public.aluno_pro_emitir_oferta_garantia('00000000-0000-4000-8000-000000000041')) then raise exception 'offer while disabled'; end if;
  begin
    update public.aluno_pro_garantia_elegibilidade set classificacao='sem_promessa_confirmado' where usuario_id='00000000-0000-4000-8000-000000000043';
    raise exception 'legacy erased';
  exception when raise_exception then if sqlerrm<>'Promessa anterior deve ser honrada' then raise; end if; end;
end $$;
reset role;
update public.aluno_pro_garantia_config set habilitada=true;
set role service_role;
do $$ declare i uuid; q uuid; q2 uuid; r record; r2 record; qcard uuid; pcard uuid;
begin
  for i in select unnest(array[
    '00000000-0000-4000-8000-000000000043'::uuid,'00000000-0000-4000-8000-000000000044'::uuid,'00000000-0000-4000-8000-000000000045'::uuid,
    '00000000-0000-4000-8000-000000000046'::uuid,'00000000-0000-4000-8000-000000000047'::uuid,'00000000-0000-4000-8000-000000000048'::uuid,
    '00000000-0000-4000-8000-000000000001'::uuid,'00000000-0000-4000-8000-000000000002'::uuid])
  loop if exists(select 1 from public.aluno_pro_emitir_oferta_garantia(i)) then raise exception 'wrong cohort %',i; end if; end loop;
  select oferta into q from public.aluno_pro_emitir_oferta_garantia('00000000-0000-4000-8000-000000000041');
  select oferta into q2 from public.aluno_pro_emitir_oferta_garantia('00000000-0000-4000-8000-000000000041');
  if q is null or q is distinct from q2 then raise exception 'quote missing or duplicate'; end if;
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000042',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true);
    raise exception 'wrong owner accepted';
  exception when raise_exception then if sqlerrm<>'Oferta não disponível ou divergente' then raise; end if; end;
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',false);
    raise exception 'false accepted';
  exception when raise_exception then if sqlerrm<>'Aceite explícito da oferta requerido' then raise; end if; end;
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',null);
    raise exception 'null accepted';
  exception when raise_exception then if sqlerrm<>'Aceite explícito da oferta requerido' then raise; end if; end;
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',q,'aluno-pro-garantia-7d-v1',0.01,'mensal','pix',true);
    raise exception 'changed price accepted';
  exception when raise_exception then if sqlerrm<>'Oferta não disponível ou divergente' then raise; end if; end;
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',q,'versao-antiga',24.90,'mensal','pix',true);
    raise exception 'changed terms accepted';
  exception when raise_exception then if sqlerrm<>'Oferta não disponível ou divergente' then raise; end if; end;
  if exists(select 1 from public.pagamentos where pagador_id='00000000-0000-4000-8000-000000000041') then raise exception 'payment without valid consent'; end if;
  select * into r from public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true);
  select * into r2 from public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true);
  if r.assinatura is null or r.pagamento is null or r.assinatura is distinct from r2.assinatura or r.pagamento is distinct from r2.pagamento then raise exception 'order not idempotent'; end if;
  if (select count(*) from public.pagamentos where pagador_id='00000000-0000-4000-8000-000000000041')<>1 then raise exception 'duplicate order'; end if;
  if not exists(select 1 from public.assinaturas where id=r.assinatura and situacao='aguardando' and valido_ate is null) then raise exception 'access before payment'; end if;
  if not exists(select 1 from public.pagamentos where id=r.pagamento and forma='pix' and situacao='pendente' and valor=24.90 and gateway_id is null) then raise exception 'wrong Pix order'; end if;
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','cartao',true);
    raise exception 'second method accepted';
  exception when raise_exception then if sqlerrm<>'Pedido já existente; conferir antes de novo pedido' then raise; end if; end;
  select oferta into qcard from public.aluno_pro_emitir_oferta_garantia('00000000-0000-4000-8000-000000000042');
  select pagamento into pcard from public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000042',qcard,'aluno-pro-garantia-7d-v1',24.90,'mensal','cartao',true);
  if pcard is null or not exists(select 1 from public.pagamentos where id=pcard and forma='cartao' and situacao='pendente' and valor=24.90) then raise exception 'card pending order missing'; end if;
end $$;
-- Later discovery of prior promise must stop acceptance.
do $$ declare q uuid;
begin
  select oferta into q from public.aluno_pro_emitir_oferta_garantia('00000000-0000-4000-8000-000000000049');
  update public.aluno_pro_garantia_elegibilidade set classificacao='honrar_promessa',origem='promessa_anterior' where usuario_id='00000000-0000-4000-8000-000000000049';
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000049',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true);
    raise exception 'prior promise bypassed';
  exception when raise_exception then if sqlerrm<>'Oferta não disponível ou divergente' then raise; end if; end;
end $$;
reset role;

-- Price mismatch and disabled flag after offer.
set role service_role;
select oferta from public.aluno_pro_emitir_oferta_garantia('00000000-0000-4000-8000-000000000050');
reset role;
update public.planos set preco_mensal=29.90 where id='aluno-pro';
set role service_role;
do $$ declare q uuid;
begin
  select id into q from public.aluno_pro_garantia_ofertas where usuario_id='00000000-0000-4000-8000-000000000050';
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000050',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true);
    raise exception 'stale price accepted';
  exception when raise_exception then if sqlerrm<>'Oferta não disponível ou divergente' then raise; end if; end;
end $$;
reset role;
update public.planos set preco_mensal=24.90 where id='aluno-pro';
update public.aluno_pro_garantia_config set habilitada=false;
set role service_role;
do $$ declare q uuid;
begin
  select id into q from public.aluno_pro_garantia_ofertas where usuario_id='00000000-0000-4000-8000-000000000050';
  begin
    perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000050',q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true);
    raise exception 'accepted while disabled';
  exception when raise_exception then if sqlerrm<>'Oferta não disponível ou divergente' then raise; end if; end;
end $$;
reset role;

-- Synthetic paid/activated records only; actual webhook NOT replaced.
update public.pagamentos set situacao='pago',gateway_id='4100',pago_em=now() where pagador_id='00000000-0000-4000-8000-000000000041';
update public.assinaturas set situacao='ativa',valido_ate=now()+interval '1 month' where usuario_id='00000000-0000-4000-8000-000000000041';
set role service_role;
insert into public.aluno_pro_garantia_contratos(pagamento_id,assinatura_id,usuario_id,termos_versao,aceite_em,acesso_liberado_em,pago_em,valor,ciclo,gateway_id,garantia_ate)
select p.id,o.assinatura_id,o.usuario_id,o.termos_versao,o.aceito_em,now(),p.pago_em,o.valor,o.ciclo,p.gateway_id,now()+interval '168 hours'
from public.aluno_pro_garantia_ofertas o join public.pagamentos p on p.id=o.pagamento_id where o.usuario_id='00000000-0000-4000-8000-000000000041';
do $$ begin
  if not exists(select 1 from public.aluno_pro_garantia_contratos where usuario_id='00000000-0000-4000-8000-000000000041') then raise exception 'accepted guarantee lost after disable'; end if;
  begin
    insert into public.aluno_pro_garantia_contratos(pagamento_id,assinatura_id,usuario_id,termos_versao,aceite_em,acesso_liberado_em,pago_em,valor,ciclo,gateway_id,garantia_ate)
      select p.id,o.assinatura_id,o.usuario_id,o.termos_versao,o.aceito_em,now(),now(),o.valor,o.ciclo,'4200',now()+interval '168 hours'
      from public.aluno_pro_garantia_ofertas o join public.pagamentos p on p.id=o.pagamento_id where o.usuario_id='00000000-0000-4000-8000-000000000042';
    raise exception 'pending contract confirmed';
  exception when raise_exception then if sqlerrm<>'Contrato ou pagamento não corresponde' then raise; end if; end;
end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000041';
do $$ begin
  if (select count(id) from public.aluno_pro_garantia_ofertas)<>1 then raise exception 'offer owner RLS'; end if;
  begin perform public.aluno_pro_emitir_oferta_garantia('00000000-0000-4000-8000-000000000041'); raise exception 'direct caller'; exception when insufficient_privilege then null; end;
  begin perform public.aluno_pro_aceitar_oferta_garantia('00000000-0000-4000-8000-000000000041',null,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true); raise exception 'direct accept'; exception when insufficient_privilege then null; end;
end $$;
reset role;
\echo PASS: legacy/default exclusions, explicit matching checkout consent, Pix/card pending only, duplicate denial, owner RLS and accepted guarantee survives disable.
