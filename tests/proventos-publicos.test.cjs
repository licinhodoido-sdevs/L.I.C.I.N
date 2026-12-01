const assert = require('node:assert/strict');
const test = require('node:test');
const { combinar, interpretar } = require('../proventos-publicos.js');
const { irrfJcpEstimado, obterDireitos } = require('../avisos.js');

const evento = {
  label: 'JCP',
  verified: true,
  paymentDateIsDeadline: false,
  isinCode: 'BRPETRACNPR6',
  assetIssued: 'BRPETRACNPR6',
  lastDatePrior: '2026-08-21T03:00:00Z',
  paymentDate: '2026-12-21T03:00:00Z',
  approvedOn: '2026-08-06T03:00:00Z',
  rate: 0.20250435,
};

function fonte(cashDividends, stockDividends = []) {
  return { results: [{
    requestedSymbol: 'PETR4',
    symbol: 'PETR4',
    changed: false,
    data: { cashDividends, stockDividends },
  }] };
}

test('aceita anúncios conferidos da classe exata e descarta prazos, datas inválidas e itens sem verificação', () => {
  const resposta = interpretar(fonte([
    evento,
    evento,
    { ...evento, verified: false, rate: 1 },
    { ...evento, paymentDateIsDeadline: true, rate: 2 },
    { ...evento, lastDatePrior: '2026-02-30', rate: 3 },
    { ...evento, isinCode: 'BRPETRACNOR9', rate: 4 },
    { ...evento, bdr: {}, rate: 5 },
  ]));
  assert.deepEqual(resposta.cobertos, ['PETR4']);
  assert.equal(resposta.eventos.length, 1);
  const [anuncio] = resposta.eventos;
  assert.equal(anuncio.dataCom, '2026-08-21');
  assert.equal(anuncio.pagamento, '2026-12-21');
  assert.equal(anuncio.valorPorAcao, 0.20250435);
});

test('não usa valor ajustado por evento em ações posterior ao direito sem valor original', () => {
  const desdobramento = { isinCode: evento.isinCode, lastDatePrior: '2026-09-15' };
  assert.deepEqual(interpretar(fonte([evento], [desdobramento])).eventos, []);
  const [anuncio] = interpretar(fonte([{ ...evento, rawRate: .4 }], [desdobramento])).eventos;
  assert.equal(anuncio.valorPorAcao, .4);
});

test('preserva o ID manual, não conta anúncios duplicados e mantém metadados confirmados', () => {
  const [oficial] = interpretar(fonte([evento])).eventos;
  const manual = {
    ticker: oficial.ticker, tipo: oficial.tipo, dataCom: oficial.dataCom,
    pagamento: oficial.pagamento, valorPorAcao: oficial.valorPorAcao, id: 'manual',
  };
  const combinado = combinar([manual], [oficial]);
  assert.equal(combinado.length, 1);
  assert.equal(combinado[0].id, 'manual');
  assert.equal(combinado[0].aprovadoEm, '2026-08-06');
});

test('estima JCP com fatos no recorte de 2026 e não presume retenção de outros pagamentos', () => {
  const [anuncio] = interpretar(fonte([evento])).eventos;
  const [direito] = obterDireitos([anuncio], (ticker, data) =>
    ticker === 'PETR4' && data === '2026-08-21' ? 100 : 0);
  assert.equal(irrfJcpEstimado(direito), 354n);
  assert.equal(irrfJcpEstimado({ ...direito, oficial: false }), null);
  assert.equal(irrfJcpEstimado({ ...direito, tipo: 'Dividendo' }), null);
  assert.equal(irrfJcpEstimado({ ...direito, aprovadoEm: '2025-11-12' }), null);
  assert.equal(irrfJcpEstimado({ ...direito, pagamento: '2027-01-02' }), null);
});
