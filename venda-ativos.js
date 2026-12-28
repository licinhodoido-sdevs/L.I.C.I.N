(function(raiz){
 'use strict';
 const carteira=raiz.LicinCarteira??(typeof require==='function'?require('./carteira.js'):null);
 const renda=raiz.LicinRendaFixa??(typeof require==='function'?require('./renda-fixa.js'):null);
 const moedas=raiz.LicinCripto??(typeof require==='function'?require('./cripto.js'):null);
 function b3(operacoes,classe,data){
   if(!data||!Object.hasOwn(carteira.categorias,classe))return [];
   return carteira.calcular(operacoes.filter(op=>op.data<=data),{}, {permitirSemCotacao:true}).posicoes
     .filter(p=>(p.segmento??'acao')===classe&&p.quantidade>0).sort((a,b)=>a.ticker.localeCompare(b.ticker));
 }
 function cdbs(operacoes){
   return operacoes.filter(op=>typeof op.id==='string'&&op.id&&renda.calcular(op).principal>0&&renda.calcular(op).bruto>0);
 }
 function cripto(operacoes,data){
   if(!Array.isArray(operacoes)||!data)return [];
   return Object.entries(moedas.saldosHistorico(operacoes.filter(op=>op.data<=data)))
     .filter(([,q])=>Number(q)>0).sort(([a],[b])=>a.localeCompare(b))
     .map(([moeda,quantidade])=>({moeda,quantidade}));
 }
 const api=Object.freeze({b3,cdbs,cripto});
 if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinVendaAtivos=api;
})(globalThis);
