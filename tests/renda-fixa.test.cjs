const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcular } = require("../renda-fixa.js");

function lote(dias, campos = {}) {
  const referencia = "2026-11-30";
  const inicio = new Date(Date.parse(referencia + "T00:00:00Z") - dias * 86400000);
  return { classe: "renda_fixa", produto: "CDB", emissor: "Banco fictício",
    data: inicio.toISOString().slice(0, 10), vencimento: "2027-01-01", dataValor: referencia,
    principal: 10000, valorBruto: 10100, ...campos };
}

test("estima resgate no dia 15, deduzindo IOF antes do IR", () => {
  assert.deepEqual(calcular(lote(15)), { principal: 10000, bruto: 10100, rendimento: 100,
    iof: 50, ir: 11.25, liquido: 10038.75, dias: 15 });
});

test("observa a tabela diária completa de IOF e zera a partir do dia 30", () => {
  const percentuais = [96,93,90,86,83,80,76,73,70,66,63,60,56,53,50,
    46,43,40,36,33,30,26,23,20,16,13,10,6,3,0,0];
  percentuais.forEach((esperado, indice) => assert.equal(calcular(lote(indice + 1)).iof, esperado));
  assert.deepEqual(calcular(lote(1, { principal: 100, valorBruto: 200 })), {
    principal: 100, bruto: 200, rendimento: 100, dias: 1, iof: 2, ir: 22.05, liquido: 175.95
  });
});

test("troca de faixa de IR nos dias 181, 361 e 721", () => {
  for (const [dias, esperado] of [[30, 22.5], [180, 22.5], [181, 20], [360, 20],
    [361, 17.5], [720, 17.5], [721, 15]]) assert.equal(calcular(lote(dias)).ir, esperado);
});

test("calcula impostos nulos no prejuízo e no saldo inicial", () => {
  const perda = calcular(lote(1, { valorBruto: 9900 }));
  assert.equal(perda.rendimento, -100);
  assert.equal(perda.liquido, 9900);
  assert.equal(perda.ir + perda.iof, 0);
  assert.equal(calcular(lote(0, { valorBruto: 10000 })).liquido, 10000);
});

test("recusa valores e datas inválidas, e produtos fora do escopo", () => {
  for (const campos of [{ classe: "acao" }, { produto: "LCI" }, { emissor: "  " },
    { principal: 0 }, { principal: NaN }, { valorBruto: -1 }, { valorBruto: 1.001 },
    { data: "2026-11-31" }, { vencimento: "2026-01-01" },
    { data: "2026-12-01" }, { dataValor: "2026-11-00" }]) {
    assert.throws(() => calcular(lote(15, campos)));
  }
  assert.equal(calcular(lote(0)).iof,null);
  assert.equal(calcular(lote(181, { vencimento: "2026-11-30" })).ir, 20);
});

test('finalidade muda o agrupamento sem mudar cálculo ou duplicar o patrimônio',()=>{
  const R=globalThis.LicinRendaFixa;
  const comum={classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',data:'2026-01-02',
    principal:500,valorBruto:510,dataValor:'2026-07-02',vencimento:'2026-12-31'};
  const tatico={...comum,finalidade:'caixa_tatico'};
  assert.deepEqual(R.calcular(tatico),R.calcular(comum));
  assert.deepEqual(R.separarSaldos([comum,tatico].map(operacao=>({operacao,calculo:R.calcular(operacao)}))),
    {total:1020,renda_fixa:510,caixa_aplicado:510});
  assert.equal(R.separarSaldos([{operacao:comum,calculo:R.calcular(comum)}]).caixa_aplicado,null);
  assert.equal(R.rotulo(tatico),'Caixa tático');
});

test('CDB e caixa tático atravessam dezembro sem travar nem zerar impostos',()=>{
  const virada=lote(15,{data:'2026-12-20',dataValor:'2027-01-04',vencimento:'2028-01-01',finalidade:'caixa_tatico'});
  assert.equal(calcular(virada).dias,15);
  assert.equal(calcular(virada).iof,50);
  const maisAdiante={...virada,data:'2028-01-01',dataValor:'2028-01-16',vencimento:'2029-01-01'};
  assert.deepEqual(calcular(maisAdiante),calcular(virada));
  const antes={...virada,data:'2025-01-01',dataValor:'2025-01-16'};
  assert.equal(calcular(antes).bruto,10100);assert.equal(calcular(antes).iof,null);
});
