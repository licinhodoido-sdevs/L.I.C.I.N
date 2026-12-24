-- Valida o histórico explícito de um CDB sem inferir movimentos antigos.
begin;
create or replace function licin_privado.historico_cdb_valido(d jsonb)
returns boolean language plpgsql stable set search_path = '' as $$
declare
 h jsonb := d->'historicoCdb';
 l jsonb; r jsonb; a jsonb; s jsonb;
 ids jsonb := '{}'::jsonb; restantes jsonb := '{}'::jsonb; datas_lotes jsonb := '{}'::jsonb;
 datas_saldos jsonb := '{}'::jsonb; alocados jsonb;
 identificador text; lote_id text;
 principal numeric := 0; ret numeric; liquido numeric;
 inicio text; vencimento text; ultima_mov text; ultima_data text; ultimo_saldo numeric;
begin
 if jsonb_typeof(h) is distinct from 'object' or h - array['lotes','saldos','resgates'] <> '{}'::jsonb
   or jsonb_typeof(h->'lotes') is distinct from 'array' or jsonb_typeof(h->'saldos') is distinct from 'array'
   or jsonb_typeof(h->'resgates') is distinct from 'array' then return false; end if;
 if jsonb_array_length(h->'lotes') not between 1 and 2000 or jsonb_array_length(h->'saldos') not between 1 and 2000
   or jsonb_array_length(h->'resgates')>2000 then return false; end if;
 for l in select value from jsonb_array_elements(h->'lotes') loop
   identificador:=l->>'id';
   if not coalesce(jsonb_typeof(l)='object' and l - array['id','data','principal','vencimento','percentualCdi']='{}'::jsonb
      and jsonb_typeof(l->'id')='string' and length(btrim(identificador)) between 1 and 128
      and licin_privado.data_iso(l->'data') and licin_privado.data_iso(l->'vencimento') and l->>'vencimento'>l->>'data'
      and licin_privado.numero(l->'principal',0.01,100000000000,2)
      and (not (l ? 'percentualCdi') or licin_privado.numero(l->'percentualCdi',0.01,1000,2)),false)
      or ids ? identificador then return false; end if;
   if d ? 'percentualCdi' and l->'percentualCdi' is distinct from d->'percentualCdi' then return false; end if;
   ids:=ids||jsonb_build_object(identificador,true);
   restantes:=restantes||jsonb_build_object(identificador,l->'principal');
   datas_lotes:=datas_lotes||jsonb_build_object(identificador,l->>'data');
   principal:=principal+(l->>'principal')::numeric;
   inicio:=least(inicio,l->>'data'); vencimento:=greatest(vencimento,l->>'vencimento');
   ultima_mov:=greatest(ultima_mov,l->>'data');
 end loop;
 for r in select value from jsonb_array_elements(h->'resgates') with ordinality order by value->>'data',ordinality loop
   identificador:=r->>'id';
   if not coalesce(jsonb_typeof(r)='object' and r - array['id','data','valorBruto','valorLiquido','alocacoes']='{}'::jsonb
      and jsonb_typeof(r->'id')='string' and length(btrim(identificador)) between 1 and 128
      and licin_privado.data_iso(r->'data') and licin_privado.numero(r->'valorBruto',0.01,100000000000,2)
      and licin_privado.numero(r->'valorLiquido',0,100000000000,2)
      and jsonb_typeof(r->'alocacoes')='array',false) or ids ? identificador then return false; end if;
   if (r->>'valorLiquido')::numeric>(r->>'valorBruto')::numeric
      or jsonb_array_length(r->'alocacoes') not between 1 and 2000 then return false; end if;
   ids:=ids||jsonb_build_object(identificador,true);alocados:='{}'::jsonb;
   for a in select value from jsonb_array_elements(r->'alocacoes') loop
     lote_id:=a->>'loteId';
     if not coalesce(jsonb_typeof(a)='object' and a - array['loteId','principal']='{}'::jsonb
       and jsonb_typeof(a->'loteId')='string' and licin_privado.numero(a->'principal',0.01,100000000000,2),false)
       or not (restantes ? lote_id) or alocados ? lote_id or r->>'data'<datas_lotes->>lote_id then return false; end if;
     ret:=(a->>'principal')::numeric;
     if ret>(restantes->>lote_id)::numeric then return false; end if;
     restantes:=restantes||jsonb_build_object(lote_id,(restantes->>lote_id)::numeric-ret);
     alocados:=alocados||jsonb_build_object(lote_id,true);
     principal:=principal-ret;
   end loop;
   ultima_mov:=greatest(ultima_mov,r->>'data');
 end loop;
 for s in select value from jsonb_array_elements(h->'saldos') loop
   if not coalesce(jsonb_typeof(s)='object' and s-array['data','valorBruto']='{}'::jsonb
      and licin_privado.data_iso(s->'data') and licin_privado.numero(s->'valorBruto',0,100000000000,2),false)
      or datas_saldos ? (s->>'data') then return false; end if;
   datas_saldos:=datas_saldos||jsonb_build_object(s->>'data',true);
   if ultima_data is null or s->>'data'>ultima_data then ultima_data:=s->>'data';ultimo_saldo:=(s->>'valorBruto')::numeric;end if;
 end loop;
 return coalesce(principal=(d->>'principal')::numeric and ultimo_saldo=(d->>'valorBruto')::numeric
   and ultima_data=d->>'dataValor' and ultima_mov<=ultima_data and inicio=d->>'data' and vencimento=d->>'vencimento',false);
