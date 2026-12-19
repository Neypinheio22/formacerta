-- Somente a Edge Function administrativa acessa estes arquivos.
-- Não adicionar políticas públicas ou de acesso direto do cliente.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('whatsapp-anexos-recebidos', 'whatsapp-anexos-recebidos', false, 16777216, array['video/mp4','application/pdf'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
