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
