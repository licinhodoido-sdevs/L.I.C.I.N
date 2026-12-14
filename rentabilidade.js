(function (raiz) {
  'use strict';
  const ordenado = pontos => [...pontos].sort((a,b) => a.data.localeCompare(b.data));
  function carteira(pontos) {
    const dados = ordenado(pontos);
    let anterior = null, acumulado = 1, resultadoAcumulado = 0;
    return dados.map(p => {
      const fluxo = p.fluxo ?? 0, proventos = p.proventos ?? 0;
      if (!Number.isFinite(p.valor) || p.valor < 0 || !Number.isFinite(fluxo) || !Number.isFinite(proventos)) {
        anterior = null;
        return { data: p.data, indice: null };
      }
      // Convenção: fluxos de compra/venda no fim do dia; créditos separados.
      let indice = acumulado;
      if (anterior > 0) {
        const razao = (p.valor - fluxo + proventos) / anterior;
        if (!Number.isFinite(razao) || razao <= 0) indice = null;
        else { indice = acumulado *= razao; resultadoAcumulado += p.valor - fluxo + proventos - anterior; }
      }
      anterior = p.valor;
      return { data: p.data, indice, resultadoAcumulado };
    });
  }
  function variacao(pontos, a, b) {
    const [de, ate] = [a,b].sort();
    const inicio = pontos.find(p => p.data === de)?.indice;
    const fim = pontos.find(p => p.data === ate)?.indice;
    if (!Number.isFinite(inicio) || inicio <= 0 || !Number.isFinite(fim) ||
        pontos.some(p => p.data >= de && p.data <= ate && !Number.isFinite(p.indice))) return null;
    return fim / inicio - 1;
  }
  function cdi(pontos) {
    let indice = 1;
    return ordenado(pontos).filter(p => Number.isFinite(p.taxa) && p.taxa > -100)
      .map(p => ({ data: p.data, indice: indice *= 1 + p.taxa / 100 }));
  }
  const api = Object.freeze({ carteira, variacao, cdi });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.LicinRentabilidade = api;
})(globalThis);
