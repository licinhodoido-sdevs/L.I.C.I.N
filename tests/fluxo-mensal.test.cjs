const assert = require('node:assert/strict');
const test = require('node:test');
const { resumir } = require('../fluxo-mensal.js');

const op = (data, tipo, quantidade, preco, ticker = 'PETR4', taxas = 0) =>
  ({ data, tipo, quantidade, preco, ticker, taxas });

test('separa o volume bruto mensal de compra e venda, sem somar taxas ao preço', () => {
  const anos = resumir([
    op('2026-01-01', 'compra', 3, 0.1, 'PETR4', 1),
    op('2026-01-02', 'compra', 1, 20.99),
    op('2026-01-05', 'venda', 2, 45.25, 'PETR4', 3),
    op('2026-03-09', 'venda', 3, 4.95),
  ], '2026-12-01');
  const ano = anos.get('2026');
  assert.equal(ano.meses.length, 12);
  assert.deepEqual(ano.meses[0], { compra: 2129n, venda: 9050n });
  assert.deepEqual(ano.meses[1], { compra: 0n, venda: 0n });
  assert.deepEqual(ano.meses[2], { compra: 0n, venda: 1485n });
  assert.deepEqual(ano.total, { compra: 2129n, venda: 10535n });
});

test('mantém anos históricos, ordena as vendas por data e ignora lançamentos fora do recorte', () => {
  const anos = resumir([
    op('2025-06-03', 'venda', 4, 80, 'VALE3'),
    op('2025-06-02', 'venda', 1, 10, 'ITUB4'),
    op('2024-07-01', 'venda', 5, 10, 'WEGE3'),
    op('2025-06-03', 'venda', 2, 10, 'PETR4'),
    op('2026-12-02', 'compra', 3, 17),
    op('2024-12-05', 'renda_fixa', 1, 100),
    op('2025-02-30', 'compra', 3, 17),
  ], '2026-12-01');
  assert.deepEqual([...anos.keys()].sort(), ['2024', '2025', '2026']);
  assert.deepEqual(anos.get('2025').vendas.map(item => item.ticker), ['PETR4', 'VALE3', 'ITUB4']);
  assert.equal(anos.get('2025').vendas[0].bruto, 2000n);
  assert.equal(anos.get('2024').total.venda, 5000n);
  assert.equal(anos.get('2026').total.compra, 0n);
});

test('começa com doze meses zerados quando não há operações', () => {
  const ano = resumir([], '2026-12-01').get('2026');
  assert.equal(ano.meses.length, 12);
  assert.deepEqual(ano.total, { compra: 0n, venda: 0n });
  assert.deepEqual(ano.vendas, []);
});
