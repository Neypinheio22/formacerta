-- Draft only: isolated fixtures, never run in production.
begin;
create table public.aluno_pro_garantia_confirmacoes (
  pagamento_id uuid primary key references public.aluno_pro_garantia_contratos(pagamento_id) on delete restrict,
  gateway_id text not null unique check(gateway_id ~ '^[0-9]+$'),
  confirmado_em timestamptz not null default now(),
  valido_ate_original timestamptz not null
);
alter table public.aluno_pro_garantia_confirmacoes enable row level security;
revoke all on public.aluno_pro_garantia_confirmacoes from public,anon,authenticated,service_role;
grant select,insert on public.aluno_pro_garantia_confirmacoes to service_role;

create table public.aluno_pro_garantia_estornos_confirmados (
  pagamento_id uuid primary key references public.aluno_pro_garantia_confirmacoes(pagamento_id) on delete restrict,
  protocolo uuid unique references public.aluno_pro_garantia_estornos(id) on delete restrict,
  gateway_id text unique not null,
  valor numeric(10,2) not null,
  usuario_id uuid not null references public.perfis(id) on delete restrict,
  confirmado_em timestamptz not null default now(),
  revisao_acesso boolean not null,
  origem text not null check(origem in ('aviso','solicitacao'))
);
alter table public.aluno_pro_garantia_estornos_confirmados enable row level security;
revoke all on public.aluno_pro_garantia_estornos_confirmados from public,anon,authenticated,service_role;
grant select(pagamento_id,protocolo,valor,usuario_id,confirmado_em,revisao_acesso) on public.aluno_pro_garantia_estornos_confirmados to authenticated;
create policy aluno_pro_garantia_estorno_confirmado_titular on public.aluno_pro_garantia_estornos_confirmados for select to authenticated using(usuario_id=(select auth.uid()));
grant select,insert on public.aluno_pro_garantia_estornos_confirmados to service_role;
alter table public.aluno_pro_garantia_estornos drop constraint aluno_pro_garantia_estornos_estado_check;
alter table public.aluno_pro_garantia_estornos add constraint aluno_pro_garantia_estornos_estado_check check(estado in ('solicitado','processando','revisao','confirmado'));

-- Only call with facts from a fresh authenticated GET /v1/payments/{id}.
-- Never raw notification input. Returns 'legado' only when no matching offer;
-- all other outcomes MUST bypass confirmar_pagamento to prevent reactivation.
create function public.aluno_pro_reconciliar_pagamento(
 p_pagamento uuid,p_gateway text,p_moeda text,p_valor numeric,p_forma text,p_status text,
 p_estornado numeric,p_aprovado_em timestamptz,p_protocolo uuid default null,p_lease uuid default null
) returns text language plpgsql security invoker set search_path='' as $$
declare o public.aluno_pro_garantia_ofertas%rowtype; a public.assinaturas%rowtype; p public.pagamentos%rowtype;
 c public.aluno_pro_garantia_confirmacoes%rowtype; e public.aluno_pro_garantia_estornos%rowtype;
 acesso timestamptz:=now(); validade timestamptz; revisar boolean; ja_estornado boolean;
