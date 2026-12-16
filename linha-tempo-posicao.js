(function(raiz){
  'use strict';
  const codigo=/^[A-Z]{4}[0-9]{1,2}$/;
  function dia(s) {
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d=new Date(s+'T00:00:00Z');
    return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
  }
  const oficiais=Object.freeze({TRPL3:'ISAE3',TRPL4:'ISAE4'});
  const tickerAtual=t=>Object.hasOwn(oficiais,t)?oficiais[t]:t;
  function montar({ticker,hoje,porTicker={},operacoes=[],creditos=[],periodos=[]}={}) {
    if(!codigo.test(ticker)||!dia(hoje)) return {primeiraCompra:null,itens:[]};
    const atual=tickerAtual(ticker);
    const emissor=porTicker[atual];
    const daEmpresa=t=>codigo.test(t)&&
      (tickerAtual(t)===atual || (emissor && porTicker[tickerAtual(t)]===emissor));
    const validas=operacoes.filter(e=>e?.classe==='acao' && (e.tipo==='compra'||e.tipo==='venda') &&
      daEmpresa(e.ticker)&&dia(e.data)&&e.data<=hoje && Number.isSafeInteger(e.quantidade)&&e.quantidade>0);
    const primeiraCompra=validas.filter(e=>e.tipo==='compra').reduce((dia,e)=>!dia||e.data<dia?e.data:dia,null);
    if(!primeiraCompra) return {primeiraCompra:null,itens:[]};
    const janela=d=>dia(d)&&d>=primeiraCompra&&d<=hoje;
    const itens=validas.filter(e=>janela(e.data)).map(e=>({tipo:e.tipo,data:e.data,ticker:e.ticker,quantidade:e.quantidade,
      preco:Number.isFinite(e.preco)&&e.preco>0?e.preco:null}));
    for(const e of creditos) {
      if(e?.classe!=='provento_creditado'||!['Dividendo','JCP','Reembolso'].includes(e.tipo)||!daEmpresa(e.ticker)||!janela(e.data)||
        !Number.isFinite(e.valorRecebido)||e.valorRecebido<=0) continue;
      itens.push({tipo:e.tipo,data:e.data,ticker:e.ticker,valorRecebido:e.valorRecebido});
    }
    const balanços=new Map();
    for(const p of periodos) {
      if(!['ITR','DFP'].includes(p?.tipo)||!dia(p.fim)||!janela(p.entregueEm)||p.fim>p.entregueEm) continue;
      const chave=p.tipo+'|'+p.fim;
      const anterior=balanços.get(chave);
      if(!anterior || ((p.escopo==='consolidado') >= (anterior.escopo==='consolidado') &&
                      (p.escopo!==anterior.escopo || p.entregueEm>=anterior.entregueEm))) balanços.set(chave,p);
    }
    for(const p of balanços.values()) itens.push({tipo:'balanco',data:p.entregueEm,fim:p.fim,inicio:p.inicio,documento:p.documento,formulario:p.tipo});
    itens.sort((a,b)=>b.data.localeCompare(a.data));
    return {primeiraCompra,itens};
  }
  const api=Object.freeze({montar});
  if(typeof module==='object'&&module.exports) module.exports=api;
  else raiz.LicinLinhaTempoPosicao=api;
})(globalThis);
