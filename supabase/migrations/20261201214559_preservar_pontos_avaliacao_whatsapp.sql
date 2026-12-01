create or replace function public.avaliacao_whatsapp_enviar(
  p_convite text, p_nome text, p_objetivo text, p_adulto boolean, p_autorizou boolean, p_fotos jsonb
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_convite public.avaliacoes_whatsapp%rowtype;
  v_foto jsonb;
  v_ponto jsonb;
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
    -- Clientes anteriores podem enviar só as fotos. Novas capturas preservam os 33 pontos.
    if v_foto ? 'landmarks' then
      if jsonb_typeof(v_foto->'landmarks') is distinct from 'array' then return false; end if;
      if jsonb_array_length(v_foto->'landmarks') <> 33 then return false; end if;
      for v_ponto in select value from jsonb_array_elements(v_foto->'landmarks') loop
        if jsonb_typeof(v_ponto->'x') is distinct from 'number' or jsonb_typeof(v_ponto->'y') is distinct from 'number'
           or jsonb_typeof(v_ponto->'visibility') is distinct from 'number' then return false; end if;
        if abs((v_ponto->>'x')::numeric)>5 or abs((v_ponto->>'y')::numeric)>5
           or (v_ponto->>'visibility')::numeric not between 0 and 1 then return false; end if;
      end loop;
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
           'view', f->>'view', 'image', f->>'image', 'width', (f->>'width')::int, 'height', (f->>'height')::int,
           'landmarks', case when f ? 'landmarks' then (select jsonb_agg(jsonb_build_object('x',p->'x','y',p->'y','visibility',p->'visibility')) from jsonb_array_elements(f->'landmarks') p) else null end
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


create or replace function public.avaliacao_whatsapp_revisar(p_conversa uuid,p_analise jsonb,p_conclusao text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v public.avaliacoes_whatsapp%rowtype;
begin
  if not coalesce(public.eh_admin(),false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if char_length(p_conclusao)>2000 or octet_length(p_analise::text)>100000 then raise exception 'Revisão inválida'; end if;
  if p_analise is not null and (jsonb_typeof(p_analise->'views') is distinct from 'array' or jsonb_typeof(p_analise->'score') is distinct from 'number') then raise exception 'Análise inválida'; end if;
  select * into v from public.avaliacoes_whatsapp where conversa_id=p_conversa and enviado_em is not null for update;
  if not found then return false; end if;
  update public.avaliacoes_whatsapp set analise=coalesce(p_analise,analise),conclusao=coalesce(p_conclusao,'') where conversa_id=p_conversa;
  update public.resultados set dados=jsonb_build_object('origem','whatsapp','revisao_pendente',btrim(coalesce(p_conclusao,''))='', 'conclusao',coalesce(p_conclusao,'')) || case when coalesce(p_analise,v.analise) is null then '{}'::jsonb else jsonb_build_object('score',coalesce(p_analise,v.analise)->'score','views',(select jsonb_agg(jsonb_build_object('view',f->'view','findings',f->'findings')) from jsonb_array_elements(coalesce(p_analise,v.analise)->'views') f)) end
    where id=v.resultado_id;
  return true;
end;
$$;

notify pgrst,'reload schema';
