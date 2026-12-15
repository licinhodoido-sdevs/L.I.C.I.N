const {test}=require('node:test'),assert=require('node:assert/strict');
require('../carteira.js');globalThis.LicinCripto=require('../cripto.js');
let A;
try{A=require('../patrimonio-dia.js');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;A={};}
const dia='2026-12-15', data=dia+'T16:00:00Z';
const acao=(ticker, data='2026-12-14',tipo='compra')=>({ticker,classe:'acao',tipo,data,quantidade:1,preco:100,taxas:0});
const cripto=(moeda,data='2026-12-14')=>({moeda,data,tipo:'compra',quantidade:'1.00000000'});
const calcular=(o={})=>A.calcular({dia,acoes:[],rendaFixa:[],criptos:[],cotacoesB3:{},cotacoesCripto:{},...o});
test('equilibra pelo valor de abertura, combina B3 e cripto, não soma percentuais',()=>{
 const r=calcular({acoes:[acao('TEST3')],criptos:[cripto('BTC')],cotacoesB3:{TEST3:{data,preco:110,fechamentoAnterior:100}},cotacoesCripto:{BTC:{dia,preco:285,abertura:300}}});
 assert.deepEqual(r,{taxa:-.0125,reais:-5,parcial:false});
});
test('aporte de hoje não vira lucro e negociação ou fechamento antigo reduzem cobertura',()=>{
 const r=calcular({acoes:[acao('ALFA3'),acao('BETA3'),acao('ALFA3',dia),acao('HOJE3',dia)],
 cotacoesB3:{ALFA3:{data,preco:150,fechamentoAnterior:100},BETA3:{data:'2026-12-14T18:00:00Z',preco:110,fechamentoAnterior:100},HOJE3:{data,preco:180,fechamentoAnterior:100}}});
 assert.deepEqual(r,{taxa:null,reais:null,parcial:true});
});
test('CDB sem medição intradiária e cripto sem base não inventam rendimento zero',()=>{
 const r=calcular({rendaFixa:[{data:'2026-01-01',principal:100}],criptos:[cripto('ETH')],acoes:[acao('TEST3')],
 cotacoesB3:{TEST3:{data,preco:100,fechamentoAnterior:100}}});
 assert.deepEqual(r,{taxa:null,reais:null,parcial:true});
});
test('quando não consegue carregar o histórico de cripto, sinaliza parcial',()=>{
 assert.deepEqual(calcular({criptos:null}),{taxa:null,reais:null,parcial:true});
});
test('usa meia-noite de Brasília e não reaproveita vela de outra hora',()=>{
 const abertura=A.janelaBrasilia(dia);
 assert.equal(abertura,Date.parse(dia+'T03:00:00Z'));
 const linhas=[[abertura,'100','','','101'],[abertura+3600000,'101','','','102']];
 assert.deepEqual(A.lerVelas(linhas,dia,abertura+3600000),{dia,abertura:100,preco:102});
 assert.equal(A.lerVelas(linhas,dia,abertura+2*3600000),null);
});
test('zero arredondado é neutro; positivo e negativo usam sinal próprio',()=>{
 assert.deepEqual(A.exibir(-0.00001),{texto:'0,00%',estado:'zero'});
 assert.deepEqual(A.exibir(0.0042),{texto:'+0,42%',estado:'alta'});
 assert.deepEqual(A.exibir(-0.0031),{texto:'-0,31%',estado:'queda'});
});
test('compra e venda passam a contar sem transformar dinheiro movimentado em ganho',()=>{
 const r=calcular({acoes:[acao('ALFA3'),{...acao('ALFA3',dia,'venda'),preco:110},acao('BETA3',dia)],
   cotacoesB3:{ALFA3:{data,fechamentoAnterior:100},BETA3:{data,preco:105}}});
 assert.deepEqual(r,{taxa:.075,reais:15,parcial:false});
});
test('o novo ticker de cripto entra na conta e moeda vendida no passado não exige preço',()=>{
 const r=calcular({criptos:[cripto('SOL'),cripto('ADA'),{...cripto('ADA'),tipo:'venda'}],
  cotacoesCripto:{SOL:{dia,abertura:50,preco:55}}});
 assert.deepEqual(r,{taxa:.1,reais:5,parcial:false});
});
test('uma moeda nova comprada hoje conta apenas a variação depois da compra',()=>{
 const r=calcular({criptos:[{...cripto('SOL',dia),total:'50.00'}],
  cotacoesCripto:{SOL:{dia,abertura:47,preco:55}}});
 assert.deepEqual(r,{taxa:.1,reais:5,parcial:false});
});
test('um CDB novo não transforma o principal em lucro nem exige rendimentos inventados',()=>{
 const r=calcular({rendaFixa:[{data:dia,dataValor:dia,principal:100,valorBruto:100}]});
 assert.deepEqual(r,{taxa:0,reais:0,parcial:false});
});
test('posição sem cotação do dia bloqueia o total em vez de sumir dele',()=>{
 const r=calcular({acoes:[acao('ALFA3'),acao('BETA3')],cotacoesB3:{
  ALFA3:{data,preco:120,fechamentoAnterior:100},
  BETA3:{data:'2026-12-14T19:00:00Z',preco:100,fechamentoAnterior:100}
 }});
 assert.deepEqual(r,{taxa:null,reais:null,parcial:true});
});
test('série em reais exige referência à meia-noite e preço recente',()=>{
 const zero=A.janelaBrasilia(dia),agora=zero+10*60000;
 assert.deepEqual(A.lerSerieMercado([[zero,100],[zero+300000,110]],dia,agora),{dia,abertura:100,preco:110});
 assert.equal(A.lerSerieMercado([[zero+300000,110]],dia,agora),null);
 assert.equal(A.lerSerieMercado([[zero,100]],dia,zero+16*60000),null);
});
