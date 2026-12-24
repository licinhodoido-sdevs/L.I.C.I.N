const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../renda-fixa.js');
const base={lotes:[{id:'a',data:'2026-12-22',principal:2800,vencimento:'2028-12-12',percentualCdi:100}],saldos:[{data:'2026-12-22',valorBruto:2800.96}],resgates:[]};
test('novo aporte no mesmo registro preserva lote anterior e saldo histórico',()=>{
 const h=R.registrarMovimentoCdb(base,{tipo:'aporte',id:'b',data:'2026-12-23',principal:4000,vencimento:'2028-12-12',percentualCdi:105},{data:'2026-12-23',valorBruto:6800.96});
 assert.equal(h.lotes.length,2);assert.equal(h.saldos.length,2);
 assert.equal(base.lotes.length,1);
 const antes=R.consolidarHistoricoCdb(h,'2026-12-22');
 assert.equal(antes.principal,2800);assert.equal(antes.bruto,2800.96);
 const depois=R.consolidarHistoricoCdb(h,'2026-12-23');
 assert.equal(depois.principal,6800);assert.equal(depois.bruto,6800.96);assert.equal(depois.rendimento,0.96);
 assert.equal(depois.iof,null);
 assert.equal(h.lotes[1].percentualCdi,105);
});
test('resgate parcial baixa apenas o principal retirado e preserva ganho realizado líquido',()=>{
 const h=R.registrarMovimentoCdb(base,{tipo:'resgate',id:'r',data:'2026-12-23',valorBruto:1000.50,valorLiquido:1000.30,alocacoes:[{loteId:'a',principal:1000}]},{data:'2026-12-23',valorBruto:1800.46});
 const r=R.consolidarHistoricoCdb(h,'2026-12-23');
 assert.equal(r.principal,1800);assert.equal(r.bruto,1800.46);assert.equal(r.rendimento,0.46);assert.equal(r.realizadoLiquido,0.30);
 assert.throws(()=>R.registrarMovimentoCdb(base,{tipo:'resgate',id:'r',data:'2026-12-23',valorBruto:3000,valorLiquido:3000,alocacoes:[{loteId:'a',principal:3000}]},{data:'2026-12-23',valorBruto:0}),/principal/i);
});
test('não presume saldo pós aporte se a observação está ausente ou é de outra data',()=>{
 assert.throws(()=>R.registrarMovimentoCdb(base,{tipo:'aporte',id:'b',data:'2026-12-23',principal:500,vencimento:'2028-12-12'},null),/saldo/i);
 assert.throws(()=>R.registrarMovimentoCdb(base,{tipo:'aporte',id:'b',data:'2026-12-23',principal:500,vencimento:'2028-12-12'},{data:'2026-12-22',valorBruto:3300.96}),/saldo/i);
});

test('registro agrupado continua com o mesmo identificador e fornece totais ao painel antigo sem duplicar',()=>{
 const antigo={id:'cdb-id',classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',data:'2026-12-22',principal:2800,valorBruto:2800.96,dataValor:'2026-12-22',vencimento:'2028-12-12',percentualCdi:100,finalidade:'caixa_tatico'};
 const novo=R.reaplicarCdb(antigo,{tipo:'aporte',id:'b',data:'2026-12-23',principal:4000,vencimento:'2028-12-12',percentualCdi:105},{data:'2026-12-23',valorBruto:6800.96});
 assert.equal(novo.id,antigo.id);
 assert.equal(novo.principal,6800);assert.equal(novo.valorBruto,6800.96);assert.equal(novo.historicoCdb.lotes.length,2);
 assert.equal(novo.percentualCdi,undefined);
 assert.equal(R.calcular(novo).rendimento,0.96);
 assert.equal(R.separarSaldos([{operacao:novo,calculo:R.calcular(novo)}]).total,6800.96);
 assert.throws(()=>R.calcular({...novo,principal:4000}),/inconsist/i);
 assert.equal(antigo.principal,2800);
});
