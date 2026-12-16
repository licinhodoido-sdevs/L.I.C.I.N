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

  const categorias = Object.freeze({acao:'Ações/Units',fii:'FII',bdr:'BDR',etf:'ETF de renda variável',etf_rf:'ETF de renda fixa'});
  const segmento = op => op.segmento ?? 'acao';
  const acoesApenas = ops => ops.filter(op => segmento(op)==='acao');
  function validar(operacao) {
    const { data, tipo, ticker, quantidade, preco, taxas = 0 } = operacao;
    const instante = new Date(data + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(instante.getTime()) ||
        instante.toISOString().slice(0, 10) !== data) {
      throw new Error("Informe uma data válida para a operação.");
    }
    if (operacao.classe === "evento_acao") return { ...operacao, evento: true };
    if (!Object.hasOwn(categorias,segmento(operacao))) throw new Error("Categoria de ativo inválida.");
    if (tipo !== "compra" && tipo !== "venda") throw new Error("Operação sem suporte.");
    if (typeof ticker !== "string" || !/^[A-Z][A-Z0-9]{1,11}$/.test(ticker)) {
      throw new Error("Informe um código de ativo válido.");
    }
    if (!Number.isSafeInteger(quantidade) || quantidade <= 0) {
      throw new Error("A quantidade deve ser um número inteiro positivo.");
    }
    const precoCentavos = centavos(preco, "O preço");
    const taxaCentavos = centavos(taxas ?? 0, "A taxa");
    if (precoCentavos <= 0 || taxaCentavos < 0) throw new Error("Preço ou taxa inválidos.");
    const bruto = quantidade * precoCentavos;
    if (!Number.isSafeInteger(bruto + taxaCentavos)) throw new Error("Valor excede a precisão suportada.");
    return { data, tipo, ticker, quantidade, bruto, taxaCentavos, ...(segmento(operacao)!=="acao"?{segmento:segmento(operacao)}:{}), custoIncompleto: taxas === null };
  }

  const taxaSobreCusto = (lucro, custo) => Number.isFinite(lucro) && Number.isFinite(custo) && custo > 0 ? lucro / custo : null;

  function calcular(operacoes, cotacoes, { permitirSemCotacao = false } = {}) {
    const saldos = new Map();
    let custoVendido = 0;
    // O sort estável conserva a ordem informada para operações do mesmo dia.
    const historico = operacoes.map(validar).sort((a, b) => a.data.localeCompare(b.data));
    const novoSaldo = () => ({ quantidade: 0, custo: 0, fluxo: 0, custoIncompleto: false });
    const ajustarQtd = q => Math.round(q * 100000000) / 100000000;
    for (const op of historico) {
      const { tipo, ticker, quantidade, bruto, taxaCentavos } = op;
      const saldo = saldos.get(ticker) || novoSaldo();
      if (!/^[A-Z][A-Z0-9]{1,11}$/.test(ticker)) throw new Error("Ativo inválido.");
      if (op.evento) {
        if (tipo === "troca_codigo") {
          if (!/^[A-Z][A-Z0-9]{1,11}$/.test(op.destino) || op.destino === ticker || quantidade <= 0 || saldo.quantidade !== quantidade) throw new Error("Troca de código não confere.");
          const destino = saldos.get(op.destino) || novoSaldo();
          destino.quantidade = ajustarQtd(destino.quantidade + quantidade);
          destino.custo += saldo.custo;
          destino.fluxo -= saldo.custo;
          destino.custoIncompleto ||= saldo.custoIncompleto;
          saldo.fluxo += saldo.custo;
          saldo.quantidade = saldo.custo = 0;
          saldos.set(op.destino, destino);
        } else if (tipo === "grupamento") {
          if (saldo.quantidade !== op.quantidadeAnterior || !Number.isFinite(op.quantidadePosterior) || op.quantidadePosterior <= 0) throw new Error("Grupamento não confere.");
          saldo.quantidade = op.quantidadePosterior;
        } else if (tipo === "bonificacao") {
          if (!Number.isFinite(quantidade) || quantidade <= 0) throw new Error("Bonificação inválida.");
          const custo = centavos(op.custoFiscal ?? 0, "O custo da bonificação");
          if (custo < 0) throw new Error("Custo inválido.");
          saldo.quantidade = ajustarQtd(saldo.quantidade + quantidade);
          saldo.custo += custo;
          saldo.fluxo -= custo;
          saldo.custoIncompleto ||= op.custoFiscal == null;
        } else if (tipo === "fracao") {
          if (!Number.isFinite(quantidade) || quantidade <= 0 || quantidade > saldo.quantidade) throw new Error("Fração inválida.");
          const custoBaixado = saldo.custo * (quantidade / saldo.quantidade);
          saldo.quantidade = ajustarQtd(saldo.quantidade - quantidade);
          saldo.custo -= custoBaixado;
          saldo.fluxo += custoBaixado;
        } else throw new Error("Evento sem suporte.");
      } else {
        const categoria=segmento(op);
        if(saldo.segmento && saldo.segmento!==categoria)throw new Error("Confira a categoria: "+ticker+" já tem operações em outra categoria.");
        saldo.segmento=categoria;
        saldo.custoIncompleto ||= op.custoIncompleto;
        if (tipo === "compra") {
          saldo.quantidade = ajustarQtd(saldo.quantidade + quantidade);
          saldo.custo += bruto + taxaCentavos;
          saldo.fluxo -= bruto + taxaCentavos;
        } else {
          if (quantidade > saldo.quantidade) throw new Error("Saldo insuficiente para a venda de " + ticker + ".");
          const restante = ajustarQtd(saldo.quantidade - quantidade);
          const custoRestante = saldo.custo * (restante / saldo.quantidade);
          custoVendido += saldo.custo - custoRestante;
          saldo.custo = custoRestante;
          saldo.quantidade = restante;
          saldo.fluxo += bruto - taxaCentavos;
        }
      }
      if (!Number.isFinite(saldo.quantidade) || !Number.isFinite(saldo.fluxo) ||
          Math.abs(saldo.fluxo) > Number.MAX_SAFE_INTEGER || saldo.custo > Number.MAX_SAFE_INTEGER)
        throw new Error("Saldo excede a precisão suportada.");
      saldos.set(ticker, saldo);
    }

    const posicoes = [];
    const totais = { custo: 0, valor: 0, realizado: 0, naoRealizado: 0 };
    let incompleto = false;
    for (const [ticker, { quantidade, custo, fluxo, custoIncompleto, segmento:categoria }] of saldos) {
      let valor = 0;
      if (quantidade > 0) {
        const cotacao = Object.hasOwn(cotacoes || {}, ticker) ? cotacoes[ticker] : null;
        if (cotacao == null && permitirSemCotacao) {
          valor = null;
          incompleto = true;
        } else {
          if (!(cotacao > 0)) throw new Error("Falta uma cotação positiva para " + ticker + ".");
          valor = Math.round(quantidade * centavos(cotacao, "A cotação"));
          if (!Number.isSafeInteger(valor)) throw new Error("Valor da posição excede a precisão suportada.");
        }
      }
      const realizado = fluxo + custo;
      const naoRealizado = valor === null ? null : valor - custo;
      posicoes.push({ ticker, ...(categoria&&categoria!=="acao"?{segmento:categoria}:{}), quantidade, precoMedio: quantidade ? custo / quantidade / 100 : 0,
        custo: reais(custo), valor: valor === null ? null : reais(valor), realizado: reais(realizado),
        naoRealizado: naoRealizado === null ? null : reais(naoRealizado), ...(custoIncompleto ? { custoIncompleto } : {}) });
      totais.custo += custo;
      totais.valor += valor;
      totais.realizado += realizado;
      totais.naoRealizado += naoRealizado;
    }
    return { posicoes, custo: reais(totais.custo), valor: incompleto ? null : reais(totais.valor),
      custoVendido: reais(custoVendido), realizado: reais(totais.realizado), naoRealizado: incompleto ? null : reais(totais.naoRealizado) };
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

  const api = Object.freeze({ calcular, taxaSobreCusto, compensarPorModalidade, categorias, segmento, acoesApenas });
  globalThis.LicinCarteira = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
