-- Perfil do Personal: questionário de 16 perguntas que o personal responde
-- (pedido do Romildo, dez/2026). Cada linha é uma "rodada" de respostas:
-- a rodada em andamento tem concluido_em vazio; ao editar depois de concluir,
-- abre uma rodada nova e a anterior fica guardada como histórico.

create table if not exists public.perfil_personal (
  id uuid primary key default gen_random_uuid(),
  profissional_id uuid not null references public.perfis (id) on delete cascade,
  -- { "1": "A", "2": "C", ... }  número da pergunta → letra escolhida
  respostas jsonb not null default '{}'::jsonb,
  concluido_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists perfil_personal_prof on public.perfil_personal (profissional_id, criado_em desc);
-- No máximo uma rodada em andamento por personal.
create unique index if not exists perfil_personal_uma_aberta on public.perfil_personal (profissional_id) where concluido_em is null;

alter table public.perfil_personal enable row level security;

drop policy if exists "perfil_personal ver" on public.perfil_personal;
create policy "perfil_personal ver" on public.perfil_personal for select to authenticated
using (profissional_id = (select auth.uid()) or public.eh_admin());

drop policy if exists "perfil_personal criar" on public.perfil_personal;
create policy "perfil_personal criar" on public.perfil_personal for insert to authenticated
with check (
  profissional_id = (select auth.uid())
  and exists (select 1 from public.perfis p where p.id = (select auth.uid()) and p.papel in ('profissional', 'admin'))
);

drop policy if exists "perfil_personal editar" on public.perfil_personal;
create policy "perfil_personal editar" on public.perfil_personal for update to authenticated
using (profissional_id = (select auth.uid()))
with check (profissional_id = (select auth.uid()));
-- Sem regra de apagar: o histórico fica guardado.
