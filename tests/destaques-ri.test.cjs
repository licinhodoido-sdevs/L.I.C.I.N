const test=require('node:test'),assert=require('node:assert/strict');
const D=()=>require('../destaques-ri.js');
test('destaca lucro e prioriza métricas do setor sem chamar provisão de inadimplência',()=>{
 const r=D().destaques({fim:'2026-09-30',referenciaAnterior:'2025-09-30',lucro:110,lucroAnterior:100,metricas:[
  {chave:'depositos',rotulo:'Depósitos',valor:120,anterior:100,referenciaAnterior:'2025-12-31'},
  {chave:'perdasCredito',rotulo:'Provisão para perdas de crédito',valor:-120,anterior:-100,referenciaAnterior:'2025-09-30'},
  {chave:'caixa',rotulo:'Caixa',valor:1,anterior:null,referenciaAnterior:'2025-09-30'},
 ]},'Bancos');
 assert.deepEqual(r.map(x=>x.rotulo),['Lucro líquido','Provisão para perdas de crédito','Depósitos']);
 assert.equal(r[1].variacao,null);
 assert.equal(r[2].referenciaAnterior,'2025-12-31');
});
test('não inventa comparação de período sem dados nem percentual para denominador zero',()=>{
 assert.deepEqual(D().destaques({fim:'2026-09-30',lucro:1,lucroAnterior:0},'Energia'),[]);
 const [r]=D().destaques({fim:'2026-09-30',referenciaAnterior:'2025-09-30',lucro:3,lucroAnterior:0},'Energia');
 assert.equal(r.variacao,null);
});
