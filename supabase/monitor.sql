create or replace function public.licin_verificar_disponibilidade()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*) = 2
  from pg_catalog.pg_class as tabela
  join pg_catalog.pg_namespace as esquema on esquema.oid = tabela.relnamespace
  where esquema.nspname = 'licin_privado'
    and tabela.relname in ('registros', 'edicoes')
    and tabela.relkind in ('r', 'p')
    and tabela.relrowsecurity;
$$;

revoke all on function public.licin_verificar_disponibilidade() from public, anon, authenticated, service_role;
grant execute on function public.licin_verificar_disponibilidade() to anon;

notify pgrst, 'reload schema';
