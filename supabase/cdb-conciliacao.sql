-- Conciliação explícita: fontes permanecem intactas e deixam de compor a carteira ativa.
begin;
create table if not exists licin_privado.cdb_vinculos (
  usuario uuid not null,
  origem uuid not null,
  destino uuid not null,
  vinculado_em timestamptz not null default now(),
  primary key (usuario,origem),
  foreign key (usuario,origem) references licin_privado.registros(usuario,id),
  foreign key (usuario,destino) references licin_privado.registros(usuario,id),
  check (origem<>destino)
);
alter table licin_privado.cdb_vinculos enable row level security;
create policy cdb_vinculos_leitura_propria on licin_privado.cdb_vinculos for select to authenticated using (usuario=(select auth.uid()));
revoke all on licin_privado.cdb_vinculos from public,anon,authenticated;
grant select on licin_privado.cdb_vinculos to authenticated;
create index if not exists cdb_vinculos_destino_idx on licin_privado.cdb_vinculos(usuario,destino);

create or replace function public.licin_listar(p_depois bigint default 0)
returns table (ordem text,id uuid,dados jsonb)
language sql stable security invoker set search_path='' as $$
 select r.ordem::text,r.id,r.dados from licin_privado.registros r
 where r.usuario=(select auth.uid()) and r.ordem>p_depois
 and not exists(select 1 from licin_privado.cdb_vinculos v where v.usuario=r.usuario and v.origem=r.id)
 order by r.ordem limit 200
$$;

