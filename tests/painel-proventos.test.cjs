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
 assert.deepEqual(x.meses[11],{mes:'2026-12',recebido:1060,previsto:169,previstoLiquido:0,previsoesSemLiquido:1});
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
test('empilha líquido previsto só quando houver hipótese de IRRF sustentada',()=>{
 const f=require('../avisos.js').painelProventos;
 const fonteRi='https://ri.cemig.com.br/docs/Aviso-aos-Acionistas-Cemig-2026-12-14-zFn6kzBP.pdf';
 const comum={tipo:'JCP',dataCom:'2025-12-23',pagamento:'2026-12-30',valorPorAcao:.2,quantidadeElegivel:100,oficial:true};
 const x=f([recebido('2026-12-07','DEMO3',30)],[
  {...comum,ticker:'CMIG4',aprovadoEm:'2025-12-18',fonteRi},
  {...comum,ticker:'ISAE4',aprovadoEm:'2026-12-10'},
  {...comum,ticker:'DEMO3',aprovadoEm:'2025-12-18',fonteRi}
 ],'2026-12-15','2026');
 assert.equal(x.meses[11].recebido,3000);
 assert.equal(x.meses[11].previsto,6000);
 assert.equal(x.meses[11].previstoLiquido,3350);
 assert.equal(x.meses[11].previsoesSemLiquido,1);
 assert.deepEqual(Object.fromEntries(x.detalhes.filter(e=>e.status==='previsto').map(e=>[e.ticker,e.valorLiquido])),{CMIG4:1700,ISAE4:1650,DEMO3:null});
});
test('dividendos oficiais usam o limite por emissor/mês e não presumem fonte manual',()=>{
 const f=require('../avisos.js').painelProventos;
 const e={tipo:'Dividendo',dataCom:'2026-10-01',pagamento:'2026-12-30',valorPorAcao:5,quantidadeElegivel:5000,oficial:true};
 const d=f([],[
  {...e,ticker:'DEMO3'},{...e,ticker:'DEMO4',quantidadeElegivel:5001},
  {...e,ticker:'TEST3',quantidadeElegivel:10000},
  {...e,ticker:'OUTR3',oficial:false}
 ],'2026-12-15','2026').detalhes;
 assert.deepEqual(Object.fromEntries(d.map(e=>[e.ticker,e.valorLiquido])),{DEMO3:null,DEMO4:null,TEST3:5000000,OUTR3:null});
});
test('parcela da ISA usa o ano comprovado e arredonda após aplicar retenção ao valor integral',()=>{
 const f=require('../avisos.js').painelProventos;
 const e={ticker:'ISAE4',tipo:'JCP',oficial:true,dataCom:'2026-12-10',pagamento:'2026-12-22',valorPorAcao:.302575,
  quantidadeElegivel:9,fonteRi:'https://ri.isaenergiabrasil.com.br/pt/informacoes-financeiras/remuneracao-aos-acionistas'};
 const r=f([], [e], '2026-12-15','2026').detalhes[0];
 assert.equal(r.valor,272);
 assert.equal(r.valorLiquido,225);
 const proximo=f([],[{...e,pagamento:'2027-01-08',aprovadoEm:'2026-12-10'}],'2026-12-15','2027');
 assert.equal(proximo.meses[0].previsoesSemLiquido,1);
 assert.equal(proximo.detalhes[0].valor,272);
 assert.equal(proximo.detalhes[0].valorLiquido,null);
});
test('não duplica valor líquido inequivocamente recebido hoje e mantém outros anúncios para conferência',()=>{
 const f=require('../avisos.js').painelProventos;
 const hoje='2026-12-15',e={ticker:'TEST3',tipo:'JCP',oficial:true,dataCom:'2026-12-10',
  aprovadoEm:'2026-12-07',pagamento:hoje,valorPorAcao:.2,quantidadeElegivel:100};
 const c=recebido(hoje,'TEST3',16.5);
 const r=f([c],[e],hoje,'2026');
 assert.deepEqual(r.detalhes.map(e=>e.status),['recebido']);
 const ambigua=f([c],[e,{...e,valorPorAcao:.3}],hoje,'2026');
 assert.equal(ambigua.meses[11].previsoesSemLiquido,2);
 assert.equal(ambigua.meses[11].previstoLiquido,0);
 assert.equal(ambigua.meses[11].previsto,5000);
});
