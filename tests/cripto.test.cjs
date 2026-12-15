const test=require('node:test'),assert=require('node:assert/strict');
const C=()=>require('../cripto.js');
test('valor separado por moeda, sem confundir saldo vazio com zero',()=>{
 const r=C().posicoes({btc:'0.00212771',eth:'0.00311230'},{btc:270612.57,eth:8371.82});
 assert.deepEqual(r.map(p=>p.valor),[575.79,26.06]);
 assert.equal(C().posicoes({btc:0,eth:null},{})[0].valor,0);
 assert.equal(C().posicoes({btc:0,eth:null},{})[1].valor,null);
});
test('usa somente o par BRL correto e não presume cotação ausente',()=>{
 assert.deepEqual(C().cotacoes([{pair:'BTC-BRL',last:'100001'},{pair:'ETH-USD',last:'50'},{pair:'ETH-BRL',last:'0'}]),{btc:100001});
});
test('moedas novas com posição aberta entram na tabela e no total, sem as encerradas',()=>{
  const saldo=C().combinarSaldos({btc:0,eth:0},{SOL:'2.00000000',ADA:'0.00000000'});
  assert.deepEqual(C().posicoes(saldo,C().cotacoes([{pair:'SOL-BRL',last:'50'}])).map(x=>[x.moeda,x.valor]),
    [['btc',0],['eth',0],['sol',100]]);
});
