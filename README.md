# Licin 0.0.13

O Licin acompanha ações da B3 e aplicações em CDB. A carteira começa vazia.

- **Lançamentos** permite registrar e editar compras e vendas, e mostra o histórico de vendas, o gráfico mensal de compras e vendas e o demonstrativo anual. A edição recalcula o histórico e preserva a versão anterior numa auditoria privada.
- **Meus ativos** mostra o preço médio e, quando disponível, a [cotação da brapi](https://brapi.dev/docs/acoes). Sem a cotação de algum ativo, o painel deixa o patrimônio total em aberto. O gráfico usa o custo das posições ao longo do tempo.
- **Renda fixa** usa o saldo bruto informado no extrato. A [estimativa do CDB](docs/renda-fixa.md) mostra IR e IOF no resgate integral em 2026. A carteira usa o último saldo bruto informado para cada aplicação.
- **Proventos** combina avisos registrados com pagamentos confirmados disponíveis para PETR4, VALE3, MGLU3 e ITUB4. Usa a quantidade elegível na data-com e mostra o bruto e, para casos de JCP de 2026 com dados suficientes, uma estimativa da retenção. A confirmação do crédito e do imposto é feita no informe.
- **Análises** mostra dólar, Bitcoin, Ibovespa e a meta Selic com gráficos de hoje, 7 dias, 30 dias e 1 ano. Os gráficos abrem em **Hoje**, com a **Selic em 1 ano**. O calendário do Copom vem do Banco Central. As probabilidades da próxima decisão seguem a referência diária do painel público da B3 e mostram a data do pregão. A consulta passa pela Edge Function `licin-probabilidades-copom` do projeto Licin. O gráfico do dólar usa a PTAX, e o gráfico do Ibovespa no dia usa o widget do TradingView com 15 minutos de atraso. O dólar acompanha a rolagem. As fontes ficam nos detalhes dos gráficos.
- **Taça** se enche conforme o patrimônio e transborda a partir de R$ 1 milhão. O ícone de instalação mostra uma taça Vintage Wine com fundo transparente.

Abra **Conta** e entre com o e-mail e a senha do usuário do app. A sessão é renovada enquanto a aba estiver aberta e sobrevive à recarga. Os dados da carteira são gravados somente no Supabase. Com o app em primeiro plano e conectado, o dólar, Bitcoin e as cotações disponíveis da carteira são consultados a cada minuto. Em **Meus ativos**, o horário da consulta aparece ao lado dos horários informados pela fonte. Se a conexão cair, a última leitura continua em memória até fechar ou recarregar o app.

Em **Balanceamento**, ajuste as metas de ações, renda fixa, BTC e caixa tático para somarem 100%. Informe os valores atuais de BTC e caixa em reais. O ajuste em **Meus ativos** usa o patrimônio considerado pelo painel e mostra o valor que falta ou excede a meta de cada classe.

## Horário do pregão e gráfico da carteira

O status de **Pregão B3** indica a sessão programada do mercado de ações, no horário de Brasília, não o estado do feed de cotações nem interrupções extraordinárias. A grade implementada em `pregao.js` foi conferida no [Ofício 050/2026-VNC](https://b3.com.br/pt_br/noticias/b3-ajusta-horarios-de-negociacao-de-acoes-e-derivativos-acompanhando-fim-do-horario-de-verao-nos-eua.htm) e no [calendário anual da B3](https://b3.com.br/pt_br/solucoes/plataformas/puma-trading-system/para-participantes-e-traders/calendario-de-negociacao/feriados/). Fora da janela validada, o app mostra “Horário a confirmar”. O gráfico da Visão geral mostra o custo registrado, com 3M, 6M, 12M, Tudo e filtro por ano.

## Recuperar a senha

Em **Conta → Esqueci minha senha**, peça o link para o e-mail de login. A página usa o fluxo de recuperação do Supabase, remove os tokens da URL e não grava a senha nem o token de recuperação. O envio depende do SMTP do projeto. Em Authentication → URL Configuration, o endereço publicado `https://licinhodoido-sdevs.github.io/L.I.C.I.N/` precisa estar autorizado como URL de redirecionamento.

## Carga histórica revisada

Compras e vendas históricas podem ser registradas com taxas não informadas. A troca de código, a bonificação, o grupamento e a baixa de fração são eventos separados, não compras fictícias. A estimativa fiscal fica indisponível com custos não conferidos ou eventos societários. A carga é única e não conecta corretoras. Não grave arquivos de carteira no Git.

Para uma instalação existente, aplique `supabase/importacao-b3.sql` após carteira e edição. Reaplique `supabase/cotacoes.sql` antes de publicar a função `licin-sync-cotacoes` revista, que passa a ler o fechamento anterior.

## Instalação no celular

Abra a versão hospedada por HTTPS e toque em **Baixar app** no topo. No Chrome para Android, confirme a instalação quando o navegador mostrar a opção. No Safari para iPhone, abra **Compartilhar** e toque em **Adicionar à Tela de Início**. O ícone usa a taça do Licin. [Instalação de apps web](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)

## Projetos do Licin

- [Repositório GitHub do Licin](https://github.com/licinhodoido-sdevs/L.I.C.I.N)
- [Projeto Supabase do Licin](https://supabase.com/dashboard/project/ypvixkrrtivrgeilzjff)

O projeto e a chave publicável do navegador estão definidos em [projeto.js](projeto.js). A instalação depende de permissão na conta do Licin. Verifique as tabelas do projeto antes de instalar [carteira.sql](supabase/carteira.sql) e [cotacoes.sql](supabase/cotacoes.sql). O primeiro cria a carteira vazia e aplica políticas por proprietário. O segundo mantém um cache de cotações públicas acessado pela função de servidor. Crie o usuário do app em **Authentication**.

A função de cotação [licin-sync-cotacoes](supabase/functions/licin-sync-cotacoes/index.ts) pode receber `BRAPI_TOKEN` nos secrets do Supabase. O token fica no servidor. O acesso sem token cobre os símbolos liberados pela brapi.

[balanceamento.sql](supabase/balanceamento.sql) guarda metas e saldos informados por proprietário no Supabase. Execute após a instalação da carteira.

## Fontes e cálculos em Análises

- Os balanços vêm de [ITR](https://dados.cvm.gov.br/dataset/cia_aberta-doc-itr) e [DFP](https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp). O cadastro e os códigos de negociação usam os formulários da CVM. Quando disponível, a DRE é comparada com o mesmo período do exercício anterior pelo próprio formulário. O passivo exigível exclui o patrimônio líquido. Cada demonstração mostra a data de entrega e a fonte.
- [Comunicados e releases](https://dados.cvm.gov.br/dataset/cia_aberta-doc-ipe) usam data de entrega dos documentos. Datas futuras aparecem quando identificadas no calendário publicado pelo emissor. A extração de indicadores de releases usa PDFs temporários, guarda apenas os fatos selecionados e aponta para o original. A busca na imprensa abre resultados externos e complementa o catálogo de comunicados oficiais.
- O número de **Graham** é `√(22,5 × LPA em 12 meses × VPA)`. O VPA é uma média aproximada do emissor. Para units, o cálculo requer uma composição verificada e LPA de cada classe. Dados incompatíveis ou não positivos deixam o valor em aberto.
- O preço teto de **Bazin** divide dividendos e JCP brutos por ação, pagos em 12 meses, pela taxa desejada. A taxa inicial é 6% e pode ser alterada. A base pública da brapi cobre PETR4, VALE3, MGLU3 e ITUB4. Pagamentos sem confirmação e alterações na quantidade de ações podem impedir o cálculo automático. Para os demais casos, informe o total por ação conferido no RI. Esse valor fica na sessão.

Para atualizar a base pública, execute `python scripts/atualizar-empresas.py` e `python scripts/atualizar-comunicados.py` na raiz do projeto. A extração de PDFs requer `pypdf==7.2.0`.

Em **Lançamentos**, a estimativa do DARF 6015 cobre somente operações comuns de ações e meses encerrados de 2026, com histórico completo, modalidade e saldos declarados. O demonstrativo anual resume o que está registrado. Use as notas, os informes e o [ReVar](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/pagamento/renda-variavel) na conferência.

Para outra pessoa usar o app, crie um usuário próprio em **Authentication → Users** no Supabase. Cada usuário tem sua carteira. Para reconstruir o histórico antigo, obtenha o relatório de negociações em Excel na [Área do Investidor da B3](https://b3.com.br/pt_br/produtos-e-servicos/central-depositaria/canal-com-investidores/area-do-investidor/) e confira quantidade, preço, custos e eventos societários nas notas. Se preferir começar agora, cadastre as compras que formam as posições de abertura com o custo real e as datas corretas.

Para rodar os testes locais, execute `node --test`.

## Revisão do briefing

| Área | Entregue nesta versão | Pendente |
| --- | --- | --- |
| Cadastro e posição | Compra, venda, edição e auditoria, preço médio, CDB e registro de provento | Importação de arquivo, eventos societários, outros títulos e resgates de renda fixa |
| Evolução e fontes | Custo mensal, gráfico de compras e vendas e consulta automática de preços e proventos cobertos | Curva histórica a mercado, mais ativos no feed automático |
| Fiscal | Demonstrativo anual, estimativa de DARF com escopo limitado, estimativas de IR e IOF de CDB em 2026 | Apuração de outras modalidades, importação de IRRF e entrega da declaração |
| Análise e risco | Alocação, agenda de proventos, cotações globais, balanços e comunicados da CVM, indicadores setoriais, Graham e Bazin | Projeção de proventos, múltiplas corretoras, triagem, alertas externos, cobertura ampla de notícias editoriais e risco |
| Infraestrutura | App web instalável no GitHub Pages, Supabase Auth e acesso por proprietário | Next.js e garantia de disponibilidade do plano Supabase |

O [briefing original](docs/briefing-original.md) contém as fases completas.


### Comparar rentabilidade por categoria

No gráfico de comparação, use os seletores perto de **Ano** para mostrar a carteira inteira, uma classe de ativos e incluir ou retirar os proventos creditados. O modo com proventos mede o retorno econômico; ele não lança reinvestimentos no seu extrato. Compras, aplicações e vendas são descontadas como fluxos.

Criptomoedas são agrupadas e valorizadas por fechamentos diários em reais; os comparativos continuam nas datas de referência dos índices. CDB usa os valores de aplicação e os saldos nas datas registradas, sem projetar rendimento diário. Se faltarem preços ou saldos, a leitura parcial agrega somente os componentes observados nas duas pontas de cada trecho; tanto a composição quanto a cobertura podem variar. Caixa tático não entra no gráfico.
