const assert = require('node:assert/strict');
const test = require('node:test');
const { padrao, validar, resumir } = require('../balanceamento.js');

test('calcula metas e quanto falta alocar em cada classe no patrimônio atual', () => {
  const config = { ...padrao, saldo_btc: 20_000, saldo_caixa: 180_000 };
  const { total, linhas } = resumir({ acoes: 7_500, renda_fixa: 500 }, config);
  assert.equal(total, 1_000_000);
  assert.deepEqual(linhas.map(linha => linha.meta), [7000, 1000, 500, 1500]);
  assert.deepEqual(linhas.map(linha => linha.alvo), [700_000, 100_000, 50_000, 150_000]);
  assert.deepEqual(linhas.map(linha => linha.diferenca), [-50_000, 50_000, 30_000, -30_000]);
});

test('o valor atual desconhecido bloqueia percentuais comparáveis e a diferença', () => {
  const { total, linhas } = resumir({ acoes: null, renda_fixa: 100 }, { ...padrao, saldo_btc: 0 });
  assert.equal(total, null);
  assert.equal(linhas[1].valor, 10_000);
  assert.equal(linhas[2].valor, 0);
  assert.equal(linhas[3].valor, null);
  assert.ok(linhas.every(linha => linha.atual === null && linha.diferenca === null));
});

test('valida a soma exata das metas e mantém a distinção entre branco e zero', () => {
  const metas = { acoes: 65.5, renda_fixa: 14.25, btc: 5, caixa: 15.25 };
  assert.deepEqual(validar(metas, { saldo_btc: null, saldo_caixa: 0 }), {
    acoes: 6550, renda_fixa: 1425, btc: 500, caixa: 1525, saldo_acoes: null, saldo_btc: null, saldo_caixa: 0,
  });
  assert.throws(() => validar({ ...metas, caixa: 15.24 }, {}), /100%/);
  assert.throws(() => validar({ ...metas, acoes: 65.505 }, {}), /duas casas/);
  assert.throws(() => validar(metas, { saldo_btc: -1 }), /saldo/i);
});

test('usa o saldo informado de ações enquanto falta cotação completa', () => {
  const config = { ...padrao, saldo_acoes: 50_000, saldo_btc: 0, saldo_caixa: 0 };
  assert.equal(resumir({ acoes: null, renda_fixa: 100 }, config).total, 60_000);
  assert.equal(resumir({ acoes: 600, renda_fixa: 100 }, config).total, 70_000);
});

test('as metas em centavos distribuem todo o patrimônio mesmo com arredondamento', () => {
  const metade = { ...padrao, acoes: 5000, renda_fixa: 5000, btc: 0, caixa: 0, saldo_btc: 0, saldo_caixa: 0 };
  const { total, linhas } = resumir({ acoes: .01, renda_fixa: .02 }, metade);
  assert.equal(total, 3);
  assert.deepEqual(linhas.map(linha => linha.alvo), [2, 1, 0, 0]);
  assert.equal(linhas.reduce((soma, linha) => soma + linha.diferenca, 0), 0);
});

test('CDBs marcados como caixa tático entram uma vez e substituem o saldo manual do caixa',()=>{
  const {total,linhas,caixaPeloCdb}=resumir({acoes:1000,renda_fixa:500,caixa_aplicado:500,btc:0},
    {...padrao,saldo_caixa:50_000});
  assert.equal(total,200_000);
  assert.equal(caixaPeloCdb,true);
  assert.equal(linhas[1].valor,50_000);
  assert.equal(linhas[3].valor,50_000);
  assert.equal(linhas[3].atual,.25);
});
