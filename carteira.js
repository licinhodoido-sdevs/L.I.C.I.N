(() => {
  "use strict";

  function centavos(valor, campo) {
    const inteiro = Math.round(valor * 100);
    if (typeof valor !== "number" || !Number.isSafeInteger(inteiro) || inteiro / 100 !== valor) {
      throw new Error(campo + " deve conter um valor em reais com até duas casas decimais.");
    }
    return inteiro;
  }

  function reais(valorEmCentavos) {
    const absoluto = Math.abs(valorEmCentavos);
    const arredondado = Math.round(absoluto + Number.EPSILON * absoluto);
    return arredondado === 0 ? 0 : Math.sign(valorEmCentavos) * arredondado / 100;
  }

  function validar(operacao) {
    const { data, tipo, ticker, quantidade, preco, taxas = 0 } = operacao;
    const instante = new Date(data + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(instante.getTime()) ||
        instante.toISOString().slice(0, 10) !== data) {
      throw new Error("Informe uma data válida para a operação.");
    }
    if (tipo !== "compra" && tipo !== "venda") throw new Error("Operação sem suporte.");
    if (typeof ticker !== "string" || !/^[A-Z][A-Z0-9]{1,11}$/.test(ticker)) {
      throw new Error("Informe um código de ativo válido.");
    }
    if (!Number.isSafeInteger(quantidade) || quantidade <= 0) {
      throw new Error("A quantidade deve ser um número inteiro positivo.");
    }
    const precoCentavos = centavos(preco, "O preço");
    const taxaCentavos = centavos(taxas, "A taxa");
    if (precoCentavos <= 0 || taxaCentavos < 0) throw new Error("Preço ou taxa inválidos.");
    const bruto = quantidade * precoCentavos;
    if (!Number.isSafeInteger(bruto + taxaCentavos)) throw new Error("Valor excede a precisão suportada.");
    return { data, tipo, ticker, quantidade, bruto, taxaCentavos };
  }

  function calcular(operacoes, cotacoes, { permitirSemCotacao = false } = {}) {
    const saldos = new Map();
    // O sort estável conserva a ordem informada para operações do mesmo dia.
    const historico = operacoes.map(validar).sort((a, b) => a.data.localeCompare(b.data));
    for (const { tipo, ticker, quantidade, bruto, taxaCentavos } of historico) {
      const saldo = saldos.get(ticker) || { quantidade: 0, custo: 0, fluxo: 0 };
      if (tipo === "compra") {
        saldo.quantidade += quantidade;
        saldo.custo += bruto + taxaCentavos;
        saldo.fluxo -= bruto + taxaCentavos;
      } else {
        if (quantidade > saldo.quantidade) throw new Error("Saldo insuficiente para a venda de " + ticker + ".");
        const restante = saldo.quantidade - quantidade;
        // Conservar frações de centavo evita alterar o preço médio a cada venda parcial.
        saldo.custo = saldo.custo * (restante / saldo.quantidade);
        saldo.quantidade = restante;
        saldo.fluxo += bruto - taxaCentavos;
      }
      if (!Number.isSafeInteger(saldo.quantidade) || !Number.isSafeInteger(saldo.fluxo) ||
          saldo.custo > Number.MAX_SAFE_INTEGER) throw new Error("Saldo excede a precisão suportada.");
      saldos.set(ticker, saldo);
    }

    const posicoes = [];
    const totais = { custo: 0, valor: 0, realizado: 0, naoRealizado: 0 };
    let incompleto = false;
    for (const [ticker, { quantidade, custo, fluxo }] of saldos) {
      let valor = 0;
      if (quantidade > 0) {
        const cotacao = Object.hasOwn(cotacoes || {}, ticker) ? cotacoes[ticker] : null;
        if (cotacao == null && permitirSemCotacao) {
          valor = null;
          incompleto = true;
        } else {
          if (!(cotacao > 0)) throw new Error("Falta uma cotação positiva para " + ticker + ".");
          valor = quantidade * centavos(cotacao, "A cotação");
          if (!Number.isSafeInteger(valor)) throw new Error("Valor da posição excede a precisão suportada.");
        }
      }
      const realizado = fluxo + custo;
      const naoRealizado = valor === null ? null : valor - custo;
      posicoes.push({ ticker, quantidade, precoMedio: quantidade ? custo / quantidade / 100 : 0,
        custo: reais(custo), valor: valor === null ? null : reais(valor), realizado: reais(realizado),
        naoRealizado: naoRealizado === null ? null : reais(naoRealizado) });
      totais.custo += custo;
      totais.valor += valor;
      totais.realizado += realizado;
      totais.naoRealizado += naoRealizado;
    }
    return { posicoes, custo: reais(totais.custo), valor: incompleto ? null : reais(totais.valor),
      realizado: reais(totais.realizado), naoRealizado: incompleto ? null : reais(totais.naoRealizado) };
  }

  // Recebe resultados tributáveis já classificados e prejuízos anteriores em valor positivo.
  // A seleção dos ganhos tributáveis e das regras do ano pertence à futura apuração fiscal.
  function compensarPorModalidade(resultados, anteriores) {
    const base = {};
    const prejuizos = {};
    for (const modalidade of ["swing", "day"]) {
      const resultado = centavos(resultados[modalidade], "O resultado");
      const prejuizo = centavos(anteriores[modalidade], "O prejuízo");
      if (prejuizo < 0) throw new Error("Informe o saldo de prejuízo como valor positivo.");
      const saldo = resultado - prejuizo;
      if (!Number.isSafeInteger(saldo)) throw new Error("Saldo excede a precisão suportada.");
      base[modalidade] = Math.max(0, saldo) / 100;
      prejuizos[modalidade] = Math.max(0, -saldo) / 100;
    }
    return { base, prejuizos };
  }

  const api = Object.freeze({ calcular, compensarPorModalidade });
  globalThis.LicinCarteira = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
