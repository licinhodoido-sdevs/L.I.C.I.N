(() => {
  'use strict';

  // Consulta sempre a mesma lista pública. Os ativos do usuário só filtram a resposta no aparelho.
  const isins = Object.freeze({
    PETR4: 'BRPETRACNPR6', VALE3: 'BRVALEACNOR0', MGLU3: 'BRMGLUACNOR2', ITUB4: 'BRITUBACNPR1',
  });
  const simbolos = Object.keys(isins);
  const url = 'https://brapi.dev/api/v2/stocks/dividends?symbols=' + simbolos.join(',');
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

  async function baixar() {
    const http = await fetch(url, {
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(12_000),
    });
    if (!http.ok) throw new Error('Proventos automáticos indisponíveis.');
    resposta = { ...interpretar(await http.json()), atualizadoEm: new Date().toISOString() };
    return resposta;
  }

  const fonteCaixa = 'https://www.ri.caixaseguridade.com.br/informacoes-aos-investidores/historico-de-dividendos-2/';
  const fonteTaesa = 'https://ri.taesa.com.br/wp-content/uploads/2018/11/2026.11.11-Aviso-Acionistas-Pagamento-de-dividendos.pdf';
  const confirmadosRi = [
    {ticker:'CXSE3',tipo:'Dividendo',dataCom:'2027-01-04',dataExRi:'2027-01-05',pagamento:'2027-01-13',valorPorAcao:.36,aprovadoEm:null,fonteRi:fonteCaixa},
    ...['TAEE3','TAEE4','TAEE11'].map(ticker=>({ticker,tipo:'Dividendo',dataCom:'2026-11-16',dataExRi:'2026-11-17',pagamento:'2027-01-27',valorPorAcao:ticker==='TAEE11'?1.05610815696:.35203605232,aprovadoEm:'2026-11-11',fonteRi:fonteTaesa})),
  ].map(e=>Object.freeze({...e,oficial:true,id:'publico:'+chave(e)}));

  async function consultar(ativos) {
    const tickers = new Set(ativos);
    const oficiais = confirmadosRi.filter(e=>tickers.has(e.ticker));
    const temConsulta = ativos.some(ticker=>Object.hasOwn(isins,ticker));
    if (!temConsulta) return {eventos:oficiais,cobertos:[],atualizadoEm:null,desatualizado:false};
    let desatualizado=false;
    if (!resposta || Date.now()-Date.parse(resposta.atualizadoEm)>=validade) {
      try {
        pendente ??= baixar().finally(()=>{pendente=null;});
        await pendente;
      } catch {desatualizado=true;}
    }
    const eventos = new Map((resposta?.eventos ?? []).filter(e=>tickers.has(e.ticker))
      .map(e=>[[e.ticker,e.tipo,e.dataCom,e.pagamento].join('|'),e]));
    for(const e of oficiais) eventos.set([e.ticker,e.tipo,e.dataCom,e.pagamento].join('|'),e);
    return {eventos:[...eventos.values()],cobertos:(resposta?.cobertos ?? []).filter(t=>tickers.has(t)),
      atualizadoEm:resposta?.atualizadoEm ?? null,desatualizado};
  }

  function combinar(manuais, oficiais) {
    const chavesManuais = new Set(manuais.map(chave));
    const porChave = new Map(oficiais.map(evento => [chave(evento), evento]));
    return [...manuais.map(evento => {
      const igual = porChave.get(chave(evento));
      return igual ? { ...igual, ...evento } : evento;
    }), ...oficiais.filter(evento => !chavesManuais.has(chave(evento)))];
  }

  const api = Object.freeze({ consultar, combinar, interpretar });
  globalThis.LicinProventosPublicos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
