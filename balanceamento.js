(() => {
  'use strict';

  const classes = [
    ['acoes', 'Ações'], ['renda_fixa', 'Renda fixa'], ['btc', 'Bitcoin (BTC)'], ['caixa', 'Caixa tático'],
  ];
  const camposSaldo = ['saldo_acoes', 'saldo_btc', 'saldo_caixa'];
  const tetoSaldo = 99_999_999_999_999;
  const padrao = Object.freeze({
    acoes: 7000, renda_fixa: 1000, btc: 500, caixa: 1500, saldo_acoes: null, saldo_btc: null, saldo_caixa: null,
  });
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
  const brl = centavos => centavos == null ? '—' : moeda.format(centavos / 100);

  function validar(metas, saldos) {
    const config = {};
    for (const [chave, nome] of classes) {
      const meta = metas[chave];
      const centesimos = Math.round(meta * 100);
      if (!Number.isFinite(meta) || meta < 0 || meta > 100 || Math.abs(meta * 100 - centesimos) > 1e-7) {
        throw new Error('Informe a meta de ' + nome + ' entre 0% e 100%, com até duas casas.');
      }
      config[chave] = centesimos;
    }
    if (classes.reduce((soma, [chave]) => soma + config[chave], 0) !== 10000) {
      throw new Error('As metas precisam somar 100%.');
    }
    for (const campo of camposSaldo) {
      const saldo = saldos[campo];
      if (saldo == null) {
        config[campo] = null;
        continue;
      }
      const centavos = Math.round(saldo * 100);
      if (!Number.isSafeInteger(centavos) || saldo < 0 || centavos > tetoSaldo ||
          Math.abs(saldo * 100 - centavos) >= .025) throw new Error('Informe saldos em reais com até duas casas decimais.');
      config[campo] = centavos;
    }
    return config;
  }

  function emCentavos(valor) {
    const centavos = Math.round(valor * 100);
    return Number.isFinite(valor) && Number.isSafeInteger(centavos) && centavos >= 0 ? centavos : null;
  }

  function repartir(total, linhas) {
    const cotas = linhas.map(linha => {
      const produto = BigInt(total) * BigInt(linha.meta);
      return { linha, centavos: Number(produto / 10000n), resto: produto % 10000n };
    });
    const faltam = total - cotas.reduce((soma, cota) => soma + cota.centavos, 0);
    const porResto = [...cotas].sort((a, b) => Number(b.resto - a.resto));
    for (const cota of porResto.slice(0, faltam)) cota.centavos++;
    for (const cota of cotas) {
      cota.linha.alvo = cota.centavos;
      cota.linha.diferenca = cota.centavos - cota.linha.valor;
    }
  }

  function resumir(mercado, config) {
    const saldoInformado = campo => config[campo] == null ? null : Number(config[campo]);
    const acoesCotadas = emCentavos(mercado.acoes);
    const caixaAplicado = emCentavos(mercado.caixa_aplicado);
    const valores = {
      acoes: acoesCotadas ?? saldoInformado('saldo_acoes'), renda_fixa: emCentavos(mercado.renda_fixa),
      btc: emCentavos(mercado.btc) ?? saldoInformado('saldo_btc'), caixa: caixaAplicado ?? saldoInformado('saldo_caixa'),
    };
    const linhas = classes.map(([chave, nome]) => ({
      chave, nome, valor: valores[chave], meta: config[chave], atual: null, alvo: null, diferenca: null,
    }));
    const soma = linhas.reduce((total, linha) => total + (linha.valor ?? 0), 0);
    const total = linhas.every(linha => Number.isSafeInteger(linha.valor) && linha.valor >= 0) && Number.isSafeInteger(soma) ? soma : null;
    if (total > 0) {
      for (const linha of linhas) linha.atual = linha.valor / total;
      repartir(total, linhas);
    }
    return { total, linhas, acoesInformadas: acoesCotadas === null && valores.acoes !== null, caixaPeloCdb: caixaAplicado!==null };
  }

  function montar({ form, paineis, feedback, ler, salvar, onResumo }) {
    const campos = form.elements;
    const botao = form.querySelector('button[type="submit"]');
    const entradas = form.querySelectorAll('input');
    const saldosMeta = new Map([...form.querySelectorAll('[data-saldo-meta]')].map(e=>[e.dataset.saldoMeta,e]));
    let mercado = {};
    let config = padrao;
    let conectado = false;
    let pronto = false;
    let carregando = false;
    let versao = 0;

    function editar(ativo) {
      botao.disabled = !ativo;
      for (const entrada of entradas) entrada.disabled = !ativo;
    }

    function preencher() {
      for (const [chave] of classes) campos[chave].value = config[chave] / 100;
      for (const campo of camposSaldo) campos[campo].value = config[campo] == null ? '' : Number(config[campo]) / 100;
    }

    const criarLinha = (tabela, nome) => {
      const linha = document.createElement('tr');
      const rotulo = document.createElement('th');
      rotulo.scope = 'row';
      rotulo.textContent = nome;
      const celulas = Array.from({ length: 5 }, () => document.createElement('td'));
      linha.append(rotulo, ...celulas);
      tabela.append(linha);
      return celulas;
    };
    const elementos = paineis.map(({ tabela, informe }) => ({
      informe, linhas: classes.map(([, nome]) => criarLinha(tabela, nome)),
    }));

    function mostrar() {
      const { total, linhas, acoesInformadas, caixaPeloCdb } = resumir(mercado, config);
      if (onResumo) onResumo(pronto ? { total, linhas } : null);
      let mensagem;
      if (!pronto) mensagem = 'Carregando as metas da sua carteira…';
      else if (total === 0) mensagem = 'Inclua os valores da carteira para calcular o balanceamento.';
      else if (total === null) {
        const faltam = linhas.filter(linha => linha.valor === null).map(linha => linha.nome);
        mensagem = 'Faltam valores para calcular o balanceamento: ' + faltam.join(', ') + '.';
      } else {
        mensagem = 'Patrimônio considerado: ' + brl(total) + '. Os ajustes usam esse total como referência.';
        if (acoesInformadas) mensagem += ' Ações pelo saldo informado.';
      }
      if(pronto&&caixaPeloCdb)mensagem += ' Caixa tático pelo CDB cadastrado; o saldo manual não foi somado.';
      const numero=(el,texto)=>globalThis.LicinNumerosVivos?globalThis.LicinNumerosVivos.mostrar(el,texto):el.textContent=texto;
      for (const linha of linhas) {
        const saldo = saldosMeta.get(linha.chave);
        if (saldo) numero(saldo,!pronto ? 'Saldo: —' : linha.valor == null ? 'Saldo não informado' : 'Saldo: ' + brl(linha.valor));
      }
      for (const painel of elementos) {
        numero(painel.informe,mensagem);
        linhas.forEach((linha, i) => {
          const [valor, atual, meta, alvo, ajuste] = painel.linhas[i];
          numero(valor,brl(linha.valor));
          numero(atual,linha.atual == null ? '—' : percentual.format(linha.atual));
          meta.textContent = percentual.format(linha.meta / 10000);
          numero(alvo,brl(linha.alvo));
          numero(ajuste,linha.diferenca == null ? '—' : linha.diferenca > 0
            ? 'Alocar ' + brl(linha.diferenca)
            : linha.diferenca < 0 ? 'Acima em ' + brl(-linha.diferenca) : 'Equilibrado');
          ajuste.className = linha.diferenca > 0 ? 'positivo' : linha.diferenca < 0 ? 'negativo' : '';
        });
      }
    }

    async function recarregar() {
      if (!conectado || pronto || carregando || !navigator.onLine) return;
      const pedido = versao;
      carregando = true;
      try {
        const resposta = await ler();
        if (versao !== pedido) return;
        config = resposta || padrao;
        pronto = true;
        editar(true);
        preencher();
        feedback.textContent = '';
        mostrar();
      } catch {
        if (versao === pedido) feedback.textContent = 'Não foi possível carregar suas metas. O app vai tentar novamente.';
      } finally {
        if (versao === pedido) carregando = false;
      }
    }

    form.addEventListener('submit', async evento => {
      evento.preventDefault();
      if (botao.disabled || !pronto) return;
      const pedido = versao;
      try {
        const metas = Object.fromEntries(classes.map(([chave]) => [chave, campos[chave].valueAsNumber]));
        const saldos = Object.fromEntries(camposSaldo.map(chave => [
          chave, campos[chave].value === '' ? null : campos[chave].valueAsNumber,
        ]));
        const novos = validar(metas, saldos);
        editar(false);
        feedback.textContent = 'Salvando metas e saldos…';
        await salvar(novos);
        if (versao !== pedido) return;
        config = novos;
        mostrar();
        feedback.textContent = 'Metas e saldos salvos na sua carteira.';
      } catch (erro) {
        if (versao === pedido) feedback.textContent = erro.message;
      } finally {
        if (versao === pedido) editar(pronto);
      }
    });

    return {
      conectar(ativa) {
        versao++;
        conectado = ativa;
        pronto = false;
        carregando = false;
        config = padrao;
        editar(false);
        feedback.textContent = ativa ? 'Carregando metas da sua conta…' : '';
        preencher();
        mostrar();
        void recarregar();
      },
      atualizar(valores) {
        mercado = valores;
        mostrar();
      },
      recarregar,
    };
  }

  const api = Object.freeze({ padrao, validar, resumir, montar });
  globalThis.LicinBalanceamento = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
