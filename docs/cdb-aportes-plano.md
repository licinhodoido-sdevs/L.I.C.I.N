# CDB: plano de implementação
> Execução direta, test-first na cópia isolada.

**Objetivo:** edição auditada do CDB e aportes por investimento, com patrimônio reconciliado.
**Arquitetura:** manter frontend atual e registros privados Supabase; migração aditiva de função de edição, depois eventos/lotes de renda fixa com vínculo explícito. 
**Spec:** docs/cdb-aportes-design.md.

## Etapa 1 — Edição de CDB
- [ ] Teste de banco descartável tests/cdb-edicao-db.check.cjs: CDB 100, saldo 101; editar principal 100 e saldo 102; um registro, uma auditoria; repetição idêntica sem nova auditoria; divergência de versão rejeitada; mudança de classe e outra conta rejeitadas.
- [ ] Rodar teste antes da migração e confirmar falha por classe recusada.
- [ ] Criar supabase/edicao-cdb.sql preservando o contrato licin_editar e as verificações de dono, validade, tipo original, trava, idempotência, saldo de ações e auditoria; nenhuma alteração automática.
- [ ] Rodar teste de banco e regressão de compra/venda.
- [ ] Testar UI: histórico conserva id/classe, ação Editar localiza rendaFixa, formulário carrega campos, salvar chama editar com id e original; manter ações e campo desabilitado coerentes.
- [ ] Integrar app.js/index.html, teste de UI com API fictícia, suíte completa antes de disponibilizar.

## Etapa 2 — Aportes, saldos e resgates
- [ ] Definir esquema de vínculo explícito, lotes e eventos com IDs, sequência e idempotência; migrar legado sem adivinhar vínculos.
- [ ] Testes: lote inicial 2800 com saldo 2800,96, novo aporte 4000; principal 6800, saldo 6800,96, lucro 0,96. Separar aporte externo de transferência, resgate parcial/integral, histórico e data de referência, múltiplos Porquinhos no mesmo banco. Imposto indisponível quando bases por lote não comprovadas.
- [ ] Implementar função de resumo em renda-fixa.js, integração dados/RLS e UI; validar exemplos sem movimentar dados reais.
- [ ] Revisar patrimônio-dia.js, rentabilidade.js, comparar-carteira.js e widget Android para excluir fluxos externos do retorno, sem duplicar patrimônio.
- [ ] Testar concorrência, legado, conta independente, datas, centavos, casos de cobertura parcial e regressões. Não publicar sem validação completa e autorização aplicável.
