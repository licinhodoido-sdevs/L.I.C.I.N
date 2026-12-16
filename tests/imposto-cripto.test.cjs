const test=require('node:test');
const assert=require('node:assert/strict');
const calcular=(x)=>require('../imposto-cripto.js').simular(x);
const base={periodo:'2026-12',vendas:'35000.00',ganhos:'10000.00',escopo:true};
test('teto inclusivo considera o total bruto agregado do mês',()=>{
  assert.deepEqual(calcular(base),{estado:'isento',imposto:0});
});
test('um centavo acima tributa todo o ganho positivo conferido',()=>{
  assert.deepEqual(calcular({...base,vendas:'35000.01'}),{estado:'tributavel',imposto:150000});
});
test('limite não transforma venda sem ganho em imposto',()=>{
  assert.deepEqual(calcular({...base,vendas:'40000',ganhos:'0'}),{estado:'sem-ganho',imposto:0});
});
test('não presume país, custo ou base fiscal',()=>{
  for (const item of [{escopo:false},{ganhos:''},{ganhos:'-12'},{ganhos:'40001'}]) {
    assert.throws(()=>calcular({...base,...item}),/Confira|Informe/);
  }
});
test('casos com faixas adicionais e anos anteriores ficam fora do simulador',()=>{
  assert.throws(()=>calcular({...base,vendas:'9000000',ganhos:'5000000.01'}),/GCAP/);
  assert.throws(()=>calcular({...base,periodo:'2025-12'}),/2026/);
});
test('histórico não conta compras nem mistura os meses',()=>{
  const f=require('../imposto-cripto.js').historico;
  assert.deepEqual(f([{data:'2026-12-05',tipo:'venda',total:'200.125'},{data:'2026-12-06',tipo:'venda',total:'41.01'},{data:'2026-12-05',tipo:'compra',total:'999'},{data:'2026-11-05',tipo:'venda',total:'300'}],'2026-12'),{quantidade:2,valor:241.135});
  assert.equal(f(null,'2026-12'),null);
});
