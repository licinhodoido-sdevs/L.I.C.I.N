-- Execute em um projeto Supabase vazio, uma vez, pelo SQL Editor.
begin;

create schema licin_privado;
revoke all on schema licin_privado from public, anon;
grant usage on schema licin_privado to authenticated;

create function licin_privado.numero(v jsonb, minimo numeric, maximo numeric, casas int)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(v) = 'number' then
    (v::numeric between minimo and maximo and v::numeric = round(v::numeric, casas))
    else false end
$$;

create function licin_privado.data_iso(v jsonb)
returns boolean language plpgsql stable set search_path = '' as $$
declare
  dia text := v #>> '{}';
begin
  if jsonb_typeof(v) is distinct from 'string' or dia !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return false;
  end if;
  perform dia::date;
  return true;
exception when datetime_field_overflow or invalid_datetime_format then return false;
end $$;

create function licin_privado.dados_validos(d jsonb)
returns boolean language plpgsql stable set search_path = '' as $$
declare
  ticker_valido boolean := jsonb_typeof(d->'ticker') = 'string' and (d->>'ticker') ~ '^[A-Z]{4}[0-9]{1,2}$';
begin
  if jsonb_typeof(d) is distinct from 'object' then return false; end if;
  case d->>'classe'
    when 'acao' then return coalesce(
      d - array['classe','ticker','tipo','data','quantidade','preco','taxas'] = '{}'::jsonb and
      ticker_valido and d->>'tipo' in ('compra','venda') and licin_privado.data_iso(d->'data') and
      licin_privado.numero(d->'quantidade', 1, 10000000, 0) and
      licin_privado.numero(d->'preco', 0.01, 1000000, 2) and licin_privado.numero(d->'taxas', 0, 1000000, 2), false);
    when 'renda_fixa' then return coalesce(
      d - array['classe','produto','emissor','data','principal','valorBruto','dataValor','vencimento'] = '{}'::jsonb and
      d->>'produto' = 'CDB' and jsonb_typeof(d->'emissor') = 'string' and
      length(btrim(d->>'emissor')) between 1 and 160 and
      licin_privado.numero(d->'principal', 0.01, 100000000000, 2) and
      licin_privado.numero(d->'valorBruto', 0, 100000000000, 2) and
      licin_privado.data_iso(d->'data') and licin_privado.data_iso(d->'dataValor') and
      d->>'dataValor' >= d->>'data' and
      (d->>'vencimento' is null or (licin_privado.data_iso(d->'vencimento') and d->>'vencimento' >= d->>'dataValor')), false);
    when 'provento' then return coalesce(
      d - array['classe','ticker','tipo','dataCom','pagamento','valorPorAcao'] = '{}'::jsonb and
      ticker_valido and d->>'tipo' in ('Dividendo','JCP') and
      licin_privado.data_iso(d->'dataCom') and licin_privado.data_iso(d->'pagamento') and
      d->>'pagamento' >= d->>'dataCom' and licin_privado.numero(d->'valorPorAcao', 0.00000001, 1000000, 8), false);
    else return false;
  end case;
end $$;

create table licin_privado.registros (
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  ordem bigint generated always as identity,
  dados jsonb not null check (licin_privado.dados_validos(dados)),
  primary key (usuario, id),
  unique (usuario, ordem)
);
alter table licin_privado.registros enable row level security;
create policy leitura_propria on licin_privado.registros for select to authenticated
  using (usuario = (select auth.uid()));
create policy insercao_propria on licin_privado.registros for insert to authenticated
  with check (usuario = (select auth.uid()));
revoke all on licin_privado.registros from public, anon, authenticated;
grant select, insert (id,dados) on licin_privado.registros to authenticated;

create function public.licin_registrar(p_id uuid, p_dados jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  dono uuid := auth.uid();
  existente jsonb;
begin
  if dono is null then raise insufficient_privilege; end if;
  -- Serializa a validação e a inserção por proprietário, inclusive em abas diferentes.
  perform pg_advisory_xact_lock(hashtextextended(dono::text, 9247));
  select dados into existente from licin_privado.registros where usuario = dono and id = p_id;
  if found then
    if existente <> p_dados then raise exception 'Identificador já utilizado em outro lançamento.'; end if;
    return;
  end if;
  insert into licin_privado.registros (id,dados) values (p_id,p_dados);
  if p_dados->>'classe' = 'acao' and exists (
    select 1 from (
      select sum((dados->>'quantidade')::bigint * case dados->>'tipo' when 'compra' then 1 else -1 end)
        over (order by dados->>'data', ordem rows unbounded preceding) as quantidade
      from licin_privado.registros where usuario = dono and dados->>'classe' = 'acao'
        and dados->>'ticker' = p_dados->>'ticker'
    ) as saldos where quantidade < 0
  ) then raise exception 'Saldo insuficiente para esta venda no histórico do ativo.'; end if;
end $$;

create function public.licin_listar(p_depois bigint default 0)
returns table (ordem text, id uuid, dados jsonb)
language sql stable security invoker set search_path = '' as $$
  select r.ordem::text, r.id, r.dados from licin_privado.registros r
  where r.usuario = (select auth.uid()) and r.ordem > p_depois order by r.ordem limit 200
$$;

revoke all on all functions in schema licin_privado from public, anon;
grant execute on all functions in schema licin_privado to authenticated;
revoke all on function public.licin_registrar(uuid,jsonb), public.licin_listar(bigint) from public, anon;
grant execute on function public.licin_registrar(uuid,jsonb), public.licin_listar(bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
