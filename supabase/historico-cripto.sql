-- Histórico privado por usuário. Não inclui nenhum lançamento real.
create table licin_privado.operacoes_cripto (
  usuario uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  ordem bigint generated always as identity,
  moeda text not null check (moeda ~ '^[A-Z0-9][A-Z0-9.-]{0,14}$' and moeda ~ '[A-Z]'),
  tipo text not null check (tipo in ('compra','venda')),
  data date not null check (data between date '1900-01-01' and date '9999-12-31'),
  quantidade numeric not null check (quantidade > 0 and quantidade < 1000000000000 and quantidade = round(quantidade,8)),
  preco numeric not null check (preco > 0 and preco < 1000000000000 and preco = round(preco,8)),
  total numeric not null check (total > 0 and total < 1000000000000 and total = round(total,8)),
  taxas numeric check (taxas >= 0 and taxas < 1000000000000 and taxas = round(taxas,8)),
  primary key (usuario,id)
);
create index on licin_privado.operacoes_cripto (usuario,moeda,data,ordem);
alter table licin_privado.operacoes_cripto enable row level security;
create policy leitura_propria on licin_privado.operacoes_cripto for select to authenticated using (usuario=(select auth.uid()));
create policy registro_proprio on licin_privado.operacoes_cripto for insert to authenticated with check (usuario=(select auth.uid()));
revoke all on licin_privado.operacoes_cripto from public,anon,authenticated,service_role;
grant select,insert(id,moeda,tipo,data,quantidade,preco,total,taxas) on licin_privado.operacoes_cripto to authenticated;

create function public.licin_listar_cripto()
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'moeda',c.moeda,'tipo',c.tipo,'data',c.data,
    'quantidade',c.quantidade::text,'preco',c.preco::text,'total',c.total::text,'taxas',c.taxas::text)
    order by c.data,c.ordem),'[]'::jsonb)
  from licin_privado.operacoes_cripto c
  where c.usuario=(select auth.uid())
$$;

create function public.licin_registrar_cripto(p_id uuid,p_dados jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare
  dono uuid:=auth.uid();
  existente licin_privado.operacoes_cripto%rowtype;
  m text:=p_dados->>'moeda';
  t text:=p_dados->>'tipo';
  d date:=(p_dados->>'data')::date;
  q numeric:=(p_dados->>'quantidade')::numeric;
  p numeric:=(p_dados->>'preco')::numeric;
  v numeric:=(p_dados->>'total')::numeric;
  f numeric:=(p_dados->>'taxas')::numeric;
begin
  if dono is null then raise insufficient_privilege; end if;
  if jsonb_typeof(p_dados) is distinct from 'object'
    or p_dados-array['moeda','tipo','data','quantidade','preco','total','taxas']<>'{}'::jsonb
    or coalesce(p_dados->>'data','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  then raise exception 'Dados da operação inválidos.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(dono::text,9276));
  select * into existente from licin_privado.operacoes_cripto where usuario=dono and id=p_id;
  if found then
    if (existente.moeda,existente.tipo,existente.data,existente.quantidade,existente.preco,existente.total,existente.taxas)
       is distinct from (m,t,d,q,p,v,f)
    then raise exception 'Identificador já utilizado em outro lançamento.'; end if;
    return;
  end if;
  insert into licin_privado.operacoes_cripto(id,moeda,tipo,data,quantidade,preco,total,taxas)
    values (p_id,m,t,d,q,p,v,f);
  if exists(select 1 from (
    select sum(case c.tipo when 'compra' then c.quantidade else -c.quantidade end)
      over(order by c.data,c.ordem rows unbounded preceding) saldo
    from licin_privado.operacoes_cripto c where c.usuario=dono and c.moeda=m
  ) s where s.saldo<0) then raise exception 'Saldo insuficiente para esta venda no histórico da cripto.'; end if;
end
$$;

revoke all on function public.licin_listar_cripto(),public.licin_registrar_cripto(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.licin_listar_cripto(),public.licin_registrar_cripto(uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
