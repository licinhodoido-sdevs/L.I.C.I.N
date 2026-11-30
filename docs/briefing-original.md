# PROJETO: Licin — App Pessoal de Gestão de Carteira de Ações (B3)

## 0. IDENTIDADE DA MARCA E DESIGN DO ÍCONE (LICIN)

### Nome e Significado
- Nome do app: Licin
- Acrônimo: L.I.C.I.N. (Lucro, Inteligência, Controle, Investimento, Negócios)
- Tagline principal: "Seu lucro, sob controle."

### Posicionamento
O Licin NÃO é um clone do Investidor10. É um app pessoal focado em cálculo correto (sem o bug de venda/recompra), transparência, design premium e precisão fiscal absoluta.

### Paleta de Cores — Vintage Wine (OBRIGATÓRIA)
O app deve ter suporte nativo a **Dark Mode** (padrão) e Light Mode. As cores base são:
- Vintage Wine (primária): #722F37
- Vinho profundo (dark): #4A1E28
- Dourado (accent): #D4AF37
- Creme (background light): #FAF7F2
- Rosé suave (secundária): #A8576A
- Texto principal (light mode): #1E1E1E
- Texto secundário: #6B5B5E

### O ÍCONE DO APP E GAMIFICAÇÃO (ATENÇÃO ESPECIAL DO CODEX)
O ícone do app NÃO é estático. Ele é uma **Taça de Vinho Gamificada** que se enche conforme o patrimônio do usuário cresce. O design deve ser feito via **SVG avançado e CSS**.

