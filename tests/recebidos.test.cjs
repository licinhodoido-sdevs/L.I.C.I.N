const test=require('node:test'),assert=require('node:assert/strict');
const R=()=>require('../recebidos.js');
test('soma o valor creditado sem descontar IRRF novamente',()=>{
 const s=R().resumo([
 {classe:'provento_creditado',ticker:'DEMO3',data:'2026-09-08',tipo:'JCP',valorRecebido:12.13},
 {classe:'provento_creditado',ticker:'DEMO3',data:'2026-02-02',tipo:'Dividendo',valorRecebido:31.13},
 {classe:'provento_creditado',ticker:'DEMO3',data:'2025-02-02',tipo:'Dividendo',valorRecebido:400},
 {classe:'provento',ticker:'DEMO3',data:'2026-02-02',tipo:'Dividendo',valorRecebido:500},
 ],'2026');
 assert.deepEqual(s.totais,{JCP:1213,Dividendo:3113});assert.equal(s.itens.length,2);
});
test('exclui valores ou datas inválidas e filtra ativo sem vincular corretora',()=>{
 const make=(ticker,data,valorRecebido)=>({classe:'provento_creditado',tipo:'JCP',ticker,data,valorRecebido});
 const dados=[make('DEMO3','2026-02-30',1),make('TEST4','2026-01-05',1),make('DEMO3','2026-01-03',2.025),make('DEMO3','2026-01-02',3.78)];
 assert.deepEqual(R().resumo(dados,'2026','DEMO3').totais,{JCP:378,Dividendo:0});
});

test('agrupa créditos por empresa no ano, diferencia os dois BPs e exclui anúncios',()=>{
  const { porEmpresa }=require('../recebidos.js');
  const crédito=(ticker,tipo,data,valorRecebido)=>({classe:'provento_creditado',ticker,tipo,data,valorRecebido});
  const v=porEmpresa([
    crédito('TRPL4','Dividendo','2025-01-03',3.50),
    crédito('ISAE4','JCP','2025-02-01',1.50),
    crédito('BBAS3','JCP','2025-02-01',2.00),
    crédito('BBSE3','Dividendo','2025-04-01',3.00),
    crédito('BBAS3','JCP','2024-04-01',400),
    {...crédito('ISAE4','JCP','2025-12-01',100),classe:'provento'},
  ],'2025');
  assert.deepEqual(v.map(e=>[e.ticker,e.Dividendo,e.JCP,e.total,e.fatia]),[
    ['ISAE4',350,150,500,.5],['BBSE3',300,0,300,.3],['BBAS3',0,200,200,.2],
  ]);
  assert.deepEqual(v[0].tickers,['ISAE4','TRPL4']);
  assert.deepEqual(porEmpresa([],2025),[]);
});
