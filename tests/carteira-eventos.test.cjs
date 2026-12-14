const test=require('node:test'), assert=require('node:assert/strict');
const {calcular}=require('../carteira.js');
const ac=(data,tipo,ticker,quantidade,preco,taxas=0)=>({data,tipo,ticker,quantidade,preco,taxas});
test('troca de código transporta o custo; custo ausente não vira ganho líquido',()=>{
 const r=calcular([ac('2025-01-01','compra','DEMO3',10,3,null),{classe:'evento_acao',data:'2025-02-01',tipo:'troca_codigo',ticker:'DEMO3',destino:'DEMO4',quantidade:10},ac('2025-02-02','venda','DEMO4',3,4)],{DEMO4:5});
 const p=r.posicoes.find(x=>x.ticker==='DEMO4');assert.equal(p.quantidade,7);assert.equal(p.precoMedio,3);assert.equal(p.valor,35);assert.equal(p.custoIncompleto,true);
});
test('grupamento e fração preservam o saldo sem criar compra fictícia',()=>{
 const r=calcular([ac('2025-01-01','compra','DEMO3',142,1),{classe:'evento_acao',data:'2025-02-01',tipo:'grupamento',ticker:'DEMO3',quantidadeAnterior:142,quantidadePosterior:2.84},{classe:'evento_acao',data:'2025-02-02',tipo:'fracao',ticker:'DEMO3',quantidade:.84},ac('2025-02-04','venda','DEMO3',2,70)],{});
 assert.equal(r.posicoes[0].quantidade,0);assert.equal(r.posicoes[0].realizado,40);
});
test('bonificação sem custo informado mantém a quantidade e marca o custo aproximado',()=>{
 const r=calcular([ac('2025-01-01','compra','DEMO3',10,2),{classe:'evento_acao',data:'2025-02-01',tipo:'bonificacao',ticker:'DEMO3',quantidade:2,custoFiscal:null}],{DEMO3:3});
 assert.equal(r.posicoes[0].quantidade,12);assert.equal(r.posicoes[0].custoIncompleto,true);
});
