const test = require('node:test'), assert = require('node:assert/strict');
const N = () => require('../novidades.js');
test('filtra anúncios recentes, deduplica links e nunca inclui cotações',()=>{
  const a={titulo:'Balanço',data:'2026-12-11',url:'https://www.rad.cvm.gov.br/a'};
  const b={titulo:'Dividendos',data:'2026-12-12',url:'https://www.rad.cvm.gov.br/b'};
  const antigos={...b,data:'2025-12-10'};
  assert.deepEqual(N().listar([{ticker:'DEMO3',docs:{releases:[a],divulgacoes:[a],fatos:[b,antigos],precos:[{...a,url:'https://www.rad.cvm.gov.br/c'}]}}], '2026-12-14').map(v=>v.titulo), ['Dividendos','Balanço']);
});
