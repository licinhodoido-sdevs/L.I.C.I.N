'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const L=()=>require('../linha-tempo-posicao.js');
const op=(ticker,tipo,data,quantidade=1)=>({classe:'acao',ticker,tipo,data,quantidade,preco:25});
const credito=(ticker,tipo,data,valorRecebido=7)=>({classe:'provento_creditado',ticker,tipo,data,valorRecebido});
const bal=(tipo,fim,entregueEm,escopo='consolidado')=>({tipo,fim,entregueEm,escopo,documento:'https://www.rad.cvm.gov.br/relatorio'});
test('usa a primeira compra registrada e a data real de cada evento',()=>{
 const recebido=credito('DEMO3','JCP','2026-09-01');
 const r=L().montar({ticker:'DEMO3',hoje:'2026-12-14',operacoes:[
   op('DEMO3','compra','2025-08-01'),op('DEMO3','compra','2026-07-03',2),op('DEMO3','venda','2026-10-09'),
   op('DEMO3','compra','2027-02-01'),op('ABCD3','compra','2024-01-01'),
 ],creditos:[recebido,credito('ABCD3','Dividendo','2026-06-01'),credito('DEMO3','Dividendo','2025-07-01'),
   {...recebido,classe:'provento',data:'2026-09-07'}],periodos:[
   bal('ITR','2025-06-30','2025-08-10'),
   bal('ITR','2026-09-30','2026-11-10','individual'),
   bal('ITR','2026-09-30','2026-11-11'),
   bal('ITR','2026-09-30','2026-11-11'),
   bal('4T','2025-12-31','2026-03-01'),
   bal('DFP','2023-12-31','2024-04-01'),
   bal('DFP','2025-12-31',null),
 ]});
 assert.equal(r.primeiraCompra,'2025-08-01');
 assert.deepEqual(r.itens.map(e=>[e.tipo,e.data]),[
  ['balanco','2026-11-11'],['venda','2026-10-09'],['JCP','2026-09-01'],
  ['compra','2026-07-03'],['balanco','2025-08-10'],['compra','2025-08-01'],
 ]);
 assert.equal(r.itens[0].fim,'2026-09-30');
});
test('reconhece classes do mesmo emissor e o código antigo da ISA, sem juntar empresas parecidas',()=>{
 const r=L().montar({ticker:'ISAE4',hoje:'2026-12-14',porTicker:{ISAE4:'X',ISAE3:'X',ISAB3:'Y'},operacoes:[
   op('TRPL4','compra','2024-01-03'),op('ISAE3','compra','2026-01-01'),op('ISAB3','compra','2023-01-01'),
 ],creditos:[credito('TRPL4','Dividendo','2024-05-01')]});
 assert.equal(r.primeiraCompra,'2024-01-03');
 assert.deepEqual(r.itens.map(e=>e.ticker),['ISAE3','TRPL4','TRPL4']);
});
test('não inventa início sem compra registrada nem apresenta datas inválidas',()=>{
 const r=L().montar({ticker:'DEMO3',hoje:'2026-12-14',operacoes:[op('DEMO3','compra','2026-02-30')],
   creditos:[credito('DEMO3','JCP','2026-01-01')],periodos:[bal('DFP','2024-12-31','2025-04-01')]});
 assert.deepEqual(r,{primeiraCompra:null,itens:[]});
});
