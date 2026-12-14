const test=require('node:test'),assert=require('node:assert/strict');
const R=()=>require('../renda-proventos.js');
const compra=(data)=>({classe:'acao',ticker:'TEST3',tipo:'compra',data,quantidade:100,preco:100,taxas:0});
const cred=(data,valorRecebido)=>({classe:'provento_creditado',ticker:'TEST3',tipo:'JCP',data,valorRecebido});
test('aporte na última data pesa um dia e pagamentos futuros não entram',()=>{
 const r=R().anual([compra('2025-12-10'),compra('2026-01-10')],[cred('2026-01-10',660),cred('2026-01-11',10000)],2026,'2026-01-10');
 assert.equal(r.custoMedio,11000);assert.equal(r.creditado,660);assert.equal(r.taxa,.06);assert.equal(r.acumulado,true);
});
test('sem base não produz porcentagem e ano fechado inclui saldo anterior',()=>{
 assert.equal(R().anual([], [cred('2026-01-10',100)],2026,'2026-12-14').taxa,null);
 const r=R().anual([compra('2023-09-01')],[cred('2024-01-10',600)],2024,'2026-12-14');
 assert.equal(r.custoMedio,10000);assert.equal(r.taxa,.06);assert.equal(r.acumulado,false);
});
test('aporte inexistente dá zero de média; previsão não é crédito',()=>{
 assert.equal(R().anual([], [{...cred('2026-01-10',100),classe:'provento'}],2026,'2026-12-14').creditado,0);
});
