-- Amplia as operações à vista sem reclassificar nenhum lançamento existente.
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
      ticker_valido and d->>'tipo' in ('compra','venda') and licin_privado.data_iso(d->'data') and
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
      d - array['classe','produto','emissor','data','principal','valorBruto','dataValor','vencimento'] = '{}'::jsonb and
      d->>'produto' = 'CDB' and jsonb_typeof(d->'emissor') = 'string' and
      length(btrim(d->>'emissor')) between 1 and 160 and
      licin_privado.numero(d->'principal', 0.01, 100000000000, 2) and
      licin_privado.numero(d->'valorBruto', 0, 100000000000, 2) and
      licin_privado.data_iso(d->'data') and licin_privado.data_iso(d->'dataValor') and
      d->>'dataValor' >= d->>'data' and
      (d->>'vencimento' is null or (licin_privado.data_iso(d->'vencimento') and d->>'vencimento' >= d->>'dataValor')), false);
    when 'provento_creditado' then return coalesce(
      d - array['classe','ticker','tipo','data','valorRecebido'] = '{}'::jsonb and
      ticker_valido and d->>'tipo' in ('Dividendo','JCP') and
      licin_privado.data_iso(d->'data') and licin_privado.numero(d->'valorRecebido', 0.01, 100000000, 2), false);
    when 'provento' then return coalesce(
      d - array['classe','ticker','tipo','dataCom','pagamento','valorPorAcao'] = '{}'::jsonb and
      ticker_valido and d->>'tipo' in ('Dividendo','JCP') and
      licin_privado.data_iso(d->'dataCom') and licin_privado.data_iso(d->'pagamento') and
      d->>'pagamento' >= d->>'dataCom' and licin_privado.numero(d->'valorPorAcao', 0.00000001, 1000000, 8), false);
    else return false;
  end case;
end $$;
create index if not exists registros_segmento_ticker_idx on licin_privado.registros
  (usuario,(dados->>'ticker')) where dados->>'classe'='acao';

create function licin_privado.verificar_segmento_ticker()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.dados->>'classe'='acao' then
    perform pg_advisory_xact_lock(hashtextextended(new.usuario::text,9247));
    if exists(select 1 from licin_privado.registros r
      where r.usuario=new.usuario and r.id<>new.id and r.dados->>'classe'='acao'
        and r.dados->>'ticker'=new.dados->>'ticker'
        and coalesce(r.dados->>'segmento','acao')<>coalesce(new.dados->>'segmento','acao'))
    then raise exception 'Confira a categoria: esse ticker já tem operações em outra categoria.'; end if;
  end if;
  return new;
end
$$;
revoke execute on function licin_privado.verificar_segmento_ticker() from public,anon,authenticated,service_role;
create trigger conferir_segmento_ticker before insert or update of dados on licin_privado.registros
  for each row execute function licin_privado.verificar_segmento_ticker();
notify pgrst,'reload schema';
