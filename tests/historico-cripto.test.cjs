const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../cripto.js');
test('soma oito casas decimais, mantém encerradas e não duplica saldo manual',()=>{
 const mov=(moeda,tipo,quantidade)=>({moeda,tipo,quantidade});
 const saldos=C.saldosHistorico([mov('BTC','compra','0.00000003'),mov('BTC','venda','0.00000001'),mov('ADA','compra','1.00123456'),mov('ADA','venda','1.00123456')]);
 assert.deepEqual(saldos,{BTC:'0.00000002',ADA:'0.00000000'});
 assert.deepEqual(C.combinarSaldos({btc:'0.42',eth:'0.11'},saldos),{btc:'0.00000002',eth:'0.11'});
});
test('quantidade e totais preservam decimais, taxa desconhecida não vira zero',()=>{
 const dados={moeda:' sol ',tipo:'compra',data:'2026-12-01',quantidade:'0,00000002',preco:'12,34',total:'0,00000025',taxas:''};
 assert.deepEqual(C.validarOperacao(dados),{...dados,moeda:'SOL',quantidade:'0.00000002',preco:'12.34',total:'0.00000025',taxas:null});
 assert.throws(()=>C.validarOperacao({...dados,quantidade:'0.000000001'}));
 assert.throws(()=>C.validarOperacao({...dados,data:'2026-02-30'}));
});