create or replace function licin_privado.editar_operacao(p_id uuid, p_dados jsonb, p_esperado jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  dono uuid := auth.uid();
  anterior jsonb;
  classe text := p_dados->>'classe';
begin
  if dono is null then raise insufficient_privilege; end if;
  if p_id is null or p_esperado is null or classe is null or
    classe not in ('acao','renda_fixa') or not coalesce(licin_privado.dados_validos(p_dados),false)
  then raise sqlstate 'PT400' using message = 'Informe os dados válidos de uma compra, venda ou CDB.';
  end if;

  -- A edição é restrita ao proprietário e à classe original.
  perform pg_advisory_xact_lock(hashtextextended(dono::text, 9247));
  if exists(select 1 from licin_privado.cdb_vinculos where usuario=dono and origem=p_id) then
    raise sqlstate 'PT409' using message='Este lançamento já foi vinculado ao CDB.'; end if;
  select r.dados into anterior
  from licin_privado.registros r
  where r.usuario = dono and r.id = p_id and r.dados->>'classe' = classe;
  if not found then
    raise sqlstate 'PT404' using message = 'Lançamento não encontrado.';
  end if;
  if anterior = p_dados then return; end if;
  if anterior is distinct from p_esperado then
    raise sqlstate 'PT409' using message = 'Este lançamento foi alterado. Atualize a carteira antes de editar novamente.';
  end if;

  if classe='renda_fixa' and anterior ? 'historicoCdb' then
    if not (p_dados ? 'historicoCdb')
      or not ((p_dados->'historicoCdb'->'lotes') @> (anterior->'historicoCdb'->'lotes'))
      or not ((p_dados->'historicoCdb'->'resgates') @> (anterior->'historicoCdb'->'resgates'))
      or exists(select 1 from jsonb_array_elements(anterior->'historicoCdb'->'saldos') s
        where s.value->>'data' < p_dados->>'dataValor'
          and not ((p_dados->'historicoCdb'->'saldos') @> jsonb_build_array(s.value)))
      or p_dados->>'dataValor'<anterior->>'dataValor'
    then raise sqlstate 'PT400' using message='O histórico do CDB não pode ser removido.'; end if;
  elsif classe='renda_fixa' and p_dados ? 'historicoCdb' then
    if not exists (select 1 from jsonb_array_elements(p_dados->'historicoCdb'->'lotes') x
      where x.value->>'id'=p_id::text and x.value->'data'=anterior->'data'
        and x.value->'principal'=anterior->'principal' and x.value->'vencimento'=anterior->'vencimento'
        and x.value->'percentualCdi' is not distinct from anterior->'percentualCdi')
      or p_dados->>'dataValor'<anterior->>'dataValor'
      or (p_dados->>'dataValor'>anterior->>'dataValor' and not
        ((p_dados->'historicoCdb'->'saldos') @> jsonb_build_array(jsonb_build_object('data',anterior->'dataValor','valorBruto',anterior->'valorBruto'))))
    then raise sqlstate 'PT400' using message='Confirme o histórico anterior antes de registrar novo aporte.';end if;
  end if;

  update licin_privado.registros r set dados = p_dados
  where r.usuario = dono and r.id = p_id;
  if classe = 'acao' and not licin_privado.saldos_acoes_validos(dono) then
    raise sqlstate 'PT400' using message = 'Saldo insuficiente para esta venda no histórico do ativo.';
  end if;

  insert into licin_privado.edicoes (usuario, registro, anterior, novo)
  values (dono, p_id, anterior, p_dados);
end $$;
revoke all on function licin_privado.editar_operacao(uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function licin_privado.editar_operacao(uuid,jsonb,jsonb) to authenticated;

create or replace function licin_privado.vincular_cdb(p_destino uuid,p_origem uuid,p_esperado_destino jsonb,p_esperado_origem jsonb,p_novo jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
 dono uuid:=auth.uid(); a jsonb; b jsonb; h jsonb; lote jsonb; saldo jsonb; saldos jsonb; esperado jsonb; taxa jsonb;
begin
 if dono is null then raise insufficient_privilege;end if;
 if p_destino is null or p_origem is null or p_destino=p_origem then raise sqlstate 'PT400' using message='Selecione registros distintos.';end if;
 perform pg_advisory_xact_lock(hashtextextended(dono::text,9247));
 select dados into a from licin_privado.registros where usuario=dono and id=p_destino;
 select dados into b from licin_privado.registros where usuario=dono and id=p_origem;
 if a is null or b is null or a->>'classe'<>'renda_fixa' or b->>'classe'<>'renda_fixa' then raise sqlstate 'PT404' using message='CDB não encontrado.';end if;
 if exists(select 1 from licin_privado.cdb_vinculos where usuario=dono and origem=p_origem and destino=p_destino) and a=p_novo and b=p_esperado_origem then return;end if;
 if a is distinct from p_esperado_destino or b is distinct from p_esperado_origem
 or exists(select 1 from licin_privado.cdb_vinculos where usuario=dono and (origem in(p_destino,p_origem) or destino=p_origem))
 then raise sqlstate 'PT409' using message='O CDB mudou ou já foi vinculado.';end if;
 if b?'historicoCdb' or a->>'emissor' is distinct from b->>'emissor' or a->'finalidade' is distinct from b->'finalidade'
 or b->>'data'<a->>'dataValor' or b->>'dataValor'<a->>'dataValor'
 then raise sqlstate 'PT400' using message='Escolha o aporte mais novo do mesmo CDB.';end if;
 h:=coalesce(a->'historicoCdb',jsonb_build_object(
  'lotes',jsonb_build_array(jsonb_build_object('id',p_destino::text,'data',a->'data','principal',a->'principal','vencimento',a->'vencimento')||
   case when a?'percentualCdi' then jsonb_build_object('percentualCdi',a->'percentualCdi') else '{}'::jsonb end),
  'resgates','[]'::jsonb,'saldos',jsonb_build_array(jsonb_build_object('data',a->'dataValor','valorBruto',a->'valorBruto'))));
 lote:=jsonb_build_object('id',p_origem::text,'data',b->'data','principal',b->'principal','vencimento',b->'vencimento')||
 case when b?'percentualCdi' then jsonb_build_object('percentualCdi',b->'percentualCdi') else '{}'::jsonb end;
 saldo:=jsonb_build_object('data',b->'dataValor','valorBruto',b->'valorBruto');
 select coalesce(jsonb_agg(value order by ordinality),'[]'::jsonb) into saldos from jsonb_array_elements(h->'saldos') with ordinality where value->'data'<>saldo->'data';
 h:=jsonb_build_object('lotes',(h->'lotes')||jsonb_build_array(lote),'resgates',h->'resgates','saldos',saldos||jsonb_build_array(saldo));
 esperado:=(a-'percentualCdi')||jsonb_build_object('historicoCdb',h,'principal',(a->>'principal')::numeric+(b->>'principal')::numeric,
 'valorBruto',b->'valorBruto','dataValor',b->'dataValor','vencimento',greatest(a->>'vencimento',b->>'vencimento'));
 taxa:=h->'lotes'->0->'percentualCdi';
 if taxa is not null and not exists(select 1 from jsonb_array_elements(h->'lotes') x where x.value->'percentualCdi' is distinct from taxa) then esperado:=esperado||jsonb_build_object('percentualCdi',taxa);end if;
 if p_novo is distinct from esperado or not coalesce(licin_privado.dados_validos(esperado),false) then raise sqlstate 'PT400' using message='Confira valores e histórico do CDB.';end if;
 perform licin_privado.editar_operacao(p_destino,esperado,a);
 insert into licin_privado.cdb_vinculos(usuario,origem,destino) values(dono,p_origem,p_destino);
end $$;

create or replace function licin_privado.corrigir_movimento_cdb(p_id uuid,p_movimento text,p_esperado jsonb,p_novo jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare dono uuid:=auth.uid(); a jsonb; h jsonb; n jsonb; antes jsonb; depois jsonb; dia text; item text;
begin
 if dono is null then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtextextended(dono::text,9247));
 select dados into a from licin_privado.registros where usuario=dono and id=p_id;
 if a is null or a->>'classe'<>'renda_fixa' or exists(select 1 from licin_privado.cdb_vinculos where usuario=dono and origem=p_id)
 then raise sqlstate 'PT404' using message='CDB não encontrado.';end if;
 if a=p_novo then return;end if;
 if a is distinct from p_esperado then raise sqlstate 'PT409' using message='O CDB mudou.';end if;
 if not (a?'historicoCdb') or not (p_novo?'historicoCdb') or not coalesce(licin_privado.dados_validos(p_novo),false)
 or (a-array['historicoCdb','principal','valorBruto','dataValor','data','vencimento','percentualCdi']) is distinct from (p_novo-array['historicoCdb','principal','valorBruto','dataValor','data','vencimento','percentualCdi'])
 then raise sqlstate 'PT400' using message='Movimento ou CDB inválido.';end if;
 h:=a->'historicoCdb';n:=p_novo->'historicoCdb';
 select value into antes from jsonb_array_elements((h->'lotes')||(h->'resgates')) where value->>'id'=p_movimento;
 select value into depois from jsonb_array_elements((n->'lotes')||(n->'resgates')) where value->>'id'=p_movimento;
 dia:=antes->>'data';
 if antes is null or depois is null or depois->>'data' is distinct from dia then raise sqlstate 'PT400' using message='Mantenha a data do movimento.';end if;
 for item in select unnest(array['lotes','resgates']) loop
   if (select coalesce(jsonb_agg(value order by value->>'id'),'[]'::jsonb) from jsonb_array_elements(h->item) where value->>'id'<>p_movimento)
     is distinct from (select coalesce(jsonb_agg(value order by value->>'id'),'[]'::jsonb) from jsonb_array_elements(n->item) where value->>'id'<>p_movimento)
   then raise sqlstate 'PT400' using message='Outros movimentos não podem ser alterados.';end if;
 end loop;
 if not exists(select 1 from jsonb_array_elements(n->'saldos') where value->>'data'=dia)
 or (select coalesce(jsonb_agg(value order by value->>'data'),'[]'::jsonb) from jsonb_array_elements(h->'saldos') where value->>'data'<>dia)
 is distinct from (select coalesce(jsonb_agg(value order by value->>'data'),'[]'::jsonb) from jsonb_array_elements(n->'saldos') where value->>'data'<>dia)
 then raise sqlstate 'PT400' using message='Mantenha os outros saldos confirmados.';end if;
 update licin_privado.registros set dados=p_novo where usuario=dono and id=p_id;
 insert into licin_privado.edicoes(usuario,registro,anterior,novo) values(dono,p_id,a,p_novo);
end $$;

create or replace function public.licin_vincular_cdb(p_destino uuid,p_origem uuid,p_esperado_destino jsonb,p_esperado_origem jsonb,p_novo jsonb)
returns void language sql security invoker set search_path='' as $$select licin_privado.vincular_cdb(p_destino,p_origem,p_esperado_destino,p_esperado_origem,p_novo)$$;
create or replace function public.licin_corrigir_movimento_cdb(p_id uuid,p_movimento text,p_esperado jsonb,p_novo jsonb)
returns void language sql security invoker set search_path='' as $$select licin_privado.corrigir_movimento_cdb(p_id,p_movimento,p_esperado,p_novo)$$;
revoke all on function licin_privado.vincular_cdb(uuid,uuid,jsonb,jsonb,jsonb),licin_privado.corrigir_movimento_cdb(uuid,text,jsonb,jsonb),
 public.licin_vincular_cdb(uuid,uuid,jsonb,jsonb,jsonb),public.licin_corrigir_movimento_cdb(uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function licin_privado.vincular_cdb(uuid,uuid,jsonb,jsonb,jsonb),licin_privado.corrigir_movimento_cdb(uuid,text,jsonb,jsonb),
 public.licin_vincular_cdb(uuid,uuid,jsonb,jsonb,jsonb),public.licin_corrigir_movimento_cdb(uuid,text,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
