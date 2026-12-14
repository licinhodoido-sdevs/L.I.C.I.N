const test=require('node:test'),assert=require('node:assert/strict');
const R=()=>require('../resumo-ri.js');
test('rotula trimestres e distingue DFP anual de quarto trimestre',()=>{
 const casos=[['2026-01-01','2026-03-31','1T/2026'],['2026-04-01','2026-06-30','2T/2026'],['2026-07-01','2026-09-30','3T/2026'],['2026-10-01','2026-12-31','4T/2026']];
 for(const [inicio,fim,rotulo] of casos)assert.match(R().rotulo({inicio,fim,tipo:'ITR'}),new RegExp(rotulo));
 assert.equal(R().rotulo({inicio:'2025-01-01',fim:'2025-12-31',tipo:'DFP'}),'Anual 2025 · DFP');
});
test('só calcula quarto trimestre quando as bases ano e nove meses coincidem',()=>{
 const periodo={tipo:'DFP',fim:'2025-12-31',escopo:'consolidado'};
 const nove={tipo:'ITR',fim:'2025-09-30',escopo:'consolidado'};
 const dados={
 '2025-12-31|DFP|consolidado':{inicio:'2025-01-01',fim:'2025-12-31',lucro:100,caixaOperacional:70,proventosPagos:35},
 '2025-09-30|ITR|consolidado':{inicio:'2025-01-01',fim:'2025-09-30',lucro:65,caixaOperacional:60,proventosPagos:50},
 };
 const q=R().periodos([periodo,nove],dados)[1];
 assert.equal(q.lucro,35);assert.equal(q.ri.caixaOperacional,10);assert.equal(q.ri.proventosPagos,null);
 assert.equal(R().periodos([periodo,{...nove,escopo:'individual'}],dados).length,2);
});
