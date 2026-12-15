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
    const { preco, fechamentoAnterior, variacaoPercentual } = cotacao ?? {};
    if (![preco, quantidade].every(v => Number.isFinite(v) && v > 0)) return null;
    if (Number.isFinite(fechamentoAnterior) && fechamentoAnterior > 0) {
      const delta = preco - fechamentoAnterior;
      return { valor: quantidade * delta, porcentagem: delta / fechamentoAnterior };
    }
    if (!Number.isFinite(variacaoPercentual) || variacaoPercentual <= -100) return null;
    const porcentagem = variacaoPercentual / 100;
    const valor = (quantidade * preco / (1 + porcentagem)) * porcentagem;
    return Number.isFinite(valor) ? { valor: valor || 0, porcentagem, estimada: true } : null;
  }
  globalThis.LicinPosicoes = Object.freeze({ colunas, colunasVisiveis, variacaoDia });
})();
