(function(raiz){
  'use strict';
  const bsb=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
  const valor=x=>Number.isFinite(x)&&x>0;
  const simboloCripto = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;
  const ontem = dia => new Date(Date.parse(dia + 'T00:00:00Z') - 86400000).toISOString().slice(0,10);
  function ativosCripto(criptos,dia){
    const inicio=raiz.LicinCripto.saldosHistorico(criptos.filter(o=>o.data<dia));
    return [...new Set([...Object.keys(inicio).filter(m=>valor(Number(inicio[m]))),
      ...criptos.filter(o=>o.data===dia).map(o=>o.moeda)])].filter(m=>simboloCripto.test(m)).sort();
  }
  function calcular({dia,acoes,rendaFixa,criptos,cotacoesB3,cotacoesCripto,criptoManual=false}){
    const b3=instante=>new Map(raiz.LicinCarteira.calcular(acoes.filter(o=>o.data<=instante),{},{permitirSemCotacao:true})
      .posicoes.map(p=>[p.ticker,p.quantidade]));
    const anteriores=b3(ontem(dia)), atuais=b3(dia);
    const acoesDia=acoes.filter(o=>o.data===dia);
    const eventos=new Set(acoesDia.filter(o=>o.classe==='evento_acao').flatMap(o=>[o.ticker,o.destino]));
    const tradesB3=acoesDia.filter(o=>o.classe!=='evento_acao');
    const opsCripto=criptos??[];
    const antesCripto=raiz.LicinCripto.saldosHistorico(opsCripto.filter(o=>o.data<dia));
    const hojeCripto=raiz.LicinCripto.saldosHistorico(opsCripto.filter(o=>o.data<=dia));
    let incompleto=criptos==null||criptoManual,cap=0,delta=0;
    function somar(antes,depois,base,preco,trades,montante){
      if(!valor(antes)&&!valor(depois)&&!trades.length)return;
      if((valor(antes)&&!valor(base))||(valor(depois)&&!valor(preco))){incompleto=true;return;}
      let compras=0,vendas=0;
      for(const op of trades){
        const total=montante(op);
        if(!valor(total)||!['compra','venda'].includes(op.tipo)){incompleto=true;return;}
        if(op.tipo==='compra')compras+=total;else vendas+=total;
      }
      const inicio=valor(antes)?antes*base:0, fim=valor(depois)?depois*preco:0;
      cap+=inicio+compras;
      delta+=fim-inicio-compras+vendas;
    }
    for(const t of new Set([...anteriores.keys(),...atuais.keys()])){
      const q0=anteriores.get(t)??0,q1=atuais.get(t)??0,trades=tradesB3.filter(o=>o.ticker===t);
      if(eventos.has(t)&&(q0>0||q1>0||trades.length)){incompleto=true;continue;}
      const q=cotacoesB3[t], hora=Date.parse(q?.data);
      const deHoje=Number.isFinite(hora)&&bsb.format(new Date(hora))===dia;
      somar(q0,q1,deHoje?q.fechamentoAnterior:null,deHoje?q.preco:null,trades,o=>o.quantidade*o.preco);
    }
    for(const m of ativosCripto(opsCripto,dia)){
      const c=cotacoesCripto[m], cot=c?.dia===dia?c:null;
      somar(Number(antesCripto[m]??0),Number(hojeCripto[m]??0),cot?.abertura,cot?.preco,
        opsCripto.filter(o=>o.data===dia&&o.moeda===m),o=>Number(o.total));
    }
    for(const o of rendaFixa.filter(o=>o.data<=dia&&(o.principal>0||o.historicoCdb))){
      if(o.historicoCdb){
        const R=raiz.LicinRendaFixa, inicio=R.saldoCdbNaData(o,ontem(dia)), fim=R.saldoCdbNaData(o,dia);
        if(!Number.isFinite(inicio)||!Number.isFinite(fim)){incompleto=true;continue;}
        const {aportes,resgates}=R.fluxosCdb(o,ontem(dia),dia);
        cap+=inicio+aportes;delta+=fim-inicio-aportes+resgates;continue;
      }
      // Uma aplicação de hoje entra pelo principal, não como retorno. Para as
      // anteriores não se presume o saldo de ontem a partir de uma foto isolada.
      if (o.data===dia && o.dataValor===dia && Number.isFinite(o.valorBruto)){
        cap+=o.principal;delta+=o.valorBruto-o.principal;
      }else if(o.data===ontem(dia)&&o.dataValor===dia&&Number.isFinite(o.valorBruto)){
        cap+=o.principal;delta+=o.valorBruto-o.principal;
      }else incompleto=true;
    }
    return {taxa:!incompleto&&cap>0?delta/cap:null,reais:!incompleto&&cap>0?delta:null,parcial:incompleto};
  }
  function janelaBrasilia(dia){
    if(!/^\d{4}-\d\d-\d\d$/.test(dia))return null;
    const meio=new Date(dia+'T12:00:00Z');
    if(!Number.isFinite(+meio)||meio.toISOString().slice(0,10)!==dia)return null;
    const partes=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',timeZoneName:'longOffset'}).formatToParts(meio);
    const offset=partes.find(p=>p.type==='timeZoneName')?.value.replace('GMT','');
    return offset?Date.parse(dia+'T00:00:00'+offset):null;
  }
  function lerVelas(linhas,dia,agora=Date.now()){
    const ini=janelaBrasilia(dia);
    if(!Array.isArray(linhas)||!Number.isFinite(ini)||linhas[0]?.[0]!==ini)return null;
    const fim=Math.floor(agora/3600000)*3600000;
    const atual=linhas.find(l=>l[0]===fim);
    const abertura=Number(linhas[0][1]),preco=Number(atual?.[4]);
    return valor(abertura)&&valor(preco)?{dia,abertura,preco}:null;
  }
  const idsMercado = Object.freeze({BTC:'bitcoin',ETH:'ethereum',SOL:'solana',ADA:'cardano',
    XRP:'ripple',BNB:'binancecoin',DOGE:'dogecoin',LINK:'chainlink',LTC:'litecoin',AVAX:'avalanche-2',DOT:'polkadot'});
  function lerSerieMercado(pontos,dia,agora=Date.now()){
    const ini=janelaBrasilia(dia);
    if(!Array.isArray(pontos)||!Number.isFinite(ini)||bsb.format(new Date(agora))!==dia)return null;
    const validos=pontos.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&valor(p[1])&&p[0]>=ini&&p[0]<=agora);
    const primeiro=validos.find(p=>p[0]===ini);
    const ultimo=validos.reduce((a,p)=>!a||p[0]>a[0]?p:a,null);
    return primeiro&&ultimo&&agora-ultimo[0]<=15*60000?{dia,abertura:primeiro[1],preco:ultimo[1]}:null;
  }
  async function consultarCripto(moedas,dia){
    const abertura=janelaBrasilia(dia);
    if(!Number.isFinite(abertura))return {};
    const r=await Promise.all([...new Set(moedas)].filter(m=>/^[A-Z0-9]{1,15}$/.test(m)).map(async m=>{
      const opcoes=()=>({credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6500)});
      if (Object.hasOwn(idsMercado,m)) {
        try {
          const url=new URL('https://api.coingecko.com/api/v3/coins/'+idsMercado[m]+'/market_chart');
          url.search=new URLSearchParams({vs_currency:'brl',days:'1'});
          const res=await fetch(url,opcoes());
          const valor=res.ok?lerSerieMercado((await res.json()).prices,dia):null;
          if(valor)return [m,valor];
        }catch{/* A outra fonte ainda pode fornecer a base em reais. */}
      }
      try{
        const url=new URL('https://data-api.binance.vision/api/v3/klines');
        url.search=new URLSearchParams({symbol:m+'BRL',interval:'1h',startTime:String(abertura),limit:'24'});
        const res=await fetch(url,opcoes());
        return res.ok?[m,lerVelas(await res.json(),dia)]:null;
      }catch{return null;}
    }));
    return Object.fromEntries(r.filter(v=>v?.[1]));
  }
  function exibir(taxa){
    if(!Number.isFinite(taxa))return {texto:'—',estado:'indisponivel'};
    // 0,00% deve ser neutro mesmo se houver uma fração abaixo da precisão exibida.
    const redonda=Math.round(Math.abs(taxa)*1e4)*Math.sign(taxa)/1e4;
    const formato=new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'});
    return {texto:formato.format(redonda),estado:redonda>0?'alta':redonda<0?'queda':'zero'};
  }
  const api=Object.freeze({calcular,ativosCripto,consultarCripto,lerSerieMercado,lerVelas,janelaBrasilia,exibir});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.LicinPatrimonioDia=api;
})(globalThis);
