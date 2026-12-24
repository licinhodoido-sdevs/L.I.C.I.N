const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../renda-fixa.js');
test('rendimento confirmado diário exclui aporte e resgate bruto, sem apagar o histórico',()=>{
 const saldos=[{data:'2026-12-21',valorBruto:1000},{data:'2026-12-22',valorBruto:1501},{data:'2026-12-23',valorBruto:1302}];
 const movimentos=[{id:'a',data:'2026-12-22',tipo:'aporte',valorBruto:500},{id:'b',data:'2026-12-23',tipo:'resgate',valorBruto:200}];
 const r=R.serieRendimentoConfirmado(saldos,movimentos,true);
 assert.deepEqual(r.intervalos,[{de:'2026-12-21',ate:'2026-12-22',rendimento:1,diario:true},{de:'2026-12-22',ate:'2026-12-23',rendimento:1,diario:true}]);
 assert.deepEqual(r.meses,[{mes:'2026-12',rendimento:2,parcial:true}]);
});
test('intervalo entre vários dias não inventa rendimento diário nem atribui ganho de dois meses a um só',()=>{
 const saldos=[{data:'2026-11-28',valorBruto:1000},{data:'2026-12-02',valorBruto:1004},{data:'2026-12-04',valorBruto:1006}];
 const r=R.serieRendimentoConfirmado(saldos,[],true);
 assert.equal(r.intervalos[0].diario,false);
 assert.equal(r.intervalos[0].rendimento,4);
 assert.deepEqual(r.meses,[{mes:'2026-12',rendimento:2,parcial:true}]);
});
test('sem cobertura comprovada dos movimentos não apresenta ganho confirmado',()=>{
 const saldos=[{data:'2026-12-21',valorBruto:1000},{data:'2026-12-22',valorBruto:1501}];
 assert.deepEqual(R.serieRendimentoConfirmado(saldos,[],false),{intervalos:[],meses:[]});
});