exception when data_exception then return false;
end $$;
revoke all on function licin_privado.historico_cdb_valido(jsonb) from public,anon,authenticated;
grant execute on function licin_privado.historico_cdb_valido(jsonb) to authenticated;

-- Adiciona percentual CDI opcional sem alterar registros existentes.
create or replace function licin_privado.dados_validos(d jsonb)
returns boolean language plpgsql stable set search_path = '' as $$
declare
  ticker_valido boolean := jsonb_typeof(d->'ticker') = 'string' and (d->>'ticker') ~ '^[A-Z]{4}[0-9]{1,2}$';
begin
  if jsonb_typeof(d) is distinct from 'object' then return false; end if;
  case d->>'classe'
    when 'acao' then return coalesce(
      d - array['classe','ticker','tipo','data','quantidade','preco','taxas','segmento'] = '{}'::jsonb and
      (not (d ? 'segmento') or (jsonb_typeof(d->'segmento') = 'string' and d->>'segmento' in ('fii','bdr','etf','etf_rf'))) and
      (ticker_valido or (d ? 'segmento' and jsonb_typeof(d->'ticker') = 'string'
        and (d->>'ticker') ~ '^[A-Z][A-Z0-9]{3}[0-9]{1,2}$')) and d->>'tipo' in ('compra','venda') and licin_privado.data_iso(d->'data') and
      licin_privado.numero(d->'quantidade', 1, 10000000, 0) and
      licin_privado.numero(d->'preco', 0.01, 1000000, 2) and (licin_privado.numero(d->'taxas', 0, 1000000, 2) or d->'taxas' = 'null'::jsonb), false);
    when 'evento_acao' then return coalesce(
      ticker_valido and licin_privado.data_iso(d->'data') and
      case d->>'tipo'
        when 'troca_codigo' then
          d - array['classe','ticker','tipo','data','destino','quantidade'] = '{}'::jsonb and
          (d->>'destino') ~ '^[A-Z]{4}[0-9]{1,2}$' and (d->>'destino') <> (d->>'ticker') and
          licin_privado.numero(d->'quantidade', 0.00000001, 10000000, 8)
        when 'grupamento' then
          d - array['classe','ticker','tipo','data','quantidadeAnterior','quantidadePosterior'] = '{}'::jsonb and
          licin_privado.numero(d->'quantidadeAnterior', 0.00000001, 10000000, 8) and
          licin_privado.numero(d->'quantidadePosterior', 0.00000001, 10000000, 8)
        when 'bonificacao' then
          d - array['classe','ticker','tipo','data','quantidade','custoFiscal'] = '{}'::jsonb and
          licin_privado.numero(d->'quantidade', 0.00000001, 10000000, 8) and
          (licin_privado.numero(d->'custoFiscal', 0, 100000000, 2) or d->'custoFiscal' = 'null'::jsonb)
        when 'fracao' then
          d - array['classe','ticker','tipo','data','quantidade'] = '{}'::jsonb and
          licin_privado.numero(d->'quantidade', 0.00000001, 10000000, 8)
        else false
      end, false);
    when 'renda_fixa' then return coalesce(
      d - array['classe','produto','emissor','data','principal','valorBruto','dataValor','vencimento','finalidade','percentualCdi','historicoCdb'] = '{}'::jsonb and
      (not (d ? 'percentualCdi') or licin_privado.numero(d->'percentualCdi', 0.01, 1000, 2)) and
      (not (d ? 'finalidade') or d->'finalidade' = '"caixa_tatico"'::jsonb) and
      d->>'produto' = 'CDB' and jsonb_typeof(d->'emissor') = 'string' and
      length(btrim(d->>'emissor')) between 1 and 160 and
      ((not (d ? 'historicoCdb') and licin_privado.numero(d->'principal', 0.01, 100000000000, 2)) or ((d ? 'historicoCdb') and licin_privado.numero(d->'principal', 0, 100000000000, 2) and licin_privado.historico_cdb_valido(d))) and
      licin_privado.numero(d->'valorBruto', 0, 100000000000, 2) and
      licin_privado.data_iso(d->'data') and licin_privado.data_iso(d->'dataValor') and
      d->>'dataValor' >= d->>'data' and
      (d->>'vencimento' is null or (licin_privado.data_iso(d->'vencimento') and d->>'vencimento' >= d->>'dataValor')), false);
    when 'provento_creditado' then return coalesce(
      d - array['classe','ticker','tipo','data','valorRecebido'] = '{}'::jsonb and
      ticker_valido and d->>'tipo' in ('Dividendo','JCP','Reembolso') and
      licin_privado.data_iso(d->'data') and licin_privado.numero(d->'valorRecebido', 0.01, 100000000, 2), false);
    when 'provento' then return coalesce(
      d - array['classe','ticker','tipo','dataCom','pagamento','valorPorAcao'] = '{}'::jsonb and
      ticker_valido and d->>'tipo' in ('Dividendo','JCP') and
      licin_privado.data_iso(d->'dataCom') and licin_privado.data_iso(d->'pagamento') and
      d->>'pagamento' >= d->>'dataCom' and licin_privado.numero(d->'valorPorAcao', 0.00000001, 1000000, 8), false);
    else return false;
  end case;
end $$;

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
notify pgrst, 'reload schema';
commit;
