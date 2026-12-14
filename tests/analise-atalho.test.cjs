'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs');
test('atalho de posição oferece um link real com destino e ticker', () => {
  const source = fs.readFileSync('app.js', 'utf8');
  assert.match(source, /href="#acompanhamento" data-analisar/);
  assert.match(source, /analise\.selecionarTicker\(atalho\.dataset\.analisar\)/);
});
