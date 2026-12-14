const test=require('node:test'),assert=require('node:assert/strict');
const {estado}=require('../pregao.js');
const at=(d,t)=>estado(new Date(d+'T'+t+':00-03:00')).codigo;
test('estados do pregão regular em Brasília',()=>{
 assert.equal(at('2026-12-14','09:44'),'fechada');
 assert.equal(at('2026-12-14','09:45'),'pre');
 assert.equal(at('2026-12-14','10:00'),'aberta');
 assert.equal(at('2026-12-14','17:55'),'leilao');
 assert.equal(at('2026-12-14','18:00'),'fechada');
});
test('fecha em feriado, reconhece abertura especial e não adivinha grade futura',()=>{
 assert.equal(at('2026-12-24','12:00'),'fechada');
 assert.equal(at('2026-12-19','12:00'),'fechada');
 assert.equal(at('2027-01-01','11:00'),'fechada');
 assert.equal(at('2027-02-08','11:00'),'fechada');
 assert.equal(at('2027-02-10','12:44'),'fechada');
 assert.equal(at('2027-02-10','13:00'),'aberta');
 assert.equal(at('2027-03-15','11:00'),'desconhecido');
});
