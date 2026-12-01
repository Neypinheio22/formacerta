-- Lista administrativa do fluxo público, sem fotos ou tokens de convite.
create function public.avaliacoes_whatsapp_painel()
returns table (
  conversa_id uuid,
  nome text,
  telefone text,
  objetivo text,
  enviado_em timestamptz,
  expira_em timestamptz,
  situacao text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.eh_admin(), false) then
    raise exception 'Acesso restrito' using errcode = '42501';
  end if;

  return query
  select a.conversa_id,
         coalesce(nullif(a.nome, ''), nullif(c.nome, ''), 'Sem nome'),
         c.telefone,
         a.objetivo,
         a.enviado_em,
         a.expira_em,
         case
           when a.enviado_em is not null then 'recebida'
           when a.expira_em < now() then 'expirado'
           else 'convite'
         end
    from public.avaliacoes_whatsapp a
    join public.whatsapp_conversas c on c.id = a.conversa_id
   order by (a.enviado_em is not null) desc, a.enviado_em desc nulls last, a.expira_em desc, a.conversa_id;
end;
$$;

revoke execute on function public.avaliacoes_whatsapp_painel() from public, anon, authenticated;
grant execute on function public.avaliacoes_whatsapp_painel() to authenticated;

notify pgrst, 'reload schema';
