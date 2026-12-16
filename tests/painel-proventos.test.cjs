const {test}=require('node:test');
const assert=require('node:assert/strict');
const recebido=(data,ticker,valorRecebido)=>({classe:'provento_creditado',tipo:'JCP',data,ticker,valorRecebido});
test('separa créditos líquidos de anúncios futuros brutos e ignora créditos futuros',()=>{
 const f=require('../avisos.js').painelProventos;
 const anuncios=[
   {pagamento:'2026-12-15',ticker:'CMIG4',tipo:'JCP',dataCom:'2026-10-10',valorPorAcao:.154,quantidadeElegivel:11},
   {pagamento:'2026-12-02',ticker:'CMIG4',tipo:'JCP',valorPorAcao:6,quantidadeElegivel:2},
 ];
 const x=f([recebido('2026-12-07','ISAE4',10.6),recebido('2026-12-20','ISAE4',99)],anuncios,'2026-12-15','2026');
 assert.deepEqual(x.meses[11],{mes:'2026-12',recebido:1060,previsto:169});
 assert.deepEqual(x.detalhes.map(i=>i.status),['previsto','recebido']);
 assert.equal(x.detalhes[1].dataCom,undefined);
});
test('calcula últimos 12 meses inclusive mês atual e agrupa códigos por empresa',()=>{
 const f=require('../avisos.js').painelProventos;
 const x=f([recebido('2025-12-05','CMIG4',3),recebido('2026-01-02','TAEE3',6),recebido('2026-05-09','TAEE11',6),recebido('2026-12-04','ISAE4',12)],[],'2026-12-15','2025');
 assert.equal(x.resumo.totalHistorico,2700);
 assert.equal(x.resumo.total12,2400);
 assert.equal(x.resumo.media12,200);
 assert.deepEqual(x.empresas.map(e=>[e.ticker,e.fatia]),[['ISAE4',.5],['TAEE3',.5]]);
 assert.equal(x.meses[11].recebido,300);
});
