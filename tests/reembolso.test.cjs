const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../recebidos.js'), A=require('../avisos.js'), U=require('../renda-proventos.js'), I=require('../relatorio-ir-anual.js'), E=require('../exportacao-anual.js'), T=require('../linha-tempo-posicao.js');
const reembolso={classe:'provento_creditado',tipo:'Reembolso',ticker:'DEMO3',data:'2026-05-10',valorRecebido:10.02};
const dividendo={...reembolso,tipo:'Dividendo',valorRecebido:20.15};
const previsto={...reembolso,classe:'provento',pagamento:'2026-05-15',valorPorAcao:2,quantidadeElegivel:3};
test('recebidos inclui reembolso uma vez e não confunde anúncio com crédito',()=>{
 const dados=[reembolso,dividendo,previsto];
 assert.deepEqual(R.resumo(dados,'2026').totais,{JCP:0,Dividendo:2015,Reembolso:1002});
 assert.deepEqual(R.porEmpresa(dados,'2026').map(e=>[e.total,e.Reembolso]),[[3017,1002]]);
 assert.equal(A.resumoCreditos(dados,'2026').meses[4].Reembolso,1002n);
 const p=A.painelProventos(dados,[previsto],'2026-05-13','2026');
 assert.deepEqual(p.meses[4],{mes:'2026-05',recebido:3017,previsto:0,previstoLiquido:0,previsoesSemLiquido:0});
 assert.equal(p.resumo.total12,3017);
 assert.equal(U.anual([],dados,'2026','2026-05-13').creditado,30.17);
});
test('relatório anual separa reembolso dos rendimentos e CSV preserva o tipo',()=>{
 const r=I.construir({hoje:'2026-05-13',proventos:[reembolso,dividendo]},2026);
 assert.deepEqual(r.totais,{JCP:0,Dividendo:2015});
 assert.deepEqual(r.reembolsos,[{ticker:'DEMO3',data:'2026-05-10',centavos:1002}]);
 assert.match(E.gerar({proventos:[reembolso]},2026,'proventos').csv,/Reembolso;10,02;Extrato B3;Classificação fiscal não avaliada/);
});
