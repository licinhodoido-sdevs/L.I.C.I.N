const test=require('node:test'),assert=require('node:assert/strict');
require('../carteira.js');require('../grafico.js');
const {serie,selecionarPeriodo}=LicinGrafico;
test('Tudo começa no primeiro mês registrado e Ano filtra pelo calendário',()=>{
 const s=serie([{data:'2022-12-12',ticker:'TEST4',tipo:'compra',preco:5,quantidade:9}],[],'2026-12-14');
 assert.equal(s[0].data,'2022-12-31');assert.equal(s.at(-1).data,'2026-12-14');assert.equal(s.length,49);
 assert.equal(selecionarPeriodo(s,'tudo').length,49);
 assert.equal(selecionarPeriodo(s,3).length,3);
 const ano=selecionarPeriodo(s,'2023');assert.equal(ano.length,12);assert.ok(ano.every(x=>x.data.startsWith('2023-')));
 assert.equal(selecionarPeriodo(s,'2022').length,1);
 assert.deepEqual(selecionarPeriodo(s,'2021'),[]);
});

test('variação do custo compara datas em ordem cronológica, não ordem dos cliques',()=>{
 const janeiro={data:'2026-01-31',valor:500};
 const fevereiro={data:'2026-02-28',valor:625};
 const marco={data:'2026-03-31',valor:450};
 assert.deepEqual(LicinGrafico.variacaoCusto(fevereiro,janeiro),{diferenca:125,percentual:25});
 assert.deepEqual(LicinGrafico.variacaoCusto(janeiro,marco),{diferenca:-50,percentual:-10});
});
test('variação do custo não inventa percentual quando o saldo inicial é zero',()=>{
 assert.deepEqual(LicinGrafico.variacaoCusto({data:'2026-01-31',valor:0},{data:'2026-02-28',valor:50}),{diferenca:50,percentual:null});
 assert.deepEqual(LicinGrafico.variacaoCusto({data:'2026-01-31',valor:50},{data:'2026-02-28',valor:50}),{diferenca:0,percentual:0});
});
