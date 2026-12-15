const test = require('node:test');
const assert = require('node:assert/strict');
const { calcularAvisos, obterDireitos, totalBrutoCentavos, resumoAnual } = require('../avisos.js');
const eventos = [
  { id: 'petr', ticker: 'PETR4', tipo: 'Dividendo', dataCom: '2026-11-12', pagamento: '2026-11-30', valorPorAcao: 0.82, quantidadeElegivel: 400 },
  { id: 'itub', ticker: 'ITUB4', tipo: 'JCP', dataCom: '2026-11-16', pagamento: '2026-12-02', valorPorAcao: 0.19, quantidadeElegivel: 300 },
];

const referencia = '2026-11-30';
const exemplo = (id, pagamento, tipo = 'Dividendo') => ({
  ...eventos[0], id, pagamento, tipo,
});
const agenda = [
  exemplo('depois', '2026-12-08'),
  exemplo('limite', '2026-12-07', 'JCP'),
  exemplo('ontem', '2026-11-29'),
  exemplo('hoje', referencia),
  exemplo('amanha', '2026-12-01'),
  { ...exemplo('sem-direito', referencia), quantidadeElegivel: 0 },
];

test('ordena pagamentos elegíveis de hoje até o sétimo dia, inclusive', () => {
  assert.deepEqual(calcularAvisos(agenda, referencia).map(x => x.id), ['hoje', 'amanha', 'limite']);
});

test('lembrete no dia inclui apenas a data de pagamento', () => {
  const avisos = calcularAvisos(agenda, referencia, { dias: 0 });
  assert.deepEqual(avisos.map(x => [x.id, x.diasAte]), [['hoje', 0]]);
});

test('cada tipo pode ser desligado e ligado sem alterar a agenda original', () => {
  const porTipo = tipos => calcularAvisos(agenda, referencia, { tipos }).map(x => x.tipo);
  assert.deepEqual(porTipo(['JCP']), ['JCP']);
  assert.deepEqual(porTipo(['Dividendo']), ['Dividendo', 'Dividendo']);
  assert.deepEqual(porTipo([]), []);
});

test('leitura pertence ao evento e continua válida depois de trocar os filtros', () => {
  const lidos = new Set(['limite']);
  const ativos = calcularAvisos(agenda, referencia, { tipos: ['JCP'], lidos });
  assert.equal(ativos.length, 1);
  assert.equal(ativos[0].lido, true);
  assert.deepEqual(calcularAvisos(agenda, referencia, { lidos }).filter(x => !x.lido).map(x => x.id), ['hoje', 'amanha']);
  assert.equal(agenda[0].lido, undefined);
});

test('valor bruto usa a quantidade elegível do evento', () => {
  assert.equal(totalBrutoCentavos({ quantidadeElegivel: 250, valorPorAcao: 0.88 }), 22000);
  assert.equal(totalBrutoCentavos({ quantidadeElegivel: 100, valorPorAcao: 0.01234567 }), 123);
});

test('recalcula direitos a partir do histórico na data-com e descarta ativos sem posição', () => {
  const posicoes = { 'PETR4/2026-11-12': 100, 'ITUB4/2026-11-16': 30 };
  const naData = (ticker, dia) => posicoes[ticker + '/' + dia] || 0;
  const direitos = obterDireitos(eventos, naData);
  assert.deepEqual(direitos.map(x => [x.ticker, x.quantidadeElegivel]), [['PETR4', 100], ['ITUB4', 30]]);
  assert.equal(totalBrutoCentavos(direitos[0]), 8200);
  assert.equal(eventos[0].quantidadeElegivel, 400);
});

