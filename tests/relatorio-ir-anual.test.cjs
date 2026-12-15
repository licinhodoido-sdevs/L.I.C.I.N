const test = require('node:test'), assert = require('node:assert/strict');
const rel = () => require('../relatorio-ir-anual.js');
const compra = (data, quantidade=10, taxas=0) => ({classe:'acao',data,quantidade,taxas,tipo:'compra',ticker:'ITUB4',preco:10});
const venda = (data, quantidade=10) => ({...compra(data,quantidade),tipo:'venda'});
const credito = (data, valorRecebido, tipo='Dividendo') => ({classe:'provento_creditado',data,valorRecebido,tipo,ticker:'ITUB4'});

test('o relatório compara posições registradas nas duas datas de corte',()=>{
  const r = rel().construir({acoes:[compra('2024-10-01'),compra('2025-06-02',5),venda('2025-12-31',15),compra('2026-01-02')],hoje:'2026-12-14'},'2025');
  assert.equal(r.anterior.data,'2024-12-31');assert.equal(r.atual.data,'2025-12-31');
  assert.equal(r.posicoes.length,1);
  assert.deepEqual(r.posicoes[0],{ticker:'ITUB4',anterior:{quantidade:10,custo:100,aproximado:false},atual:{quantidade:0,custo:0,aproximado:false}});
});
test('o ano em curso usa data de hoje e não simula 31/12',()=>{
  const r=rel().construir({acoes:[compra('2026-08-01'),compra('2026-12-30',40)],hoje:'2026-12-14'},'2026');
  assert.equal(r.parcial,true);
  assert.equal(r.atual.data,'2026-12-14');
  assert.equal(r.posicoes[0].atual.quantidade,10);
  assert.equal(r.posicoes[0].anterior,null);
  assert.throws(()=>rel().construir({hoje:'2026-12-14'},'2027'),RangeError);
});
test('não apura quando o histórico não fecha e marca custo incompleto',()=>{
  const inc=rel().construir({acoes:[compra('2024-10-01',5,null)],hoje:'2026-12-14'},'2025');
  assert.equal(inc.posicoes[0].anterior.aproximado,true);
  const erro=rel().construir({acoes:[venda('2025-01-01')],hoje:'2026-12-14'},'2025');
  assert.equal(erro.atual.estado,'bloqueado');
  assert.equal(erro.posicoes.length,0);
});
test('proventos agregam em centavos apenas créditos dentro do corte',()=>{
  const r=rel().construir({hoje:'2026-12-14',proventos:[credito('2026-08-08',12.18),credito('2026-08-10',.29),credito('2026-10-10',1.1,'JCP'),credito('2026-12-30',5),credito('2025-12-29',7),{...credito('2026-12-01',10),classe:'provento'}]},'2026');
  assert.deepEqual(r.creditos,[{ticker:'ITUB4',Dividendo:1247,JCP:110}]);
  assert.deepEqual(r.totais,{Dividendo:1247,JCP:110});
});
test('anos restringem a seleção ao histórico e incluem atual e anterior quando aplicável',()=>{
  assert.deepEqual(rel().anos({hoje:'2026-12-01',acoes:[compra('2023-01-01'),compra('2027-01-01')]}),['2026','2025','2024','2023']);
});
