'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = () => require('../exportacao-anual.js');

const dados = {
  acoes: [
    {classe:'acao',ticker:'ITUB4',tipo:'compra',data:'2025-01-03',quantidade:10,preco:20.3,taxas:0},
    {classe:'acao',ticker:'ITUB4',tipo:'venda',data:'2025-10-08',quantidade:2,preco:21.8,taxas:null},
    {classe:'evento_acao',ticker:'ITUB4',tipo:'grupamento',data:'2025-10-09',quantidadeAnterior:8,quantidadePosterior:4},
    {classe:'acao',ticker:'VALE3',tipo:'compra',data:'2024-05-03',quantidade:1,preco:60,taxas:1.2},
  ],
  rendaFixa:[{classe:'renda_fixa',produto:'CDB',emissor:'  =1+1;"Teste"',data:'2025-10-04',principal:500.1,valorBruto:520,dataValor:'2026-01-09',vencimento:'2026-10-11'}],
  proventos:[
    {classe:'provento_creditado',ticker:'ITUB4',tipo:'JCP',data:'2025-09-08',valorRecebido:12.13},
    {classe:'provento',ticker:'ITUB4',tipo:'Dividendo',dataCom:'2025-08-02',pagamento:'2025-10-06',valorPorAcao:12.5},
    {classe:'provento_creditado',ticker:'VALE3',tipo:'Dividendo',data:'2023-04-08',valorRecebido:1.23},
    {classe:'provento_creditado',ticker:'VALE3',tipo:'Dividendo',data:'2025-02-30',valorRecebido:60},
  ],
};
test('anos incluem somente operações e créditos com data válida',()=>{
  assert.deepEqual(E().anos(dados),['2025','2024','2023']);
  assert.deepEqual(E().anos({proventos:[dados.proventos[1],dados.proventos[3]]}),[]);
  assert.throws(()=>E().gerar(dados,'2025;','lancamentos'),RangeError);
});
test('exporta lançamentos por ano, taxas ausentes em branco e eventos separados de compras',()=>{
  const r=E().gerar(dados,'2025','lancamentos');
  assert.equal(r.contagem,4);
  assert.equal(r.nome,'LICIN-lancamentos-2025.csv');
  assert.ok(r.csv.startsWith('\uFEFFData da operação;'));
  const l=r.csv.trimEnd().split('\r\n');
  assert.match(l[1],/^03\/01\/2025;Ações;Compra;ITUB4;10;20,30;203,00;0,00;;/);
  assert.match(l[3],/^08\/10\/2025;Ações;Venda;ITUB4;2;21,80;43,60;;Taxas não informadas;/);
  assert.match(l[4],/^09\/10\/2025;Evento societário;Grupamento;ITUB4;4;;;;;8;/);
  assert.ok(!r.csv.includes('VALE3') && !r.csv.includes('JCP'));
});
test('proventos incluem apenas créditos efetivos e nunca anunciam imposto presumido',()=>{
  const r=E().gerar(dados,'2025','proventos');
  assert.equal(r.contagem,1);
  assert.match(r.csv,/08\/09\/2025;ITUB4;JCP;12,13;Extrato B3;Bruto e IRRF não informados/);
  assert.ok(!r.csv.includes('Dividendo'));
  assert.equal(E().gerar(dados,'2024','proventos').contagem,0);
});
test('texto que ativaria fórmulas ou escaparia da célula recebe proteção; números mantêm vírgula decimal',()=>{
  assert.equal(E().celula('  =1+1;"Teste"'),'"\'  =1+1;""Teste"""');
  for(const s of ['-5+1','@SUM(A1)','\tconta','\nfoo','\rbar','\uFEFF+1']) assert.ok(E().celula(s).startsWith('"\'') || E().celula(s).startsWith("'"));
  assert.equal(E().celula('ABC;Def'),'"ABC;Def"');
  assert.equal(E().celula('10,25'),'10,25');
});
