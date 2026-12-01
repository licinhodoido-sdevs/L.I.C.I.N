-- Execute após supabase/carteira.sql. O histórico do usuário permanece privado.
begin;

create table licin_privado.edicoes (
  usuario uuid not null,
  registro uuid not null,
  sequencia bigint generated always as identity,
  alterado_em timestamptz not null default clock_timestamp(),
  anterior jsonb not null,
  novo jsonb not null,
  primary key (usuario, registro, sequencia),
  foreign key (usuario, registro) references licin_privado.registros (usuario, id) on delete cascade
);

alter table licin_privado.edicoes enable row level security;
create policy leitura_propria on licin_privado.edicoes for select to authenticated
  using (usuario = (select auth.uid()));

revoke all on licin_privado.edicoes from public, anon, authenticated;
grant select on licin_privado.edicoes to authenticated;
revoke update on licin_privado.registros from public, anon, authenticated;
revoke update (usuario, id, ordem, dados) on licin_privado.registros from public, anon, authenticated;

-- Apenas esta função pode alterar dados ou criar o registro de auditoria.
-- Como o proprietário do banco pode contornar RLS, a posse é verificada
-- explicitamente na leitura, na escrita e na verificação dos saldos.
create function licin_privado.editar_operacao(p_id uuid, p_dados jsonb, p_esperado jsonb)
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

  if exists (
    select 1 from (
      select sum((r.dados->>'quantidade')::bigint * case r.dados->>'tipo' when 'compra' then 1 else -1 end)
        over (
          partition by r.dados->>'ticker'
          order by r.dados->>'data', r.ordem rows unbounded preceding
        ) as quantidade
      from licin_privado.registros r
      where r.usuario = dono and r.dados->>'classe' = 'acao'
        and r.dados->>'ticker' in (anterior->>'ticker', p_dados->>'ticker')
    ) as saldos where quantidade < 0
  ) then
    raise sqlstate 'PT400' using message = 'Saldo insuficiente para esta venda no histórico do ativo.';
  end if;

  insert into licin_privado.edicoes (usuario, registro, anterior, novo)
  values (dono, p_id, anterior, p_dados);
end $$;

create function public.licin_editar(p_id uuid, p_dados jsonb, p_esperado jsonb)
returns void
language sql security invoker set search_path = '' as $$
  select licin_privado.editar_operacao(p_id, p_dados, p_esperado)
$$;

create function public.licin_listar_edicoes(p_id uuid, p_antes bigint default null)
returns table (sequencia text, alterado_em timestamptz, anterior jsonb, novo jsonb)
language sql stable security invoker set search_path = '' as $$
  select e.sequencia::text, e.alterado_em, e.anterior, e.novo
  from licin_privado.edicoes e
  where e.usuario = (select auth.uid()) and e.registro = p_id
    and (p_antes is null or e.sequencia < p_antes)
  order by e.sequencia desc
  limit 200
$$;

revoke all on function licin_privado.editar_operacao(uuid,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.licin_editar(uuid,jsonb,jsonb), public.licin_listar_edicoes(uuid,bigint) from public, anon, authenticated;
grant execute on function licin_privado.editar_operacao(uuid,jsonb,jsonb) to authenticated;
grant execute on function public.licin_editar(uuid,jsonb,jsonb), public.licin_listar_edicoes(uuid,bigint) to authenticated;

notify pgrst, 'reload schema';
commit;
