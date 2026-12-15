-- Lembrete do convite da avaliação grátis (14/dez/2026): marca quando o robô lembrou a pessoa
-- que recebeu o botão e ainda não mandou as fotos. Um lembrete por convite.
alter table public.avaliacoes_whatsapp
  add column if not exists lembrete_convite_em timestamptz;
