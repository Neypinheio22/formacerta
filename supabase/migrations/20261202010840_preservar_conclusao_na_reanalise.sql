-- Preserva os achados válidos sem atribuir nota a uma avaliação incompleta.
create or replace function public.avaliacao_whatsapp_revisar(p_conversa uuid,p_analise jsonb,p_conclusao text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v public.avaliacoes_whatsapp%rowtype;
begin
  if not coalesce(public.eh_admin(),false) then raise exception 'Acesso restrito' using errcode = '42501'; end if;
  if char_length(p_conclusao)>2000 or octet_length(p_analise::text)>100000 then raise exception 'Revisão inválida'; end if;
  if p_analise is not null and (jsonb_typeof(p_analise->'views') is distinct from 'array' or coalesce(jsonb_typeof(p_analise->'score'),'') not in ('number','null')) then raise exception 'Análise inválida'; end if;
  select * into v from public.avaliacoes_whatsapp where conversa_id=p_conversa and enviado_em is not null for update;
  if not found then return false; end if;
  -- NULL identifica reanálise automática: mantém a conclusão mais recente sob o bloqueio da linha.
  v.conclusao := coalesce(p_conclusao,v.conclusao);

  update public.avaliacoes_whatsapp set analise=coalesce(p_analise,analise),conclusao=v.conclusao where conversa_id=p_conversa;
  update public.resultados set dados=jsonb_build_object('origem','whatsapp','revisao_pendente',(btrim(v.conclusao)='' or coalesce(coalesce(p_analise,v.analise)->>'completa','false') <> 'true'), 'conclusao',v.conclusao) || case when coalesce(p_analise,v.analise) is null then '{}'::jsonb else jsonb_build_object('completa',coalesce(p_analise,v.analise)->'completa','score',coalesce(p_analise,v.analise)->'score','views',(select jsonb_agg(jsonb_build_object('view',f->'view','findings',f->'findings')) from jsonb_array_elements(coalesce(p_analise,v.analise)->'views') f)) end
    where id=v.resultado_id;
  return true;
end;
$$;

notify pgrst,'reload schema';
