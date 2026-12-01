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

  async function consultar(ativos) {
    const tickers = new Set(ativos.filter(ticker => Object.hasOwn(isins, ticker)));
    if (!tickers.size) return { eventos: [], cobertos: [], atualizadoEm: null, desatualizado: false };
    let desatualizado = false;
    if (!resposta || Date.now() - Date.parse(resposta.atualizadoEm) >= validade) {
      try {
        pendente ??= baixar().finally(() => { pendente = null; });
        await pendente;
      } catch (erro) {
        if (!resposta) throw erro;
        desatualizado = true;
      }
    }
    return {
      eventos: resposta.eventos.filter(evento => tickers.has(evento.ticker)),
      cobertos: resposta.cobertos.filter(ticker => tickers.has(ticker)),
      atualizadoEm: resposta.atualizadoEm,
      desatualizado,
    };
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
