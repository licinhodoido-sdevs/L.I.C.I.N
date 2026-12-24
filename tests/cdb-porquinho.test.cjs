const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../renda-fixa.js');
const lotes=[
{id:'primeiro',data:'2026-12-22',principal:2800,vencimento:'2028-12-12'},
{id:'segundo',data:'2026-12-23',principal:4000,vencimento:'2028-12-12'}
];
const saldo={dataValor:'2026-12-23',valorBruto:6800.96};
test('segundo aporte do mesmo Porquinho aumenta principal sem virar rendimento',()=>{
 const r=R.resumirPorquinho(lotes,saldo);
 assert.equal(r.principal,6800);
 assert.equal(r.bruto,6800.96);
 assert.equal(r.rendimento,0.96);
 assert.equal(r.ir,null);
 assert.equal(r.iof,null);
 assert.equal(r.liquido,null);
 assert.equal(lotes[0].data,'2026-12-22');
});
test('saldos separados por lote permitem calcular tributos sem adivinhar a distribuição',()=>{
 const registros=lotes.map((l,i)=>({...l,classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',dataValor:saldo.dataValor,valorBruto:i?4000:2800.96}));
 const r=R.resumirPorquinho(registros,saldo);
 assert.equal(r.rendimento,0.96);
 assert.equal(r.iof,0.92);
 assert.equal(r.ir,0.01);
 assert.equal(r.liquido,6800.03);
 assert.equal(R.resumirPorquinho(registros,{...saldo,valorBruto:6801}).ir,null);
});
test('não aceita lote duplicado, data futura ou valor inválido',()=>{
 assert.throws(()=>R.resumirPorquinho([lotes[0],lotes[0]],saldo),/duplicado/);
 assert.throws(()=>R.resumirPorquinho([{...lotes[0],data:'2026-12-24'}],saldo),/data/i);
 assert.throws(()=>R.resumirPorquinho([{...lotes[0],principal:0}],saldo),/principal/i);
 assert.throws(()=>R.resumirPorquinho(lotes,{...saldo,valorBruto:-1}),/saldo/i);
});
