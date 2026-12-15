const test=require('node:test'),assert=require('node:assert/strict');
require('../grafico-comparar.js');
const {corIntervalo}=globalThis.LicinGraficoComparar;
test('fica verde no positivo, vermelho no negativo e neutro sem sinal',()=>{
 assert.equal(corIntervalo(.1),'var(--up)');
 assert.equal(corIntervalo(-.1),'var(--down)');
 assert.equal(corIntervalo(0),'var(--muted)');
 assert.equal(corIntervalo(null),'var(--muted)');
});
test('a linha da carteira ganha largura própria no comparativo',()=>{
 const {estiloLinha}=globalThis.LicinGraficoComparar;
 assert.ok(estiloLinha(0).largura>estiloLinha(1).largura*1.6);
 assert.equal(estiloLinha(0).cor,'var(--linha-carteira)');
 assert.notEqual(estiloLinha(1).cor,estiloLinha(0).cor);
});
test('acha primeira data comum mesmo quando a carteira começa sem histórico',()=>{
 const {inicioComum}=globalThis.LicinGraficoComparar;
 const datas=['2026-01-02','2026-01-05','2026-01-06'];
 const serie=indices=>({pontos:indices.map((indice,i)=>({data:datas[i],indice}))});
 assert.equal(inicioComum(datas,[serie([null,1,1.02]),serie([100,101,102])]),datas[1]);
 assert.equal(inicioComum(datas,[serie([null,null,null]),serie([100,101,102])]),null);
});
