(function(raiz){
  'use strict';
  const refe = new Map(), fech = new Map();
  // Troca de código efetiva em 18/11/2024, sem mudança do tipo de ação.
  const isa = {TRPL3:'ISAE3',TRPL4:'ISAE4'};
  function tickerFechamento(ticker,data){
    return data>='2024-11-18'&&Object.hasOwn(isa,ticker)?isa[ticker]:ticker;
  }
  // O aviso aos acionistas da Automob fixa 29/05/2025 como o primeiro
  // pregão do grupamento 50:1. Uma baixa do dia seguinte pode ser a data
  // operacional do extrato; alinhar apenas a quantidade usada no gráfico.
  function alinharEventosCotacao(operacoes){
    return operacoes.map(op=>{
      if(op.classe==='evento_acao'&&op.tipo==='grupamento'&&op.ticker==='AMOB3'&&
        op.data==='2025-05-30'&&Number.isFinite(op.quantidadeAnterior)&&op.quantidadeAnterior>0&&
        Number.isFinite(op.quantidadePosterior)&&Math.abs(op.quantidadeAnterior/50-op.quantidadePosterior)<1e-8)
        return {...op,data:'2025-05-29'};
      return op;
    });
  }
  function indiceCarteira(serie){
    const inicio=serie.findIndex(p=>p.valor>0&&!p.situacao);
    const base=serie.map((p,i)=>i<inicio||inicio<0?{...p,valor:null}:p.situacao?{...p,valor:null}:p);
    return raiz.LicinRentabilidade.carteira(base).map((p,i)=>({...p,situacao:serie[i].situacao??(p.indice==null?'sem-base':null)}));
  }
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
    const originais=acoes.flatMap(op=>[op.ticker,op.destino]).filter(t=>padrao.test(t));
    const tickers=[...new Set(originais.flatMap(t=>[t,tickerFechamento(t,ate)]))];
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
    const comDatasDeMercado=alinharEventosCotacao(acoes);
    const entradas=acoes.filter(op=>op.classe==='acao');
    const liquidos=proventos.filter(raiz.LicinRecebidos.valido);
    let anterior='',tinhaPosicao=false;
    const serie=datas.map(data=>{
      const ops=comDatasDeMercado.filter(o=>o.data<=data);
      const saldos=raiz.LicinCarteira.calcular(ops,{}, {permitirSemCotacao:true}).posicoes.filter(p=>p.quantidade>0);
      const incompleta=saldos.some(p=>!precos.has(tickerFechamento(p.ticker,data)+data));
      const valor=incompleta?null:saldos.reduce((s,p)=>s+p.quantidade*precos.get(tickerFechamento(p.ticker,data)+data),0);
      // No pregão da venda total ainda se calcula o efeito da venda. O dia seguinte sem posição é um intervalo vazio.
      const situacao=incompleta?'sem-cotacao':!saldos.length&&!tinhaPosicao?'sem-posicao':null;
      tinhaPosicao=saldos.length>0;
      const fluxo=entradas.filter(o=>o.data>anterior&&o.data<=data).reduce((s,o)=>s+(o.tipo==='compra'?1:-1)*o.quantidade*o.preco,0);
      const creditos=liquidos.filter(o=>o.data>anterior&&o.data<=data).reduce((s,o)=>s+o.valorRecebido,0);
      anterior=data;
      return {data,valor,fluxo,proventos:creditos};
    });
    const carteira=indiceCarteira(serie);
    return [{nome:'Minha carteira na B3',pontos:carteira},...referencias];
  }
  raiz.LicinCompararCarteira=Object.freeze({montar,tickerFechamento,indiceCarteira,alinharEventosCotacao});
})(globalThis);
