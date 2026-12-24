# CDB reconciliation implementation plan

> **For agentic workers:** Execute test-first; preserve audit and user ownership.

**Goal:** Evitar saldo bruto duplicado e editar tipo de movimento.
**Architecture:** Funções puras de conciliação e correção; vínculo persistido privado, RPC atômica assinalando fonte; leitura normal ignora fonte vinculada; UI com prévia e edição de movimento específico.
**Tech Stack:** JS, PostgreSQL/Supabase, Node tests.
**Spec:** docs/superpowers/specs/2026-12-24-cdb-conciliacao-design.md

## Constraints
- Não alterar registros reais durante teste/publicação; nenhum DELETE; preservar id, fonte e auditoria.
- Mesmo banco não indica mesmo investimento; selecionar explicitamente.
- Cálculo único para site/widget. Testar concorrência, propriedade, validação e regressões.
## Tasks
- [ ] Testar conciliar dois registros de 2800 + 4000 e saldo atualizado 6800,96, mesmas datas e bancos distintos.
- [ ] Implementar funções puras vincularCdbs e corrigirMovimentoCdb.
- [ ] Testar SQL em PGlite para que fonte exista mas não conte na lista, bloqueio de outras contas e stale; implementar função privada e wrapper.
- [ ] Interligar confirmação com seletor e prévia; edição de movimento individual com tipo e campos de aporte/resgate.
- [ ] Rodar todos testes, validar site/Android, publicar por PR e conferir. Assinatura APK exige disparo aprovado pelo proprietário, sem contornar.
