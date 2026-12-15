(() => {
  'use strict';
  const tickerValido = /^[A-Z]{4}[0-9]{1,2}$/;
  const tipos = new Set(['Dividendo', 'JCP']);
  const dataValida = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const d = new Date(value + 'T00:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
  };
  function linkSeguro(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
    } catch { return null; }
  }

  function reunir({ ativos = [], hoje, balancos = [], eventos = [] } = {}) {
    if (!dataValida(hoje)) return [];
    const posicoes = new Set(ativos.filter(a => tickerValido.test(a)));
    const linhas = new Map();
    for (const e of balancos) {
      const tickers = (typeof e?.ticker === 'string' ? e.ticker.split('/') : []).filter(t => posicoes.has(t));
      const url = linkSeguro(e?.url);
      if (!tickers.length || !dataValida(e.data) || e.data < hoje || !url || typeof e.titulo !== 'string' || !e.titulo.trim()) continue;
      const ticker = [...new Set(tickers)].sort().join('/');
      linhas.set(JSON.stringify(['Balanço',ticker,e.data,e.titulo]), {ticker,data:e.data,tipo:'Balanço',titulo:e.titulo,url});
    }
    for (const e of eventos) {
      // "oficial" também é usado pela integração brapi. Só o link do emissor
      // identifica um pagamento que já foi conferido numa fonte primária.
      const url = linkSeguro(e?.fonteRi);
      if (!url || !posicoes.has(e.ticker) || !tipos.has(e.tipo) || !dataValida(e.pagamento) ||
          !dataValida(e.dataCom) || e.pagamento < hoje || e.pagamento < e.dataCom ||
          !Number.isFinite(e.valorPorAcao) || e.valorPorAcao <= 0) continue;
      const id = JSON.stringify([e.ticker,e.tipo,e.dataCom,e.pagamento,e.valorPorAcao]);
      linhas.set(id, {ticker:e.ticker,data:e.pagamento,tipo:e.tipo,titulo:e.tipo + ' · pagamento anunciado',url,valorPorAcao:e.valorPorAcao});
    }
    return [...linhas.values()].sort((a,b)=>a.data.localeCompare(b.data)||a.ticker.localeCompare(b.ticker)||a.titulo.localeCompare(b.titulo));
  }

  async function buscarBalancos(ativos, obterJSON) {
    const validados = [...new Set(ativos.filter(t => tickerValido.test(t)))].sort();
    if (!validados.length) return [];
    const base = await obterJSON('dados/empresas.json');
    const emissores = new Map();
    for (const ticker of validados) {
      const codigo = String(Number(base?.empresas?.[base?.tickers?.[ticker]]?.codigoCvm));
      if (!/^[1-9]\d{0,7}$/.test(codigo)) continue;
      if (!emissores.has(codigo)) emissores.set(codigo, []);
      emissores.get(codigo).push(ticker);
    }
    const respostas = await Promise.allSettled([...emissores].map(async ([codigo,tickers]) => {
      const d = await obterJSON('dados/comunicados/' + codigo + '.json');
      const datas = Array.isArray(d?.divulgacoes) ? d.divulgacoes : d?.proximaDivulgacao ? [d.proximaDivulgacao] : [];
      return datas.filter(e => e?.tipo === 'Calendário de Eventos Corporativos').map(e => ({...e,ticker:tickers.join('/')}));
    }));
    return respostas.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  }

  function montar({ painel, hoje, obterJSON } = {}) {
    const diaLocal = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'});
    const referencia = () => hoje || diaLocal.format(new Date());
    const brl = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL',maximumFractionDigits:6});
    const fetchJSON = obterJSON || (async caminho => {
      const r = await fetch(caminho,{credentials:'omit',signal:AbortSignal.timeout(12000)});
      if (!r.ok) throw Error('Calendário indisponível');
      return r.json();
    });
    const lista = painel.querySelector('[data-agenda-lista]');
    const status = painel.querySelector('[data-agenda-status]');
    let ativos = [], chave = '', eventos = [], balancos = [], aberto = false, carregando = false;
    let pedido = 0, consultaFeita = 0;
    function render() {
      painel.hidden = !ativos.length;
      const linhas = reunir({ativos,hoje:referencia(),balancos,eventos});
      status.textContent = (carregando ? 'Buscando balanços publicados… ' : linhas.length ? '' : 'Nenhuma data futura verificada agora. ') +
        'Só aparecem datas encontradas em documentos oficiais; a cobertura é parcial. Um pagamento anunciado não confirma o crédito.';
      lista.replaceChildren(...linhas.map(e => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        const label = document.createElement('time');
        label.dateTime=e.data;
        label.textContent=e.data.split('-').reverse().join('/');
        a.href=e.url;
        a.target='_blank';
        a.rel='noopener noreferrer';
        a.textContent=e.ticker+' · '+e.titulo+(e.valorPorAcao ? ' · '+brl.format(e.valorPorAcao)+'/ação (bruto anunciado)' : '');
        li.append(label,' · ',a);
        return li;
      }));
    }
    async function consultar() {
      if (!aberto || !ativos.length || carregando || Date.now()-consultaFeita<900000) return;
      const versao = ++pedido;
      carregando = true;
      consultaFeita = Date.now();
      render();
      try {
        const resposta = await buscarBalancos(ativos,fetchJSON);
        if (versao === pedido) balancos = resposta;
      } catch { /* Datas parciais dos proventos permanecem visíveis. */ }
      finally {
        if (versao === pedido) { carregando = false; render(); }
      }
    }
    function atualizar(novos) {
      const vigentes = [...new Set(novos.filter(t=>tickerValido.test(t)))].sort();
      const novaChave = vigentes.join(',');
      if (novaChave !== chave) {
        chave = novaChave;
        ativos = vigentes;
        ++pedido;
        carregando = false;
        consultaFeita = 0;
        balancos = [];
        if (!ativos.length) eventos = [];
        render();
      }
      void consultar();
    }
    function definirProventos(resposta) {
      eventos = Array.isArray(resposta?.eventos) ? resposta.eventos : [];
      render();
    }
    function abrir() { aberto = true; render(); void consultar(); }
    return {atualizar,definirProventos,abrir};
  }
  const api = Object.freeze({reunir,buscarBalancos,montar});
  globalThis.LicinCalendarioCarteira = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

