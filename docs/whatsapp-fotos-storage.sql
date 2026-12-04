-- Arquivos recebidos de alunos: nunca usar o bucket público de divulgação.
-- Somente service_role grava/lê; a função whatsapp-foto verifica o administrador
-- e emite URL de 120 segundos. Sem policies de acesso para usuários finais.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('whatsapp-fotos','whatsapp-fotos',false,5242880,array['image/jpeg','image/png'])
on conflict (id) do update set public=false,
  file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;
