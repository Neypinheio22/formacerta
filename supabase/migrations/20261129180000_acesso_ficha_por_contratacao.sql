-- O pagamento confirmado concede acesso à ficha da conta, sem trocar seu dono.
create function public.contratado_pelo_aluno(aluno uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.eh_profissional() and exists (
    select 1 from public.pagamentos pg
    where pg.pagador_id = aluno and pg.recebedor_id = (select auth.uid())
      and pg.tipo = 'avaliacao' and pg.situacao = 'pago'
  )
$$;

create function public.alunos_que_me_contrataram()
returns table (id uuid, nome text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(btrim(p.nome), ''), p.email)
  from public.perfis p
  join (
    select distinct pg.pagador_id from public.pagamentos pg
    where pg.recebedor_id = (select auth.uid()) and pg.tipo = 'avaliacao' and pg.situacao = 'pago'
  ) compras on compras.pagador_id = p.id
  where p.papel = 'aluno' and public.eh_profissional()
  order by 2, 1
$$;

create function public.abrir_ficha_da_conta(aluno uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.perfis;
  f public.fichas;
begin
  if not (public.eh_admin() or public.contratado_pelo_aluno(aluno)) then
    raise exception 'Você não tem acesso à ficha deste aluno';
  end if;

  select * into p from public.perfis where id = aluno and papel = 'aluno';
  if not found then raise exception 'Aluno não encontrado'; end if;

  select * into f from public.fichas where aluno_id = aluno;
  if f.id is null then
    insert into public.fichas (aluno_id, nome)
    values (aluno, coalesce(nullif(btrim(p.nome), ''), p.email))
    on conflict (aluno_id) where aluno_id is not null do nothing
    returning * into f;
    if f.id is null then
      select * into strict f from public.fichas where aluno_id = aluno;
    end if;
  end if;

  update public.resultados set ficha_id = f.id where aluno_id = aluno and ficha_id is null;
  return to_jsonb(f);
end
$$;

revoke execute on function public.contratado_pelo_aluno(uuid),
  public.alunos_que_me_contrataram(), public.abrir_ficha_da_conta(uuid) from public, anon;
grant execute on function public.contratado_pelo_aluno(uuid),
  public.alunos_que_me_contrataram(), public.abrir_ficha_da_conta(uuid) to authenticated;

create or replace function public.cuido_da_ficha(ficha uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.eh_admin() or exists (
    select 1 from public.fichas f where f.id = ficha and (
      (f.aluno_id is null and f.profissional_id = (select auth.uid()) and public.eh_profissional_ou_admin())
      or public.contratado_pelo_aluno(f.aluno_id)
    )
  )
$$;

create or replace function public.posso_na_ficha(ficha uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.cuido_da_ficha(ficha) or exists (
    select 1 from public.fichas f where f.id = ficha and f.aluno_id = (select auth.uid())
  )
$$;

alter policy "ver fichas" on public.fichas using (public.posso_na_ficha(id));
alter policy "editar fichas" on public.fichas
using (public.cuido_da_ficha(id))
with check (public.cuido_da_ficha(id));
alter policy "criar fichas" on public.fichas with check (
  profissional_id = (select auth.uid()) and public.eh_profissional_ou_admin()
  and (aluno_id is null or public.eh_admin())
);
alter policy "apagar fichas" on public.fichas using (
  public.eh_admin() or (aluno_id is null and public.cuido_da_ficha(id))
);

-- Alterações diretas da ficha nunca podem trocar a conta nem o dono.
create function public.proteger_vinculo_da_ficha() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and (
    new.id is distinct from old.id or new.aluno_id is distinct from old.aluno_id
    or new.profissional_id is distinct from old.profissional_id
  ) then
    raise exception 'O vínculo da ficha não pode ser alterado por aqui';
  end if;
  return new;
end
$$;

create trigger proteger_vinculo_da_ficha before update on public.fichas
for each row execute function public.proteger_vinculo_da_ficha();

alter policy "enviar resultados" on public.resultados with check (
  enviado_por = (select auth.uid()) and public.eh_liberado()
  and (aluno_id is null or aluno_id = (select auth.uid()) or public.meu_aluno(aluno_id)
    or public.eh_admin() or public.contratado_pelo_aluno(aluno_id))
  and (ficha_id is null or public.posso_na_ficha(ficha_id))
);
