-- WhatsApp: mensagens do teste grátis do Aluno Pro (funil aprovado em 6/dez/2026).
--
-- O pg_cron que já roda a cada 5 minutos chama a função whatsapp-agente, que manda
-- uma mensagem no dia 1, no dia 3, no dia 5 e no último dia do teste, uma vez cada.
-- Só para quem tem conversa no WhatsApp do FormaCerta (ligada à conta ou com o mesmo
-- número do cadastro) e não pediu para parar os lembretes.

create table if not exists public.whatsapp_teste_mensagens (
  assinatura_id uuid not null references public.assinaturas (id) on delete cascade,
  etapa text not null check (etapa in ('dia1', 'dia3', 'dia5', 'ultimo')),
  conversa_id uuid references public.whatsapp_conversas (id) on delete set null,
  -- enviando → enviada (texto) | modelo (modelo da Meta) | janela_fechada (não foi) | falhou
  situacao text not null default 'enviando' check (situacao in ('enviando', 'enviada', 'modelo', 'janela_fechada', 'falhou')),
  criado_em timestamptz not null default now(),
  primary key (assinatura_id, etapa)
);

create index if not exists whatsapp_teste_mensagens_conversa on public.whatsapp_teste_mensagens (conversa_id, criado_em desc);

alter table public.whatsapp_teste_mensagens enable row level security;
drop policy if exists "admin lê mensagens do teste" on public.whatsapp_teste_mensagens;
create policy "admin lê mensagens do teste" on public.whatsapp_teste_mensagens
  for select to authenticated using (public.eh_admin());
revoke all on public.whatsapp_teste_mensagens from anon;
grant select on public.whatsapp_teste_mensagens to authenticated;

-- Testes do Aluno Pro em andamento que têm uma conversa no WhatsApp para receber a mensagem.
create or replace function public.whatsapp_testes_para_mensagem() returns table (
  assinatura_id uuid,
  inicio timestamptz,
  fim timestamptz,
  preco_mensal numeric,
  preco_anual numeric,
  conversa_id uuid,
  telefone text,
  nome text,
  numero_id text,
  atendimento text,
  humano_ate timestamptz,
  ultima_entrada_em timestamptz
)
language sql stable security definer set search_path = '' as $$
  select a.id, a.criado_em, a.valido_ate, pl.preco_mensal, pl.preco_anual,
    c.id, c.telefone, c.nome, c.numero_id, c.atendimento, c.humano_ate, c.ultima_entrada_em
  from public.assinaturas a
  join public.planos pl on pl.id = a.plano_id
  join public.perfis p on p.id = a.usuario_id
  join lateral (
    select x.* from public.whatsapp_conversas x
    where x.usuario_id = a.usuario_id
       or (p.whatsapp <> '' and public.whatsapp_chave_telefone(x.telefone) = public.whatsapp_chave_telefone(p.whatsapp))
    order by (x.usuario_id = a.usuario_id) desc nulls last, x.ultima_mensagem_em desc
    limit 1
  ) c on true
  where a.plano_id = 'aluno-pro'
    and a.situacao = 'teste'
    and not a.cortesia
    and a.valido_ate > now()
    and a.criado_em > now() - interval '31 days'
    -- A última assinatura da pessoa é a que vale.
    and not exists (select 1 from public.assinaturas b where b.usuario_id = a.usuario_id and b.criado_em > a.criado_em)
    and not c.sem_lembretes
    and c.etapa <> 'perdido'
  order by a.valido_ate
  limit 50
$$;

revoke execute on function public.whatsapp_testes_para_mensagem() from public, anon, authenticated;
grant execute on function public.whatsapp_testes_para_mensagem() to service_role;
