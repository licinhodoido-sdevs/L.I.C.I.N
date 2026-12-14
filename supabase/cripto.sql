begin;
create table licin_privado.cripto (
  usuario uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  btc numeric check (btc >= 0 and btc < 1000000000 and btc = round(btc,8)),
  eth numeric check (eth >= 0 and eth < 1000000000 and eth = round(eth,8))
);
alter table licin_privado.cripto enable row level security;
create policy leitura_propria on licin_privado.cripto for select to authenticated using (usuario = (select auth.uid()));
create policy insercao_propria on licin_privado.cripto for insert to authenticated with check (usuario = (select auth.uid()));
create policy edicao_propria on licin_privado.cripto for update to authenticated using (usuario = (select auth.uid())) with check (usuario = (select auth.uid()));
revoke all on licin_privado.cripto from public,anon,authenticated,service_role;
grant select, insert(btc,eth), update(btc,eth) on licin_privado.cripto to authenticated;
create function public.licin_ler_cripto()
returns table (btc text, eth text) language sql stable security invoker set search_path='' as $$
  select c.btc::text,c.eth::text from licin_privado.cripto c where c.usuario=(select auth.uid())
$$;
create function public.licin_salvar_cripto(p_btc numeric,p_eth numeric)
returns void language sql security invoker set search_path='' as $$
 insert into licin_privado.cripto(btc,eth) values (p_btc,p_eth)
 on conflict (usuario) do update set btc=excluded.btc,eth=excluded.eth
$$;
revoke all on function public.licin_ler_cripto(),public.licin_salvar_cripto(numeric,numeric) from public,anon,authenticated,service_role;
grant execute on function public.licin_ler_cripto(),public.licin_salvar_cripto(numeric,numeric) to authenticated;
notify pgrst, 'reload schema';
commit;
