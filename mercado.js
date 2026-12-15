(() => {
  "use strict";
  const publicos = new Set(["PETR4", "VALE3", "MGLU3", "ITUB4"]);
  const simbolo = /^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/;
  const cache = new Map();
  const validade = 50_000;

  function normalizar(tickers) {
    if (!Array.isArray(tickers)) throw new TypeError("Informe uma lista de ativos.");
    const lista = [...new Set(tickers.map(t => typeof t === "string" ? t.trim().toUpperCase() : ""))];
    if (lista.some(t => !simbolo.test(t))) throw new Error("Código de ativo inválido.");
    return lista;
  }

  function valido(preco, data) {
    return Number.isFinite(preco) && preco > 0 && typeof data === "string" &&
      /^\d{4}-\d{2}-\d{2}T/.test(data) && Number.isFinite(Date.parse(data));
  }

  async function cotacaoPublica(ticker) {
    const consultado = Date.now();
    const salvo = cache.get(ticker);
    if (salvo && consultado - salvo.consultado < validade) return salvo.valor;
    const resposta = await fetch("https://brapi.dev/api/quote/" + ticker, {
      credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!resposta.ok) throw new Error("Cotação indisponível.");
    const { results } = await resposta.json();
    const item = Array.isArray(results) ? results.find(r => r?.symbol === ticker && r.currency === "BRL") : null;
    if (!item || !valido(item.regularMarketPrice, item.regularMarketTime)) throw new Error("Cotação indisponível.");
    const valor = { preco: item.regularMarketPrice, data: new Date(item.regularMarketTime).toISOString(), fonte: "brapi" };
    if (Number.isFinite(item.regularMarketPreviousClose) && item.regularMarketPreviousClose > 0) valor.fechamentoAnterior = item.regularMarketPreviousClose;
    cache.set(ticker, { consultado, valor });
    return valor;
  }

  const cacheFechamentos=new Map();
  async function fechamentoPublico(ticker) {
    const agora=Date.now(),salva=cacheFechamentos.get(ticker);
    if(salva&&agora-salva.consultado<validade)return salva.valor;
    const url=new URL("https://brapi.dev/api/quote/list");
    url.searchParams.set("search",ticker);url.searchParams.set("limit","12");
    const resposta=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",signal:AbortSignal.timeout(6500)});
    if(!resposta.ok)throw new Error("Fechamento indisponível.");
    const {stocks}=await resposta.json();
    const d=Array.isArray(stocks)?stocks.find(r=>r?.stock===ticker):null;
    if(!d||!Number.isFinite(d.close)||d.close<=0)throw new Error("Fechamento indisponível.");
    const valor={preco:d.close,data:null,fonte:"brapi",modalidade:"fechamento"};
    if(Number.isFinite(d.change))valor.variacaoPercentual=d.change;
    cacheFechamentos.set(ticker,{consultado:agora,valor});
    return valor;
  }

  async function consultar(tickers, { url, chave, accessToken,fechamentos=[] } = {}) {
    const lista = normalizar(tickers);
    if (!lista.length) return {};
    const saida = {};
    if (url || chave || accessToken) {
      if (!url || !chave || !accessToken) throw new Error("Entre na conta para consultar os ativos pelo Supabase.");
      const projeto = new URL(url);
      const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(projeto.hostname);
      if (projeto.protocol !== "https:" && !(projeto.protocol === "http:" && loopback)) throw new Error("URL de projeto inválida.");
      const endpoint = new URL("/functions/v1/licin-sync-cotacoes", projeto.origin);
      const grupos = [];
      for (let i = 0; i < lista.length; i += 20) grupos.push(lista.slice(i, i + 20));
      const resultados = await Promise.allSettled(grupos.map(async grupo => {
        const res = await fetch(endpoint, {
          method: "POST", credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(25_000),
          headers: { apikey: chave, Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
          body: JSON.stringify({ tickers: grupo }),
        });
        if (!res.ok) throw Object.assign(new Error("Não foi possível consultar as cotações."), { status: res.status });
        const { cotacoes } = await res.json();
        for (const ticker of grupo) {
          const q = cotacoes?.[ticker];
          if (q?.fonte === "brapi" && valido(q.preco, q.data)) {
            saida[ticker] = { preco: q.preco, data: q.data, fonte: q.fonte };
            if (Number.isFinite(q.fechamentoAnterior) && q.fechamentoAnterior > 0) saida[ticker].fechamentoAnterior = q.fechamentoAnterior;
          } else if (q?.fonte === "brapi" && q.modalidade === "fechamento" && q.data === null && Number.isFinite(q.preco) && q.preco > 0) {
            saida[ticker] = { preco:q.preco, data:null, fonte:q.fonte, modalidade:q.modalidade };
            if (Number.isFinite(q.variacaoPercentual)) saida[ticker].variacaoPercentual = q.variacaoPercentual;
          }
        }
      }));
      const negado = resultados.find(item => item.status === "rejected" && item.reason?.status === 401);
      if (negado) throw negado.reason;
    }
    const disponiveis = lista.filter(ticker => publicos.has(ticker) && !Object.hasOwn(saida, ticker));
    const resultados = await Promise.allSettled(disponiveis.map(cotacaoPublica));
    resultados.forEach((item, i) => {
      if (item.status === "fulfilled") saida[disponiveis[i]] = { ...item.value };
    });
    const extras=lista.filter(ticker=>fechamentos.includes(ticker)&&!Object.hasOwn(saida,ticker)).slice(0,20);
    const ultimas=await Promise.allSettled(extras.map(fechamentoPublico));
    ultimas.forEach((item,i)=>{if(item.status==="fulfilled")saida[extras[i]]={...item.value};});
    return saida;
  }
  globalThis.LicinMercado = Object.freeze({ consultar });
})();
