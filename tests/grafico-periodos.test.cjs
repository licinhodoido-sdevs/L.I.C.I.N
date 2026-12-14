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
