-- Execute após supabase/carteira.sql no projeto Supabase do Licin.
begin;

create table licin_privado.balanceamento (
  usuario uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  acoes integer not null check (acoes between 0 and 10000),
  renda_fixa integer not null check (renda_fixa between 0 and 10000),
  btc integer not null check (btc between 0 and 10000),
  caixa integer not null check (caixa between 0 and 10000),
  saldo_acoes bigint check (saldo_acoes between 0 and 99999999999999),
  saldo_btc bigint check (saldo_btc between 0 and 99999999999999),
  saldo_caixa bigint check (saldo_caixa between 0 and 99999999999999),
  constraint metas_somam_cem_por_cento check (acoes::bigint + renda_fixa + btc + caixa = 10000)
);

alter table licin_privado.balanceamento enable row level security;
create policy leitura_propria on licin_privado.balanceamento for select to authenticated
  using (usuario = (select auth.uid()));
create policy insercao_propria on licin_privado.balanceamento for insert to authenticated
  with check (usuario = (select auth.uid()));
create policy edicao_propria on licin_privado.balanceamento for update to authenticated
  using (usuario = (select auth.uid()))
  with check (usuario = (select auth.uid()));

revoke all on licin_privado.balanceamento from public, anon, authenticated, service_role;
grant select,
  insert (acoes, renda_fixa, btc, caixa, saldo_acoes, saldo_btc, saldo_caixa),
  update (acoes, renda_fixa, btc, caixa, saldo_acoes, saldo_btc, saldo_caixa)
  on licin_privado.balanceamento to authenticated;

create function public.licin_ler_balanceamento()
returns table (acoes integer, renda_fixa integer, btc integer, caixa integer, saldo_acoes bigint, saldo_btc bigint, saldo_caixa bigint)
language sql stable security invoker set search_path = '' as $$
  select b.acoes, b.renda_fixa, b.btc, b.caixa, b.saldo_acoes, b.saldo_btc, b.saldo_caixa
  from licin_privado.balanceamento b
  where b.usuario = (select auth.uid())
$$;

create function public.licin_salvar_balanceamento(
  p_acoes integer,
  p_renda_fixa integer,
  p_btc integer,
  p_caixa integer,
  p_saldo_acoes bigint,
  p_saldo_btc bigint,
  p_saldo_caixa bigint
)
returns void language sql security invoker set search_path = '' as $$
  insert into licin_privado.balanceamento (acoes, renda_fixa, btc, caixa, saldo_acoes, saldo_btc, saldo_caixa)
  values (p_acoes, p_renda_fixa, p_btc, p_caixa, p_saldo_acoes, p_saldo_btc, p_saldo_caixa)
  on conflict (usuario) do update set
    acoes = excluded.acoes,
    renda_fixa = excluded.renda_fixa,
    btc = excluded.btc,
    caixa = excluded.caixa,
    saldo_acoes = excluded.saldo_acoes,
    saldo_btc = excluded.saldo_btc,
    saldo_caixa = excluded.saldo_caixa
$$;

revoke all on function public.licin_ler_balanceamento(),
  public.licin_salvar_balanceamento(integer, integer, integer, integer, bigint, bigint, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.licin_ler_balanceamento(),
  public.licin_salvar_balanceamento(integer, integer, integer, integer, bigint, bigint, bigint)
  to authenticated;

notify pgrst, 'reload schema';
commit;
