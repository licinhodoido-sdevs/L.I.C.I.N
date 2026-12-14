(function (raiz) {
  'use strict';

  const dia = 86400000;
  const intervalo = 15 * 60000;
  const fuso = new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/Sao_Paulo'});
  const pct = new Intl.NumberFormat('pt-BR', {style:'percent', minimumFractionDigits:2, maximumFractionDigits:2, signDisplay:'exceptZero'});
  const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const dataReal = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const textoData = iso => iso.split('-').reverse().join('/');

  function selecionarComunicados(entradas, ativos, hoje) {
    const tickers = new Set(ativos);
    const piso = new Date(Date.parse(hoje) - 30 * dia).toISOString().slice(0,10);
    const ids = new Set();
    return entradas.filter(e => {
      if (!e || !tickers.has(e.ticker) || !dataReal(e.data) || e.data < piso || e.data > hoje ||
        typeof e.titulo !== 'string' || !e.titulo.trim() ||
        /\bopa\b|oferta publica de aquisicao|recuperacao (?:judicial|extrajudicial)/.test(normal(e.titulo+' '+(e.tipo ?? '')))) return false;
      try {
        const url = new URL(e.url);
        if (url.protocol !== 'https:' || url.username || url.password ||
          !['rad.cvm.gov.br','www.rad.cvm.gov.br'].includes(url.hostname) || ids.has(url.href)) return false;
        ids.add(url.href);
        return true;
      } catch { return false; }
    }).sort((a,b) => b.data.localeCompare(a.data)).slice(0,3);
  }

  function variacao(pontos, ate) {
    const porData = new Map();
    for (const p of pontos) {
      if (Array.isArray(p) && dataReal(p[0]) && p[0] <= ate && Number.isFinite(p[1]) && p[1] > 0) porData.set(p[0],p[1]);
    }
    const pares = [...porData].sort(([a],[b])=>a.localeCompare(b)).slice(-2);
    if (pares.length < 2) return null;
    const [[anterior,base],[data,fechamento]] = pares;
    const percentual=fechamento/base-1;
    return Number.isFinite(percentual) ? {anterior,data,percentual} : null;
  }

  function bitcoinDiario(velas, hojeUTC) {
    const ontem = new Date(Date.parse(hojeUTC) - dia).toISOString().slice(0,10);
    const pontos = velas.flatMap(v=>{
      if (!Array.isArray(v) || !Number.isSafeInteger(v[0]) || v[0]%86400 !== 0 || !Number.isFinite(Date.parse(hojeUTC))) return [];
      const data = new Date(v[0]*1000);
      return Number.isFinite(+data) ? [[data.toISOString().slice(0,10),v[4]]] : [];
    });
    const r=variacao(pontos,ontem);
    return r && Date.parse(r.data)-Date.parse(r.anterior)===dia ? r : null;
  }

  function criar(tag, texto) {
    const e=document.createElement(tag);
    if(texto) e.textContent=texto;
    return e;
  }

  function link(texto,url) {
    const a=criar('a',texto);
    a.href=url;
    a.target='_blank';
    a.rel='noopener noreferrer';
    a.className='text-link';
    return a;
  }

  let ativos=[], comunicados=[], redesenhar=()=>{};
  function atualizarCarteira(tickers, noticias) {
    const novos=Array.isArray(tickers) ? [...tickers] : [];
    if (Array.isArray(noticias)) comunicados=[...noticias];
    else if (novos.length===0) comunicados=[];
    ativos=novos;
    redesenhar();
  }

  function iniciar() {
    const painel=document.querySelector('[data-licin-alertas-mercado]');
    if (!painel) return;
    const titulo=criar('h2','Mercado e sua carteira');
    titulo.id='alertas-mercado-titulo';
    const status=criar('p','Consultando os fechamentos disponíveis…');
    status.className='am-status';
    status.setAttribute('role','status');
    const mercado=criar('ul');
    mercado.className='am-lista am-mercado';
    const nota=criar('p','A variação mostra o que aconteceu, não o motivo. Não atribuímos causas sem confirmação.');
    nota.className='am-status';
    const empresas=criar('div');
    painel.classList.add('cartao','am-painel');
    painel.setAttribute('aria-labelledby',titulo.id);
    painel.replaceChildren(titulo,status,mercado,nota,empresas);
    let mostrando='', carregando=false, ultima=0;
    redesenhar=()=>{
      const noticias=selecionarComunicados(comunicados,ativos,fuso.format(Date.now()));
      const assinatura=JSON.stringify([ativos.length>0,noticias]);
      if(mostrando===assinatura)return;
      mostrando=assinatura;
      if(!ativos.length){empresas.replaceChildren();return;}
      const topo=criar('h3','Comunicados ligados à carteira');
      const lista=criar('ul');
      lista.className='am-lista';
      for(const n of noticias){
        const item=criar('li');
        const linha=criar('p',n.ticker+' · '+textoData(n.data)+' · '+n.titulo);
        linha.className='am-titulo';
        item.append(linha,link('Ler na CVM',n.url));lista.append(item);
      }
      if(!noticias.length) {
        const vazio=criar('p','Nenhum comunicado selecionado no recorte carregado.');
        vazio.className='am-status';
        empresas.replaceChildren(topo,vazio);
      }else empresas.replaceChildren(topo,lista);
    };
    redesenhar();

    async function obter(url) {
      const r=await fetch(url,{cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw new Error('Série indisponível.');
      return r.json();
    }

    async function ibovespa(hoje) {
      const ano=+hoje.slice(0,4);
      let {ibov}=await obter('dados/referencias/'+ano+'.json');
      if(!Array.isArray(ibov))throw new Error('Série inválida.');
      if(!variacao(ibov,hoje)) {
        const anterior=await obter('dados/referencias/'+(ano-1)+'.json');
        ibov=[...(Array.isArray(anterior.ibov)?anterior.ibov:[]),...ibov];
      }
      return variacao(ibov,hoje);
    }

    async function bitcoin(hojeUTC) {
      const url=new URL('https://api.exchange.coinbase.com/products/BTC-USD/candles');
      url.searchParams.set('granularity','86400');
      url.searchParams.set('start',new Date(Date.parse(hojeUTC)-5*dia).toISOString());
      url.searchParams.set('end',new Date(hojeUTC).toISOString());
      const velas=await obter(url.href);
      if(!Array.isArray(velas))throw new Error('Série inválida.');
      return bitcoinDiario(velas,hojeUTC);
    }

    function movimento(nome,r,fonte,url) {
      const item=criar('li');
      const linha=criar('p');
      linha.className='am-titulo';
      const descricao=criar('strong',r?pct.format(r.percentual):'Sem dados comparáveis');
      descricao.className=r?.percentual>0?'positivo':r?.percentual<0?'negativo':'';
      linha.append(nome+' · ',descricao);
      const periodo=criar('p',r?textoData(r.anterior)+' a '+textoData(r.data):'Fonte indisponível no momento.');
      periodo.className='am-status';
      item.append(linha,periodo,link(fonte,url));
      return item;
    }

    async function atualizar(){
      if(carregando||document.hidden||!navigator.onLine||Date.now()-ultima<intervalo)return;
      carregando=true;ultima=Date.now();
      const agora=new Date();
      const [b3,btc]=await Promise.allSettled([ibovespa(fuso.format(agora)),bitcoin(agora.toISOString().slice(0,10))]);
      const resultadoB3=b3.status==='fulfilled'?b3.value:null;
      const resultadoBTC=btc.status==='fulfilled'?btc.value:null;
      mercado.replaceChildren(
        movimento('Ibovespa',resultadoB3,'B3 · fechamento por pregão','https://sistemaswebb3-listados.b3.com.br/indexStatisticsPage/daily-evolution/IBOVESPA?language=pt-br'),
        movimento('Bitcoin em dólar',resultadoBTC,'Coinbase Exchange · fechamento UTC','https://docs.cdp.coinbase.com/exchange/reference/exchangerestapi_getproductcandles')
      );
      status.textContent=resultadoB3||resultadoBTC?'Últimos fechamentos disponíveis; não são preços em tempo real.':'Fechamentos indisponíveis agora.';
      carregando=false;
    }
    document.addEventListener('visibilitychange',atualizar);
    window.addEventListener('online',()=>{ultima=0;atualizar();});
    setInterval(atualizar,intervalo);
    atualizar();
  }

  const api=Object.freeze({selecionarComunicados,variacao,bitcoinDiario,atualizarCarteira});
  if(typeof module==='object'&&module.exports){module.exports=api;return;}
  raiz.LicinAlertasMercado=api;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',iniciar,{once:true});
  else iniciar();
})(globalThis);
