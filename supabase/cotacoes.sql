-- Cache compartilhado de preços públicos. A carteira do usuário não é armazenada aqui.
begin;
create table if not exists public.cotacoes_cache (
  ticker text primary key check (ticker ~ '^[A-Z][A-Z0-9]{3}[0-9]{1,2}$'),
  preco numeric not null check (preco > 0 and preco <> 'NaN'::numeric),
  data_mercado timestamptz not null,
  fonte text not null check (fonte = 'brapi'),
  consultado_em timestamptz not null default now()
);
alter table public.cotacoes_cache add column if not exists fechamento_anterior numeric
  check (fechamento_anterior > 0 and fechamento_anterior <> 'NaN'::numeric);
alter table public.cotacoes_cache enable row level security;
revoke all on public.cotacoes_cache from public, anon, authenticated;
grant select, insert, update on public.cotacoes_cache to service_role;

-- Mantém o preço mais recente quando consultas concorrentes terminam fora de ordem.
create or replace function public.licin_guardar_cotacoes(registros jsonb)
returns void language sql security invoker set search_path = '' as $$
  insert into public.cotacoes_cache (ticker, preco, data_mercado, fonte, fechamento_anterior)
  select ticker, preco, data_mercado, 'brapi', fechamento_anterior
  from jsonb_to_recordset(registros) as r(ticker text, preco numeric, data_mercado timestamptz, fechamento_anterior numeric)
  on conflict (ticker) do update set
    preco = excluded.preco, data_mercado = excluded.data_mercado,
    fechamento_anterior = excluded.fechamento_anterior, consultado_em = now()
  where excluded.data_mercado >= public.cotacoes_cache.data_mercado;
$$;
revoke all on function public.licin_guardar_cotacoes(jsonb) from public, anon, authenticated;
grant execute on function public.licin_guardar_cotacoes(jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
