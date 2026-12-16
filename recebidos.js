(function (raiz) {
  'use strict';
  const tipos = ['Dividendo', 'JCP', 'Reembolso'];
  function valido(item) {
    if (item?.classe !== 'provento_creditado' || !tipos.includes(item.tipo) ||
        !/^[A-Z]{4}[0-9]{1,2}$/.test(item.ticker) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(item.data) ||
        !Number.isFinite(item.valorRecebido) || item.valorRecebido <= 0) return false;
    const data = new Date(item.data + 'T00:00:00Z');
    const centavos = item.valorRecebido * 100;
    return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === item.data &&
      Number.isSafeInteger(Math.round(centavos)) && Math.abs(centavos - Math.round(centavos)) < 0.000001;
  }
  function resumo(registros, ano = 'tudo', ticker = '') {
    const confirmados = registros.filter(valido);
    const anos = [...new Set(confirmados.map(item => item.data.slice(0, 4)))].sort().reverse();
    const itens = confirmados.filter(item => (ano === 'tudo' || item.data.slice(0, 4) === String(ano)) &&
      (!ticker || item.ticker === ticker)).sort((a, b) => b.data.localeCompare(a.data));
    const totais = { JCP: 0, Dividendo: 0 };
    for (const item of itens) totais[item.tipo] = (totais[item.tipo] ?? 0) + Math.round(item.valorRecebido * 100);
    return { anos, itens, totais };
  }
  // Somente classes e códigos antigos cuja identidade é conhecida; códigos desconhecidos ficam separados.
  const aliases = Object.freeze({
    BBAS3:'BBAS3', BBSE3:'BBSE3', CMIG3:'CMIG4', CMIG4:'CMIG4', CXSE3:'CXSE3',
    TRPL3:'ISAE4', TRPL4:'ISAE4', ISAE3:'ISAE4', ISAE4:'ISAE4',
    ITUB3:'ITUB4', ITUB4:'ITUB4', TAEE3:'TAEE3', TAEE4:'TAEE3', TAEE11:'TAEE3',
  });
  const nomes = Object.freeze({
    BBAS3:'Banco do Brasil', BBSE3:'BB Seguridade', CMIG4:'Cemig', CXSE3:'Caixa Seguridade',
    ISAE4:'ISA Energia', ITUB4:'Itaú Unibanco', TAEE3:'Taesa',
  });
  function porEmpresa(registros, ano) {
    const {itens,totais} = resumo(registros,ano);
    const total = totais.Dividendo + totais.JCP + (totais.Reembolso ?? 0);
    const empresas = new Map();
    for (const item of itens) {
      const ticker = Object.hasOwn(aliases,item.ticker) ? aliases[item.ticker] : item.ticker;
      if (!empresas.has(ticker)) empresas.set(ticker,{ticker,nome:nomes[ticker]??ticker,tickers:new Set(),Dividendo:0,JCP:0});
      const empresa = empresas.get(ticker);
      empresa[item.tipo] = (empresa[item.tipo] ?? 0) + Math.round(item.valorRecebido*100);
      empresa.tickers.add(item.ticker);
    }
    return [...empresas.values()].map(e=>{
      const recebido=e.Dividendo+e.JCP+(e.Reembolso ?? 0);
      return {...e,tickers:[...e.tickers].sort(),total:recebido,fatia:recebido/total};
    }).sort((a,b)=>b.total-a.total || a.ticker.localeCompare(b.ticker));
  }
  const api = Object.freeze({ valido, resumo, porEmpresa });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.LicinRecebidos = api;
})(globalThis);
