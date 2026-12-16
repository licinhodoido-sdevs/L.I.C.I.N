(() => {
  'use strict';

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const instancias = new WeakMap();
  const ate = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const arredondar = valor => Math.sign(valor) * Math.round(Math.abs(valor) + Number.EPSILON * Math.abs(valor));

  function centavos(n) {
    const c = Math.round(n * 100);
    if (typeof n !== 'number' || !Number.isSafeInteger(c) || c / 100 !== n) throw new Error('Valor com precisão inválida.');
    return c;
  }

  function demonstrativo(operacoes, ano, hoje) {
    const inicio = ano + '-01-01';
    const fim = ano + '-12-31';
    const dataFinal = hoje < fim ? hoje : fim;
    const saldos = new Map();
    const movimentos = new Map();
    const historico = operacoes.filter(op => op.data <= dataFinal).slice().sort((a, b) => a.data.localeCompare(b.data));
    const linha = meses.map((rotulo, i) => ({
      ano, mes: i + 1, rotulo,
      encerrado: ate(ano, i + 1) < hoje,
      comprasBrutas: 0, vendasBrutas: 0, resultado: 0, casoMisto: false, outroTipo: false,
    }));
    const fotografar = () => [...saldos].filter(([, saldo]) => saldo.quantidade > 0).map(([ticker, saldo]) => ({
      ticker, quantidade: saldo.quantidade, custo: arredondar(saldo.custo) / 100,
    })).sort((a, b) => a.ticker.localeCompare(b.ticker));
    let abertura;
    for (const op of historico) {
      if (!abertura && op.data >= inicio) abertura = fotografar();
      const saldo = saldos.get(op.ticker) || { quantidade: 0, custo: 0 };
      const dia = op.data + '|' + op.ticker;
      const sinal = op.tipo === 'compra' ? 1 : op.tipo === 'venda' ? 2 : 0;
      if (!sinal || !/^[A-Z][A-Z0-9]{1,11}$/.test(op.ticker) || !Number.isSafeInteger(op.quantidade) || op.quantidade <= 0) {
        throw new Error('Lançamento inválido no histórico.');
      }
      movimentos.set(dia, (movimentos.get(dia) || 0) | sinal);
      const bruto = centavos(op.preco) * op.quantidade;
      const taxas = centavos(op.taxas ?? 0);
      if (!Number.isSafeInteger(bruto + taxas) || bruto <= 0 || taxas < 0) throw new Error('Valor inválido no histórico.');
      const mes = op.data.startsWith(ano + '-') ? linha[Number(op.data.slice(5, 7)) - 1] : null;
      if (mes && !/^[A-Z]{4}[3-8]$/.test(op.ticker)) mes.outroTipo = true;
      if (sinal === 1) {
        saldo.quantidade += op.quantidade;
        saldo.custo += bruto + taxas;
        if (mes) mes.comprasBrutas += bruto;
      } else {
        if (op.quantidade > saldo.quantidade) throw new Error('Há uma venda sem custo de compra no histórico.');
        const custoAnterior = saldo.custo;
        const restante = saldo.quantidade - op.quantidade;
        saldo.custo *= restante / saldo.quantidade;
        saldo.quantidade = restante;
        if (mes) {
          mes.vendasBrutas += bruto;
          mes.resultado += bruto - taxas - (custoAnterior - saldo.custo);
        }
      }
      saldos.set(op.ticker, saldo);
    }
    const primeiraMistura = [...movimentos].find(([, valor]) => valor === 3)?.[0].slice(0, 10);
    for (const mes of linha) {
      mes.casoMisto = Boolean(primeiraMistura && primeiraMistura <= ate(ano, mes.mes));
      for (const chave of ['comprasBrutas', 'vendasBrutas', 'resultado']) {
        if (Math.abs(mes[chave]) > Number.MAX_SAFE_INTEGER) throw new Error('Valor acima da precisão suportada.');
        mes[chave] = arredondar(mes[chave]) / 100;
      }
    }
    return { meses: linha, abertura: abertura ?? fotografar(), posicoes: fotografar(), dataFinal };
  }

  const limiteVendasAcoes = 20000;
  function estimar(mes, { completa, somenteAcoes, irrf, prejuizo, acumulado }) {
    const bloqueado = motivo => ({ total: null, motivo });
    if (!Number.isInteger(mes?.ano) || mes.ano < 2026 || !mes.encerrado) return bloqueado('Esta estimativa anual abrange meses encerrados a partir de 2026.');
    if (mes.casoMisto) return bloqueado('Há compra e venda do mesmo ativo no mesmo dia no histórico. A separação de operações comuns e day trade exige as notas da corretora.');
    if (mes.outroTipo) return bloqueado('Há códigos fora da cobertura desta estimativa no mês.');
    if (!completa || !somenteAcoes) return bloqueado('Confirme o histórico e o tipo das operações antes de estimar.');
    if (![irrf, prejuizo, acumulado].every(n => Number.isFinite(n) && n >= 0)) {
      return bloqueado('Informe os valores conferidos de IRRF, prejuízo anterior e imposto acumulado. Informe 0 quando nenhum se aplica.');
    }
    let retido, perda, devidoAnterior;
    try {
      retido = centavos(irrf);
      perda = centavos(prejuizo);
      devidoAnterior = centavos(acumulado);
      centavos(mes.resultado);
      centavos(mes.vendasBrutas);
    } catch {
      return bloqueado('Use valores válidos com até duas casas decimais.');
    }
    if (devidoAnterior >= 1000) return bloqueado('Informe apenas o saldo inferior a R$ 10,00 acumulado de meses anteriores.');
    const isento = mes.vendasBrutas > 0 && mes.vendasBrutas <= limiteVendasAcoes && mes.resultado > 0;
    const base = mes.vendasBrutas > limiteVendasAcoes ? Math.max(0, centavos(mes.resultado) - perda) : 0;
    const imposto = Math.round(base * .15);
    const total = Math.max(0, imposto - retido) + devidoAnterior;
    if (!Number.isSafeInteger(total)) return bloqueado('O valor excede a precisão suportada.');
    return { isento, base: base / 100, imposto: imposto / 100, total: total / 100, recolher: total >= 1000 ? total / 100 : 0 };
  }

  function renderizarRelatorio(estado) {
    const relatorio = demonstrativo(estado.operacoes, estado.ano, estado.hoje);
    const posicoes = new Map(relatorio.abertura.map(posicao => [posicao.ticker, { abertura: posicao }]));
    for (const posicao of relatorio.posicoes) {
      posicoes.set(posicao.ticker, { ...posicoes.get(posicao.ticker), encerramento: posicao });
    }
    const anterior = '31/12/' + (estado.ano - 1);
    const dataFinal = relatorio.dataFinal.split('-').reverse().join('/');
    const linhas = [...posicoes].sort(([a], [b]) => a.localeCompare(b)).map(([ticker, p]) =>
      '<tr><th scope="row">' + ticker + '</th><td>' + moeda.format(p.abertura?.custo ?? 0) + '</td><td>' +
      moeda.format(p.encerramento?.custo ?? 0) + '</td><td>' + (p.encerramento?.quantidade ?? 0) + '</td></tr>').join('');
    const linhasMeses = relatorio.meses.map(mes => '<tr><th scope="row">' + mes.rotulo +
      '</th><td>' + moeda.format(mes.comprasBrutas) + '</td><td>' + moeda.format(mes.vendasBrutas) + '</td><td>' +
      (mes.casoMisto || mes.outroTipo ? 'Requer conferência' : moeda.format(mes.resultado)) + '</td></tr>').join('');
    const anoAtual = Number(estado.hoje.slice(0, 4));
    const menorAno = Math.min(anoAtual, ...estado.operacoes.map(op => Number(op.data.slice(0, 4))));
    const anos = Array.from({ length: anoAtual - menorAno + 1 }, (_, i) => anoAtual - i);
    const opcoesAno = anos.map(ano => '<option' + (ano === estado.ano ? ' selected' : '') + '>' + ano + '</option>').join('');
    const encerrados = relatorio.meses.filter(m => m.encerrado);
    const formulario = estado.ano >= 2026 && encerrados.length ? '<details class="fiscal-estimativa"><summary>Estimar DARF 6015</summary>' +
      '<p>Estimativa de operações comuns à vista em ações ON e PN, para pessoa física residente fiscal no Brasil. ' +
      'Confira o resultado no ReVar antes de emitir a guia. O vencimento regular é o último dia útil do mês seguinte ao das vendas. ' +
      'O cálculo não inclui juros ou multa por atraso.</p><form data-fiscal-form>' +
      '<label>Mês<select name="mes">' + encerrados.map(m => '<option value="' + m.mes + '">' + m.rotulo + '</option>').join('') + '</select></label>' +
      '<label>IRRF disponível para este mês (R$)<input name="irrf" type="number" min="0" step=".01" inputmode="decimal" placeholder="Conforme notas" required></label>' +
      '<label>Prejuízo comum anterior (R$)<input name="prejuizo" type="number" min="0" step=".01" inputmode="decimal" placeholder="Valor positivo" required></label>' +
      '<label>Imposto acumulado abaixo de R$ 10 (R$)<input name="acumulado" type="number" min="0" max="9.99" step=".01" inputmode="decimal" required></label>' +
      '<label class="fiscal-checagem"><input name="completa" type="checkbox" required>Conferi o histórico completo de todas as corretoras, as taxas e os custos das posições, inclusive compras anteriores ao ano.</label>' +
      '<label class="fiscal-checagem"><input name="somente" type="checkbox" required>Sou residente fiscal no Brasil. No mês, fiz apenas operações comuns com ações ON ou PN à vista, sem day trade, outras modalidades ou eventos societários pendentes.</label>' +
      '<button type="submit" class="btn principal">Calcular estimativa</button><output class="fiscal-calculo" role="status"></output>' +
      '</form></details>' : '<p>A estimativa de DARF está disponível para meses encerrados a partir de 2026.</p>';
    estado.container.innerHTML = '<section class="cartao fiscal-acoes"><div class="fiscal-topo"><h2>Apoio ao IR anual</h2><label>Ano-calendário <select data-fiscal-ano>' +
      opcoesAno + '</select></label></div><p>Valores do histórico lançado. Confira os saldos e os dados fiscais nos informes antes de entregar a declaração.</p>' +
      '<h3>Compras, vendas e resultado por mês</h3><div class="tabela-area" tabindex="0" role="region" aria-label="Resumo mensal de ações"><table>' +
      '<thead><tr><th scope="col">Mês</th><th scope="col">Compras brutas</th><th scope="col">Vendas brutas</th><th scope="col">Resultado do histórico</th></tr></thead><tbody>' +
      linhasMeses + '</tbody></table></div><h3>Posições pelo custo de aquisição</h3>' +
      (linhas ? '<div class="tabela-area" tabindex="0" role="region" aria-label="Posições declaradas no histórico"><table>' +
        '<thead><tr><th scope="col">Ativo</th><th scope="col">' + anterior + '</th><th scope="col">' + dataFinal +
        '</th><th scope="col">Quantidade no fim</th></tr></thead><tbody>' + linhas + '</tbody></table></div>' : '<p>Sem posições registradas nas datas de referência.</p>') +
      formulario + '<details><summary>Fontes e cobertura</summary><p>A tabela usa o custo médio do histórico. Day trade, ETFs, fundos imobiliários, BDRs, units, aluguel, ' +
      'venda a descoberto, eventos societários e declaração de outros rendimentos exigem conferência própria.</p><ul>' +
      '<li><a href="https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2004/lei/l11033compilado.htm" target="_blank" rel="noopener noreferrer">Lei 11.033, art. 3º</a></li>' +
      '<li><a href="https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/pagamento/renda-variavel/manual/manual-de-utilizacao-do-revar-renda-variavel" target="_blank" rel="noopener noreferrer">Manual oficial do ReVar</a></li>' +
      '<li><a href="https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/pagamento/renda-variavel/bolsa-de-valores-1/bolsa-de-valores" target="_blank" rel="noopener noreferrer">Alíquotas e apuração</a></li>' +
      '</ul></details></section>';
    const seletor = estado.container.querySelector('[data-fiscal-ano]');
    seletor.addEventListener('change', () => {
      estado.ano = Number(seletor.value);
      renderizarRelatorio(estado);
      estado.container.querySelector('[data-fiscal-ano]')?.focus();
    });
    const form = estado.container.querySelector('[data-fiscal-form]');
    const saida = form?.querySelector('output');
    form?.addEventListener('input', () => { saida.textContent = ''; });
    form?.addEventListener('submit', evento => {
      evento.preventDefault();
      const campos = form.elements;
      const mes = relatorio.meses[Number(campos.mes.value) - 1];
      const valor = estimar(mes, {
        completa: campos.completa.checked, somenteAcoes: campos.somente.checked,
        irrf: campos.irrf.valueAsNumber, prejuizo: campos.prejuizo.valueAsNumber, acumulado: campos.acumulado.valueAsNumber,
      });
      if (valor.total == null) saida.textContent = valor.motivo;
      else if (valor.recolher) saida.textContent = 'Estimativa de recolhimento: ' + moeda.format(valor.recolher) + '. Confira no ReVar.';
      else if (valor.total > 0) saida.textContent = 'Saldo estimado de ' + moeda.format(valor.total) + ' abaixo do mínimo. Acumule para os próximos meses.';
      else saida.textContent = valor.isento ? 'Ganho isento nesta estimativa pelo total das vendas no mês.' : 'Sem valor a recolher nesta estimativa.';
    });
  }

  function mostrar(container, { operacoes, hoje, conectado = true }) {
    if (!container) return;
    if (!conectado) {
      instancias.delete(container);
      container.replaceChildren();
      return;
    }
    const registro = instancias.get(container);
    if (registro?.operacoes === operacoes && registro.hoje === hoje) return;
    const ano = registro?.ano ?? Number(hoje.slice(0, 4));
    const estado = { container, operacoes, hoje, ano };
    instancias.set(container, estado);
    try { renderizarRelatorio(estado); }
    catch {
      container.textContent = 'Confira as compras, vendas e valores do histórico antes de abrir o apoio ao IR.';
    }
  }

  const api = Object.freeze({ demonstrativo, estimar, mostrar, limiteVendasAcoes });
  globalThis.LicinFiscalAcoes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
