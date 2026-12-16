const test = require("node:test");
const assert = require("node:assert/strict");
const { calcular, compensarPorModalidade } = require("../carteira.js");

function operacao(data, tipo, quantidade, preco, taxas = 0, ticker = "DEMO3") {
  return { data, tipo, quantidade, preco, taxas, ticker };
}

test("venda total encerra o custo e recompra inicia um novo preço médio", () => {
  const compra = operacao("2025-03-01", "compra", 10, 20, 2);
  const venda = operacao("2025-03-03", "venda", 10, 25, 3);
  const recompra = operacao("2025-04-02", "compra", 5, 8, 1);
  const encerrada = calcular([venda, compra], {}).posicoes[0];
  assert.deepEqual(encerrada, { ticker: "DEMO3", quantidade: 0, custo: 0,
    precoMedio: 0, realizado: 45, naoRealizado: 0, valor: 0 });
  const carteira = calcular([recompra, compra, venda], { DEMO3: 9 });
  assert.deepEqual(carteira, { posicoes: [{ ticker: "DEMO3", quantidade: 5,
    custo: 41, precoMedio: 8.2, realizado: 45, naoRealizado: 4, valor: 45 }],
    custo: 41, valor: 45, custoVendido: 202, realizado: 45, naoRealizado: 4 });
});

test("vendas parciais mantêm o preço médio com taxas, inclusive abaixo de um centavo", () => {
  const compras = [operacao("2025-01-02", "compra", 3, 1, 0.01)];
  const vendas = [1, 2].map(q => operacao("2025-01-03", "venda", q, 2));
  const parcial = calcular([...compras, vendas[0]], { DEMO3: 2 }).posicoes[0];
  assert.ok(Math.abs(parcial.precoMedio - 3.01 / 3) < 1e-12);
  assert.equal(parcial.custo, 2.01);
  assert.equal(calcular([...compras, ...vendas], {}).realizado, 2.99);
});

test("posições diferentes usam seus próprios preços e agregam resultados", () => {
  const compras = [operacao("2025-01-01", "compra", 10, 15),
    operacao("2025-01-01", "compra", 4, 50, 0, "OUTR4")];
  const carteira = calcular(compras, { DEMO3: 17, OUTR4: 48 });
  assert.equal(carteira.custo, 350);
  assert.equal(carteira.valor, 362);
  assert.equal(carteira.naoRealizado, 12);
});

test("operações inválidas e cotações ausentes são recusadas", () => {
  const valida = operacao("2025-03-01", "compra", 1, 10);
  for (const alteracao of [{ data: "2025-02-30" }, { tipo: "split" }, { tipo: "venda" },
    { quantidade: 1.5 }, { preco: 0 }, { taxas: -2 }, { preco: 1.005 }, { ticker: "" }]) {
    assert.throws(() => calcular([{ ...valida, ...alteracao }], { DEMO3: 10 }));
  }
  assert.throws(() => calcular([valida], {}));
});

test("uma cotação ausente preserva o custo e deixa a avaliação em aberto", () => {
  const compra = operacao("2026-03-01", "compra", 4, 10, 1);
  const resultado = calcular([compra], {}, { permitirSemCotacao: true });
  assert.equal(resultado.custo, 41);
  assert.equal(resultado.valor, null);
  assert.equal(resultado.naoRealizado, null);
  assert.equal(resultado.posicoes[0].precoMedio, 10.25);
});

test("prejuízos acumulam e compensam apenas o resultado tributável da mesma modalidade", () => {
  const primeiro = compensarPorModalidade({ swing: -200, day: 150 }, { swing: 50, day: 80 });
  assert.deepEqual(primeiro, { base: { swing: 0, day: 70 }, prejuizos: { swing: 250, day: 0 } });
  const segundo = compensarPorModalidade({ swing: 180, day: -40 }, primeiro.prejuizos);
  assert.deepEqual(segundo, { base: { swing: 0, day: 0 }, prejuizos: { swing: 70, day: 40 } });
  assert.throws(() => compensarPorModalidade({ swing: 1, day: 0 }, { swing: -2, day: 0 }));
});

test('percentual das vendas considera somente o custo das unidades vendidas, com taxas da compra', () => {
  const compras = [operacao('2026-01-02', 'compra', 10, 20, 10)];
  const vendas = [operacao('2026-02-02', 'venda', 2, 30, 2)];
  const carteira = calcular([...compras, ...vendas], {}, { permitirSemCotacao: true });
  assert.equal(carteira.custo, 168);
  assert.equal(carteira.custoVendido, 42);
  assert.equal(carteira.realizado, 16);
  assert.equal(carteira.naoRealizado, null);
});

test('percentual de lucro não é calculado sem cotação ou custo',()=>{
  const { taxaSobreCusto } = require('../carteira.js');
  assert.equal(taxaSobreCusto(null,100),null);
  assert.equal(taxaSobreCusto(30,0),null);
  assert.equal(taxaSobreCusto(-25,100),-.25);
  assert.equal(taxaSobreCusto(0,100),0);
});
