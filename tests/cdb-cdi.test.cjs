const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../renda-fixa.js');
test('100% CDI usa taxa diária de referência e mantém projeção separada do saldo confirmado',()=>{
 const o={saldoBruto:1000,percentualCdi:100,taxaCdiDiaria:0.05,diasUteis:2,dataTaxa:'2026-12-22'};
 assert.deepEqual(R.estimarCdi(o),{saldoConfirmado:1000,saldoEstimado:1001,rendimentoEstimado:1,dataTaxa:'2026-12-22',diasUteis:2});
 assert.equal(R.estimarCdi({...o,percentualCdi:80}).saldoEstimado,1000.8);
 assert.equal(R.estimarCdi({...o,percentualCdi:120}).saldoEstimado,1001.2);
 assert.equal(o.saldoBruto,1000);
});
test('não inventa estimativa quando taxa, percentual ou dias úteis são desconhecidos',()=>{
 const o={saldoBruto:1000,percentualCdi:100,taxaCdiDiaria:0.05,diasUteis:2,dataTaxa:'2026-12-22'};
 for(const campo of ['percentualCdi','taxaCdiDiaria','diasUteis','dataTaxa'])assert.equal(R.estimarCdi({...o,[campo]:null}),null);
 assert.equal(R.estimarCdi({...o,diasUteis:0}).saldoEstimado,1000);
 assert.equal(R.estimarCdi({...o,diasUteis:-1}),null);
 assert.equal(R.estimarCdi({...o,percentualCdi:-1}),null);
});

test('busca a taxa CDI oficial mais recente sem aceitar data futura ou inválida',()=>{
 const taxas=[['2026-12-21',0.05],['2026-12-22',0.050788],['2026-12-25',0.1],['2026-12-23',null]];
 assert.deepEqual(R.taxaCdiRecente(taxas,'2026-12-24'),{dataTaxa:'2026-12-22',taxaCdiDiaria:0.050788});
 assert.equal(R.taxaCdiRecente(taxas,'2026-12-20'),null);
 assert.equal(R.taxaCdiRecente([], '2026-12-24'),null);
});
