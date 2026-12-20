\set ON_ERROR_STOP on
-- Dedicated disposable database created only on GitHub-hosted runner.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table public.perfis(id uuid primary key);
create table public.assinaturas(
  id uuid primary key, usuario_id uuid not null references public.perfis(id) on delete cascade,
  plano_id text not null, ciclo text not null check(ciclo in('mensal','anual')),
  situacao text not null check(situacao in('teste','aguardando','ativa','vencida','cancelada')),
  valor numeric(10,2) not null, cortesia boolean not null default false
);
create table public.pagamentos(
  id uuid primary key, pagador_id uuid not null references public.perfis(id) on delete cascade,
  assinatura_id uuid references public.assinaturas(id) on delete set null,
  tipo text not null check(tipo in('assinatura','avaliacao')), situacao text not null check(situacao in('pendente','pago','cancelado')),
  forma text not null check(forma in('pix','cartao','boleto')), valor numeric(10,2) not null check(valor>=0),
  gateway_id text,pago_em timestamptz
);
grant select,update on public.assinaturas,public.pagamentos to service_role;
\ir aluno_pro_garantia_draft.sql

-- IDs are synthetic; no gateway requests.
insert into public.perfis values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.assinaturas values
('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000001','aluno-pro','mensal','ativa',24.90,false),
('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000002','aluno-pro','anual','ativa',249,false),
('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000002','personal-pro','mensal','ativa',49.90,false),
('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000001','aluno-pro','mensal','teste',24.90,false);
insert into public.pagamentos values
('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','assinatura','pago','pix',24.90,'123',now()-interval '1 day'),
('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','assinatura','pago','cartao',249,'124',now()-interval '8 days'),
('00000000-0000-4000-8000-000000000023','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000013','assinatura','pago','pix',49.90,'125',now()-interval '1 day'),
('00000000-0000-4000-8000-000000000024','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000014','assinatura','pendente','pix',24.90,'126',null);

set role service_role;
do $$ begin
  if (select habilitada from public.aluno_pro_garantia_config where id) then raise exception 'not disabled'; end if;
  begin
    insert into public.aluno_pro_garantia_contratos select p.id,a.id,p.pagador_id,'garantia-v1',p.pago_em,p.pago_em,p.pago_em,p.valor,a.ciclo,p.gateway_id,p.pago_em+interval '168 hours' from pagamentos p join assinaturas a on a.id=p.assinatura_id where p.gateway_id='123';
    raise exception 'unexpected contract insertion';
  exception when raise_exception then if sqlerrm<>'Nova oferta desativada' then raise; end if; end;
  begin
    update public.aluno_pro_garantia_config set habilitada=true;
    raise exception 'service role turned on flag';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- ONLY fixture sets flag; not permitted through runtime.
update public.aluno_pro_garantia_config set habilitada=true;
set role service_role;
insert into public.aluno_pro_garantia_contratos
select p.id,a.id,p.pagador_id,'garantia-v1',p.pago_em,p.pago_em,p.pago_em,p.valor,a.ciclo,p.gateway_id,p.pago_em+interval '168 hours'
from pagamentos p join assinaturas a on a.id=p.assinatura_id where p.gateway_id in ('123','124');

do $$ begin
  begin
    insert into public.aluno_pro_garantia_contratos select p.id,a.id,p.pagador_id,'garantia-v1',p.pago_em,p.pago_em,p.pago_em,p.valor,a.ciclo,p.gateway_id,p.pago_em+interval '168 hours' from pagamentos p join assinaturas a on a.id=p.assinatura_id where p.gateway_id='125';
    raise exception 'unexpected personal guarantee';
  exception when raise_exception then if sqlerrm<>'Contrato ou pagamento não corresponde' then raise; end if; end;
  begin
    perform public.aluno_pro_solicitar_estorno('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000021');
    raise exception 'unexpected wrong-owner request';
  exception when raise_exception then if sqlerrm<>'Solicitação não disponível' then raise; end if; end;
  begin
    perform public.aluno_pro_solicitar_estorno('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000022');
    raise exception 'unexpected expired request';
  exception when raise_exception then if sqlerrm<>'Solicitação não disponível' then raise; end if; end;
  begin
    perform public.aluno_pro_solicitar_estorno('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000024');
    raise exception 'unexpected trial request';
  exception when raise_exception then if sqlerrm<>'Solicitação não disponível' then raise; end if; end;
end $$;
reset role;
update public.aluno_pro_garantia_config set habilitada=false;
set role service_role;
do $$ declare first_id uuid; second_id uuid; r record; old_key uuid; old_lease uuid; new_lease uuid;
begin
  select protocolo into first_id from public.aluno_pro_solicitar_estorno('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000021');
  select protocolo into second_id from public.aluno_pro_solicitar_estorno('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000021');
  if first_id is null or first_id is distinct from second_id then raise exception 'request not idempotent'; end if;
  select * into r from public.aluno_pro_reservar_estorno(first_id);
  old_key=r.chave; old_lease=r.lease;
  if old_key is null or old_lease is null or r.gateway <> '123' or r.valor<>24.90 then raise exception 'wrong lease'; end if;
  if exists(select 1 from public.aluno_pro_reservar_estorno(first_id)) then raise exception 'concurrent lease allowed'; end if;
  update public.aluno_pro_garantia_estornos set lease_ate=now()-interval '1 second' where id=first_id;
  select * into r from public.aluno_pro_reservar_estorno(first_id);
  new_lease=r.lease;
  if old_key is distinct from r.chave or old_lease is not distinct from new_lease then raise exception 'unstable key or lease'; end if;
  if public.aluno_pro_estorno_revisao(first_id,old_lease) then raise exception 'stale lease overwrote request'; end if;
  if not public.aluno_pro_estorno_revisao(first_id,new_lease) then raise exception 'review transition failed'; end if;
  if exists(select 1 from public.aluno_pro_reservar_estorno(first_id)) then raise exception 'manual review was retried'; end if;
  if (select count(*) from public.aluno_pro_garantia_estornos)<>1 then raise exception 'duplicate request'; end if;
  if (select situacao from pagamentos where gateway_id='123')<>'pago' then raise exception 'draft changed payment'; end if;
end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ begin
  if (select count(pagamento_id) from public.aluno_pro_garantia_contratos)<>1 then raise exception 'owner contract RLS'; end if;
  if (select count(id) from public.aluno_pro_garantia_estornos)<>1 then raise exception 'owner request RLS'; end if;
  begin
    perform chave_idempotencia from public.aluno_pro_garantia_estornos;
    raise exception 'key disclosed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.aluno_pro_solicitar_estorno('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000021');
    raise exception 'direct caller can request';
  exception when insufficient_privilege then null; end;
  begin
    update public.aluno_pro_garantia_estornos set estado='solicitado';
    raise exception 'direct caller can update';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin
  if (select count(id) from public.aluno_pro_garantia_estornos)<>0 then raise exception 'other owner can see request'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    perform id from public.aluno_pro_garantia_estornos;
    raise exception 'anon can see request';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
\echo PASS: flag, contract scope, owner RLS, denial, deadline, idempotency, lease/revision and unchanged payment.
