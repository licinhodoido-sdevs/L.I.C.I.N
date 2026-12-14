(() => {
  "use strict";
  const colunas = Object.freeze([
    ['ativo', 'Ativo'], ['quantidade', 'Quantidade'], ['medio', 'Preço médio'],
    ['cotacao', 'Cotação'], ['saldo', 'Valor atual'], ['dia', 'Variação do dia'],
    ['aberto', 'Resultado não realizado'], ['realizado', 'Resultado realizado'],
  ].map(Object.freeze));
  function colunasVisiveis(escolhidas) {
    const mostrar = new Set(Array.isArray(escolhidas) ? escolhidas : colunas.map(([id]) => id));
    return colunas.map(([id]) => id).filter(id => id === 'ativo' || mostrar.has(id));
  }
  function variacaoDia(cotacao, quantidade) {
    const { preco, fechamentoAnterior } = cotacao ?? {};
    if (![preco, fechamentoAnterior, quantidade].every(v => Number.isFinite(v) && v > 0)) return null;
    const delta = preco - fechamentoAnterior;
    return { valor: quantidade * delta, porcentagem: delta / fechamentoAnterior };
  }
  globalThis.LicinPosicoes = Object.freeze({ colunas, colunasVisiveis, variacaoDia });
})();
