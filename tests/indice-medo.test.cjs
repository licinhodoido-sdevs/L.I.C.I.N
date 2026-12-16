const test=require('node:test'),assert=require('node:assert/strict');
const {ler,desatualizada}=require('../indice-medo.js');
const agora=Date.parse('2026-12-16T17:00:00Z');
const instante=Date.parse('2026-12-16T00:00:00Z');
const exemplo={metadata:{error:null},data:[{value:'0',value_classification:'Extreme Fear',timestamp:String(instante/1000)}]};
test('lê zero como pontuação real, com classificação fornecida e data UTC',()=>{
 const n=ler(exemplo,agora);
 assert.equal(n.valor,0);assert.equal(n.rotulo,'Medo extremo');
 assert.equal(n.data.toISOString(),'2026-12-16T00:00:00.000Z');
});
test('dado vazio, fora da escala, resposta com erro ou leitura futura é rejeitada',()=>{
 assert.throws(()=>ler({data:[]},agora));
 for(const campo of [{value:'101'},{value:''},{value:'10.5'},{value_classification:'<img>'},{timestamp:String(agora/1000+3600)}]){
  assert.throws(()=>ler({...exemplo,data:[{...exemplo.data[0],...campo}]},agora));
 }
 assert.throws(()=>ler({...exemplo,metadata:{error:'Erro'}},agora));
});
test('data antiga é visivelmente desatualizada em vez de ser rotulada como atual',()=>{
 const v=ler(exemplo,agora);
 assert.equal(desatualizada(v,agora),false);
 assert.equal(desatualizada(v,agora+48*3600000),true);
});
