(function(raiz){
  'use strict';
  const refe = new Map(), fech = new Map();
  function carregar(cache,caminho) {
    if (!cache.has(caminho)) {
      const promise=fetch(caminho,{credentials:'omit',signal:AbortSignal.timeout(10000)})
        .then(r=>{if(!r.ok)throw new Error('Histórico indisponível');return r.json();})
        .catch(e=>{cache.delete(caminho);throw e;});
      cache.set(caminho,promise);
    }
    return cache.get(caminho);
  }
  async function montar({acoes,proventos,de,ate}) {
    const anos=Array.from({length:Number(ate.slice(0,4))-Number(de.slice(0,4))+1},(_,i)=>String(Number(de.slice(0,4))+i));
    const rel=await Promise.all(anos.map(a=>carregar(refe,'dados/referencias/'+a+'.json')));
    const fatia=(nome)=>rel.flatMap(a=>a[nome]??[]).filter(([data])=>data>=de&&data<=ate);
    const cdiDias=fatia('cdi'), ifixDias=fatia('ifix');
    const ateComum=[cdiDias.at(-1)?.[0],ifixDias.at(-1)?.[0],ate].filter(Boolean).sort()[0];
    const ibov=fatia('ibov').filter(([data])=>data<=ateComum).map(([data,indice])=>({data,indice}));
    const datas=ibov.map(p=>p.data);
    const juntar=pts=>{
      const m=new Map(pts.map(p=>[p.data,p.indice]));
      return datas.map(data=>({data,indice:m.get(data)??null}));
    };
    const referencias=[
      {nome:'CDI',pontos:juntar(raiz.LicinRentabilidade.cdi(fatia('cdi').map(([data,taxa])=>({data,taxa}))))},
      {nome:'Ibovespa',pontos:ibov},
      {nome:'IFIX',pontos:juntar(fatia('ifix').map(([data,indice])=>({data,indice})))},
    ];
    const padrao=/^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/;
    const tickers=[...new Set(acoes.flatMap(op=>[op.ticker,op.destino]).filter(t=>padrao.test(t)))];
    const precos = new Map();
    const prefixos=[...new Set(tickers.map(t=>t[0]))];
    await Promise.all(anos.flatMap(a=>prefixos.map(pref=>{
      const caminho='dados/fechamentos/'+a+'/'+pref+'.gz.b64';
      if(!fech.has(caminho)){
        const pacote=fetch(caminho,{credentials:'omit',signal:AbortSignal.timeout(10000)})
          .then(r=>{if(!r.ok)throw new Error('Fechamento indisponível');return r.text();})
          .then(b64=>new Response(new Blob([Uint8Array.from(atob(b64),l=>l.charCodeAt(0))]).stream()
            .pipeThrough(new DecompressionStream('gzip'))).json())
          .catch(e=>{fech.delete(caminho);throw e;});
        fech.set(caminho,pacote);
      }
      return fech.get(caminho).then(pacote=>{
        for(const ticker of tickers.filter(t=>t[0]===pref))for(const [data,centavos] of pacote[ticker]??[])
          precos.set(ticker+data,centavos/100);
      }).catch(()=>{});
    })));
    const entradas=acoes.filter(op=>op.classe==='acao');
    const liquidos=proventos.filter(raiz.LicinRecebidos.valido);
    let anterior='';
    const serie=datas.map(data=>{
      const ops=acoes.filter(o=>o.data<=data);
      const saldos=raiz.LicinCarteira.calcular(ops,{}, {permitirSemCotacao:true}).posicoes.filter(p=>p.quantidade>0);
      const incompleta=saldos.some(p=>!precos.has(p.ticker+data));
      const valor=incompleta?null:saldos.reduce((s,p)=>s+p.quantidade*precos.get(p.ticker+data),0);
      const fluxo=entradas.filter(o=>o.data>anterior&&o.data<=data).reduce((s,o)=>s+(o.tipo==='compra'?1:-1)*o.quantidade*o.preco,0);
      const creditos=liquidos.filter(o=>o.data>anterior&&o.data<=data).reduce((s,o)=>s+o.valorRecebido,0);
      anterior=data;
      return {data,valor,fluxo,proventos:creditos};
    });
    // Antes da primeira posição em aberto não há retorno da carteira.
    const inicio=serie.findIndex(p=>p.valor>0);
    const carteira=raiz.LicinRentabilidade.carteira(serie.map((p,i)=>inicio<0||i<inicio?{...p,valor:null}:p));
    return [{nome:'Minha carteira na B3',pontos:carteira},...referencias];
  }
  raiz.LicinCompararCarteira=Object.freeze({montar});
})(globalThis);
