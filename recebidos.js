(function (raiz) {
  'use strict';
  const tipos = ['Dividendo', 'JCP'];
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
    for (const item of itens) totais[item.tipo] += Math.round(item.valorRecebido * 100);
    return { anos, itens, totais };
  }
  const api = Object.freeze({ valido, resumo });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.LicinRecebidos = api;
})(globalThis);