**Diretrizes Visuais do Ícone:**
1. **Fundo Transparente (Estilo Microsoft Edge):** O ícone deve ser APENAS a taça e o líquido. ZERO fundo, ZERO molduras quadradas. A imagem do Edge serve APENAS como referência para o estilo de "fundo transparente" e formas fluidas.
2. **Cores Estritas:** Use EXCLUSIVAMENTE a paleta Vintage Wine. **NÃO USE** as cores azul e verde da Microsoft. O vidro da taça deve ter reflexos em Dourado (#D4AF37) e branco translúcido. O líquido deve ser um gradiente de Vinho Profundo (#4A1E28), Vintage Wine (#722F37) e Rosé (#A8576A).
3. **Estilo Fluido e Moderno (Glassmorphism):** Formas orgânicas, curvas suaves, gradientes complexos para dar sensação de vidro e profundidade 3D. A taça deve parecer tangível e elegante.
4. **A Fórmula Matemática do Enchimento (Logarítmica):**
   O enchimento NÃO deve ser linear. Use a seguinte fórmula para calcular o percentual (de 0.0 a 1.0+):
   `percentual = Math.log10(1 + patrimonio / 10000) / Math.log10(1 + 1000000 / 10000)`
   - Se o patrimônio for R$ 1.000.000+, o percentual será >= 1.0 (aciona o transbordo).
   - Use um `clip-path` no SVG para limitar o líquido ao formato interno da taça.
5. **O Transbordo (R$ 1 Milhão+):**
   - Quando o percentual >= 1.0, o líquido transborda.
   - **Efeito de Derramamento:** Crie paths SVG orgânicos de líquido escorrendo pelas bordas externas da taça, com gotas caindo.
   - Adicione animação CSS (Framer Motion ou CSS puro) para as gotas pingando e um brilho dourado pulsante no topo, celebrando a conquista.

## 1. CONTEXTO E MOTIVAÇÃO
Projeto PESSOAL. O objetivo principal é corrigir o bug de plataformas como o Investidor10 (onde vender e recomprar ação gera "queda de 99%"). O app deve calcular CERTINHO o preço médio, lucro realizado, lucro não realizado, DARF e fornecer todos os dados para a Declaração Anual de Imposto de Renda.

## 2. STACK TÉCNICA
- Backend/DB: Supabase (Postgres, Auth, Edge Functions, Cron, RLS).
- Frontend: Next.js + React + TypeScript + TailwindCSS + Framer Motion.
- Gráficos: Recharts ou Tremor.
- Regra ABSOLUTA: NADA de dados financeiros no localStorage. Tudo no Supabase.
- Versionamento: SemVer (0.x.y até ficar usável, depois 1.0.0). Arquivo VERSION na raiz.

## 3. CONTA E AMBIENTE SUPABASE
- Criar em uma NOVA CONTA/ORGANIZAÇÃO Supabase (segundo e-mail do dono).
- RLS ativado, restringindo ao user_id do dono.

## 4. FUNCIONALIDADES (FASES)

### FASE 1 — MVP
1. Cadastro manual de transações (compra, venda, div, JCP, split, etc.).
2. Importador de CSV: Tela para subir planilha com histórico bagunçado.
3. Cálculo correto de preço médio (recalcula do zero após venda total).
4. Lucro realizado vs. não realizado.
5. Histórico e auditoria de correções.
6. Posição atual (qtd, PM, valor, lucro R$ e %).
7. Cotações: API brapi.dev com cache via Edge Function.
8. Cálculo de DARF.
9. Evolução patrimonial + Lógica de enchimento da Taça.

### FASE 2 — Análise
10. Proventos e Yield on Cost.
11. Projeção de dividendos.
12. Consolidação multi-corretora.
13. Fundamentos (P/L, ROE, etc.).
14. Triagem de empresas sólidas.
15. Veredito por ativo (Sólida, Atenção, Risco).

### FASE 3 — Risco
16. VaR e Beta.
17. Alerta de concentração.
18. Teste de estresse.
19. Alertas de preço e oportunidade.
20. Stop Loss/Gain.
21. Notícias e Fatos Relevantes.

### FASE 4 — IR e Diferenciais (Cálculo Mensal)
22. Simulador de DARF antes da venda.
23. Compensação de prejuízos (swing vs day trade).
24. Análise com IA.

### FASE 5 — DECLARAÇÃO ANUAL DE IMPOSTO DE RENDA
O app deve gerar, para o ano-calendário selecionado (ex: 2025), um Relatório de Declaração de IR completo e preciso. O Codex deve implementar uma Edge Function (`licin-gerar-relatorio-ir`) que consolide os dados do banco e os apresente em fichas claras, seguindo as regras da Receita Federal.

1. **Ficha "Bens e Direitos" (Grupo 03 – Participações Societárias, Código 01 – Ações):**
   - Discriminação: Nome da empresa, quantidade, ticker e corretora.
   - Situação em 31/12 do ano anterior: Quantidade e custo de aquisição.
   - Situação em 31/12 do ano-calendário: Quantidade e custo de aquisição (NUNCA usar valor de mercado).

2. **Ficha "Renda Variável" – Operações Comuns/Day Trade:**
   - Tabela mês a mês com: Lucro/Prejuízo em Swing Trade, Lucro/Prejuízo em Day Trade, IRRF retido no mês, e Saldo de Prejuízo a Compensar (separados por modalidade).

3. **Ficha "Rendimentos Isentos e Não Tributáveis":**
   - Código 09 (Dividendos): Somatório dos dividendos no ano, com CNPJ da fonte pagadora.
   - Código 20 (Ganhos líquidos até R$ 20 mil): Somatório dos lucros isentos em swing trade.

4. **Ficha "Rendimentos Sujeitos à Tributação Exclusiva/Definitiva":**
   - Código 10 (JCP): Somatório do JCP, mostrando valor bruto e IR retido (15%), com CNPJ.

5. **Ficha "Imposto Pago/Retido":**
   - Código 6015 (DARF): Listar todos os DARFs pagos no ano.
   - IRRF: Consolidar total retido.

6. **Exportação e Integração:**
   - Visualização na tela e exportação em PDF.
   - Geração de arquivo CSV/TXT para importação no programa GCAP ou DIRPF.

## 6. REGRAS FISCAIS BRASILEIRAS (DARF)
1. Isenção R$ 20 mil (Apenas Swing Trade).
2. Alíquotas: Swing 15%, Day Trade 20%.
3. Código DARF: 6015.
4. Base: Lucro líquido (Venda - Custo - Taxas).
5. Prejuízos: Swing compensa com Swing; Day compensa com Day. NUNCA misturar.
6. IRRF: 0,005% (Swing venda) e 1% (Day lucro). Abatem do DARF.
7. Transparência total no cálculo.

## 7. ARQUITETURA DE DADOS (SUPABASE)
Tabelas essenciais: transacoes, posicoes, proventos, prejuizos_acumulados, darf_mensal, cotacoes_cache, fundamentos_cache, fatos_relevantes, empresas_analisadas, alertas_configurados, log_alteracoes. Criar view materializada `vw_relatorio_ir` para consolidar dados anuais.

## 8. EDGE FUNCTIONS E CRON
- licin-sync-cotacoes (5-10 min)
- licin-sync-fundamentos (diário)
- licin-sync-fatos-relevantes (horário)
- licin-triar-empresas-solidas (semanal)
- licin-gerar-veredito (sob demanda)
- licin-calcular-darf (mensal)
- licin-gerar-relatorio-ir (sob demanda para um ano específico)

## 9. INSTRUÇÕES DE DESENVOLVIMENTO PARA O CODEX ASTRA

Siga esta ordem rigorosamente:

1. **Setup Inicial:** Crie o `AGENTS.md` e o `VERSION` com `0.1.0`.
2. **Banco de Dados:** Crie o schema SQL no Supabase com as tabelas da seção 7.
3. **Motores de Cálculo (Prioridade Máxima):** Implemente o motor de transações e o motor fiscal (DARF). Crie testes unitários focados no bug de venda/recompra e na compensação de prejuízos.
4. **O Ícone Gamificado:** Crie o componente `LicinGlassIcon.tsx` (fundo transparente, cores Vintage Wine, estilo fluido) e a página `/teste-icone` com slider de R$ 0 a R$ 1.500.000 para testar o enchimento e o transbordo.
5. **Frontend Base:** Construa as telas de posição, evolução e DARF, aplicando o Dark Mode e a paleta Vintage Wine.
6. **Módulo de Declaração de IR:** Implemente a Edge Function `licin-gerar-relatorio-ir` e a tela correspondente, seguindo as fichas da FASE 5.
7. **Integrações:** Configure as demais Edge Functions e o importador de CSV.
8. **Regras de Ouro:** NUNCA use localStorage para dados. NUNCA assuma regras fiscais além das listadas. Se algo estiver ambíguo, PERGUNTE.