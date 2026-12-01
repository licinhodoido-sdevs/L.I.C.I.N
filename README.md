# Licin 0.1.2

O Licin acompanha ações da B3 e aplicações em CDB. A carteira começa vazia.

- **Lançamentos** registra compras e vendas de ações, aplicações em CDB e previsões de dividendos e JCP. Digite o código ou o nome para buscar ações e units no [catálogo da brapi](https://brapi.dev/docs/openapi), ou informe o código direto. Uma venda total encerra o custo da posição e preserva o resultado realizado.
- **Meus ativos** mostra o preço médio e, quando disponível, a [cotação da brapi](https://brapi.dev/docs/acoes). Sem a cotação de algum ativo, o painel deixa o patrimônio total em aberto. O gráfico usa o custo das posições ao longo do tempo.
- **Renda fixa** usa o saldo bruto informado no extrato. A [estimativa do CDB](docs/renda-fixa.md) mostra IR e IOF no resgate integral em 2026. A carteira usa o último saldo bruto informado para cada aplicação.
- **Proventos** mostra os totais brutos por mês e por ano, com dividendos e JCP separados. Os valores usam a quantidade elegível na data-com. O sino mostra avisos dentro do app. Confira no extrato se o pagamento entrou na conta.
- **Taça** se enche conforme o patrimônio e transborda a partir de R$ 1 milhão. O ícone de instalação mostra uma taça Vintage Wine com fundo transparente.

Abra **Conta** e entre no Supabase do Licin para ver e registrar lançamentos. Os dados da carteira são gravados somente no Supabase. O navegador mantém a sessão apenas enquanto o app está aberto.

## Instalação no celular

Abra a versão hospedada por HTTPS e toque em **Baixar app** no topo. No Chrome para Android, confirme a instalação quando o navegador mostrar a opção. No Safari para iPhone, abra **Compartilhar** e toque em **Adicionar à Tela de Início**. O ícone usa a taça do Licin. [Instalação de apps web](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)

## Projetos do Licin

- [Repositório GitHub do Licin](https://github.com/licinhodoido-sdevs/L.I.C.I.N)
- [Projeto Supabase do Licin](https://supabase.com/dashboard/project/ypvixkrrtivrgeilzjff)

O projeto no navegador está definido em [projeto.js](projeto.js). A instalação depende de permissão na conta do Licin. Verifique as tabelas do projeto antes de instalar [carteira.sql](supabase/carteira.sql) e [cotacoes.sql](supabase/cotacoes.sql). O primeiro cria a carteira vazia e aplica políticas por proprietário. O segundo mantém um cache de cotações públicas acessado pela função de servidor. Crie o usuário do app em **Authentication** e use a chave publicável do Licin em **Conta**.

A função de cotação [licin-sync-cotacoes](supabase/functions/licin-sync-cotacoes/index.ts) pode receber `BRAPI_TOKEN` nos secrets do Supabase. O token fica no servidor. O acesso sem token cobre os símbolos liberados pela brapi.

Para rodar os testes locais, execute `node --test`.

## Revisão do briefing

| Área | Entregue nesta versão | Pendente |
| --- | --- | --- |
| Cadastro e posição | Compra, venda, preço médio, venda total e recompra, CDB e registro de provento | Importador CSV, edição e auditoria, eventos societários, outros títulos e resgates de renda fixa |
| Evolução e fontes | Custo mensal e cotações reais para os símbolos disponíveis | Curva histórica a mercado, publicação do cache e sincronização de proventos |
| Fiscal | Estimativa de IR e IOF do CDB em 2026 e função de compensação ilustrativa | Apuração de DARF, IRRF, simulador de venda e relatório anual com exportação |
| Análise e risco | Alocação por ativo, agenda de pagamentos e proventos mensais e anuais | Projeção de proventos, múltiplas corretoras, fundamentos, triagem, alertas externos, notícias e risco |
| Infraestrutura | App web instalável, configuração de Auth e SQL com acesso por proprietário | Instalação no Supabase, publicação no GitHub, Next.js, rotinas agendadas e definição do monitor de disponibilidade |

O [briefing original](docs/briefing-original.md) contém as fases completas.
