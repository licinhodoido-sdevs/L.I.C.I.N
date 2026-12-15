(function(raiz){
  'use strict';
  const bsb=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
  const valor=x=>Number.isFinite(x)&&x>0;
  const moedaPatrimonio=new Set(['BTC','ETH']);
  function calcular({dia,acoes,rendaFixa,criptos,cotacoesB3,cotacoesCripto,criptoManual=false}){
    const b3Abertura=raiz.LicinCarteira.calcular(acoes.filter(o=>o.data<dia),{},{permitirSemCotacao:true}).posicoes;
    const mudaram=new Set(acoes.filter(o=>o.data===dia).flatMap(o=>[o.ticker,o.destino]));
    const mudaramCripto=new Set(criptos?.filter(o=>o.data===dia).map(o=>o.moeda));
    const criptoAbertura=raiz.LicinCripto.saldosHistorico((criptos??[]).filter(o=>o.data<dia));
    // Só mede a variação nas posições comparáveis do início do dia.
    // Operações do dia, proventos, CDB sem cota intradiária e caixa não viram lucro.
    let parcial=criptos==null||criptoManual||rendaFixa.some(o=>o.data<=dia&&o.principal>0)||
      mudaram.size>0||mudaramCripto.size>0;
    let cap=0,delta=0;
    function somar(q,base,preco){
      if(!valor(q))return;
      if(!valor(base)||!valor(preco)){parcial=true;return;}
      cap+=q*base; delta+=q*(preco-base);
    }
    for(const p of b3Abertura){
      if(!valor(p.quantidade)||mudaram.has(p.ticker))continue;
      const q=cotacoesB3[p.ticker], data=Date.parse(q?.data);
      const hoje=Number.isFinite(data)&&bsb.format(new Date(data))===dia;
      somar(p.quantidade,hoje?q.fechamentoAnterior:null,hoje?q.preco:null);
    }
    for(const [moeda,q] of Object.entries(criptoAbertura)){
      if(!moedaPatrimonio.has(moeda)||mudaramCripto.has(moeda))continue;
      const c=cotacoesCripto[moeda];
      somar(Number(q),c?.dia===dia?c.abertura:null,c?.dia===dia?c.preco:null);
    }
    return {taxa:cap>0?delta/cap:null,reais:cap>0?delta:null,parcial};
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
  async function consultarCripto(moedas,dia){
    const abertura=janelaBrasilia(dia);
    if(!Number.isFinite(abertura))return {};
    const r=await Promise.all(moedas.filter(m=>moedaPatrimonio.has(m)).map(async m=>{
      try{
        const url=new URL('https://data-api.binance.vision/api/v3/klines');
        url.search=new URLSearchParams({symbol:m+'BRL',interval:'1h',startTime:String(abertura),limit:'24'}).toString();
        const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6500)});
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
  const api=Object.freeze({calcular,consultarCripto,lerVelas,janelaBrasilia,exibir});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.LicinPatrimonioDia=api;
})(globalThis);
