(() => {
  'use strict';

  // Consulta sempre a mesma lista pública. Os ativos do usuário só filtram a resposta no aparelho.
  const isins = Object.freeze({
    PETR4: 'BRPETRACNPR6', VALE3: 'BRVALEACNOR0', MGLU3: 'BRMGLUACNOR2', ITUB4: 'BRITUBACNPR1',
  });
  const validade = 60_000;
  let resposta;
  let pendente;

  function dia(data) {
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T| |$)/.test(data)) return null;
    const iso = data.slice(0, 10);
    const instante = new Date(iso + 'T00:00:00Z');
    return Number.isFinite(instante.valueOf()) && instante.toISOString().slice(0, 10) === iso ? iso : null;
  }

  function chave(evento) {
    return [evento.ticker, evento.tipo, evento.dataCom, evento.pagamento, Math.round(evento.valorPorAcao * 1e8)].join(':');
  }

  function mapearEvento(ticker, isin, item, eventosEmAcoes) {
    if (item?.verified !== true || item.paymentDateIsDeadline !== false || item.isinCode !== isin ||
        (item.assetIssued && item.assetIssued !== isin) || item.bdr != null) return null;
    const tipo = item.label === 'DIVIDENDO' ? 'Dividendo' : item.label === 'JCP' ? 'JCP' : null;
    const dataCom = dia(item.lastDatePrior);
    const pagamento = dia(item.paymentDate);
    if (!tipo || !dataCom || !pagamento || pagamento < dataCom) return null;

    // rate usa a escala ajustada do provedor. Só o usamos se não houver ajuste posterior
    // que possa mudar o valor declarado por ação em circulação na data-com.
    const temValorOriginal = typeof item.rawRate === 'number' && Number.isFinite(item.rawRate) && item.rawRate > 0;
    if (!temValorOriginal && eventosEmAcoes.some(evento => {
      if (!evento || (evento.isinCode && evento.isinCode !== isin)) return false;
      const ultimaCom = dia(evento.lastDatePrior);
      const dataEx = dia(evento.exDate);
      return ultimaCom ? ultimaCom >= dataCom : !dataEx || dataEx > dataCom;
    })) return null;

    const valor = temValorOriginal ? item.rawRate : item.rate;
    if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0 || valor > 1_000_000) return null;
    const valorPorAcao = Math.round(valor * 1e8) / 1e8;
    if (!valorPorAcao) return null;
    const evento = {
      ticker, tipo, dataCom, pagamento, valorPorAcao, oficial: true,
      aprovadoEm: dia(item.approvedOn),
    };
    return Object.freeze({ ...evento, id: 'publico:' + chave(evento) });
  }

  function interpretar(dados) {
    if (!Array.isArray(dados?.results)) throw new Error('A fonte não retornou uma lista de proventos.');
    const cobertos = new Set();
    const eventos = new Map();
    for (const linha of dados.results) {
      const ticker = linha?.symbol;
      if (!Object.hasOwn(isins, ticker) || linha.requestedSymbol !== ticker || linha.changed !== false ||
          !Array.isArray(linha.data?.cashDividends) || !Array.isArray(linha.data?.stockDividends)) continue;
      cobertos.add(ticker);
      for (const item of linha.data.cashDividends) {
        const evento = mapearEvento(ticker, isins[ticker], item, linha.data.stockDividends);
        if (evento) eventos.set(evento.id, evento);
      }
    }
    if (!cobertos.size) throw new Error('Nenhuma série de proventos foi confirmada.');
    return { cobertos: [...cobertos], eventos: [...eventos.values()] };
  }

  const fonteCaixa = 'https://www.ri.caixaseguridade.com.br/informacoes-aos-investidores/historico-de-dividendos-2/';
  const fonteTaesa = 'https://ri.taesa.com.br/wp-content/uploads/2018/11/2026.11.11-Aviso-Acionistas-Pagamento-de-dividendos.pdf';
  const confirmadosRi = [
    {ticker:'CXSE3',tipo:'Dividendo',dataCom:'2027-01-04',dataExRi:'2027-01-05',pagamento:'2027-01-13',valorPorAcao:.36,aprovadoEm:null,fonteRi:fonteCaixa},
    ...['TAEE3','TAEE4','TAEE11'].map(ticker=>({ticker,tipo:'Dividendo',dataCom:'2026-11-16',dataExRi:'2026-11-17',pagamento:'2027-01-27',valorPorAcao:ticker==='TAEE11'?1.05610815696:.35203605232,aprovadoEm:'2026-11-11',fonteRi:fonteTaesa})),
  ].map(e=>Object.freeze({...e,oficial:true,id:'publico:'+chave(e)}));

  const fonteCemigPrazo = 'https://ri.cemig.com.br/docs/Aviso-aos-Acionistas-Cemig-2026-12-10-Wcwk7QGf.pdf';
  const fontesRi = Object.freeze({
    CXSE3: fonteCaixa,
    BBAS3: 'https://ri.bb.com.br/',
    TAEE3: 'https://ri.taesa.com.br/informacoes-financeiras/dividendos/',
    TAEE4: 'https://ri.taesa.com.br/informacoes-financeiras/dividendos/',
    TAEE11: 'https://ri.taesa.com.br/informacoes-financeiras/dividendos/',
    CMIG4: 'https://ri.cemig.com.br/divulgacao-e-resultados/avisos-comunicados-e-fatos-relevantes',
    CMIG3: 'https://ri.cemig.com.br/divulgacao-e-resultados/avisos-comunicados-e-fatos-relevantes',
    BBSE3: 'https://www.bbseguridaderi.com.br/servicos-aos-acionistas/dividendos-e-recompras',
    ISAE4: 'https://ri.isaenergiabrasil.com.br/pt/informacoes-financeiras/remuneracao-aos-acionistas',
    ITUB4: 'https://migr-itau.mz-customers.com/relacoes-com-investidores/informacoes-ao-mercado/dividendos-e-jcp/',
  });

  function interpretarRi(base) {
    if (!Array.isArray(base?.eventos) || typeof base.fontes !== 'object' || !base.fontes) throw Error('Base de RI inválida.');
    const fontes = {}, eventos = new Map();
    for (const [ticker, f] of Object.entries(base.fontes)) {
      if (!Object.hasOwn(fontesRi,ticker) || f?.url !== fontesRi[ticker] || !['ok','indisponivel','parcial'].includes(f.estado)) continue;
      fontes[ticker] = {estado:f.estado,consultadoEm:dia(f.consultadoEm),url:f.url};
    }
    const documentoEmissor = (ticker,url) => {
      try {
        const u=new URL(url);
        if (u.protocol!=='https:' || u.username || u.password || u.port) return false;
        if (ticker==='BBAS3') return ['www.rad.cvm.gov.br','rad.cvm.gov.br'].includes(u.hostname) &&
          /^\/enet(?:consulta)?\/frmdownloaddocumento\.aspx$/i.test(u.pathname) && /[?&]descTipo=IPE(?:&|$)/i.test(u.search);
        if (['TAEE3','TAEE4','TAEE11'].includes(ticker)) return u.hostname==='ri.taesa.com.br' && /^\/wp-content\/uploads\/.+\.pdf$/i.test(u.pathname);
        if (ticker==='CMIG3' || ticker==='CMIG4') return u.hostname==='ri.cemig.com.br' && /^\/docs\/.+\.pdf$/i.test(u.pathname);
      } catch {}
      return false;
    };
    for (const e of base.eventos) {
      if (!e || !Object.hasOwn(fontes,e.ticker) || (e.fonteRi !== fontes[e.ticker].url && !documentoEmissor(e.ticker,e.fonteRi)) ||
          !['Dividendo','JCP'].includes(e.tipo) || !dia(e.dataCom) || dia(e.dataCom)!==e.dataCom ||
          !dia(e.pagamento) || dia(e.pagamento)!==e.pagamento || e.pagamento < e.dataCom ||
          !Number.isFinite(e.valorPorAcao) || e.valorPorAcao <= 0 || e.valorPorAcao > 1000000) continue;
      if (e.dataExRi && (dia(e.dataExRi)!==e.dataExRi || e.dataExRi<=e.dataCom || e.dataExRi>e.pagamento)) continue;
      const evento = {ticker:e.ticker,tipo:e.tipo,dataCom:e.dataCom,pagamento:e.pagamento,valorPorAcao:e.valorPorAcao,
        fonteRi:e.fonteRi,dataExRi:e.dataExRi??null,aprovadoEm:dia(e.aprovadoEm),oficial:true,
        avisoValor:['A fonte também informa valor atualizado por ação.','Valor nominal; a companhia informa atualização pela Selic.'].includes(e.avisoValor)?e.avisoValor:null};
      eventos.set(chave(evento),{...evento,id:'publico:'+chave(evento)});
    }
    const prazos = (Array.isArray(base.prazos)?base.prazos:[]).filter(e => e && Object.hasOwn(fontes,e.ticker) &&
      documentoEmissor(e.ticker,e.url) && ['JCP','Dividendo'].includes(e.tipo) && dia(e.dataCom)===e.dataCom &&
      dia(e.dataEx)===e.dataEx && e.dataEx>e.dataCom && Array.isArray(e.limites) && e.limites.length &&
      e.limites.every(d=>dia(d)===d && d>=e.dataEx) &&
      Number.isFinite(e.valorPorAcao) && e.valorPorAcao>0 && e.valorPorAcao<=1000000);
    return {fontes,eventos:[...eventos.values()],prazos};
  }

  async function baixarRi() {
    const http = await fetch('dados/proventos-oficiais.json',{
      credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(12000),
    });
    if (!http.ok) throw Error('Proventos oficiais indisponíveis.');
    resposta = {...interpretarRi(await http.json()), lidoEm:Date.now()};
  }

  async function consultar(ativos) {
    const tickers = new Set(ativos);
    let desatualizado = false;
    if (ativos.some(t=>Object.hasOwn(fontesRi,t)) && (!resposta || Date.now()-resposta.lidoEm>=validade)) {
      try {
        pendente ??= baixarRi().finally(()=>{pendente=null;});
        await pendente;
      } catch { desatualizado = true; }
    }
    const hoje = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
    const fontes = Object.fromEntries(Object.entries(resposta?.fontes ?? {}).filter(([ticker])=>tickers.has(ticker))
      .map(([ticker,f])=>[ticker,{...f,estado:f.estado==='ok' && (!f.consultadoEm ||
        Date.parse(hoje)-Date.parse(f.consultadoEm)>2*86400000) ? 'indisponivel' : f.estado}]));
    const eventos = new Map((resposta?.eventos ?? []).filter(e=>tickers.has(e.ticker)).map(e=>[chave(e),e]));
    for (const e of confirmadosRi.filter(e=>tickers.has(e.ticker) && !fontes[e.ticker])) eventos.set(chave(e),e);
    const prazos = (resposta?.prazos ?? []).filter(e=>tickers.has(e.ticker)).map(e=>({...e,limites:e.limites.filter(d=>d>=hoje)})).filter(e=>e.limites.length);
    if (['CMIG3','CMIG4'].some(t=>tickers.has(t) && !fontes[t]) && hoje<='2027-12-30') prazos.push({
      ticker:tickers.has('CMIG4')?'CMIG4':'CMIG3',tipo:'JCP',dataCom:'2026-12-22',dataEx:'2026-12-23',
      valorPorAcao:0.11359686721,limites:['2027-06-30','2027-12-30'].filter(d=>d>=hoje),url:fonteCemigPrazo,
    });
    return {eventos:[...eventos.values()],fontes,prazos,ativos:[...tickers],
      cobertos:Object.keys(fontes).filter(t=>fontes[t].estado==='ok'),desatualizado};
  }

  function combinar(manuais, oficiais) {
    const chavesManuais = new Set(manuais.map(chave));
    const porChave = new Map(oficiais.map(evento => [chave(evento), evento]));
    return [...manuais.map(evento => {
      const igual = porChave.get(chave(evento));
      return igual ? { ...igual, ...evento } : evento;
    }), ...oficiais.filter(evento => !chavesManuais.has(chave(evento)))];
  }

  const api = Object.freeze({ consultar, combinar, interpretar, interpretarRi });
  globalThis.LicinProventosPublicos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
