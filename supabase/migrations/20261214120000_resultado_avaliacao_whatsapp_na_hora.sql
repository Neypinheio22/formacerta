-- Resultado da avaliação na hora: a página do convite guarda a leitura automática
-- logo depois do envio e o robô devolve a nota no WhatsApp, sem esperar a revisão da equipe.
-- A revisão do profissional continua igual (conclusão e PDF pelo painel).
alter table public.avaliacoes_whatsapp add column resultado_enviado_em timestamptz;

create function public.avaliacao_whatsapp_resultado(p_convite text, p_analise jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v public.avaliacoes_whatsapp%rowtype;
  v_ponto jsonb;
begin
  if p_convite is null or p_convite !~ '^[a-f0-9]{64}$' then return false; end if;
  if p_analise is null or jsonb_typeof(p_analise) <> 'object' or octet_length(p_analise::text) > 100000
     or jsonb_typeof(p_analise->'views') is distinct from 'array'
     or jsonb_typeof(p_analise->'completa') is distinct from 'boolean'
     or coalesce(jsonb_typeof(p_analise->'score'), '') not in ('number', 'null')
     or ((p_analise->>'completa')::boolean and jsonb_typeof(p_analise->'score') is distinct from 'number')
     or (jsonb_typeof(p_analise->'score') = 'number' and (p_analise->>'score')::numeric not between 0 and 100)
     or coalesce(jsonb_typeof(p_analise->'pontos'), 'array') <> 'array'
     or jsonb_array_length(coalesce(p_analise->'pontos', '[]'::jsonb)) > 3 then
    return false;
  end if;
  for v_ponto in select value from jsonb_array_elements(coalesce(p_analise->'pontos', '[]'::jsonb)) loop
    if jsonb_typeof(v_ponto) <> 'string' or char_length(v_ponto #>> '{}') not between 1 and 80 then return false; end if;
  end loop;

  select a.* into v from public.avaliacoes_whatsapp a
    where a.convite_hash = sha256(convert_to(p_convite, 'UTF8'))
    for update;
  -- Só logo depois do envio, e só uma vez: a análise da equipe nunca é sobrescrita.
  if not found or v.enviado_em is null or v.enviado_em < now() - interval '2 hours' then return false; end if;
  if v.analise is not null then return true; end if;

  update public.avaliacoes_whatsapp set analise = p_analise where conversa_id = v.conversa_id;
  update public.resultados set dados = jsonb_build_object('origem', 'whatsapp', 'revisao_pendente', true, 'conclusao', '',
      'completa', p_analise->'completa', 'score', p_analise->'score',
      'views', (select jsonb_agg(jsonb_build_object('view', f->'view', 'findings', f->'findings')) from jsonb_array_elements(p_analise->'views') f))
    where id = v.resultado_id;
  return true;
end;
$$;

revoke all on function public.avaliacao_whatsapp_resultado(text, jsonb) from public, anon, authenticated;
grant execute on function public.avaliacao_whatsapp_resultado(text, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
