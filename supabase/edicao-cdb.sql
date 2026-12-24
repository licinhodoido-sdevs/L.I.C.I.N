-- Aplicar após as migrações existentes. Não altera registros existentes.
begin;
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
