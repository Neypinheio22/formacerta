begin;
-- Rascunho: instalar somente em fixture, antes de disponibilizar qualquer oferta.
create table public.aluno_pro_garantia_checkout_envios (
 pagamento_id uuid primary key references public.aluno_pro_garantia_ofertas(pagamento_id),
 reservado_em timestamptz not null default now()
);
alter table public.aluno_pro_garantia_checkout_envios enable row level security;
revoke all on public.aluno_pro_garantia_checkout_envios from public,anon,authenticated,service_role;
grant select,insert on public.aluno_pro_garantia_checkout_envios to service_role;
-- A single external request per accepted order. Uncertain network responses
-- require review, never a second checkout preference or a new user charge.
create function public.aluno_pro_reservar_checkout(p_usuario uuid,p_pagamento uuid,p_forma text)
returns text language plpgsql security invoker set search_path='' as $$
declare o public.aluno_pro_garantia_ofertas%rowtype; p public.pagamentos%rowtype; a public.assinaturas%rowtype;
begin
 perform 1 from public.perfis where id=p_usuario for update;
 select * into o from public.aluno_pro_garantia_ofertas where pagamento_id=p_pagamento for update;
 if o.id is null then return 'legado'; end if;
 if o.usuario_id is distinct from p_usuario or o.forma is distinct from p_forma or o.aceito_em is null then return 'revisao'; end if;
 select * into a from public.assinaturas where id=o.assinatura_id for update;
 select * into p from public.pagamentos where id=p_pagamento for update;
 if a.situacao is distinct from 'aguardando' or p.situacao is distinct from 'pendente' or p.pagador_id is distinct from p_usuario
 or p.valor is distinct from o.valor or p.forma is distinct from o.forma or p.assinatura_id is distinct from a.id
 or not exists(select 1 from public.aluno_pro_garantia_elegibilidade where usuario_id=p_usuario and classificacao='sem_promessa_confirmado')
 then return 'revisao'; end if;
 if exists(select 1 from public.aluno_pro_garantia_checkout_envios where pagamento_id=p_pagamento) then
   if (p_forma='pix' and p.pix_copia_cola is not null) or (p_forma='cartao' and p.link_pagamento is not null) then return 'existente'; end if;
   return 'revisao';
 end if;
 insert into public.aluno_pro_garantia_checkout_envios(pagamento_id) values(p_pagamento);
 return 'reservado';
