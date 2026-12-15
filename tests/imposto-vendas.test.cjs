const test=require('node:test'),assert=require('node:assert/strict');
const I=()=>require('../imposto-vendas.js');
const caso={periodo:'2026-11',vendas:100000,custo:79900,taxas:100,irrf:0,prejuizo:0,acumulado:0,escopo:true};
test('calcula sobre ganho líquido e confirma prazo na agenda oficial, sem presumir pagamento',()=>{
 const r=I().calcular(caso);
 assert.equal(r.resultado,20000);assert.equal(r.base,20000);assert.equal(r.recolher,3000);
 assert.equal(r.vencimento.data,'2026-12-30');
 assert.match(r.vencimento.fonte,/receitafederal/);
});
test('isenta operação comum no limite; não produz prazo exato sem fonte',()=>{
 const r=I().calcular({...caso,periodo:'2026-12',vendas:20000,custo:10000});
 assert.equal(r.isento,true);assert.equal(r.recolher,0);
 assert.equal(r.vencimento.data,null);
});
test('bloqueia escopo e lacunas e considera mínimo da guia',()=>{
 assert.equal(I().calcular({...caso,irrf:null}).total,null);
 assert.equal(I().calcular({...caso,escopo:false}).total,null);
 const r=I().calcular({...caso,vendas:20100,custo:19995});
 assert.equal(r.total,.75);assert.equal(r.recolher,0);
});
