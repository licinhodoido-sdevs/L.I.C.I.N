const test = require('node:test'), assert = require('node:assert/strict');
const N = () => require('../novidades.js');
test('filtra anúncios recentes, deduplica links e nunca inclui cotações',()=>{
  const a={titulo:'Balanço',data:'2026-12-11',url:'https://www.rad.cvm.gov.br/a'};
  const b={titulo:'Dividendos',data:'2026-12-12',url:'https://www.rad.cvm.gov.br/b'};
  const antigos={...b,data:'2025-12-10'};
  assert.deepEqual(N().listar([{ticker:'DEMO3',docs:{releases:[a],divulgacoes:[a],fatos:[b,antigos],precos:[{...a,url:'https://www.rad.cvm.gov.br/c'}]}}], '2026-12-14').map(v=>v.titulo), ['Dividendos','Balanço']);
});

test('separa dividendos extraordinários de alterações e preserva o comunicado',()=>{
  const base={data:'2026-12-12',url:'https://www.rad.cvm.gov.br/doc'};
  const titulos=['Distribuição de dividendos extraordinários','Alteração da Data de Pagamento de Distribuição Extraordinária de Dividendos','Retificação do Valor por Ação dos Juros Sobre Capital Próprio','Cancelamento do pagamento de dividendos','(i) Cancelamento da Assembleia Geral Extraordinária||(ii) Distribuição de Dividendos','Dividendo de R$ 5,00','Resultado sobre proposta de redução de dividendos','Alteração da data da Assembleia Geral e distribuição de dividendos','Sem cancelamento de dividendos','Retificação da data-com dos dividendos'];
  const docs={fatos:titulos.map((titulo,i)=>({...base,url:base.url+i,titulo}))};
  const itens=N().listar([{ticker:'DEMO3',docs}],'2026-12-14');
  const classificar=titulo=>itens.find(i=>i.titulo===titulo).destaqueProvento;
  assert.deepEqual(titulos.map(classificar),['Dividendo extraordinário','Alteração de pagamento','Correção de valor por ação','Cancelamento de pagamento',undefined,undefined,undefined,undefined,undefined,'Mudança na data de direito']);
  assert.equal(itens.find(i=>i.destaqueProvento==='Dividendo extraordinário').url,base.url+'0');
});
