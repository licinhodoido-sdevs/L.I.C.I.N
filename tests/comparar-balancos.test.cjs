'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=()=>require('../comparar-balancos.js');
const report=(tipo,inicio,fim,lucro,caixa,proventos,escopo='consolidado')=>({tipo,inicio,fim,escopo,documento:'https://www.rad.cvm.gov.br/'+fim,lucro,
  ri:{inicio:fim.slice(0,4)+'-01-01',fim,lucro:caixa/2,caixaOperacional:caixa,proventosPagos:proventos}});
test('calcula trimestre sem confundir acumulado com o lucro trimestral publicado',()=>{
  const relatorios=[
    report('ITR','2026-01-01','2026-03-31',5,10,3),
    report('ITR','2026-04-01','2026-06-30',7,24,8),
    report('ITR','2026-07-01','2026-09-30',9,36,11),
    report('DFP','2026-01-01','2026-12-31',50,108,20),
  ];
  const list=C().opcoes(relatorios);
  const [ano]=list.filter(x=>x.modo==='anual');
  const tr=list.find(x=>x.rotulo==='3T/2026'), quarto=list.find(x=>x.rotulo==='4T/2026');
  assert.deepEqual(tr.valores,{lucro:9,caixaOperacional:12,proventosPagos:3});
  assert.deepEqual(tr.calculados,['caixaOperacional','proventosPagos']);
  assert.equal(tr.documentos.length,2);
  assert.deepEqual(quarto.valores,{lucro:36,caixaOperacional:72,proventosPagos:9});
  assert.equal(C().comparar(ano,tr),null);
  assert.equal(C().comparar(tr,quarto).caixaOperacional,60);
});
test('não subtrai escopos diferentes nem usa pagamento negativo como distribuição trimestral',()=>{
  const list=C().opcoes([
    report('ITR','2026-01-01','2026-03-31',5,10,8,'individual'),
    report('ITR','2026-04-01','2026-06-30',7,24,7),
    report('ITR','2026-07-01','2026-09-30',9,30,6),
  ]);
  const segundo=list.find(x=>x.rotulo==='2T/2026'), terceiro=list.find(x=>x.rotulo==='3T/2026');
  assert.deepEqual(segundo.valores,{lucro:7,caixaOperacional:null,proventosPagos:null});
  assert.equal(terceiro.valores.proventosPagos,null);
  assert.equal(C().comparar(segundo,list.find(x=>x.escopo==='individual')),null);
  assert.equal(C().comparar(segundo,terceiro).caixaOperacional,null);
});
test('historico anual sem caixa não vira zero e não substitui DFP mais completo',()=>{
  const e=report('DFP','2025-01-01','2025-12-31',20,40,15);
  const antigo={ano:2024,inicio:'2024-01-01',fim:'2024-12-31',escopo:'consolidado',lucro:18,proventosPagos:12,documento:'https://www.rad.cvm.gov.br/antigo'};
  const list=C().opcoes([e],[antigo,{...antigo,inicio:e.inicio,fim:e.fim,lucro:200}]);
  const a=list.find(x=>x.rotulo==='2024'),b=list.find(x=>x.rotulo==='2025');
  assert.equal(a.valores.caixaOperacional,null);
  assert.equal(b.valores.caixaOperacional,40);
  assert.equal(C().comparar(a,b).lucro,2);
  assert.equal(C().comparar(b,b),null);
});
