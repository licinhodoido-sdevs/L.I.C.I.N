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

test('exibe data-ex confirmada somente com a divulgação original', async () => {
  const { consultar } = require('../proventos-publicos.js');
  const { linhaAgenda } = require('../avisos.js');
  const { eventos } = await consultar(['TAEE3', 'CXSE3']);
  const caixa = eventos.find(e => e.ticker === 'CXSE3');
  const taesa = eventos.find(e => e.ticker === 'TAEE3');
  assert.deepEqual([caixa.dataCom, caixa.dataExRi, caixa.pagamento], ['2027-01-04','2027-01-05','2027-01-13']);
  assert.deepEqual([taesa.dataCom, taesa.dataExRi, taesa.pagamento], ['2026-11-16','2026-11-17','2027-01-27']);
  const html = linhaAgenda({...caixa, quantidadeElegivel:10});
  assert.match(html, /Data-com 04\/01\/2027/);
  assert.match(html, /Data-ex 05\/01\/2027/);
  assert.match(html, /Ver divulgação da empresa/);
  assert.match(linhaAgenda({...caixa, fonteRi:undefined, quantidadeElegivel:10}), /Data-ex não confirmada/);
  const [provedor] = interpretar(fonte([{...evento, exDate:'2026-08-24'}])).eventos;
  assert.equal(provedor.dataExRi, undefined);
});

test('integra apenas linhas válidas do RI, diferencia parcelas e mantém cobertura por fonte', () => {
  const { interpretarRi } = require('../proventos-publicos.js');
  const item={ticker:'ISAE4',tipo:'JCP',dataCom:'2027-01-28',dataExRi:'2027-01-29',pagamento:'2027-04-30',valorPorAcao:0.100858,fonteRi:'https://ri.isaenergiabrasil.com.br/pt/informacoes-financeiras/remuneracao-aos-acionistas'};
  const fonte={estado:'ok',consultadoEm:'2026-12-14',url:item.fonteRi};
  const r=interpretarRi({fontes:{ISAE4:fonte},eventos:[item,item,{...item,dataCom:'2027-02-25',dataExRi:'2027-02-26'},
    {...item,pagamento:'até 30/04/2027'}, {...item,fonteRi:'https://exemplo.com/'}]});
  assert.deepEqual(r.eventos.map(e=>e.dataCom),['2027-01-28','2027-02-25']);
  assert.ok(r.eventos.every(e=>e.oficial));
  assert.deepEqual(r.fontes.ISAE4,fonte);
});

test('prazo da Cemig não vira data de pagamento em Próximos ou no sininho',()=>{
  const { interpretarRi }=require('../proventos-publicos.js');
  const url='https://ri.cemig.com.br/docs/Aviso.pdf';
  const prazo={ticker:'CMIG4',tipo:'JCP',dataCom:'2026-12-22',dataEx:'2026-12-23',limites:['2027-06-30','2027-12-30'],valorPorAcao:0.11359686721,url};
  const r=interpretarRi({fontes:{CMIG4:{estado:'parcial',consultadoEm:'2026-12-14',url:'https://ri.cemig.com.br/divulgacao-e-resultados/avisos-comunicados-e-fatos-relevantes'}},eventos:[],prazos:[prazo,{...prazo,url:'https://exemplo.com/docs/Aviso.pdf'},{...prazo,limites:['2026-12-21']}]});
  assert.deepEqual(r.eventos,[]);
  assert.deepEqual(r.prazos,[prazo]);
});

test('aviso IPE do Banco do Brasil usa o PDF oficial e retém aprovação explícita',()=>{
  const { interpretarRi }=require('../proventos-publicos.js');
  const evento={ticker:'BBAS3',tipo:'JCP',dataCom:'2027-02-10',dataExRi:'2027-02-11',pagamento:'2027-03-10',valorPorAcao:.3,aprovadoEm:'2027-01-20',fonteRi:'https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?descTipo=IPE&numProtocolo=1580000'};
  const r=interpretarRi({fontes:{BBAS3:{estado:'ok',consultadoEm:'2027-02-01',url:'https://ri.bb.com.br/'}},eventos:[evento,{...evento,fonteRi:'https://www.rad.cvm.gov.br/outra-pagina?descTipo=IPE',valorPorAcao:.4}]});
  assert.equal(r.eventos.length,1);
  assert.equal(r.eventos[0].aprovadoEm,'2027-01-20');
});
