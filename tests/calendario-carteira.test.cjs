'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { reunir, buscarBalancos } = require('../calendario-carteira');
const cvm = 'https://www.rad.cvm.gov.br/doc';
const ri = 'https://ri.exemplo.com/aviso';
const hoje = '2026-12-15';
const acao = {ticker:'CXSE3',tipo:'Dividendo',pagamento:'2027-01-13',fonteRi:ri,dataCom:'2027-01-04',valorPorAcao:.36};
test('ordena os pagamentos anunciados e balanços publicados só das posições abertas',()=>{
  const rows = reunir({ativos:['CXSE3'],hoje,balancos:[{ticker:'CXSE3',data:'2027-02-03',titulo:'Resultado anual (DFP)',url:cvm}],
    eventos:[acao,acao,{...acao,pagamento:'2026-12-14'},{...acao,ticker:'CMIG4'},{...acao,fonteRi:undefined,oficial:true}]});
  assert.deepEqual(rows.map(r=>[r.data,r.tipo,r.url]),[['2027-01-13','Dividendo',ri],['2027-02-03','Balanço',cvm]]);
});
test('não chama estimativas, links inseguros ou datas inválidas de oficiais',()=>{
  assert.deepEqual(reunir({ativos:['CXSE3'],hoje,balancos:[{ticker:'CXSE3',data:'2027-02-30',url:cvm},{ticker:'CXSE3',data:'2027-02-03',url:'javascript:evil'}],
    eventos:[{...acao,tipo:'Estimativa'},{...acao,fonteRi:undefined,oficial:true}]}),[]);
});
test('não junta parcelas distintas quando o valor por ação também difere',()=>{
  assert.equal(reunir({ativos:['CXSE3'],hoje,eventos:[acao,{...acao,valorPorAcao:.71}]}).length,2);
});
test('busca calendários publicados uma vez por emissor e não inventa datas se falta cobertura',async()=>{
  const chamadas=[];
  const r=await buscarBalancos(['CXSE3','CXSE4','CMIG4'],async caminho=>{
    chamadas.push(caminho);
    if (caminho==='dados/empresas.json') return {tickers:{CXSE3:'1',CXSE4:'1',CMIG4:'2'},empresas:{1:{codigoCvm:9},2:{codigoCvm:8}}};
    if (caminho==='dados/comunicados/9.json') return {divulgacoes:[{data:'2027-02-03',titulo:'Resultado anual (DFP)',url:cvm,tipo:'Calendário de Eventos Corporativos'}]};
    throw Error('Indisponível');
  });
  assert.deepEqual(chamadas.sort(),['dados/comunicados/8.json','dados/comunicados/9.json','dados/empresas.json']);
  assert.deepEqual(r.map(e=>e.ticker),['CXSE3/CXSE4']);
});

