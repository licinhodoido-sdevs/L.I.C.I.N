const test=require('node:test'),assert=require('node:assert/strict');
const I=()=>require('../imposto-vendas.js');
const caso={periodo:'2026-11',vendas:100000,custo:79900,taxas:100,irrf:0,prejuizo:0,acumulado:0,escopo:true};
test('calcula sobre ganho líquido e confirma prazo na agenda oficial, sem presumir pagamento',()=>{
 const r=I().calcular(caso);
 assert.equal(r.resultado,20000);assert.equal(r.base,20000);assert.equal(r.recolher,3000);
 assert.equal(r.vencimento.data,'2026-12-30');
 assert.match(r.vencimento.fonte,/receitafederal/);
});
test('confirma o prazo oficial de dezembro de 2026 e a isenção no limite',()=>{
 const r=I().calcular({...caso,periodo:'2026-12',vendas:20000,custo:10000});
 assert.equal(r.isento,true);assert.equal(r.recolher,0);
 assert.equal(r.vencimento.data,'2027-01-29');
 assert.equal(r.vencimento.fonte,'https://www.gov.br/receitafederal/pt-br/assuntos/agenda-tributaria/2027/Janeiro/dia-29-01-2027');
});
test('mantém isenção no limite sem inventar prazo para janeiro',()=>{
 const r=I().calcular({...caso,periodo:'2027-01',vendas:20000,custo:10000});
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

test('barra soma vendas brutas de ações do mês em centavos, sem exigir taxas, custo ou resultado',()=>{
 const ops=[mov('2026-11-10','venda','ITUB4',500,26,undefined,null),mov('2026-11-11','venda','ABEV3',10,18.25),
  mov('2026-11-12','compra','ITUB4',1,10),mov('2026-11-10','venda','BOVA11',1,400,'etf'),
  mov('2026-11-10','venda','HGLG11',1,21,'fii'),mov('2026-11-10','venda','AAPL34',1,50,'bdr'),
  mov('2026-10-31','venda','ABEV3',500,130)];
 assert.deepEqual(I().progressoVendas(ops,'2026-11','acoes'),{
   estado:'registrado',vendas:13182.5,limite:20000,restante:6817.5,excedente:0
 });
 assert.equal(I().progressoVendas(ops,'2026-11','fii').estado,'fora');
 assert.equal(I().progressoVendas(null,'2026-11','acoes').estado,'sem_conta');
});
test('barra distingue zero registrado, limite exato e um centavo a mais',()=>{
 const ops=[mov('2026-11-01','venda','ITUB4',1000,20)];
 assert.equal(I().progressoVendas(ops,'2026-10','acoes').vendas,0);
 assert.equal(I().progressoVendas(ops,'2026-11','acoes').excedente,0);
 assert.equal(I().progressoVendas(ops,'2026-11','acoes').restante,0);
 assert.equal(I().progressoVendas([...ops,mov('2026-11-05','venda','ABEV3',1,.01)],'2026-11','acoes').excedente,.01);
 assert.equal(I().progressoVendas(ops,'2025-11','acoes').estado,'fora');
});
test('barra não assume que vendas ambíguas são comuns, nem que preço inválido é zero',()=>{
 const v=mov('2026-11-01','venda','ITUB4',1000,20);
 for(const ops of [[v,mov(v.data,'compra',v.ticker,1,15)], [{...v,preco:0}], [{...v,ticker:'TAEE11'}], [{...v,modalidade:'day_trade'}]]) {
   const r=I().progressoVendas(ops,'2026-11','acoes');
   assert.equal(r.estado,'conferir');assert.ok(r.motivo);assert.equal(r.vendas,undefined);
 }
});
