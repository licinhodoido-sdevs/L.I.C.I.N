const test = require('node:test');
const assert = require('node:assert/strict');
require('../posicoes.js');
const { variacaoDia, colunasVisiveis } = globalThis.LicinPosicoes;
test('variação compara com fechamento anterior e reflete a quantidade', () => {
  assert.deepEqual(variacaoDia({preco: 11, fechamentoAnterior: 10}, 75), { porcentagem: 0.1, valor: 75 });
  assert.deepEqual(variacaoDia({preco: 8, fechamentoAnterior: 10}, 5), { porcentagem: -0.2, valor: -10 });
  assert.deepEqual(variacaoDia({preco: 10, fechamentoAnterior: 10}, 5), { porcentagem: 0, valor: 0 });
});
test('sem fechamento válido ou posição aberta não inventa número', () => {
  for (const fechamentoAnterior of [null, undefined, 0, -1, '10', NaN]) {
    assert.equal(variacaoDia({preco: 10, fechamentoAnterior}, 1), null);
  }
  assert.equal(variacaoDia({preco: 10, fechamentoAnterior: 8}, 0), null);
});
test('coluna Ativo permanece e a seleção ignora valores desconhecidos', () => {
  assert.deepEqual(colunasVisiveis(['saldo', 'alien', 'saldo']), ['ativo', 'saldo']);
  assert.deepEqual(colunasVisiveis([]), ['ativo']);
});
test('usa preço e percentual da mesma cotação para estimar em reais', () => {
  const caso = variacaoDia({preco: 14.93, variacaoPercentual: -0.9}, 106);
  assert.equal(caso.valor.toFixed(2), '-14.37');
  assert.equal((caso.porcentagem * 100).toFixed(1), '-0.9');
  assert.equal(caso.estimada, true);
  assert.deepEqual(variacaoDia({preco: 10, variacaoPercentual: 0}, 1), {porcentagem: 0, valor: 0, estimada: true});
  assert.equal(variacaoDia({preco: 12, variacaoPercentual: 20}, 10).valor.toFixed(2), '20.00');
});
test('prioriza fechamento confirmado e não calcula com dados inválidos', () => {
  assert.deepEqual(variacaoDia({preco: 11, fechamentoAnterior: 10, variacaoPercentual: 20}, 10), {porcentagem: 0.1, valor: 10});
  for (const pct of [null, -100, -110, Infinity, '5']) assert.equal(variacaoDia({preco: 10, variacaoPercentual: pct}, 1), null);
  assert.equal(variacaoDia({preco: 0, variacaoPercentual: 5}, 1), null);
  assert.equal(variacaoDia({preco: 10, variacaoPercentual: 5}, 0), null);
});
