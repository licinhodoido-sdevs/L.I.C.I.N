const test=require('node:test'),assert=require('node:assert/strict');
require('../grafico-comparar.js');
const {corIntervalo}=globalThis.LicinGraficoComparar;
test('fica verde no positivo, vermelho no negativo e neutro sem sinal',()=>{
 assert.equal(corIntervalo(.1),'var(--up)');
 assert.equal(corIntervalo(-.1),'var(--down)');
 assert.equal(corIntervalo(0),'var(--muted)');
 assert.equal(corIntervalo(null),'var(--muted)');
});
