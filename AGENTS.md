# L.I.C.I.N

Aplicativo pessoal para acompanhar uma carteira de ações da B3. A identidade visual usa a paleta Vintage Wine. O tema escuro é o padrão.

A carteira começa zerada. Use dados fictícios apenas nos testes. Salve lançamentos e valores somente no Supabase do Licin. Os dados exibidos ficam somente em memória. Guarde apenas a sessão autenticada no armazenamento da aba para que sobreviva à recarga, sem usar localStorage.

O destino Git é `https://github.com/licinhodoido-sdevs/L.I.C.I.N.git`. O único projeto Supabase remoto do Licin tem o ID `ypvixkrrtivrgeilzjff`. Confira o destino e a conta autenticada antes de operações remotas. O Rei da Chapa é outro projeto, com repositório, credenciais e banco próprios.

Mantenha o histórico de operações como origem dos cálculos. Uma venda total encerra o custo da posição, preservando o resultado realizado. Cubra venda, recompra e compensação por modalidade com testes.

Na implementação definitiva, use a stack especificada no briefing e Supabase com RLS por proprietário. Confirme as regras fiscais por ano e explicite os casos sem suporte. Dúvidas fiscais não devem virar valores presumidos.

Use versionamento semântico e mantenha VERSION na raiz.
