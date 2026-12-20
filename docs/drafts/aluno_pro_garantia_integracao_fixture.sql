\set ON_ERROR_STOP on
\ir aluno_pro_garantia_reconciliacao_fixture.sql
alter table public.pagamentos add column pix_copia_cola text, add column pix_qr text, add column link_pagamento text, add column criado_em timestamptz default now();
alter table public.assinaturas add column criado_em timestamptz default now();
alter table public.planos add column nome text default 'Aluno Pro',add column preco_anual numeric default 249;
alter table public.config_cobranca add column dias_gratis integer default 7;
create type public.papel as enum ('aluno','profissional','admin');
create function public.eh_liberado() returns boolean language sql as $$ select true $$;
create function public.direitos_de(uuid) returns jsonb language sql as $$ select '{}'::jsonb $$;
\ir aluno_pro_garantia_integracao_draft.sql
insert into public.perfis(id) values('00000000-0000-4000-8000-000000000051'),('00000000-0000-4000-8000-000000000052');
set role service_role;
insert into public.aluno_pro_garantia_elegibilidade(usuario_id,classificacao,origem) values('00000000-0000-4000-8000-000000000051','sem_promessa_confirmado','conversa_revisada');
do $$ declare u uuid:='00000000-0000-4000-8000-000000000051'; q uuid; o record;
begin
 select oferta into q from public.aluno_pro_emitir_oferta_garantia(u);
 select * into o from public.aluno_pro_aceitar_oferta_garantia(u,q,'aluno-pro-garantia-7d-v1',24.90,'mensal','cartao',true);
 if public.aluno_pro_reservar_checkout(u,o.pagamento,'pix')<>'revisao' then raise exception 'method switch accepted'; end if;
 if public.aluno_pro_reservar_checkout('00000000-0000-4000-8000-000000000052',o.pagamento,'cartao')<>'revisao' then raise exception 'wrong actor accepted'; end if;
 if public.aluno_pro_reservar_checkout(u,o.pagamento,'cartao')<>'reservado' then raise exception 'missing lease'; end if;
 if public.aluno_pro_reservar_checkout(u,o.pagamento,'cartao')<>'revisao' then raise exception 'duplicate checkout'; end if;
 update public.pagamentos set link_pagamento='https://example.invalid/test-only' where id=o.pagamento;
 if public.aluno_pro_reservar_checkout(u,o.pagamento,'cartao')<>'existente' then raise exception 'stored checkout not reused'; end if;
 begin perform public.confirmar_pagamento(o.pagamento,'5100'); raise exception 'legacy confirmation accepted'; exception when raise_exception then if sqlerrm<>'Pedido de garantia exige conciliação verificada' then raise; end if; end;
 begin perform public.whatsapp_pedir_plano(u,'aluno-pro','mensal'); raise exception 'legacy replacement accepted'; exception when raise_exception then if sqlerrm<>'Pedido de garantia pendente: passe para equipe' then raise; end if; end;
end $$;
reset role;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000051';
do $$ begin
 begin perform public.escolher_plano('aluno-pro','mensal','pix'); raise exception 'legacy cancellation'; exception when raise_exception then if sqlerrm<>'Pedido de garantia pendente: consulte a equipe' then raise; end if; end;
 begin perform public.cancelar_assinatura(); raise exception 'legacy cancellation'; exception when raise_exception then if sqlerrm<>'Pedido de garantia pendente: consulte a equipe' then raise; end if; end;
 begin perform public.renovar_plano('pix'); raise exception 'legacy renewal'; exception when raise_exception then if sqlerrm<>'Pedido de garantia pendente: consulte a equipe' then raise; end if; end;
end $$;
set request.jwt.claim.sub='00000000-0000-4000-8000-000000000052';
do $$ declare a uuid; begin
 a:=public.escolher_plano('aluno-pro','mensal','pix');
 if not exists(select 1 from public.assinaturas where id=a and situacao='teste') then raise exception 'legacy first trial lost'; end if;
end $$;
\echo PASS: owner/method guard, one-time checkout, existing link reuse, guarded legacy RPCs and prior trial preserved.
