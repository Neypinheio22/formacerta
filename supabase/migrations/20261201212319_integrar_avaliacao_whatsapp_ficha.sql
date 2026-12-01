-- O envio consentido cria uma ficha de acompanhamento, sem criar login nem senha.
alter table public.avaliacoes_whatsapp
  add column ficha_id uuid references public.fichas(id) on delete set null,
  add column resultado_id uuid references public.resultados(id) on delete set null,
  add column analise jsonb,
  add column conclusao text not null default '';
create index avaliacoes_whatsapp_ficha_idx on public.avaliacoes_whatsapp(ficha_id);

create function public.integrar_avaliacao_whatsapp_ficha()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_admin uuid;
  v_telefone text;
  v_candidatas uuid[];
begin
  if new.enviado_em is null then return new; end if;
  select id into v_admin from public.perfis where papel = 'admin' and situacao = 'liberado' order by criado_em, id limit 1;
  if v_admin is null then raise exception 'Equipe responsável indisponível'; end if;
  select telefone into v_telefone from public.whatsapp_conversas where id = new.conversa_id;
  if new.ficha_id is null then
    -- Só reutiliza uma ficha inequívoca da administração, pelo telefone exato.
    select array_agg(f.id) into v_candidatas from public.fichas f
      join public.perfis p on p.id = f.profissional_id and p.papel = 'admin'
      where regexp_replace(f.telefone, '[^0-9]', '', 'g') = v_telefone and length(v_telefone) >= 10;
    if cardinality(v_candidatas) = 1 then new.ficha_id := v_candidatas[1];
    else
      insert into public.fichas(profissional_id,nome,telefone,objetivo,observacoes,consentimento_em)
      values(v_admin,new.nome,coalesce(v_telefone,''),case when new.objetivo = 'Entender minha postura' then 'postura' else '' end,
        'Avaliação recebida pelo WhatsApp. Objetivo informado: ' || new.objetivo,new.enviado_em)
      returning id into new.ficha_id;
    end if;
  end if;
  if new.resultado_id is null then
    insert into public.resultados(enviado_por,ficha_id,aluno_id,apelido,tipo,feito_em,dados,consentimento_em)
    select v_admin,new.ficha_id,f.aluno_id,new.nome,'postura',new.enviado_em,
      jsonb_build_object('origem','whatsapp','revisao_pendente',true,'views','[]'::jsonb),new.enviado_em
      from public.fichas f where f.id = new.ficha_id
    returning id into new.resultado_id;
  end if;
  return new;
end;
$$;
revoke all on function public.integrar_avaliacao_whatsapp_ficha() from public,anon,authenticated;
create trigger integrar_avaliacao_whatsapp_ficha before insert or update of enviado_em on public.avaliacoes_whatsapp
  for each row execute function public.integrar_avaliacao_whatsapp_ficha();
-- Recupera também os envios recebidos antes desta integração.
update public.avaliacoes_whatsapp set enviado_em = enviado_em where enviado_em is not null;

create or replace function public.avaliacao_whatsapp_admin(p_conversa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.eh_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  return (select jsonb_build_object('conversa_id',conversa_id,'ficha_id',ficha_id,'nome',nome,'objetivo',objetivo,
    'enviado_em',enviado_em,'fotos',fotos,'analise',analise,'conclusao',conclusao)
    from public.avaliacoes_whatsapp where conversa_id = p_conversa and enviado_em is not null);
end;
$$;
create function public.avaliacao_whatsapp_da_ficha(p_ficha uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.eh_admin(),false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  return public.avaliacao_whatsapp_admin((select conversa_id from public.avaliacoes_whatsapp where ficha_id=p_ficha order by enviado_em desc limit 1));
end;
$$;
create function public.avaliacao_whatsapp_revisar(p_conversa uuid,p_analise jsonb,p_conclusao text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v public.avaliacoes_whatsapp%rowtype;
begin
  if not coalesce(public.eh_admin(),false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if char_length(p_conclusao)>2000 or octet_length(p_analise::text)>100000 then raise exception 'Revisão inválida'; end if;
  if p_analise is not null and (jsonb_typeof(p_analise->'views') is distinct from 'array' or jsonb_typeof(p_analise->'score') is distinct from 'number') then raise exception 'Análise inválida'; end if;
  select * into v from public.avaliacoes_whatsapp where conversa_id=p_conversa and enviado_em is not null for update;
  if not found then return false; end if;
  update public.avaliacoes_whatsapp set analise=coalesce(p_analise,analise),conclusao=coalesce(p_conclusao,'') where conversa_id=p_conversa;
  update public.resultados set dados=jsonb_build_object('origem','whatsapp','revisao_pendente',btrim(coalesce(p_conclusao,''))='', 'conclusao',coalesce(p_conclusao,'')) || coalesce(p_analise,v.analise,'{}'::jsonb)
    where id=v.resultado_id;
  return true;
end;
$$;
revoke all on function public.avaliacao_whatsapp_da_ficha(uuid) from public,anon,authenticated;
revoke all on function public.avaliacao_whatsapp_revisar(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.avaliacao_whatsapp_da_ficha(uuid) to authenticated;
grant execute on function public.avaliacao_whatsapp_revisar(uuid,jsonb,text) to authenticated;
notify pgrst,'reload schema';