begin
 select * into o from public.aluno_pro_garantia_ofertas where pagamento_id=p_pagamento;
 if o.id is null then return 'legado'; end if;
 perform 1 from public.perfis where id=o.usuario_id for update;
 select * into o from public.aluno_pro_garantia_ofertas where pagamento_id=p_pagamento for update;
 select * into a from public.assinaturas where id=o.assinatura_id for update;
 select * into p from public.pagamentos where id=p_pagamento for update;
 if o.aceito_em is null or a.id is null or p.id is null or a.usuario_id is distinct from o.usuario_id
 or p.pagador_id is distinct from o.usuario_id or p.assinatura_id is distinct from a.id or a.plano_id<>'aluno-pro'
 or a.cortesia or a.ciclo is distinct from o.ciclo or a.valor is distinct from o.valor
 or p.tipo<>'assinatura' or p.forma is distinct from o.forma or p.valor is distinct from o.valor
 or p_gateway is null or p_gateway !~ '^[0-9]+$' or p_moeda is distinct from 'BRL'
 or p_valor is distinct from o.valor or p_forma is distinct from o.forma or p_aprovado_em is null
 or p_aprovado_em<o.aceito_em or p_aprovado_em>acesso or p_estornado is null
 then return 'revisao'; end if;
 -- Serializes claims for the same provider payment even across different users.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_gateway, 0));
 if exists(select 1 from public.pagamentos where gateway_id=p_gateway and id<>p_pagamento)
 or exists(select 1 from public.aluno_pro_garantia_confirmacoes where gateway_id=p_gateway and pagamento_id<>p_pagamento)
 then return 'revisao'; end if;
 select * into c from public.aluno_pro_garantia_confirmacoes where pagamento_id=p_pagamento;
 if c.pagamento_id is not null and (c.gateway_id is distinct from p_gateway or p.gateway_id is distinct from p_gateway
 or p.situacao<>'pago' or p.pago_em is distinct from p_aprovado_em) then return 'revisao'; end if;
 select exists(select 1 from public.aluno_pro_garantia_estornos_confirmados where pagamento_id=p_pagamento) into ja_estornado;
 if ja_estornado then return 'estorno_confirmado'; end if;

 if p_status='approved' and p_estornado=0 then
   if p_protocolo is not null or p_lease is not null then return 'revisao'; end if;
   if c.pagamento_id is not null then return 'confirmado'; end if;
   -- A Pix issued earlier may already have a numeric payment id. A different
   -- provider approval for the same order requires manual duplicate review.
   if p.situacao<>'pendente' or a.situacao<>'aguardando' or a.valido_ate is not null
   or (p.forma='pix' and p.gateway_id is not null and p.gateway_id<>p_gateway)
   or p.pago_em is not null
   or exists(select 1 from public.aluno_pro_garantia_contratos where pagamento_id=p_pagamento)
   or exists(select 1 from public.assinaturas where usuario_id=o.usuario_id and id<>a.id and situacao in ('ativa','teste','aguardando'))
   or exists(select 1 from public.pagamentos where pagador_id=o.usuario_id and id<>p.id and tipo='assinatura' and situacao in ('pago','pendente'))
   then return 'revisao'; end if;
   validade:=acesso+interval '1 month';
   update public.pagamentos set situacao='pago',gateway_id=p_gateway,pago_em=p_aprovado_em where id=p_pagamento;
   update public.assinaturas set situacao='ativa',valido_ate=validade where id=a.id;
   insert into public.aluno_pro_garantia_contratos(pagamento_id,assinatura_id,usuario_id,termos_versao,aceite_em,acesso_liberado_em,pago_em,valor,ciclo,gateway_id,garantia_ate)
   values(p.id,a.id,o.usuario_id,o.termos_versao,o.aceito_em,acesso,p_aprovado_em,o.valor,o.ciclo,p_gateway,acesso+interval '168 hours');
   insert into public.aluno_pro_garantia_confirmacoes(pagamento_id,gateway_id,valido_ate_original) values(p.id,p_gateway,validade);
   return 'confirmado';
 end if;
 -- A full cash refund is not an approved payment. Partial/unknown states,
 -- unrecorded initial approval, and mismatched ids are not silently accepted.
 if p_status is distinct from 'refunded' or p_estornado is distinct from o.valor or c.pagamento_id is null then return 'revisao'; end if;
 select * into e from public.aluno_pro_garantia_estornos where pagamento_id=p_pagamento for update;
 if p_protocolo is not null or p_lease is not null then
   if p_protocolo is null or p_lease is null or e.id is distinct from p_protocolo or e.lease_token is distinct from p_lease
   or e.estado is distinct from 'processando' or e.lease_ate<now() then return 'revisao'; end if;
 end if;
 -- Only truncate this specific original entitlement if unchanged and no
 -- other paid/pending renewal on that same signature. Cash refund recorded
 -- regardless; uncertain entitlement is flagged for operator reconciliation.
 revisar:=a.situacao<>'ativa' or a.valido_ate is distinct from c.valido_ate_original
  or exists(select 1 from public.pagamentos where assinatura_id=a.id and id<>p.id and situacao in ('pago','pendente'));
 if not revisar then
   update public.assinaturas set situacao='cancelada',valido_ate=least(valido_ate,acesso),cancelado_em=acesso where id=a.id;
 end if;
 insert into public.aluno_pro_garantia_estornos_confirmados(pagamento_id,protocolo,gateway_id,valor,usuario_id,revisao_acesso,origem)
 values(p.id,e.id,p_gateway,o.valor,o.usuario_id,revisar,case when p_protocolo is null then 'aviso' else 'solicitacao' end);
 if e.id is not null then
   update public.aluno_pro_garantia_estornos set estado='confirmado',lease_token=null,lease_ate=null where id=e.id;
 end if;
 return 'estorno_confirmado';
end $$;
revoke all on function public.aluno_pro_reconciliar_pagamento(uuid,text,text,numeric,text,text,numeric,timestamptz,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_reconciliar_pagamento(uuid,text,text,numeric,text,text,numeric,timestamptz,uuid,uuid) to service_role;

-- Requests after an independently reconciled external refund must never
-- enqueue a second provider refund. Preserve the original request semantics.
ALTER FUNCTION public.aluno_pro_solicitar_estorno(uuid,uuid) RENAME TO aluno_pro_solicitar_estorno_sem_ledger;
revoke all on function public.aluno_pro_solicitar_estorno_sem_ledger(uuid,uuid) from public,anon,authenticated;
create function public.aluno_pro_solicitar_estorno(p_usuario uuid,p_pagamento uuid)
returns table(protocolo uuid,situacao text) language plpgsql security invoker set search_path='' as $$
declare e public.aluno_pro_garantia_estornos_confirmados%rowtype;
begin
 perform 1 from public.perfis where id=p_usuario for update;
 select * into e from public.aluno_pro_garantia_estornos_confirmados where pagamento_id=p_pagamento and usuario_id=p_usuario;
 if e.pagamento_id is not null then return query select e.protocolo,'confirmado'::text; return; end if;
 return query select r.protocolo,r.situacao from public.aluno_pro_solicitar_estorno_sem_ledger(p_usuario,p_pagamento) r;
end $$;
revoke all on function public.aluno_pro_solicitar_estorno(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_solicitar_estorno(uuid,uuid) to service_role;
commit;
