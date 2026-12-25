const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../renda-fixa.js');
const a={id:'a',classe:'renda_fixa',produto:'CDB',emissor:'Banco fictício',data:'2026-12-22',principal:2800,valorBruto:2800.96,dataValor:'2026-12-22',vencimento:'2028-12-12',percentualCdi:100};
const b={...a,id:'b',data:'2026-12-23',principal:4000,valorBruto:6800.96,dataValor:'2026-12-23',percentualCdi:105};
test('vincular dois aportes legados mantém saldo mais recente, lotes e histórico',()=>{
 const c=R.vincularCdbs(a,b);
 assert.equal(c.id,'a');assert.equal(c.principal,6800);assert.equal(c.valorBruto,6800.96);
 assert.equal(R.calcular(c).rendimento,0.96);assert.deepEqual(c.historicoCdb.lotes.map(l=>l.id),['a','b']);
 assert.equal(c.historicoCdb.saldos.length,2);assert.equal(c.percentualCdi,undefined);
 assert.equal(a.valorBruto,2800.96);assert.equal(b.principal,4000);
});
test('vincular saldo em mesma data usa a fonte selecionada mais recente e mantém os dois aportes',()=>{
 const c=R.vincularCdbs(a,{...b,data:a.data,dataValor:a.data});
 assert.equal(c.historicoCdb.saldos.length,1);assert.equal(c.valorBruto,6800.96);assert.equal(c.principal,6800);
});
test('vínculo não presume que bancos distintos ou ordem invertida correspondem ao mesmo CDB',()=>{
 assert.throws(()=>R.vincularCdbs(a,{...b,emissor:'Outro banco'}),/mesmo/i);
 assert.throws(()=>R.vincularCdbs(b,a),/data|ordem/i);
 assert.throws(()=>R.vincularCdbs(a,a),/mesmo|distinto/i);
});
test('corrigir aporte em resgate altera apenas o movimento escolhido e mantém os snapshots',()=>{
 const entrada={...b,principal:1000,valorBruto:3800.96};
 const c=R.vincularCdbs(a,entrada);
 const novo=R.corrigirMovimentoCdb(c,'b',{tipo:'resgate',id:'b',data:b.data,valorBruto:1000,valorLiquido:999.50,alocacoes:[{loteId:'a',principal:1000}]},{data:b.data,valorBruto:1800.96});
 assert.equal(novo.principal,1800);assert.equal(novo.valorBruto,1800.96);
 assert.deepEqual(novo.historicoCdb.lotes.map(l=>l.id),['a']);assert.equal(novo.historicoCdb.resgates[0].id,'b');
 assert.equal(novo.historicoCdb.saldos[0].valorBruto,2800.96);assert.equal(c.principal,3800);
 const volta=R.corrigirMovimentoCdb(novo,'b',{tipo:'aporte',id:'b',data:b.data,principal:1000,vencimento:b.vencimento},{data:b.data,valorBruto:3800.96});
 assert.equal(volta.principal,3800);
});
test('não corrigir primeira aplicação em resgate sem principal anterior ou movimento de data diferente',()=>{
 const c=R.vincularCdbs(a,b);
 assert.throws(()=>R.corrigirMovimentoCdb(c,'a',{tipo:'resgate',id:'a',data:a.data,valorBruto:100,valorLiquido:100,alocacoes:[{loteId:'b',principal:100}]},{data:a.data,valorBruto:2700}),/principal/i);
 assert.throws(()=>R.corrigirMovimentoCdb(c,'b',{tipo:'aporte',id:'b',data:a.data,principal:200,vencimento:b.vencimento},{data:a.data,valorBruto:3000}),/data/i);
});
test('terceiro aporte após conciliação legada aumenta apenas principal e saldo bruto',()=>{
 const primeiro={...a,principal:2766.14,valorBruto:2767.10};
 const segundo={...b,principal:3936.50,valorBruto:6703.60};
 const vinculado=R.vincularCdbs(primeiro,segundo);
 const terceiro=R.reaplicarCdb(vinculado,{tipo:'aporte',id:'c',data:'2026-12-24',principal:1000,vencimento:'2028-12-12'},{data:'2026-12-24',valorBruto:7703.60});
 assert.equal(terceiro.id,'a');assert.equal(terceiro.principal,7702.64);assert.equal(terceiro.valorBruto,7703.60);
 assert.equal(R.calcular(terceiro).rendimento,0.96);assert.equal(terceiro.historicoCdb.lotes.length,3);
 assert.equal(vinculado.valorBruto,6703.60);
});
