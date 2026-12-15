const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../rentabilidade.js');
globalThis.LicinRentabilidade=R;
require('../grafico-comparar.js');require('../comparar-carteira.js');
const C=globalThis.LicinCompararCarteira,G=globalThis.LicinGraficoComparar;
const datas=Array.from({length:6},(_,i)=>'2026-10-0'+(i+1));
test('usa o código novo da ISA desde a data oficial, inclusive antes da baixa do ticker antigo',()=>{
 assert.equal(C.tickerFechamento('TRPL4','2024-11-14'),'TRPL4');
 assert.equal(C.tickerFechamento('TRPL4','2024-11-18'),'ISAE4');
 assert.equal(C.tickerFechamento('TRPL3','2024-11-20'),'ISAE3');
 assert.equal(C.tickerFechamento('ITUB4','2024-11-18'),'ITUB4');
});
test('zerar não é perda de 100%; recompra volta ao zero sem perder o trecho anterior',()=>{
 const diario=[100,120,0,0,75,81].map((valor,i)=>({data:datas[i],valor,fluxo:i===2?-120:i===4?75:0,
   situacao:i===3?'sem-posicao':null}));
 const pontos=C.indiceCarteira(diario);
 assert.equal(pontos[3].indice,null);
 assert.equal(pontos[3].situacao,'sem-posicao');
 const s=G.trechos(dados(pontos),datas);
 assert.deepEqual(s.curvas[0].map(v=>v==null?null:Math.round(100*v)),[0,20,20,null,0,8]);
 assert.equal(R.variacao(pontos,datas[0],datas[5]),null);
 assert.ok(Math.abs(R.variacao(pontos,datas[4],datas[5])-.08)<.00001);
});
test('com um dia sem fechamento, plota antes e depois sem unir a lacuna',()=>{
 const pontos=[1,1.1,null,1.1,1.14,1.15].map((indice,i)=>({data:datas[i],indice}));
 const s=G.trechos(dados(pontos),datas);
 assert.deepEqual(s.curvas[0].map(v=>v==null?null:Math.round(100*v)),[0,10,null,0,4,5]);
 assert.deepEqual(s.inicios,[0,2,3]);
 assert.match(G.caminhoTrechos(s.curvas[0],i=>i,v=>v,s.inicios),/^M0.*L1.*M3.*L4/);
});
function dados(pontos){return [{nome:'Minha carteira na B3',pontos},{nome:'CDI',pontos:datas.map((data,i)=>({data,indice:100+i}))}];}
test('AMOB3 usa quantidade agrupada na primeira cotação pós-grupamento sem editar o lançamento',()=>{
 const evento={classe:'evento_acao',tipo:'grupamento',ticker:'AMOB3',data:'2025-05-30',quantidadeAnterior:150,quantidadePosterior:3};
 const efetivo=C.alinharEventosCotacao([evento])[0];
 assert.equal(efetivo.data,'2025-05-29');assert.equal(evento.data,'2025-05-30');
 assert.equal(C.alinharEventosCotacao([{...evento,ticker:'OUTR3'}])[0].data,'2025-05-30');
 assert.equal(C.alinharEventosCotacao([{...evento,quantidadePosterior:2}])[0].data,'2025-05-30');
 const anterior=150*.24,vDepois=efetivo.quantidadePosterior*12;
 assert.equal(vDepois/anterior-1,0);
});
