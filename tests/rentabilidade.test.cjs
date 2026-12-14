const test=require('node:test'), assert=require('node:assert/strict');
const C=()=>require('../rentabilidade.js');
test('aportes não viram ganho e juros entram no retorno',()=>{
 const pontos=C().carteira([{data:'2026-01-01',valor:100},{data:'2026-01-02',valor:210,fluxo:100},{data:'2026-01-03',valor:210,proventos:2.10}]);
 assert.deepEqual(pontos.map(p=>Math.round(p.indice*100)),[100,110,111]);
});
test('arrasto calcula a variação entre as datas e não desde o início do gráfico',()=>{
 const pontos=[{data:'2026-01-01',indice:1},{data:'2026-01-02',indice:1.1},{data:'2026-01-03',indice:1.21}];
 assert.equal(Math.round(C().variacao(pontos,'2026-01-03','2026-01-02')*100),10);
 assert.equal(C().variacao(pontos,'2026-01-01','2026-01-04'),null);
});
test('CDI diário capitaliza e série ausente não vira zero',()=>{
 const c=C().cdi([{data:'2026-01-02',taxa:.05},{data:'2026-01-05',taxa:.05}]);
 assert.equal(Math.round((c[1].indice-1)*1e6),1000);
 assert.equal(C().cdi([{data:'2026-01-02',taxa:null}]).length,0);
});
