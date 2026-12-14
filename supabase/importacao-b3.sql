-- Evolução aditiva. Executar após carteira.sql e edicao.sql.
-- Não importa dados nem altera lançamentos existentes.
begin;

create or replace function licin_privado.dados_validos(d jsonb)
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
    when 'provento' then return coalesce(
      d - array['classe','ticker','tipo','dataCom','pagamento','valorPorAcao'] = '{}'::jsonb and
      ticker_valido and d->>'tipo' in ('Dividendo','JCP') and
      licin_privado.data_iso(d->'dataCom') and licin_privado.data_iso(d->'pagamento') and
      d->>'pagamento' >= d->>'dataCom' and licin_privado.numero(d->'valorPorAcao', 0.00000001, 1000000, 8), false);
    else return false;
  end case;
end $$;


-- Invariante em comum para compras/vendas novas, edições e a carga inicial.
create or replace function licin_privado.saldos_acoes_validos(p_usuario uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  with deltas as (
    select r.ordem, r.dados->>'data' as dia, v.ticker, v.delta, v.saldo_previo
    from licin_privado.registros r
    cross join lateral (
      values (
        r.dados->>'ticker',
        case r.dados->>'tipo'
          when 'compra' then (r.dados->>'quantidade')::numeric
          when 'venda' then -(r.dados->>'quantidade')::numeric
          when 'bonificacao' then (r.dados->>'quantidade')::numeric
          when 'fracao' then -(r.dados->>'quantidade')::numeric
          when 'troca_codigo' then -(r.dados->>'quantidade')::numeric
          when 'grupamento' then (r.dados->>'quantidadePosterior')::numeric - (r.dados->>'quantidadeAnterior')::numeric
        end,
        case r.dados->>'tipo'
          when 'troca_codigo' then (r.dados->>'quantidade')::numeric
          when 'grupamento' then (r.dados->>'quantidadeAnterior')::numeric
        end
      ), (
        case when r.dados->>'tipo' = 'troca_codigo' then r.dados->>'destino' end,
        case when r.dados->>'tipo' = 'troca_codigo' then (r.dados->>'quantidade')::numeric end,
        null::numeric
      )
    ) v(ticker, delta, saldo_previo)
    where r.usuario = p_usuario and r.dados->>'classe' in ('acao','evento_acao')
      and v.ticker is not null and v.delta is not null
  ), historico as (
    select delta, saldo_previo,
      sum(delta) over (partition by ticker order by dia, ordem rows unbounded preceding) as saldo
    from deltas
  )
  select not exists (
    select 1 from historico where saldo < 0 or (saldo_previo is not null and saldo - delta <> saldo_previo)
  )
$$;
revoke all on function licin_privado.saldos_acoes_validos(uuid) from public, anon, authenticated;
grant execute on function licin_privado.saldos_acoes_validos(uuid) to authenticated;

create or replace function public.licin_registrar(p_id uuid, p_dados jsonb)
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
  if p_dados->>'classe' = 'evento_acao' then
    raise sqlstate 'PT400' using message = 'Eventos históricos entram somente pela carga conferida.';
  end if;
  insert into licin_privado.registros (id,dados) values (p_id,p_dados);
  if p_dados->>'classe' = 'acao' and not licin_privado.saldos_acoes_validos(dono) then raise exception 'Saldo insuficiente para esta venda no histórico do ativo.'; end if;
end $$;

create or replace function licin_privado.editar_operacao(p_id uuid, p_dados jsonb, p_esperado jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  dono uuid := auth.uid();
  anterior jsonb;
begin
  if dono is null then raise insufficient_privilege; end if;
  if p_id is null or p_esperado is null or
    (p_dados->>'classe') is distinct from 'acao' or not licin_privado.dados_validos(p_dados)
  then raise sqlstate 'PT400' using message = 'Informe os dados de uma compra ou venda válida.';
  end if;

  -- Mesma trava usada pela inclusão de lançamentos.
  perform pg_advisory_xact_lock(hashtextextended(dono::text, 9247));
  select r.dados into anterior
  from licin_privado.registros r
  where r.usuario = dono and r.id = p_id and r.dados->>'classe' = 'acao';

  if not found then
    raise sqlstate 'PT404' using message = 'Compra ou venda não encontrada.';
  end if;
  -- Uma repetição do mesmo envio não duplica a auditoria.
  if anterior = p_dados then return; end if;
  if anterior is distinct from p_esperado then
    raise sqlstate 'PT409' using message = 'Este lançamento foi alterado. Atualize a carteira antes de editar novamente.';
  end if;

  -- A data pode mudar, mas a ordem original desempata operações do mesmo dia.
  update licin_privado.registros r
  set dados = p_dados
  where r.usuario = dono and r.id = p_id;

  if not licin_privado.saldos_acoes_validos(dono) then
    raise sqlstate 'PT400' using message = 'Saldo insuficiente para esta venda no histórico do ativo.';
  end if;

  insert into licin_privado.edicoes (usuario, registro, anterior, novo)
  values (dono, p_id, anterior, p_dados);
end $$;

notify pgrst, 'reload schema';
commit;
