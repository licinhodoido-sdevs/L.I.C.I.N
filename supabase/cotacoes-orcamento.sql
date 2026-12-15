-- Public quote requests only. No user identifiers or holdings are stored here.
begin;
create table if not exists public.cotacoes_tentativas (
  rodada timestamp primary key,
  codigos text[] not null,
  modificado_em timestamptz not null default now()
);
create table if not exists public.cotacoes_limite (
  unico boolean primary key default true check (unico),
  reservado_ate timestamptz not null
);
alter table public.cotacoes_tentativas enable row level security;
alter table public.cotacoes_limite enable row level security;
revoke all on public.cotacoes_tentativas, public.cotacoes_limite from public, anon, authenticated;
grant select, insert, update, delete on public.cotacoes_tentativas, public.cotacoes_limite to service_role;

create or replace function public.licin_reservar_cotacoes(codigos_pedidos text[])
returns text[]
language plpgsql security invoker set search_path = '' as $$
declare
  agora timestamptz := clock_timestamp();
  brasil timestamp := agora at time zone 'America/Sao_Paulo';
  hora time := brasil::time;
  rodada_atual timestamp;
  usados text[];
  escolhidos text[];
  saldo integer;
begin
  if extract(isodow from brasil) > 5 or hora < time '11:00' then
    return array[]::text[];
  end if;
  rodada_atual := brasil::date +
    case when hora >= time '19:00' then time '19:00'
         when hora >= time '15:00' then time '15:00'
         when hora >= time '13:00' then time '13:00'
         else time '11:00' end;
  -- The grant covers one batch across overlapping tabs and edge instances.
  if not pg_try_advisory_xact_lock(35719, 38) then return array[]::text[]; end if;
  if exists(select 1 from public.cotacoes_limite where reservado_ate > agora) then
    return array[]::text[];
  end if;
  select coalesce(900 - sum(cardinality(t.codigos)), 900)::integer into saldo
    from public.cotacoes_tentativas t where t.rodada >= brasil - interval '31 days';
  select t.codigos into usados from public.cotacoes_tentativas t where t.rodada = rodada_atual;
  usados := coalesce(usados, array[]::text[]);
  select coalesce(array_agg(t.codigo order by t.codigo), array[]::text[]) into escolhidos
    from (select distinct codigo from unnest(codigos_pedidos) as pedido(codigo)
      where codigo ~ '^[A-Z][A-Z0-9]{3}[0-9]{1,2}$' and not (codigo = any(usados))
      order by codigo limit greatest(0, least(saldo, 7))) t;
  if cardinality(escolhidos) > 0 then
    insert into public.cotacoes_limite values (true, agora + interval '40 seconds')
      on conflict (unico) do update set reservado_ate = excluded.reservado_ate;
    insert into public.cotacoes_tentativas values (rodada_atual, usados || escolhidos, agora)
      on conflict (rodada) do update set codigos = excluded.codigos, modificado_em = excluded.modificado_em;
  end if;
  return escolhidos;
end;
$$;
revoke all on function public.licin_reservar_cotacoes(text[]) from public, anon, authenticated;
grant execute on function public.licin_reservar_cotacoes(text[]) to service_role;
commit;