end $$;
revoke all on function public.aluno_pro_reservar_checkout(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.aluno_pro_reservar_checkout(uuid,uuid,text) to service_role;

-- Durable queue of provider inconsistencies. No PII or gateway tokens.
create table public.aluno_pro_garantia_alertas (
 pagamento_id uuid not null references public.pagamentos(id),
 gateway_id text not null check(gateway_id ~ '^[0-9]+$'),
 observado_em timestamptz not null default now(),
 primary key(pagamento_id,gateway_id)
);
alter table public.aluno_pro_garantia_alertas enable row level security;
revoke all on public.aluno_pro_garantia_alertas from public,anon,authenticated,service_role;
grant select,insert,update(observado_em) on public.aluno_pro_garantia_alertas to service_role;
-- Legacy routines from actual schema (read only), with consistent first
-- profile row lock. Existing grants/security-definer semantics preserved.
CREATE OR REPLACE FUNCTION public.cancelar_assinatura()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  eu uuid := (select auth.uid());
begin
  perform 1 from public.perfis where id=eu for update;
  if exists(select 1 from public.aluno_pro_garantia_ofertas o join public.assinaturas sig_guard on sig_guard.id=o.assinatura_id where o.usuario_id=eu and sig_guard.situacao='aguardando') then raise exception 'Pedido de garantia pendente: consulte a equipe'; end if;
  update public.pagamentos set situacao = 'cancelado'
  where pagador_id = eu and tipo = 'assinatura' and situacao = 'pendente';
  update public.assinaturas set cancelado_em = now()
  where usuario_id = eu and situacao = 'ativa' and valor > 0 and not cortesia and valido_ate > now() and cancelado_em is null;
  update public.assinaturas set situacao = 'cancelada', cancelado_em = now()
  where usuario_id = eu and situacao not in ('cancelada', 'vencida')
    and not (situacao = 'ativa' and valor > 0 and not cortesia and valido_ate > now());
end
$function$
;

CREATE OR REPLACE FUNCTION public.confirmar_pagamento(pagamento uuid, id_gateway text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  pg public.pagamentos;
begin
  perform 1 from public.perfis where id=(select pagador_id from public.pagamentos where id=pagamento) for update;
  if exists(select 1 from public.aluno_pro_garantia_ofertas where pagamento_id=pagamento) then raise exception 'Pedido de garantia exige conciliação verificada'; end if;
  update public.pagamentos
  set situacao = 'pago', pago_em = now(), gateway_id = coalesce(id_gateway, gateway_id)
  where id = pagamento and situacao <> 'pago'
  returning * into pg;
  if pg.id is null or pg.assinatura_id is null then return; end if;

  update public.assinaturas
  set situacao = 'ativa',
      cancelado_em = null,
      valido_ate = greatest(coalesce(valido_ate, now()), now()) + case when ciclo = 'anual' then interval '1 year' else interval '1 month' end
  where id = pg.assinatura_id and situacao <> 'cancelada';
end
$function$
;

CREATE OR REPLACE FUNCTION public.escolher_plano(plano text, ciclo text, forma text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  eu uuid := (select auth.uid());
  p public.planos;
  cfg public.config_cobranca;
  meu_papel public.papel;
  preco numeric(10, 2);
  ja_testou boolean;
  fim_teste timestamptz;
  nova_situacao text;
  ate timestamptz;
  id_assinatura uuid;
begin
  perform 1 from public.perfis where id=eu for update;
  if exists(select 1 from public.aluno_pro_garantia_ofertas o join public.assinaturas sig_guard on sig_guard.id=o.assinatura_id where o.usuario_id=eu and sig_guard.situacao='aguardando') then raise exception 'Pedido de garantia pendente: consulte a equipe'; end if;
  if not public.eh_liberado() then raise exception 'Sua conta ainda não foi liberada'; end if;
  if ciclo not in ('mensal', 'anual') then raise exception 'Escolha mensal ou anual'; end if;
  if forma not in ('pix', 'cartao', 'boleto') then raise exception 'Forma de pagamento inválida'; end if;

  select * into p from public.planos where id = plano and ativo;
  if p.id is null then raise exception 'Plano não encontrado'; end if;
  select papel into meu_papel from public.perfis where id = eu;
  if meu_papel::text <> p.publico then raise exception 'Este plano não é para o seu tipo de conta'; end if;
  select * into cfg from public.config_cobranca;

  preco := case when ciclo = 'anual' then p.preco_anual else p.preco_mensal end;
  -- Os dias grátis valem uma vez só: no primeiro plano pago.
  select exists (select 1 from public.assinaturas where usuario_id = eu and valor > 0) into ja_testou;
  -- Trocar de plano durante o teste grátis mantém os dias que faltam.
  select valido_ate into fim_teste from public.assinaturas
  where usuario_id = eu and situacao = 'teste' and valido_ate > now()
  order by criado_em desc limit 1;

  if preco = 0 then
    nova_situacao := 'ativa';
  elsif fim_teste is not null then
    nova_situacao := 'teste';
    ate := fim_teste;
  elsif cfg.dias_gratis > 0 and not ja_testou then
    nova_situacao := 'teste';
    ate := now() + make_interval(days => cfg.dias_gratis);
  else
    nova_situacao := 'aguardando';
  end if;

  -- A assinatura anterior deixa de valer.
  update public.assinaturas set situacao = 'cancelada', cancelado_em = now()
  where usuario_id = eu and situacao <> 'cancelada';
  update public.pagamentos set situacao = 'cancelado'
  where pagador_id = eu and tipo = 'assinatura' and situacao = 'pendente';

  insert into public.assinaturas (usuario_id, plano_id, ciclo, situacao, valor, valido_ate)
  values (eu, p.id, ciclo, nova_situacao, preco, ate)
  returning id into id_assinatura;

  -- No teste grátis a cobrança só começa quando os dias acabam.
  if nova_situacao = 'aguardando' then
    insert into public.pagamentos (pagador_id, tipo, assinatura_id, descricao, valor, comissao, forma)
    values (eu, 'assinatura', id_assinatura, 'Plano ' || p.nome || ' (' || ciclo || ')', preco, preco, forma);
  end if;

  return id_assinatura;
end
$function$
;

CREATE OR REPLACE FUNCTION public.renovar_plano(forma text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  eu uuid := (select auth.uid());
  a public.assinaturas;
  p public.planos;
  preco numeric(10, 2);
  id_pagamento uuid;
begin
  perform 1 from public.perfis where id=eu for update;
  if exists(select 1 from public.aluno_pro_garantia_ofertas o join public.assinaturas sig_guard on sig_guard.id=o.assinatura_id where o.usuario_id=eu and sig_guard.situacao='aguardando') then raise exception 'Pedido de garantia pendente: consulte a equipe'; end if;
  if not public.eh_liberado() then raise exception 'Sua conta ainda não foi liberada'; end if;
  if forma not in ('pix', 'cartao', 'boleto') then raise exception 'Forma de pagamento inválida'; end if;
  select * into a from public.assinaturas
  where usuario_id = eu and situacao in ('ativa', 'teste', 'vencida') and not cortesia
  order by criado_em desc limit 1;
  if a.id is null then raise exception 'Você não tem plano para renovar. Escolha um plano.'; end if;
  select * into p from public.planos where id = a.plano_id and ativo;
  if p.id is null then raise exception 'Este plano não está mais à venda. Escolha outro plano.'; end if;
  preco := case when a.ciclo = 'anual' then p.preco_anual else p.preco_mensal end;
  if preco <= 0 then raise exception 'O plano grátis não precisa renovar'; end if;

  -- Um pedido de renovação por vez.
  update public.pagamentos set situacao = 'cancelado'
  where pagador_id = eu and tipo = 'assinatura' and situacao = 'pendente';
  update public.assinaturas set valor = preco where id = a.id;

  insert into public.pagamentos (pagador_id, tipo, assinatura_id, descricao, valor, comissao, forma)
  values (eu, 'assinatura', a.id, 'Renovação do plano ' || p.nome || ' (' || a.ciclo || ')', preco, preco, forma)
  returning id into id_pagamento;
  return id_pagamento;
end
$function$
;

CREATE OR REPLACE FUNCTION public.whatsapp_pedir_plano(p_usuario uuid, p_plano text, p_ciclo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  eu public.perfis;
  p public.planos;
  cfg public.config_cobranca;
  atual public.assinaturas;
  preco numeric(10, 2);
  ja_testou boolean;
  fim_teste timestamptz;
  nova_situacao text;
  ate timestamptz;
  id_assinatura uuid;
  id_pagamento uuid;
  v_descricao text;
begin
  perform 1 from public.perfis where id=p_usuario for update;
  if exists(select 1 from public.aluno_pro_garantia_ofertas o join public.assinaturas sig_guard on sig_guard.id=o.assinatura_id where o.usuario_id=p_usuario and sig_guard.situacao='aguardando') then raise exception 'Pedido de garantia pendente: passe para equipe'; end if;
  select * into eu from public.perfis where id = p_usuario;
  if eu.id is null then raise exception 'Conta não encontrada'; end if;
  if eu.situacao <> 'liberado' then raise exception 'A conta ainda não foi liberada pela equipe'; end if;
  if p_ciclo not in ('mensal', 'anual') then raise exception 'Escolha mensal ou anual'; end if;
  select * into p from public.planos where id = p_plano and ativo;
  if p.id is null then raise exception 'Plano não encontrado'; end if;
  if eu.papel::text <> p.publico then raise exception 'Este plano não é para o tipo desta conta'; end if;
  select * into cfg from public.config_cobranca;
  if cfg.planos_para <> 'todos' then raise exception 'Os planos ainda não estão à venda'; end if;

  if p.id = 'aluno-pro' and coalesce((public.direitos_de(p_usuario)->>'pro_pelo_personal')::boolean, false) then
    return jsonb_build_object('acao', 'ja_tem', 'motivo', 'O personal desta pessoa já paga um plano: ela já tem o Aluno Pro sem pagar nada.');
  end if;

  preco := case when p_ciclo = 'anual' then p.preco_anual else p.preco_mensal end;

  select * into atual from public.assinaturas
  where usuario_id = p_usuario and situacao <> 'cancelada'
  order by criado_em desc limit 1;

  if atual.id is not null and atual.cortesia then
    raise exception 'Esta conta tem plano de cortesia: passe para humano';
  end if;

  -- Mesmo plano e ciclo, valendo, no teste ou vencido: renova (soma o período ao fim do atual).
  if atual.id is not null and atual.plano_id = p.id and atual.ciclo = p_ciclo and atual.situacao in ('ativa', 'teste', 'vencida') and preco > 0 then
    -- Já tem um pedido de renovação esperando: usa o mesmo (mesmo Pix).
    select pg.id, pg.descricao into id_pagamento, v_descricao from public.pagamentos pg
    where pg.pagador_id = p_usuario and assinatura_id = atual.id and situacao = 'pendente' and valor = preco
    order by criado_em desc limit 1;
    if id_pagamento is not null then
      return jsonb_build_object('acao', 'pagar', 'pagamento_id', id_pagamento, 'valor', preco, 'descricao', v_descricao, 'renovacao', true, 'valido_ate_hoje', atual.valido_ate);
    end if;
    update public.pagamentos set situacao = 'cancelado'
    where pagador_id = p_usuario and tipo = 'assinatura' and situacao = 'pendente';
    update public.assinaturas set valor = preco where id = atual.id;
    v_descricao := 'Renovação do plano ' || p.nome || ' (' || p_ciclo || ')';
    insert into public.pagamentos (pagador_id, tipo, assinatura_id, descricao, valor, comissao, forma)
    values (p_usuario, 'assinatura', atual.id, v_descricao, preco, preco, 'pix')
    returning id into id_pagamento;
    return jsonb_build_object('acao', 'pagar', 'pagamento_id', id_pagamento, 'valor', preco, 'descricao', v_descricao, 'renovacao', true, 'valido_ate_hoje', atual.valido_ate);
  end if;

  -- Já pediu este plano e está esperando pagar: usa o mesmo pedido.
  if atual.id is not null and atual.plano_id = p.id and atual.ciclo = p_ciclo and atual.situacao = 'aguardando' then
    select pg.id, pg.descricao into id_pagamento, v_descricao from public.pagamentos pg
    where pg.pagador_id = p_usuario and assinatura_id = atual.id and situacao = 'pendente'
    order by criado_em desc limit 1;
    if id_pagamento is not null then
      return jsonb_build_object('acao', 'pagar', 'pagamento_id', id_pagamento, 'valor', preco, 'descricao', v_descricao, 'renovacao', false);
    end if;
  end if;

  -- Plano pago valendo: trocar de plano fica com o Ney.
  if atual.id is not null and atual.situacao = 'ativa' and atual.valor > 0 and coalesce(atual.valido_ate, now()) > now() then
    raise exception 'Esta conta já tem um plano pago valendo (%): troca de plano é com a equipe, passe para humano', coalesce((select nome from public.planos where id = atual.plano_id), atual.plano_id);
  end if;

  select exists (select 1 from public.assinaturas where usuario_id = p_usuario and valor > 0) into ja_testou;
  select valido_ate into fim_teste from public.assinaturas
  where usuario_id = p_usuario and situacao = 'teste' and valido_ate > now()
  order by criado_em desc limit 1;

  if preco = 0 then
    nova_situacao := 'ativa';
  elsif fim_teste is not null then
    nova_situacao := 'teste';
    ate := fim_teste;
  elsif cfg.dias_gratis > 0 and not ja_testou then
    nova_situacao := 'teste';
    ate := now() + make_interval(days => cfg.dias_gratis);
  else
    nova_situacao := 'aguardando';
  end if;

  update public.assinaturas set situacao = 'cancelada', cancelado_em = now()
  where usuario_id = p_usuario and situacao <> 'cancelada';
  update public.pagamentos set situacao = 'cancelado'
  where pagador_id = p_usuario and tipo = 'assinatura' and situacao = 'pendente';

  insert into public.assinaturas (usuario_id, plano_id, ciclo, situacao, valor, valido_ate)
  values (p_usuario, p.id, p_ciclo, nova_situacao, preco, ate)
  returning id into id_assinatura;

  if nova_situacao = 'aguardando' then
    v_descricao := 'Plano ' || p.nome || ' (' || p_ciclo || ')';
    insert into public.pagamentos (pagador_id, tipo, assinatura_id, descricao, valor, comissao, forma)
    values (p_usuario, 'assinatura', id_assinatura, v_descricao, preco, preco, 'pix')
    returning id into id_pagamento;
    return jsonb_build_object('acao', 'pagar', 'pagamento_id', id_pagamento, 'valor', preco, 'descricao', v_descricao, 'renovacao', false);
  elsif nova_situacao = 'teste' then
    return jsonb_build_object('acao', 'teste', 'plano', p.nome, 'ciclo', p_ciclo, 'valor_depois', preco, 'gratis_ate', ate);
  end if;
  return jsonb_build_object('acao', 'gratis', 'plano', p.nome);
end
$function$
;

commit;
