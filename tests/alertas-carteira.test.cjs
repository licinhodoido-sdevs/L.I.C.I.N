const test = require('node:test');
const assert = require('node:assert/strict');
const { selecionarComunicados, variacao, bitcoinDiario } = require('../alertas-mercado.js');
const noticia = (ticker,titulo,id) => ({ticker,titulo,data:'2026-12-14',url:'https://www.rad.cvm.gov.br/doc/'+id});

test('mantém só ativos abertos e não repete o boletim genérico da CVM',()=>{
  const entrada = [
    noticia('ITUB4','Apresentação de resultados',1),
    noticia('ITUB4','Recuperação judicial',2),
    noticia('ITUB4','Oferta pública de aquisição de ações',3),
    noticia('VALE3','Fato relevante',4),
    {...noticia('ITUB4','Fonte falsa',5),url:'https://not-cvm.gov.br/doc'},
  ];
  assert.deepEqual(selecionarComunicados(entrada,['ITUB4'],'2026-12-14').map(n=>n.titulo),['Apresentação de resultados']);
  assert.deepEqual(selecionarComunicados(entrada,[],'2026-12-14'),[]);
});

test('compara dois fechamentos publicados e exclui linhas irregulares ou futuras',()=>{
  const r=variacao([['2026-12-11',110000],['2026-12-10',100000],['2026-12-13',200000],['2026-12-32',123],['2026-12-09',0]],'2026-12-12');
  assert.equal(r.anterior,'2026-12-10');
  assert.equal(r.data,'2026-12-11');
  assert.ok(Math.abs(r.percentual-.1)<1e-9);
});

test('BTC usa close, não abertura nem a vela UTC ainda em andamento',()=>{
  const utc=d=>Date.parse(d+'T00:00:00Z')/1000;
  const r=bitcoinDiario([[utc('2026-12-14'),1,9,2,9,1],[utc('2026-12-13'),1,9,9,4,1],[utc('2026-12-12'),1,9,7,5,1]],'2026-12-14');
  assert.equal(r.data,'2026-12-13');
  assert.ok(Math.abs(r.percentual+.2)<1e-9);
  assert.equal(bitcoinDiario([[utc('2026-12-13'),1,9,9,4,1],[utc('2026-12-11'),1,9,7,5,1]],'2026-12-14'),null);
});
