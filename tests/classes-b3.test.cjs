const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../carteira.js'), I=require('../imposto-vendas.js'), X=require('../exportacao-anual.js');
const op=(segmento,ticker,tipo,data,extra={})=>({classe:'acao',segmento,ticker,tipo,data,quantidade:1,preco:tipo==='compra'?100:200,taxas:0,...extra});
test('ativos novos têm segmento, uma única posição por código e categoria no CSV',()=>{
 const a=op('fii','HGLG11','compra','2026-01-02');
 assert.equal(C.calcular([a],{HGLG11:150}).posicoes[0].segmento,'fii');
 assert.throws(()=>C.calcular([a,{...a,segmento:'etf'}],{}),/categoria/i);
 assert.match(X.gerar({acoes:[a]},2026,'lancamentos').csv,/;FII;Compra;HGLG11;/);
 const antigo=op(undefined,'ITUB4','compra','2026-01-02');
 assert.match(X.gerar({acoes:[antigo]},2026,'lancamentos').csv,/;Ações;Compra;ITUB4;/);
});
test('FII 20% e BDR/ETF de renda variável 15% sem isenção de ações',()=>{
 const base={periodo:'2026-10',escopo:true,vendas:5000,custo:4000,taxas:0,irrf:5,prejuizo:200,acumulado:0};
 assert.equal(I.calcular({...base,grupo:'fii'}).recolher,155);
 assert.equal(I.calcular({...base,grupo:'geral_tributavel'}).recolher,115);
 assert.equal(I.calcular({...base,grupo:'etf_rf'}).recolher,undefined);
 assert.equal(I.calcular(base).isento,true);
});
test('sugestão usa custo médio e só vai até a venda quando há taxas e histórico',()=>{
 const d=[op('bdr','AAPL34','compra','2026-01-02',{taxas:2,quantidade:2}),op('bdr','AAPL34','venda','2026-10-05',{taxas:3})];
 assert.deepEqual(I.sugerir(d,'2026-10','geral_tributavel'),{vendas:200,custo:101,taxas:3});
 assert.equal(I.sugerir([{...d[0],taxas:null},d[1]],'2026-10','geral_tributavel').vendas,undefined);
 assert.equal(I.sugerir([d[0],{...d[1],data:d[0].data}],'2026-01','geral_tributavel').vendas,undefined);
 assert.equal(I.sugerir([...d,op(undefined,'ITUB4','compra','2026-01-02'),op(undefined,'ITUB4','venda','2026-10-05')],'2026-10','geral_tributavel').vendas,undefined);
});
