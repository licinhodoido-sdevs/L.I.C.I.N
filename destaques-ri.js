(function(raiz){
  'use strict';
  const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
  function ordem(setor){
    const s=String(setor??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    if(/banco|intermediac|credito/.test(s))return ['perdasCredito','intermediacao','carteiraCredito','depositos'];
    if(/energia|transmiss|eletric/.test(s))return ['financiamentos','caixa','receitaEnergia','contratosConcessao'];
    return ['resultadoOperacional','caixa','financiamentos'];
  }
  function destaques(periodo,setor){
    if(!iso(periodo?.fim))return [];
    const indicadores=ordem(setor);
    const itens=[{chave:'lucro',rotulo:periodo.rotuloLucro??'Lucro líquido',valor:periodo.lucro,
      anterior:periodo.lucroAnterior,referenciaAnterior:periodo.referenciaAnterior},
      ...(Array.isArray(periodo.metricas)?periodo.metricas:[]),
      {chave:'receita',rotulo:periodo.rotuloReceita??'Receita',valor:periodo.receita,
        anterior:periodo.receitaAnterior,referenciaAnterior:periodo.referenciaAnterior}];
    const rank=k=>k==='lucro'?-1:indicadores.includes(k)?indicadores.indexOf(k):100;
    const vistos=new Set();
    return itens.filter(m=>m&&Number.isFinite(m.valor)&&Number.isFinite(m.anterior)&&iso(m.referenciaAnterior)&&
      m.referenciaAnterior<periodo.fim&&typeof m.rotulo==='string'&&!vistos.has(m.chave)&&vistos.add(m.chave))
      .sort((a,b)=>rank(a.chave)-rank(b.chave)).slice(0,4)
      .map(m=>({rotulo:m.rotulo,valor:m.valor,anterior:m.anterior,referenciaAnterior:m.referenciaAnterior,
        variacao:m.anterior>0&&m.valor>=0?(m.valor-m.anterior)/m.anterior:null}));
  }
  const api=Object.freeze({destaques});
  if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinDestaquesRi=api;
})(globalThis);
