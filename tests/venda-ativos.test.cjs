const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const C=require('../carteira.js'),R=require('../renda-fixa.js'),K=require('../cripto.js');
const op=(ticker,tipo,quantidade,data='2026-12-01',segmento='acao')=>({classe:'acao',segmento,ticker,tipo,quantidade,data,preco:10,taxas:0});
const a={id:'a',classe:'renda_fixa',produto:'CDB',emissor:'Banco Teste',data:'2026-12-01',dataValor:'2026-12-20',vencimento:'2028-01-01',principal:1000,valorBruto:1010};
const b={...a,id:'b',finalidade:'caixa_tatico',vencimento:'2029-01-01'};
const z=R.reaplicarCdb(a,{tipo:'resgate',id:'r',data:'2026-12-20',valorBruto:1010,valorLiquido:1008,alocacoes:[{loteId:'a',principal:1000}]},{data:'2026-12-20',valorBruto:0});
const dados=[op('TEST3','compra',10),op('TEST3','venda',3,'2026-12-10'),op('ZERO3','compra',2),op('ZERO3','venda',2),op('FUND11','compra',5,'2026-12-01','fii')];
const V=()=>require('../venda-ativos.js');
test('venda B3 lista somente posição positiva da categoria, na data da venda',()=>{
 assert.deepEqual(V().b3(dados,'acao','2026-12-20').map(p=>[p.ticker,p.quantidade]),[['TEST3',7]]);
 assert.deepEqual(V().b3(dados,'acao','2026-12-05').map(p=>[p.ticker,p.quantidade]),[['TEST3',10]]);
 assert.deepEqual(V().b3(dados,'fii','2026-12-20').map(p=>p.ticker),['FUND11']);
 assert.deepEqual(V().b3(dados,'acao','2026-11-30'),[]);
});
test('resgate identifica cada CDB por id e exclui resgatado integralmente',()=>{
 assert.deepEqual(V().cdbs([z,b]).map(p=>[p.id,p.valorBruto]),[['b',1010]]);
 assert.deepEqual(V().cdbs([a,b]).map(p=>p.id),['a','b']);
});
test('criptomoedas lista saldo positivo do histórico, preserva casas decimais',()=>{
 const ops=[{moeda:'BTC',tipo:'compra',quantidade:'0.00010001',data:'2026-12-01'},{moeda:'BTC',tipo:'venda',quantidade:'0.00000001',data:'2026-12-10'},{moeda:'ETH',tipo:'compra',quantidade:'1',data:'2026-12-01'},{moeda:'ETH',tipo:'venda',quantidade:'1',data:'2026-12-02'}];
 assert.deepEqual(V().cripto(ops,'2026-12-20'),[{moeda:'BTC',quantidade:'0.00010000'}]);
 assert.deepEqual(V().cripto(null,'2026-12-20'),[]);
});
test('formulário oferece seleção e encaminha o resgate existente sem criar nova aplicação',()=>{
 const html=fs.readFileSync('index.html','utf8'), app=fs.readFileSync('app.js','utf8');
 assert.match(html,/name="tipoCdb"/);assert.match(html,/name="cdbResgate"/);assert.match(html,/name="tickerVenda"/);assert.match(html,/name="moedaVenda"/);
 assert.match(app,/abrirMovimentoCdb\(original,'resgate'\)/);
 assert.match(app,/LicinVendaAtivos\.b3/);assert.match(app,/LicinVendaAtivos\.cdbs/);
});
test('controlador de formulário filtra saldo e encaminha CDB existente sem gravar',()=>{
 const app=fs.readFileSync('app.js','utf8'),V= require('../venda-ativos.js');
 const lista=()=>({value:'',replaceChildren(...ops){this.options=ops;this.value=ops[0].value;}});
 const campos={classe:{value:'acao'},tipo:{value:'venda'},data:{value:'2026-12-20'},ticker:{},tickerVenda:lista(),quantidade:{},tipoCdb:{value:'resgate'},cdbResgate:lista()};
 const els=Object.fromEntries(['campo-ticker-venda','saldo-ticker-venda','campo-tipo-cdb','campo-cdb-resgate','cdb-cadastro-campos','erro-operacao','operacao'].map(id=>[id,{}]));
 const busca={},formulario={querySelector:()=>busca};let fechado=0;els.operacao.close=()=>fechado++;
 const registrar={},calls=[];const $=id=>els[id];
 const inicio=app.indexOf('  function preencherOpcoes'),fim=app.indexOf('  function selecionarClasse',inicio);
 const sub=app.slice(app.indexOf("  formulario.addEventListener('submit', async evento =>"),app.indexOf('    registrar.disabled = true;\n    try {\n      const op = criarOperacao',app.indexOf("  formulario.addEventListener('submit', async evento =>")));
 const handlers={};
 formulario.addEventListener=(tipo,fn)=>handlers[tipo]=fn;
 const control=new Function('$','campos','formulario','registrar','dados','LicinCarteira','LicinRendaFixa','LicinVendaAtivos','fracionario','Option','valor','dataBR','previaCdb','abrirMovimentoCdb','edicao',app.slice(inicio,fim)+sub+'}); return {selecionarVendaB3,selecionarResgateCdb}')( $,campos,formulario,registrar,{acoes:dados,rendaFixa:[a,b]},C,R,V,new Intl.NumberFormat('pt-BR'),function(t,v){this.text=t;this.value=v;},n=>String(n),s=>s,()=>{},(op,tipo)=>calls.push([op.id,tipo]),null );
 control.selecionarVendaB3();assert.deepEqual(campos.tickerVenda.options.map(o=>o.value),['','TEST3']);
 campos.tickerVenda.value='TEST3';control.selecionarVendaB3();assert.equal(campos.quantidade.max,'7');assert.equal(campos.ticker.disabled,true);
 campos.classe.value='renda_fixa';control.selecionarResgateCdb();assert.equal(els['cdb-cadastro-campos'].disabled,true);
 assert.deepEqual(campos.cdbResgate.options.map(o=>o.value),['','a','b']);
 campos.cdbResgate.value='b';handlers.submit({preventDefault(){}});assert.equal(fechado,1);assert.deepEqual(calls,[['b','resgate']]);
});
test('novo lançamento de venda usa ticker selecionado, sem substituir ticker de edição',()=>{
 const app=fs.readFileSync('app.js','utf8'),inicio=app.indexOf('  function criarOperacao'),fim=app.indexOf("  formulario.addEventListener('submit', async evento =>",inicio);
 const criar=new Function('edicao','dados','LicinCarteira','calcular',app.slice(inicio,fim)+'return criarOperacao;')(null,{acoes:dados},C,C.calcular);
 const f=new Map(Object.entries({classe:'acao',ticker:'ZERO3',tickerVenda:'TEST3',tipo:'venda',data:'2026-12-20',quantidade:'7',preco:'12',taxas:'0'}));
 assert.equal(criar(f).ticker,'TEST3');f.set('quantidade','8');assert.throws(()=>criar(f),/Saldo insuficiente/);
});
