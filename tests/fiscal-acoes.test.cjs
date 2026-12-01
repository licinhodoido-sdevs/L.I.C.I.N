const test = require('node:test');
const assert = require('node:assert/strict');
const { demonstrativo, estimar } = require('../fiscal-acoes.js');

function operacao(tipo, data, quantidade, preco, taxas = 0) {
  return { tipo, data, ticker: 'PETR4', quantidade, preco, taxas };
}

test('reconcilia vendas mensais e custo das posições antes e depois do ano', () => {
  const itens = [
    operacao('compra', '2025-10-01', 100, 100, 10),
    operacao('venda', '2026-02-01', 100, 150, 10),
    operacao('compra', '2026-03-01', 50, 120, 5),
  ];
  const relatorio = demonstrativo(itens, 2026, '2026-12-01');
  assert.equal(relatorio.meses[1].vendasBrutas, 15000);
  assert.equal(relatorio.meses[1].resultado, 4980);
  assert.equal(relatorio.meses[2].comprasBrutas, 6000);
  assert.equal(relatorio.abertura[0].custo, 10010);
  assert.equal(relatorio.posicoes[0].custo, 6005);
  assert.equal(relatorio.dataFinal, '2026-12-01');
});

test('usa 15% acima da faixa de isenção, desconta prejuízo e IRRF confirmado e soma saldo anterior', () => {
  const dados = [
    operacao('compra', '2025-10-01', 250, 80),
    operacao('venda', '2026-02-01', 250, 100),
  ];
  const mes = demonstrativo(dados, 2026, '2026-12-01').meses[1];
  const r = estimar(mes, { completa: true, somenteAcoes: true, irrf: 10, prejuizo: 500, acumulado: 8 });
  assert.equal(r.imposto, 675);
  assert.equal(r.total, 673);
});

test('venda no limite tem ganho isento e preserva imposto inferior ao mínimo já acumulado', () => {
  const dados = [
    operacao('compra', '2024-08-21', 100, 150),
    operacao('venda', '2026-04-16', 100, 200, 15),
  ];
  const mes = demonstrativo(dados, 2026, '2026-12-01').meses[3];
  const r = estimar(mes, { completa: true, somenteAcoes: true, irrf: 0, prejuizo: 0, acumulado: 4 });
  assert.equal(r.total, 4);
  assert.equal(r.isento, true);
  assert.equal(r.recolher, 0);
});

test('não presume histórico, IRRF, perda anterior e modalidade', () => {
  const dados = [
    operacao('compra', '2026-02-01', 100, 200),
    operacao('venda', '2026-02-01', 100, 300),
  ];
  const mes = demonstrativo(dados, 2026, '2026-12-01').meses[1];
  assert.equal(estimar(mes, { completa: true, somenteAcoes: true, irrf: 0, prejuizo: 0, acumulado: 0 }).total, null);
  assert.equal(estimar({ ...mes, casoMisto: false }, { completa: true, somenteAcoes: true }).total, null);
  assert.equal(estimar({ ...mes, ano: 2025, casoMisto: false }, { completa: true, somenteAcoes: true, irrf: 0, prejuizo: 0, acumulado: 0 }).total, null);
});
