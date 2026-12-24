const {test}=require('node:test'),assert=require('node:assert/strict');
require('../carteira.js');globalThis.LicinCripto=require('../cripto.js');const R=require('../renda-fixa.js');
const A=require('../patrimonio-dia.js');require('../grafico.js');globalThis.LicinRentabilidade=require('../rentabilidade.js');globalThis.LicinRecebidos=require('../recebidos.js');require('../comparar-carteira.js');
const X=require('../exportacao-anual.js');
const antigo={id:'cdb',classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',data:'2026-11-30',principal:2800,valorBruto:2800.96,dataValor:'2026-11-30',vencimento:'2028-12-12'};
const novo=R.reaplicarCdb(antigo,{tipo:'aporte',id:'segundo',data:'2026-12-01',principal:4000,vencimento:'2028-12-12'},{data:'2026-12-01',valorBruto:6801.96});
test('Hoje no dia do segundo aporte mede só o ganho, não o dinheiro novo',()=>{
 const r=A.calcular({dia:'2026-12-01',acoes:[],rendaFixa:[novo],criptos:[],cotacoesB3:{},cotacoesCripto:{}});
 assert.equal(r.parcial,false);
 assert.ok(Math.abs(r.reais-1)<1e-8);
 assert.ok(Math.abs(r.taxa-1/6800.96)<1e-10);
});
test('histórico de custo usa principal vigente em cada mês, sem vazar aporte futuro',()=>{
 const s=LicinGrafico.serie([],[novo],'2026-12-01');
 assert.deepEqual(s.map(x=>x.valor),[2800,6800]);
});
test('rentabilidade compara saldos observados e tira aporte do ganho',()=>{
 const r=LicinCompararCarteira.curvasCategorias({datas:['2026-11-30','2026-12-01'],acoes:[],proventos:[],criptos:[],rendaFixa:[novo],precos:new Map(),precosCripto:new Map(),categoria:'renda_fixa',comProventos:true});
 assert.ok(Math.abs(r.carteira[1].indice-(1+1/2800.96))<1e-10);
});
test('exportação registra os dois aportes nas datas corretas, não o principal consolidado na primeira data',()=>{
 const r=X.gerar({rendaFixa:[novo]},2026,'lancamentos');
 assert.equal(r.contagem,2);
 assert.match(r.csv,/30\/11\/2026.*2800,00/);
 assert.match(r.csv,/01\/12\/2026.*4000,00/);
});

test('Hoje não presume fechamento de ontem quando só existe saldo de hoje',()=>{
 const sem={...novo,historicoCdb:{...novo.historicoCdb,saldos:novo.historicoCdb.saldos.slice(1)}};
 const r=A.calcular({dia:'2026-12-01',acoes:[],rendaFixa:[sem],criptos:[],cotacoesB3:{},cotacoesCripto:{}});
 assert.equal(r.parcial,true);assert.equal(r.reais,null);
});