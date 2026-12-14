const assert = require('node:assert/strict');
const test = require('node:test');
const O = () => require('../oportunidades.js');

test('usa pico de fechamento e não o custo da posição', () => {
  const pontos = [['2025-10-03',5000],['2026-01-16',1500],['2026-09-21',2000],['2026-10-10',1700]];
  const l = O().referencia(pontos,'2026-10-10');
  assert.equal(l.pico,2000);
  assert.equal(l.ultimo,1700);
  assert.ok(Math.abs(l.queda - (-.15)) < 1e-10);
  assert.equal(O().peso(38, 20000), .19);
  assert.equal(O().peso(38, null), null);
});

test('reinicia janela quando a série não é comparável por troca de código ou evento', () => {
  const p = [['2026-01-02',7000],['2026-03-01',2000],['2026-08-20',1750]];
  assert.equal(O().referencia(p,'2026-08-21','2026-03-01').pico,2000);
  assert.equal(O().referencia(p,'2026-08-21','2026-08-20'),null);
});

test('balanço mais recente entregue, não vazios nem documentos no futuro', () => {
  const doc = 'https://www.rad.cvm.gov.br/ENET/a';
  const base = {tickers:{FAKE3:'uid'},empresas:{uid:{periodos:[
    {fim:'2026-09-30',entregueEm:'2026-11-11',documento:doc},
    {fim:'2026-12-31',entregueEm:'2027-01-18',documento:doc},
    {fim:'2026-06-30',entregueEm:'2026-08-01',documento:doc},
  ]}}};
  assert.equal(O().balanco(base,'FAKE3','2026-12-14').fim,'2026-09-30');
  assert.equal(O().balanco(base,'AUSN3','2026-12-14'),null);
});

test('dados ausentes/isolados não viram 0%', () => {
  assert.equal(O().referencia([['2026-12-09',100]],'2026-12-14'),null);
  assert.equal(O().peso(null,10000),null);
});

test('limite de peso é opcional e só alerta acima do valor informado', () => {
  const { acimaDoLimite } = require('../oportunidades.js');
  assert.equal(acimaDoLimite(.30,''),false);
  assert.equal(acimaDoLimite(null,20),false);
  assert.equal(acimaDoLimite(.20,20),false);
  assert.equal(acimaDoLimite(.25,20),true);
});
