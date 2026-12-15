const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({});
for(const p of ['rentabilidade','recebidos','cripto','carteira','comparar-carteira']) vm.runInContext(fs.readFileSync(p+'.js','utf8'),ctx);
const api=ctx.LicinCompararCarteira;
const datas=['2026-02-02','2026-02-03','2026-02-04'];
const br=(ticker,segmento)=>({classe:'acao',ticker,segmento,tipo:'compra',quantidade:1,preco:100,data:datas[0]});
const crypto=(moeda,data= datas[0],quantidade='1.00000000',total='100',tipo='compra')=>({moeda,data,quantidade,total,tipo});
const precos=(...keys)=>new Map(keys.flatMap(key=>datas.map((d,i)=>[key+d,100+10*i])));
const perto=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,[a,b]);
const calc=(over={})=>api.curvasCategorias({datas,acoes:[],proventos:[],criptos:[],rendaFixa:[],precos:new Map(),precosCripto:new Map(),categoria:'todas',comProventos:true,...over});
test('mostra filtros por categoria, jamais por moeda, e não mostra BDR sem registro',()=>{
 const nomes=api.categorias({acoes:[br('TEST11','fii')],criptos:[crypto('BTC'),crypto('ETH')],rendaFixa:[]}).map(x=>x[0]).join(',');
 assert.equal(nomes,'todas,acao,renda_fixa,fii,cripto');
});
test('Ações inclui só créditos recebidos de ações e permite comparar sem proventos',()=>{
 const args={acoes:[br('TEST3','acao'),br('TEST11','fii')],categoria:'acao',precos:precos('TEST3','TEST11'),
 proventos:[{classe:'provento_creditado',tipo:'Dividendo',ticker:'TEST3',data:datas[1],valorRecebido:10},{classe:'provento_creditado',tipo:'JCP',ticker:'TEST11',data:datas[1],valorRecebido:50}]};
 perto(calc(args).carteira[1].indice,1.2);
 perto(calc({...args,comProventos:false}).carteira[1].indice,1.1);
});
test('Criptomoedas agrupa moedas, conta aportes como fluxo e usa o saldo exato',()=>{
 const prices=new Map([['BTC'+datas[0],100],['ETH'+datas[0],100],['BTC'+datas[1],120],['ETH'+datas[1],100],['BTC'+datas[2],120],['ETH'+datas[2],100]]);
 const r=calc({categoria:'cripto',criptos:[crypto('BTC'),crypto('ETH'),crypto('ETH',datas[1]),crypto('BTC',datas[2],'1.00000000','120','venda')],precosCripto:prices});
 perto(r.carteira[1].indice,1.1);perto(r.carteira[2].indice,1.1);
});
test('Carteira inteira mostra cobertura parcial sem tratar a cota ausente como perda',()=>{
 const r=calc({acoes:[br('TEST3','acao')],criptos:[crypto('BTC')],precos:precos('TEST3')});
 perto(r.carteira[2].indice,1.2);assert.ok(r.parciais.includes('Criptomoedas'));
 const completa=calc({acoes:[br('TEST3','acao')],criptos:[crypto('BTC')],precos:precos('TEST3'),precosCripto:new Map(datas.map(d=>['BTC'+d,100]))});
 perto(completa.carteira[2].indice,1.1);assert.equal(completa.parciais.length,0);
});
test('CDB rende apenas nas datas registradas; não vira linha diária inventada',()=>{
 const r=calc({categoria:'renda_fixa',rendaFixa:[{data:datas[0],principal:100,dataValor:datas[2],valorBruto:110}]});
 assert.equal(r.carteira[1].indice,null);
 perto(r.carteira[2].indice,1.1);
});
