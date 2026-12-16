const test=require('node:test'), assert=require('node:assert/strict');
const {porMes}=require('../rentabilidade.js');
const p=(data,indice,coberturaCompleta=true)=>({data,indice,coberturaCompleta});
const perto=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-10,[a,b]);
test('agrupa no mês do fechamento, sem preencher primeiro mês nem dias sem pregão',()=>{
 const r=porMes([p('2025-12-30',1),p('2026-01-02',1),p('2026-01-30',1.1),p('2026-02-02',1.045),p('2026-02-27',1.05)],'2026-02-28');
 assert.equal(r[1].meses[11],null);
 perto(r[0].meses[0],.1);
 perto(r[0].meses[1],1.05/1.1-1);
 perto(r[0].anual,.05); perto(r[0].acumulado,.05);
 assert.equal(r[0].parcial,'2026-02-27');
 assert.equal(r[1].anual,null);
});
test('não encadeia acumulado, nem retorno anual ou mensal, sobre falha interna ou mês ausente',()=>{
 const pts=[p('2025-12-30',1),p('2026-01-30',1.1),p('2026-02-02',1.1,false),p('2026-02-27',1.2,false),p('2026-03-31',1.3),p('2026-04-30',1.4),p('2026-06-30',1.6),p('2026-07-31',1.7)];
 const [r]=porMes(pts,'2026-07-31');
 perto(r.meses[0],.1);
 assert.equal(r.meses[1],null);
 assert.equal(r.meses[2],null);
 perto(r.meses[3],1.4/1.3-1);
 assert.equal(r.meses[4],null);
 assert.equal(r.meses[5],null);
 perto(r.meses[6],1.7/1.6-1);
 assert.equal(r.anual,null);
 assert.equal(r.acumulado,null);
});
test('não trata falta de posição como perda e não resume CDB esparso',()=>{
 const pts=[p('2025-12-30',1),p('2026-01-02',null),p('2026-01-30',1),p('2026-02-27',1.2)];
 const [r]=porMes(pts,'2026-02-27');
 assert.equal(r.meses[0],null);
 perto(r.meses[1],.2);
 assert.equal(r.anual,null);
 assert.deepEqual(porMes(pts,'2026-02-27',{soDatasObservadas:true}),[]);
});
test('não apresenta retorno anual fechado se um benchmark encurtou o último mês histórico',()=>{
 const pts=[p('2024-12-30',1),...Array.from({length:12},(_,i)=>p('2025-'+String(i+1).padStart(2,'0')+'-15',1.01**(i+1)))];
 const [r]=porMes(pts,'2026-12-15',{ateReferencia:'2025-12-30'});
 perto(r.meses[11],.01);
 assert.equal(r.parcial,'2025-12-15');
 assert.equal(r.anual,null);
});
