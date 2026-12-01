create table public.avaliacoes_whatsapp (
  conversa_id uuid primary key references public.whatsapp_conversas(id) on delete cascade,
  convite_hash bytea not null unique,
  expira_em timestamptz not null,
  enviado_em timestamptz,
  nome text,
  objetivo text,
  fotos jsonb,
  versao_autorizacao text
);

alter table public.avaliacoes_whatsapp enable row level security;
revoke all on public.avaliacoes_whatsapp from public, anon, authenticated;

create function public.avaliacao_whatsapp_emitir(p_conversa uuid, p_convite text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_convite is null or p_convite !~ '^[a-f0-9]{64}$' then return false; end if;
  insert into public.avaliacoes_whatsapp (conversa_id, convite_hash, expira_em)
  values (p_conversa, sha256(convert_to(p_convite, 'UTF8')), now() + interval '7 days')
  on conflict (conversa_id) do update
    set convite_hash = excluded.convite_hash, expira_em = excluded.expira_em
    where avaliacoes_whatsapp.enviado_em is null;
  return found;
end;
$$;

create function public.avaliacao_whatsapp_status(p_convite text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_estado text;
begin
  if p_convite is null or p_convite !~ '^[a-f0-9]{64}$' then return 'indisponivel'; end if;
  select case when expira_em < now() then 'indisponivel'
              when enviado_em is not null then 'enviado' else 'disponivel' end
    into v_estado
    from public.avaliacoes_whatsapp where convite_hash = sha256(convert_to(p_convite, 'UTF8'));
  return coalesce(v_estado, 'indisponivel');
end;
$$;

create function public.avaliacao_whatsapp_enviar(
  p_convite text, p_nome text, p_objetivo text, p_adulto boolean, p_autorizou boolean, p_fotos jsonb
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_convite public.avaliacoes_whatsapp%rowtype;
  v_foto jsonb;
  v_imagem bytea;
  v_angulos text[] := '{}';
  v_agora timestamptz := now();
begin
  if p_convite is null or p_convite !~ '^[a-f0-9]{64}$'
     or p_adulto is distinct from true or p_autorizou is distinct from true
     or p_nome is null or char_length(btrim(p_nome)) not between 1 and 80
     or p_objetivo is null or p_objetivo not in ('Entender minha postura', 'Começar a treinar', 'Melhorar meu treino', 'Outro')
     or jsonb_typeof(p_fotos) is distinct from 'array' or octet_length(p_fotos::text) > 4000000 then
    return false;
  end if;
  if jsonb_array_length(p_fotos) <> 4 then return false; end if;

  select a.* into v_convite from public.avaliacoes_whatsapp a
    where a.convite_hash = sha256(convert_to(p_convite, 'UTF8')) and a.expira_em >= v_agora
    for update;
  if not found then return false; end if;
  if v_convite.enviado_em is not null then return true; end if;

  for v_foto in select value from jsonb_array_elements(p_fotos) loop
    if jsonb_typeof(v_foto) is distinct from 'object'
       or v_foto->>'view' is null
       or v_foto->>'view' not in ('frente', 'costas', 'lateral-esquerda', 'lateral-direita')
       or (v_foto->>'view') = any(v_angulos)
       or coalesce(v_foto->>'width', '') !~ '^[1-9][0-9]{0,3}$'
       or coalesce(v_foto->>'height', '') !~ '^[1-9][0-9]{0,3}$'
       or coalesce(v_foto->>'image', '') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
       or char_length(v_foto->>'image') > 1000000 then
      return false;
    end if;
    begin
      v_imagem := decode(substr(v_foto->>'image', 24), 'base64');
    exception when invalid_parameter_value or invalid_text_representation then
      return false;
    end;
    if octet_length(v_imagem) < 4 or substring(v_imagem from 1 for 3) <> decode('ffd8ff', 'hex')
       or substring(v_imagem from octet_length(v_imagem) - 1) <> decode('ffd9', 'hex') then
      return false;
    end if;
    v_angulos := array_append(v_angulos, v_foto->>'view');
  end loop;

  update public.avaliacoes_whatsapp
     set enviado_em = v_agora, nome = btrim(p_nome), objetivo = p_objetivo,
         fotos = (select jsonb_agg(jsonb_build_object(
           'view', f->>'view', 'image', f->>'image', 'width', (f->>'width')::int, 'height', (f->>'height')::int
         )) from jsonb_array_elements(p_fotos) f), versao_autorizacao = '1'
   where conversa_id = v_convite.conversa_id;

  update public.whatsapp_conversas
     set etapa = case when etapa in ('fechado','perdido') then etapa else 'follow_up' end,
         etapa_em = case when etapa in ('fechado','perdido') then etapa_em else v_agora end,
         atendimento = 'humano', humano_ate = null, motivo_humano = 'Avaliação de postura recebida',
         ultima_mensagem_em = greatest(ultima_mensagem_em, v_agora)
   where id = v_convite.conversa_id;

  return true;
end;
$$;

create function public.avaliacao_whatsapp_admin(p_conversa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_avaliacao jsonb;
begin
  if not coalesce(public.eh_admin(), false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  select jsonb_build_object('nome', nome, 'objetivo', objetivo, 'enviado_em', enviado_em, 'fotos', fotos)
    into v_avaliacao from public.avaliacoes_whatsapp
    where conversa_id = p_conversa and enviado_em is not null;
  return v_avaliacao;
end;
$$;

revoke execute on function public.avaliacao_whatsapp_emitir(uuid,text) from public, anon, authenticated;
revoke execute on function public.avaliacao_whatsapp_status(text) from public, anon, authenticated;
revoke execute on function public.avaliacao_whatsapp_enviar(text,text,text,boolean,boolean,jsonb) from public, anon, authenticated;
revoke execute on function public.avaliacao_whatsapp_admin(uuid) from public, anon, authenticated;
grant execute on function public.avaliacao_whatsapp_emitir(uuid,text) to service_role;
grant execute on function public.avaliacao_whatsapp_status(text) to anon, authenticated;
grant execute on function public.avaliacao_whatsapp_enviar(text,text,text,boolean,boolean,jsonb) to anon, authenticated;
grant execute on function public.avaliacao_whatsapp_admin(uuid) to authenticated;

notify pgrst, 'reload schema';
