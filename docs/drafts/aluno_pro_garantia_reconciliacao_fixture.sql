\set ON_ERROR_STOP on
\ir aluno_pro_garantia_checkout_fixture.sql
alter table public.assinaturas add column cancelado_em timestamptz;
\ir aluno_pro_garantia_reconciliacao_draft.sql

set role service_role;
do $$ declare o public.aluno_pro_garantia_ofertas%rowtype; v timestamptz; e record; l record; r text;
begin
 select * into o from public.aluno_pro_garantia_ofertas where usuario_id='00000000-0000-4000-8000-000000000042';
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','USD',24.90,'cartao','approved',0,now()) <> 'revisao' then raise exception 'wrong currency'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',25,'cartao','approved',0,now()) <> 'revisao' then raise exception 'wrong amount'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'pix','approved',0,now()) <> 'revisao' then raise exception 'wrong method'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4100','BRL',24.90,'cartao','approved',0,now()) <> 'revisao' then raise exception 'duplicate gateway'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','approved',0,o.aceito_em-interval '1 second') <> 'revisao' then raise exception 'before consent'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','approved',1,now()) <> 'revisao' then raise exception 'partial'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','refunded',24.90,now()) <> 'revisao' then raise exception 'refund before recorded approval'; end if;
 if not exists(select 1 from public.pagamentos where id=o.pagamento_id and situacao='pendente') then raise exception 'unexpected payment'; end if;
 r:=public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','approved',0,now());
 if r <> 'confirmado' then raise exception 'approval %',r; end if;
 select valido_ate into v from public.assinaturas where id=o.assinatura_id;
 if v is null or not exists(select 1 from public.aluno_pro_garantia_contratos where pagamento_id=o.pagamento_id and garantia_ate=now()+interval '168 hours') then raise exception 'missing atomic guarantee'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','approved',0,now()) <> 'confirmado' then raise exception 'replay'; end if;
 if (select valido_ate from public.assinaturas where id=o.assinatura_id)<>v then raise exception 'double access extension'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4201','BRL',24.90,'cartao','approved',0,now()) <> 'revisao' then raise exception 'second payment accepted'; end if;
 select * into e from public.aluno_pro_solicitar_estorno(o.usuario_id,o.pagamento_id);
 select * into l from public.aluno_pro_reservar_estorno(e.protocolo);
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','refunded',24.90,now(),e.protocolo,gen_random_uuid()) <> 'revisao' then raise exception 'stale lease accepted'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','refunded',5,now(),e.protocolo,l.lease) <> 'revisao' then raise exception 'partial refund accepted'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','refunded',24.90,now(),e.protocolo,l.lease) <> 'estorno_confirmado' then raise exception 'missing refund'; end if;
 if not exists(select 1 from public.aluno_pro_garantia_estornos_confirmados where pagamento_id=o.pagamento_id and not revisao_acesso) then raise exception 'ledger'; end if;
 if not exists(select 1 from public.assinaturas where id=o.assinatura_id and situacao='cancelada' and valido_ate<=now()) then raise exception 'access not revoked'; end if;
 if not exists(select 1 from public.pagamentos where id=o.pagamento_id and situacao='pago') then raise exception 'historical payment erased'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento_id,'4200','BRL',24.90,'cartao','approved',0,now()) <> 'estorno_confirmado' then raise exception 'late approval'; end if;
 if exists(select 1 from public.aluno_pro_reservar_estorno(e.protocolo)) then raise exception 'refund requeued'; end if;
end $$;
reset role;

-- Another accepted order via Pix with later paid renewal; independently confirmed refund
-- leaves renewal entitlement unchanged and opens access review for operator.
update public.aluno_pro_garantia_config set habilitada=true;
set role service_role;
do $$ declare q uuid; o record; uid uuid:='00000000-0000-4000-8000-000000000050'; v timestamptz; e record;
begin
 select oferta into q from public.aluno_pro_emitir_oferta_garantia(uid);
 select * into o from public.aluno_pro_aceitar_oferta_garantia(uid,q,'aluno-pro-garantia-7d-v1',24.90,'mensal','pix',true);
 update public.pagamentos set gateway_id='5000' where id=o.pagamento;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento,'5001','BRL',24.90,'pix','approved',0,now()) <> 'revisao' then raise exception 'reissued Pix approved'; end if;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento,'5000','BRL',24.90,'pix','approved',0,now()) <> 'confirmado' then raise exception 'Pix approval'; end if;
 insert into public.pagamentos(pagador_id,assinatura_id,tipo,situacao,forma,valor,gateway_id,pago_em) values(uid,o.assinatura,'assinatura','pago','pix',24.90,'5002',now());
 update public.assinaturas set valido_ate=valido_ate+interval '1 month' where id=o.assinatura returning valido_ate into v;
 if public.aluno_pro_reconciliar_pagamento(o.pagamento,'5000','BRL',24.90,'pix','refunded',24.90,now()) <> 'estorno_confirmado' then raise exception 'external refund'; end if;
 if not exists(select 1 from public.assinaturas where id=o.assinatura and situacao='ativa' and valido_ate=v) then raise exception 'paid renewal lost'; end if;
 if not exists(select 1 from public.aluno_pro_garantia_estornos_confirmados where pagamento_id=o.pagamento and revisao_acesso and protocolo is null and origem='aviso') then raise exception 'access review missing'; end if;
 select * into e from public.aluno_pro_solicitar_estorno(uid,o.pagamento);
 if e.situacao <> 'confirmado' or e.protocolo is not null then raise exception 'duplicate external refund request'; end if;
 if exists(select 1 from public.aluno_pro_garantia_estornos where pagamento_id=o.pagamento) then raise exception 'external refund queue created'; end if;
 if public.aluno_pro_reconciliar_pagamento('00000000-0000-4000-8000-000000000021','123','BRL',24.90,'pix','approved',0,now()) <> 'legado' then raise exception 'legacy intercepted'; end if;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000042';
do $$ begin
 if (select count(pagamento_id) from public.aluno_pro_garantia_estornos_confirmados)<>1 then raise exception 'owner RLS'; end if;
 begin perform public.aluno_pro_reconciliar_pagamento(null,null,null,null,null,null,null,null); raise exception 'direct caller'; exception when insufficient_privilege then null; end;
end $$;
reset role;
\echo PASS: verified atomic payment and guarantee, rejected invalid/duplicate Pix and card, replay-safe full refund and access, external refund preserves paid renewal, owner RLS, legacy unchanged.
