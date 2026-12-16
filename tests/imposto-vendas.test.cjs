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
const mov=(data,tipo,ticker,quantidade,preco,segmento,taxas=0)=>({classe:'acao',data,tipo,ticker,quantidade,preco,segmento,taxas});
const vendas=[mov('2026-01-10','compra','ITUB4',1000,20),mov('2026-11-10','venda','ITUB4',500,26),mov('2026-11-15','venda','ITUB4',500,26)];
const conferido={escopo:true,irrf:0,prejuizo:0,acumulado:0};
test('acompanha o mês inteiro; o valor bruto do imposto não é apresentado como DARF',()=>{
 const r=I().acompanhar(vendas,'2026-11','acoes');
 assert.equal(r.estado,'conferir');assert.equal(r.bruto,900);
 assert.equal(r.valores.vendas,26000);assert.equal(r.resultado,undefined);
 assert.equal(I().acompanhar(vendas,'2026-11','acoes',conferido).resultado.recolher,900);
});
test('distingue mês zerado, mês sem operação e taxa desconhecida',()=>{
 const z=I().acompanhar(vendas.slice(0,2),'2026-11','acoes',conferido);
 assert.equal(z.estado,'zero');assert.equal(z.resultado.recolher,0);
 assert.equal(I().acompanhar(vendas,'2026-10','acoes').estado,'sem_vendas');
 assert.equal(I().acompanhar([vendas[0],{...vendas[1],taxas:null}],'2026-11','acoes',conferido).estado,'conferir');
 assert.equal(I().acompanhar(null,'2026-11','acoes').estado,'sem_conta');
});
test('não classifica mistura de grupos, day trade ou ano sem regras como imposto zero',()=>{
 const m=I().acompanhar([...vendas,mov('2026-01-01','compra','BFFF39',10,50,'bdr'),mov('2026-11-10','venda','BFFF39',10,60,'bdr')],'2026-11','acoes');
 assert.equal(m.estado,'conferir');assert.equal(m.valores,undefined);
 const dia=I().acompanhar([vendas[0],vendas[1],mov('2026-11-10','compra','ITUB4',1,26)],'2026-11','acoes',conferido);
 assert.equal(dia.estado,'conferir');
 const fora=I().acompanhar([vendas[0],{...vendas[1],data:'2025-11-04'}],'2025-11','acoes',conferido);
 assert.equal(fora.estado,'conferir');assert.equal(fora.bruto,undefined);
});
test('2027 mantém a simulação mensal sem inventar uma data exata de vencimento',()=>{
 const r=I().calcular({...caso,periodo:'2027-11'});
 assert.equal(r.recolher,3000);assert.equal(r.vencimento.data,null);
 assert.ok(I().calcular({...caso,periodo:'2028-01'}).recolher>0);
 assert.equal(I().calcular({...caso,periodo:'2025-11'}).total,null);
});
