const test=require('node:test'),assert=require('node:assert/strict');
const R=()=>require('../recebidos.js');
test('soma o valor creditado sem descontar IRRF novamente',()=>{
 const s=R().resumo([
 {classe:'provento_creditado',ticker:'DEMO3',data:'2026-09-08',tipo:'JCP',valorRecebido:12.13},
 {classe:'provento_creditado',ticker:'DEMO3',data:'2026-02-02',tipo:'Dividendo',valorRecebido:31.13},
 {classe:'provento_creditado',ticker:'DEMO3',data:'2025-02-02',tipo:'Dividendo',valorRecebido:400},
 {classe:'provento',ticker:'DEMO3',data:'2026-02-02',tipo:'Dividendo',valorRecebido:500},
 ],'2026');
 assert.deepEqual(s.totais,{JCP:1213,Dividendo:3113});assert.equal(s.itens.length,2);
});
test('exclui valores ou datas inválidas e filtra ativo sem vincular corretora',()=>{
 const make=(ticker,data,valorRecebido)=>({classe:'provento_creditado',tipo:'JCP',ticker,data,valorRecebido});
 const dados=[make('DEMO3','2026-02-30',1),make('TEST4','2026-01-05',1),make('DEMO3','2026-01-03',2.025),make('DEMO3','2026-01-02',3.78)];
 assert.deepEqual(R().resumo(dados,'2026','DEMO3').totais,{JCP:378,Dividendo:0});
});
