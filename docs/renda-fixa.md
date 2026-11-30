# Estimativa de resgate de CDB

O cálculo cobre um lote de CDB brasileiro em reais, de pessoa física residente no Brasil, com resgate integral hipotético em 2026. Considere uma aplicação sem retiradas, amortizações, cupons ou repactuações. Informe o principal, a data da aplicação, o saldo bruto resgatável na data de referência e o vencimento. A data de referência pode coincidir com o vencimento. Consulte o contrato para saber se há liquidez antecipada.

## Cálculo

1. Conte os dias corridos da aplicação até a referência. O dia da aplicação corresponde ao dia zero. O rendimento bruto é a diferença entre o saldo bruto e o principal. Um rendimento zero ou negativo gera impostos estimados iguais a zero.
2. Do primeiro ao vigésimo nono dia, o IOF estimado é o menor de dois valores. O primeiro é 1% do valor do resgate por dia decorrido. O segundo é o ganho multiplicado pelo percentual do anexo correspondente ao dia. No trigésimo dia o limite vai a zero. O anexo começa no primeiro dia, então o simulador só aceita o dia zero com ganho tributável igual a zero. [Decreto 6.306/2007, artigo 32 e anexo](https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2007/decreto/d6306compilado.htm)
3. O IR incide sobre o rendimento positivo após a dedução do IOF. A alíquota é 22,5% até 180 dias, 20% de 181 a 360 dias, 17,5% de 361 a 720 dias e 15% a partir de 721 dias. A norma esclarece que a segunda faixa começa no dia 181. [Tabela de 2026 da Receita Federal](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026) · [IN RFB 1.585/2015, artigo 46 e § 1º](https://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=67494)
4. Subtraia os dois tributos do saldo bruto para obter o líquido estimado. Para a simulação, cada tributo é arredondado ao centavo mais próximo, com meios centavos arredondados para cima. O comprovante do banco informa a retenção efetiva. [CDB da Caixa, tributação e resgate](https://www.caixa.gov.br/voce/poupanca-e-investimentos/cdb/cdb-flex/paginas/default.aspx)

No exemplo de R$ 10.000,00 aplicados e saldo bruto de R$ 10.100,00 após 15 dias, o IOF estimado é R$ 50,00. O IR sobre os R$ 50,00 restantes é R$ 11,25. O saldo líquido estimado é R$ 10.038,75.

O ano se refere ao resgate hipotético e a aplicação pode ter começado antes de 2026. A estimativa considera o imposto retido no resgate individual. Outros anos, produtos, tributação pessoal anual e lotes com pagamentos intermediários exigem regras próprias.