test('relatório escolhe o ano pela data de pagamento, considera os doze meses e separa dividendos de JCP', () => {
  const anuncios = [
    { ...exemplo('passado', '2026-01-31'), dataCom: '2025-12-31', quantidadeElegivel: 3, valorPorAcao: 0.115 },
    { ...exemplo('futuro', '2026-12-01', 'JCP'), quantidadeElegivel: 5, valorPorAcao: 1.11111111 },
    { ...exemplo('fora-do-ano', '2027-01-04'), dataCom: '2026-12-28' },
    { ...exemplo('sem-direito', '2026-12-02'), quantidadeElegivel: 0 },
  ];
  const relatorio = resumoAnual(obterDireitos(anuncios), 2026);
  assert.equal(relatorio.meses.length, 12);
  assert.deepEqual(relatorio.meses[0], { mes: 'Jan', Dividendo: 35n, JCP: 0n });
  assert.deepEqual(relatorio.meses[1], { mes: 'Fev', Dividendo: 0n, JCP: 0n });
  assert.deepEqual(relatorio.meses[11], { mes: 'Dez', Dividendo: 0n, JCP: 556n });
  assert.deepEqual(relatorio.totais, { Dividendo: 35n, JCP: 556n });
  assert.deepEqual(relatorio.pagamentos.map(e => e.id), ['passado', 'futuro']);
});

test('total do ano soma os centavos arredondados de cada pagamento', () => {
  const evento = { ...exemplo('fracao', '2026-03-10'), quantidadeElegivel: 1, valorPorAcao: 0.005 };
  const { meses, totais } = resumoAnual([evento, { ...evento, id: 'outro' }], 2026);
  assert.equal(meses[2].Dividendo, 2n);
  assert.equal(totais.Dividendo, 2n);
});

test('carteira vazia mostra doze meses zerados e nenhum detalhe', () => {
  const relatorio = resumoAnual([], 2026);
  assert.deepEqual(relatorio.totais, { Dividendo: 0n, JCP: 0n });
  assert.equal(relatorio.meses.length, 12);
  assert.equal(relatorio.pagamentos.length, 0);
});

test('resumo anual mostra créditos de anos antigos separados dos anúncios', () => {
  const { resumoCreditos } = require('../avisos.js');
  const entradas = [
    {classe:'provento_creditado',ticker:'PETR4',data:'2023-03-20',tipo:'JCP',valorRecebido:12.45},
    {classe:'provento_creditado',ticker:'PETR4',data:'2023-03-20',tipo:'Dividendo',valorRecebido:.15},
    {classe:'provento_creditado',ticker:'ITUB4',data:'2026-12-02',tipo:'JCP',valorRecebido:8.55},
  ];
  assert.deepEqual(resumoCreditos(entradas,2023).anos,['2026','2023']);
  assert.deepEqual(resumoCreditos(entradas,2023).meses[2], {JCP:1245n,Dividendo:15n});
  assert.deepEqual(resumoCreditos(entradas,2026).totais, {JCP:855n,Dividendo:0n});
});

test('separa próximos pagamentos pelo ano da data e prazos pelo ano de cada parcela',()=>{
  const { filtrarAgenda }=require('../avisos.js');
  const pagamentos=[exemplo('um','2026-12-05'),exemplo('dois','2028-01-04','JCP'),exemplo('velho','2026-11-02')];
  const prazos=[{ticker:'CMIG4',tipo:'JCP',limites:['2025-12-31','2027-12-31','2028-12-31']}];
  const a=filtrarAgenda(pagamentos,prazos,referencia,{ano:'2028',tipo:'JCP'});
  assert.deepEqual(a.anos,['2026','2027','2028']);
  assert.deepEqual(a.pagamentos.map(e=>e.id),['dois']);
  assert.deepEqual(a.prazos.map(e=>e.limites),[['2028-12-31']]);
  assert.equal(prazos[0].limites.length,3);
  const b=filtrarAgenda(pagamentos,prazos,referencia,{ano:'2027',tipo:'Dividendo'});
  assert.deepEqual([b.pagamentos,b.prazos],[[],[]]);
});

test('anos disponíveis não dependem do filtro por tipo nem de existir valor confirmado',()=>{
  const {filtrarAgenda}=require('../avisos.js');
  const a=filtrarAgenda([exemplo('longe','2030-01-04','JCP')],[],referencia,{ano:'',tipo:'Dividendo'});
  assert.deepEqual(a.anos,['2026','2027','2028','2030']);
  assert.deepEqual(a.pagamentos,[]);
});
