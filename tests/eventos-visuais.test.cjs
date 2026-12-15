const test=require('node:test'),assert=require('node:assert/strict');
const {listar}=require('../eventos-visuais.js');
const evt=(data,tipo,ticker,extra)=>({classe:'evento_acao',data,tipo,ticker,...extra});
test('histórico lê somente eventos registrados e busca pelo ticker antigo ou novo',()=>{
 const itens=[evt('2024-11-18','troca_codigo','TRPL4',{destino:'ISAE4',quantidade:7}),evt('2025-05-29','grupamento','AMOB3',{quantidadeAnterior:142,quantidadePosterior:2.84}),
  {...evt('2025-06-05','venda','AMOB3',{quantidade:2}),classe:'acao'}];
 const antes=JSON.stringify(itens);
 assert.deepEqual(listar(itens).map(x=>x.tipo),['grupamento','troca_codigo']);
 assert.equal(listar(itens,{ticker:'TRPL4'})[0].ativo,'TRPL4 → ISAE4');
 assert.equal(listar(itens,{ticker:'ISAE4'})[0].ativo,'TRPL4 → ISAE4');
 assert.equal(listar(itens,{ano:'2025'})[0].detalhe,'142 → 2,84 ações. Não foi uma venda.');
 assert.equal(JSON.stringify(itens),antes);
});
test('distingue bonificação e baixa de fração sem presumir crédito',()=>{
 const itens=[evt('2025-01-10','bonificacao','CMIG4',{quantidade:1}),evt('2025-06-02','fracao','AMOB3',{quantidade:.84})];
 assert.match(listar(itens)[0].detalhe,/0,84.*Não confirma crédito/);
 assert.match(listar(itens)[1].detalhe,/1 ação adicionada.*Não foi uma compra/);
 assert.equal(listar(itens,{ano:'2024'}).length,0);
});
