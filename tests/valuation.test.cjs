const assert = require('node:assert/strict');
const test = require('node:test');
const { graham, bazin, resultado, pagamentos12m } = require('../valuation.js');

test('calcula Graham e Bazin e deixa valores indefinidos em bases inválidas', () => {
  assert.equal(graham(2, 20), 30);
  assert.equal(graham(-2, 20), null);
  assert.equal(graham(2, -20), null);
  assert.equal(bazin(3, 6), 50);
  assert.equal(bazin(3, 0), null);
  assert.equal(bazin(undefined, 6), null);
});

test('compara períodos do resultado sem percentuais sobre prejuízos', () => {
  assert.deepEqual(resultado(15, 10), { rotulo: 'Resultado maior', diferenca: 5, variacao: .5 });
  assert.deepEqual(resultado(-10, -20), { rotulo: 'Prejuízo menor', diferenca: 10, variacao: null });
  assert.equal(resultado(5, -5).rotulo, 'Passou de prejuízo a lucro');
  assert.equal(resultado(null, 5), null);
});

const pagamento = (data, rate, label = 'DIVIDENDO') => ({
  paymentDate: `${data}T03:00:00Z`, verified: true, paymentDateIsDeadline: false, rate, label,
});

test('usa a data efetiva de pagamento, inclui JCP e ignora futuro e duplicatas', () => {
  const atual = pagamento('2026-09-01', 1.25);
  const cashDividends = [atual, atual, pagamento('2026-01-01', .75, 'JCP'),
    pagamento('2026-12-02', 17), pagamento('2025-12-01', 30), pagamento('2026-01-01', 40, 'RESTITUIÇÃO DE CAPITAL')];
  const v = pagamentos12m({ cashDividends, stockDividends: [] }, '2026-12-01');
  assert.deepEqual(v, { soma: 2, pagamentos: 2, limite: '2025-12-01', fim: '2026-12-01' });
});

test('recusa série com prazo em vez de pagamento ou mudança no número de ações', () => {
  const atual = pagamento('2026-09-01', 1.25);
  const prazo = { ...pagamento('2026-10-01', .75), paymentDateIsDeadline: true };
  assert.equal(pagamentos12m({ cashDividends: [atual, prazo], stockDividends: [] }, '2026-12-01'), null);
  assert.equal(pagamentos12m({ cashDividends: [atual], stockDividends: [{ exDate: '2026-10-01T03:00:00Z' }] }, '2026-12-01'), null);
});
