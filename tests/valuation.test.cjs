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

test('Graham usa LPA PN para PNA da Cemig somente com a identidade verificada',()=>{
  const {dadosGraham}=require('../valuation.js');
  const valoracao={fim:'2026-09-30',lpa12m:{ON:1.7,PN:1.92},vpa:10.73799};
  const base={classes:{CMIG4:'PNA',OUTR4:'PNA'},tickers:{CMIG4:'17155730000164',OUTR4:'outra'}};
  const d=dadosGraham(base,'CMIG4',{valoracao});
  assert.equal(d.lpa,1.92);
  assert.equal(+graham(d.lpa,d.vpa).toFixed(2),21.54);
  assert.deepEqual(dadosGraham(base,'OUTR4',{valoracao}),{});
  assert.deepEqual(dadosGraham({...base,tickers:{CMIG4:'outro'}},'CMIG4',{valoracao}),{});
});
test('Bazin da Cemig usa somente parcelas brutas da referência oficial, sem contar futuro',()=>{
  const {pagamentosCemig12m}=require('../valuation.js');
  const base=require('../dados/bazin-ri.json').CMIG4;
  const d=pagamentosCemig12m({...base,itens:[...base.itens,{data:'2026-12-30',valorPorAcao:100},base.itens[0]]},'CMIG4','2026-12-16');
  assert.equal(d.fim,'2026-12-15');
  assert.equal(d.pagamentos,3);
  assert.equal(+d.soma.toFixed(8),1.35981427);
  assert.equal(+bazin(d.soma,6).toFixed(2),22.66);
  assert.equal(pagamentosCemig12m(base,'OUTR4','2026-12-16'),null);
  assert.equal(pagamentosCemig12m(base,'CMIG4','2026-12-14'),null);
});
test('a base oficial cobre as sete empresas da carteira no recorte verificado',()=>{
  const V=require('../valuation.js'),d=require('../dados/bazin-ri.json'),g=require('../dados/graham-ri.json'),e=require('../dados/empresas.json');
  const totais={CMIG4:[22.66,3],CXSE3:[23,4],BBSE3:[75.55,2],ISAE4:[32.79,6],TAEE11:[50.11,6],BBAS3:[9.41,6],ITUB4:[51.68,16]};
  for(const t of Object.keys(totais)){
    const serie=V.pagamentosOficiais12m(d,t,'2026-12-15');
    assert.equal(serie.pagamentos,totais[t][1],t);
    assert.equal(+bazin(serie.soma,6).toFixed(2),totais[t][0],t);
    const x=V.dadosGraham(e,t,e.empresas[e.tickers[t]],g);
    assert.ok(V.graham(x.lpa,x.vpa)>0,t);
  }
});
