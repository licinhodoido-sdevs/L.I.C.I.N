const projeto = "ypvixkrrtivrgeilzjff";
const tickerValido = /^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/;
const publicos = new Set(["PETR4", "VALE3", "MGLU3", "ITUB4"]);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
type Cotacao = { preco: number; data: string | null; fonte: "brapi"; fechamentoAnterior?: number; modalidade?: "fechamento"; variacaoPercentual?: number };
type LinhaCache = { ticker: string; preco: number; data_mercado: string; fechamento_anterior?: number | null };

function responder(corpo: object, status = 200) {
  return Response.json(corpo, { status, headers: { ...cors, "Cache-Control": "no-store" } });
}

async function buscar(ticker: string, token?: string): Promise<LinhaCache | null> {
  if (!token && !publicos.has(ticker)) return null;
  try {
    const r = await fetch("https://brapi.dev/api/quote/" + ticker, {
      headers: token ? { Authorization: "Bearer " + token } : {},
      redirect: "error",
      signal: AbortSignal.timeout(2200),
    });
    if (!r.ok) return null;
    const { results } = await r.json();
    if (!Array.isArray(results)) return null;
    const item = results.find(q => q?.symbol === ticker && q.currency === "BRL");
    const preco = item?.regularMarketPrice;
    const momento = item?.regularMarketTime;
    if (!Number.isFinite(preco) || preco <= 0 || typeof momento !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T/.test(momento) || !Number.isFinite(Date.parse(momento))) return null;
    const fechamento = item?.regularMarketPreviousClose;
    return { ticker, preco, data_mercado: new Date(momento).toISOString(),
      fechamento_anterior: Number.isFinite(fechamento) && fechamento > 0 ? fechamento : null };
  } catch {
    return null;
  }
}

type PaginaFechamentos = { stocks?: { stock?: string; close?: number; change?: number }[]; hasNextPage?: boolean };
const cacheLista = new Map<number, { vence: number; dados: PaginaFechamentos }>();
async function fechamentos(tickers: string[]): Promise<Record<string, Cotacao>> {
  const faltam = new Set(tickers);
  const saida: Record<string, Cotacao> = {};
  for (let pagina = 1; pagina <= 2 && faltam.size; pagina++) {
    let dados = cacheLista.get(pagina);
    try {
      if (!dados || dados.vence <= Date.now()) {
        const r = await fetch("https://brapi.dev/api/quote/list?type=stock&limit=500&page=" + pagina,
          { redirect: "error", signal: AbortSignal.timeout(4500) });
        if (!r.ok) break;
        const payload: PaginaFechamentos = await r.json();
        if (!Array.isArray(payload.stocks)) break;
        dados = { vence: Date.now() + 50_000, dados: payload };
        cacheLista.set(pagina, dados);
      }
    } catch { break; }
    for (const a of dados.dados.stocks ?? []) {
      if (!a?.stock || !faltam.has(a.stock) || typeof a.close !== "number" || !(a.close > 0) || !Number.isFinite(a.close)) continue;
      saida[a.stock] = { preco: a.close, data: null, fonte: "brapi", modalidade: "fechamento",
        ...(typeof a.change === "number" && Number.isFinite(a.change) ? { variacaoPercentual: a.change } : {}) };
      faltam.delete(a.stock);
    }
    if (!dados.dados.hasNextPage) break;
  }
  return saida;
}

Deno.serve(async requisicao => {
  if (requisicao.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (requisicao.method !== "POST") return responder({ erro: "Use POST." }, 405);
  const autenticacao = requisicao.headers.get("Authorization");
  if (!autenticacao?.startsWith("Bearer ")) return responder({ erro: "Entre na conta." }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const publicavel = Deno.env.get("SUPABASE_ANON_KEY");
  const legado = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const idDeploy = Deno.env.get("DENO_DEPLOYMENT_ID");
  if (!url || !publicavel || !legado || (idDeploy && !idDeploy.startsWith(projeto + "_"))) {
    return responder({ erro: "Configure a função no projeto do Licin." }, 503);
  }
  try {
    const user = await fetch(url + "/auth/v1/user", {
      headers: { apikey: publicavel, Authorization: autenticacao },
      signal: AbortSignal.timeout(8000),
    });
    if (!user.ok || (await user.json()).role !== "authenticated") return responder({ erro: "Sessão inválida." }, 401);
    const texto = await requisicao.text();
    if (texto.length > 2048) return responder({ erro: "Solicitação muito grande." }, 413);
    let tickers;
    try { ({ tickers } = JSON.parse(texto)); }
    catch { return responder({ erro: "Informe os códigos dos ativos." }, 400); }
    if (!Array.isArray(tickers) || tickers.length > 20 ||
        tickers.some(ticker => typeof ticker !== "string" || !tickerValido.test(ticker))) {
      return responder({ erro: "Informe até 20 códigos de ativos da B3." }, 400);
    }
    if (!tickers.length) return responder({ cotacoes: {} });
    const lista: string[] = [...new Set<string>(tickers)];
    const cache = new URL(url + "/rest/v1/cotacoes_cache");
    cache.searchParams.set("ticker", "in.(" + lista.join(",") + ")");
    cache.searchParams.set("select", "ticker,preco,data_mercado,fechamento_anterior");
    const headers = { apikey: legado, Authorization: "Bearer " + legado };
    const resposta = await fetch(cache, { headers, signal: AbortSignal.timeout(8000) });
    if (!resposta.ok) return responder({ erro: "Cache indisponível." }, 503);
    const linhas: LinhaCache[] = await resposta.json();
    const cotacoes: Record<string, Cotacao> = {};
    const adicionar = (q: LinhaCache) => {
      const fechamento = q.fechamento_anterior;
      cotacoes[q.ticker] = { preco: q.preco, data: q.data_mercado, fonte: "brapi",
        ...(typeof fechamento === "number" && Number.isFinite(fechamento) && fechamento > 0 ? { fechamentoAnterior: fechamento } : {}) };
    };
    linhas.forEach(adicionar);
    const token = Deno.env.get("BRAPI_TOKEN");
    const elegiveis = token ? lista : lista.filter(ticker => publicos.has(ticker));
    const novos: LinhaCache[] = [];
    if (elegiveis.length) {
      const reserva = await fetch(url + "/rest/v1/rpc/licin_reservar_cotacoes", {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ codigos_pedidos: elegiveis }), signal: AbortSignal.timeout(2500),
      }).catch(() => null);
      if (reserva?.ok) {
        const lote = await reserva.json();
        if (Array.isArray(lote)) {
          for (const ticker of lote.slice(0, 7)) {
            if (!elegiveis.includes(ticker)) continue;
            const q = await buscar(ticker, publicos.has(ticker) ? undefined : token);
            if (q) novos.push(q);
          }
        }
      }
    }
    if (novos.length) {
      for (const q of novos) {
        const anterior = cotacoes[q.ticker];
        if (!anterior?.data || Date.parse(q.data_mercado) >= Date.parse(anterior.data)) adicionar(q);
      }
      try {
        await fetch(url + "/rest/v1/rpc/licin_guardar_cotacoes", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ registros: novos }),
          signal: AbortSignal.timeout(2500),
        });
      } catch { /* A cotação da fonte segue válida quando o cache falha. */ }
    }
    const faltamAposDetalhada = lista.filter(ticker => !Object.hasOwn(cotacoes, ticker));
    if (faltamAposDetalhada.length) Object.assign(cotacoes, await fechamentos(faltamAposDetalhada));
    return responder({ cotacoes });
  } catch {
    return responder({ erro: "Serviço de cotações indisponível." }, 503);
  }
});
