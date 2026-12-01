(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const diaLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
  const hoje = diaLocal.format(new Date());
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const moedaSinal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', signDisplay: 'exceptZero' });
  const inteiro = new Intl.NumberFormat('pt-BR');
  const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const classeSinal = n => n > 0 ? 'positivo' : n < 0 ? 'negativo' : '';
  const valor = (n, formato = moeda) => n == null ? '—' : formato.format(n);
  const dataBR = iso => iso.split('-').reverse().join('/');
  const escapeHTML = texto => String(texto).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const vazia = () => ({ acoes: [], rendaFixa: [], proventos: [] });
  let dados = vazia();
  let cotacoes = {};
  let pedidoPrecos = 0;
  let periodo = 12;
  let historicoMensal = [];
  let ultimaLarguraGrafico = 0;
  let tempoMensagem;
  let pendente;

  const tickerValido = /^[A-Z]{4}[0-9]{1,2}$/;
  const diaValido = /^\d{4}-\d{2}-\d{2}$/;
  const { serie, grafico } = LicinGrafico;
  const { calcular } = LicinCarteira;
  const carteiraAtual = () => calcular(dados.acoes, cotacoes, { permitirSemCotacao: true });

  const avisos = LicinAvisos.montar({
    agenda: $('agenda'),
    painel: $('painel-avisos'),
    contador: $('contador'),
    resumo: $('proximos'),
    dataReferencia: hoje,
    obterAnuncios: () => dados.proventos.filter(op =>
      tickerValido.test(op.ticker) && diaValido.test(op.dataCom) && diaValido.test(op.pagamento) &&
      /^[0-9a-f-]{36}$/.test(op.id) && ['Dividendo', 'JCP'].includes(op.tipo)),
    quantidadeNaData(ticker, data) {
      return dados.acoes.reduce((saldo, op) => {
        if (op.ticker !== ticker || op.data > data) return saldo;
        return saldo + (op.tipo === 'compra' ? op.quantidade : -op.quantidade);
      }, 0);
    },
  });

  const nuvem = LicinNuvem.montar({
    elemento: $('conta-conteudo'),
    onDados(dadosRemotos) {
      // Valide o histórico antes de substituir a carteira mostrada.
      calcular(dadosRemotos.acoes, {}, { permitirSemCotacao: true });
      dadosRemotos.rendaFixa.forEach(LicinRendaFixa.calcular);
      if (!nuvem.conectado) avisos.limparLeituras();
      dados = dadosRemotos;
      sincronizarTela();
    },
    onEstado({ conectado }) {
      pendente = undefined;
      if (!conectado) {
        dados = vazia();
        avisos.limparLeituras();
        sincronizarTela();
      }
      $('estado-carteira').textContent = conectado ? 'Supabase conectado' : 'Aguardando login';
      $('estado-dados').textContent = conectado
        ? 'Seus lançamentos estão no projeto Supabase do Licin.'
        : 'Entre na sua conta para carregar a carteira do Supabase.';
      atualizarCotacoes();
    },
  });

  function atualizarGrafico() {
    ultimaLarguraGrafico = $('grafico').clientWidth;
    grafico($('grafico'), historicoMensal, periodo);
  }

  function preencherResultado(id, n) {
    $(id).textContent = valor(n, moedaSinal);
    $(id).className = classeSinal(n);
  }

  function apresentarAlocacao(posicoes, cdbs, custoTotal) {
    const grupos = new Map(posicoes.map(p => [p.ticker, p.custo]));
    for (const { operacao, calculo } of cdbs) {
      const chave = 'CDB · ' + operacao.emissor;
      grupos.set(chave, (grupos.get(chave) || 0) + calculo.principal);
    }
    $('alocacao').textContent = '';
    if (!custoTotal) {
      $('alocacao').textContent = 'Nenhum ativo em carteira.';
      return;
    }
    const cores = ['#d4af37', '#a8576a', '#8f6275', '#d39595'];
    const barra = document.createElement('div');
    barra.className = 'alocacao-barra';
    barra.setAttribute('aria-hidden', 'true');
    const legenda = document.createElement('div');
    legenda.className = 'alocacao-legenda';
    [...grupos].sort((a, b) => b[1] - a[1]).forEach(([nome, custo], i) => {
      const cor = cores[i % cores.length];
      const fracao = custo / custoTotal;
      const parte = document.createElement('span');
      parte.style.flexGrow = fracao;
      parte.style.background = cor;
      barra.append(parte);
      const item = document.createElement('span');
      const marcador = document.createElement('i');
      marcador.style.background = cor;
      marcador.setAttribute('aria-hidden', 'true');
      item.append(marcador, nome + ' · ' + percentual.format(fracao));
      legenda.append(item);
    });
    $('alocacao').append(barra, legenda);
  }

  function mostrarCarteira(carteira) {
    const posicoes = carteira.posicoes.filter(p => p.quantidade > 0).sort((a, b) => b.custo - a.custo);
    const cdbs = dados.rendaFixa.map(operacao => ({ operacao, calculo: LicinRendaFixa.calcular(operacao) }));
    const custoTotal = carteira.custo + cdbs.reduce((total, p) => total + p.calculo.principal, 0);
    const saldoCdb = cdbs.reduce((total, p) => total + p.calculo.bruto, 0);
    const rendimentoCdb = cdbs.reduce((total, p) => total + p.calculo.rendimento, 0);
    const patrimonio = carteira.valor == null ? null : carteira.valor + saldoCdb;
    $('pat-valor').textContent = valor(patrimonio);
    $('pat-ativos').textContent = patrimonio == null ? 'Aguardando cotações para apurar o total.' :
      `${posicoes.length} ${posicoes.length === 1 ? 'ação' : 'ações diferentes'} · ${cdbs.length} ${cdbs.length === 1 ? 'aplicação' : 'aplicações'}`;
    $('res-custo').textContent = valor(custoTotal);
    preencherResultado('res-aberto', carteira.naoRealizado == null ? null : carteira.naoRealizado + rendimentoCdb);
    preencherResultado('res-vendas', carteira.realizado);
    LicinTaca.render($('taca-marca'), patrimonio ?? 0);
    apresentarAlocacao(posicoes, cdbs, custoTotal);

    const abertas = posicoes.map(p => `<tr>
      <td><strong>${escapeHTML(p.ticker)}</strong></td>
      <td>${inteiro.format(p.quantidade)}</td>
      <td>${valor(p.precoMedio)}</td><td>${valor(cotacoes[p.ticker])}</td>
      <td>${valor(p.valor)}</td>
      <td class="${classeSinal(p.naoRealizado)}">${valor(p.naoRealizado, moedaSinal)}${p.naoRealizado != null && p.custo > 0 ? ` <small>${percentual.format(p.naoRealizado / p.custo)}</small>` : ''}</td>
      <td class="${classeSinal(p.realizado)}">${valor(p.realizado, moedaSinal)}</td>
    </tr>`);
    const encerradas = carteira.posicoes.filter(p => p.quantidade === 0).map(p => `<tr>
      <td><strong>${escapeHTML(p.ticker)}</strong><small>Posição encerrada</small></td>
      <td>0</td><td>—</td><td>—</td><td>—</td><td>—</td>
      <td class="${classeSinal(p.realizado)}">${valor(p.realizado, moedaSinal)}</td>
    </tr>`);
    $('posicoes').innerHTML = abertas.concat(encerradas).join('') || '<tr><td colspan="7">Nenhuma ação registrada.</td></tr>';
    $('renda-fixa').innerHTML = cdbs.map(({ operacao, calculo }) => `<tr>
      <td><strong>CDB</strong><small>${escapeHTML(operacao.emissor)}</small></td>
      <td>${dataBR(operacao.vencimento)}</td><td>${valor(calculo.principal)}</td>
      <td>${valor(calculo.bruto)}<small>Em ${dataBR(operacao.dataValor)}</small></td>
      <td>${valor(calculo.iof)}</td><td>${valor(calculo.ir)}</td><td>${valor(calculo.liquido)}</td>
    </tr>`).join('') || '<tr><td colspan="7">Nenhuma aplicação registrada.</td></tr>';

    const historico = [
      ...dados.acoes.map(op => ({ ...op, nome: op.ticker, preco: valor(op.preco), tipo: op.tipo === 'compra' ? 'Compra' : 'Venda' })),
      ...dados.rendaFixa.map(op => ({ data: op.data, nome: 'CDB · ' + op.emissor, tipo: 'Aplicação', preco: valor(op.principal) })),
      ...dados.proventos.filter(op => diaValido.test(op.dataCom) && ['Dividendo', 'JCP'].includes(op.tipo))
        .map(op => ({ data: op.dataCom, nome: op.ticker, tipo: 'Aviso · ' + op.tipo, preco: valor(op.valorPorAcao, moedaUnitario) })),
    ].reverse().sort((a, b) => b.data.localeCompare(a.data));
    $('historico').innerHTML = historico.map(op => `<tr>
      <td><time datetime="${escapeHTML(op.data)}">${escapeHTML(dataBR(op.data))}</time></td>
      <td><strong>${escapeHTML(op.nome)}</strong></td><td>${escapeHTML(op.tipo)}</td>
      <td>${op.quantidade ? inteiro.format(op.quantidade) : '—'}</td><td>${op.preco}</td><td>${valor(op.taxas)}</td>
    </tr>`).join('') || '<tr><td colspan="6">Nenhum lançamento registrado.</td></tr>';
  }

  const moedaUnitario = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 8 });

  function sincronizarTela() {
    historicoMensal = serie(dados.acoes, dados.rendaFixa, hoje);
    mostrarCarteira(carteiraAtual());
    atualizarGrafico();
    avisos.atualizar();
  }

  async function atualizarCotacoes() {
    const pedido = ++pedidoPrecos;
    const ativos = carteiraAtual().posicoes.filter(p => p.quantidade > 0).map(p => p.ticker);
    const status = $('estado-cotacoes');
    if (!ativos.length) {
      cotacoes = {};
      status.textContent = 'As cotações aparecem depois de lançar uma compra.';
      return;
    }
    status.textContent = 'Consultando a brapi…';
    let precos;
    try {
      precos = await LicinMercado.consultar(ativos, nuvem.credenciaisMercado());
    } catch {
      try { precos = await LicinMercado.consultar(ativos); }
      catch { precos = {}; }
    }
    if (pedido !== pedidoPrecos) return;
    cotacoes = Object.fromEntries(Object.entries(precos).map(([ticker, item]) => [ticker, Math.round(item.preco * 100) / 100]));
    const datas = Object.values(precos).map(item => diaLocal.format(new Date(item.data))).sort();
    const ausentes = ativos.filter(ticker => !Object.hasOwn(cotacoes, ticker));
    const de = datas.length ? 'Fonte brapi. Pregão mais antigo na posição em ' + dataBR(datas[0]) + '.' : '';
    status.textContent = ausentes.length ? `${de} Sem cotação para ${ausentes.join(', ')}.`.trim() : de;
    mostrarCarteira(carteiraAtual());
  }

  function navegar(focar) {
    const paginas = [...document.querySelectorAll('[data-pagina]')];
    const destino = paginas.find(p => '#' + p.id === location.hash) || paginas[0];
    for (const pagina of paginas) pagina.hidden = pagina !== destino;
    for (const link of document.querySelectorAll('.lateral nav a')) {
      if (link.hash === '#' + destino.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (focar) {
      destino.querySelector('h1').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    if (destino.id === 'resumo') atualizarGrafico();
  }

  window.addEventListener('hashchange', () => navegar(true));
  const controlesPeriodo = document.querySelectorAll('[data-periodo]');
  for (const botao of controlesPeriodo) {
    botao.addEventListener('click', () => {
      periodo = Number(botao.dataset.periodo);
      for (const controle of controlesPeriodo) controle.setAttribute('aria-pressed', String(controle === botao));
      atualizarGrafico();
    });
  }
  new ResizeObserver(() => {
    const largura = $('grafico').clientWidth;
    if (largura > 0 && largura !== ultimaLarguraGrafico) atualizarGrafico();
  }).observe($('grafico'));

  $('tema').addEventListener('click', () => {
    const raiz = document.documentElement;
    raiz.dataset.tema = raiz.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    const titulo = raiz.dataset.tema === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro';
    $('tema').title = titulo;
    $('tema').setAttribute('aria-label', titulo);
  });
  $('sino').addEventListener('click', () => {
    $(nuvem.conectado ? 'notificacoes' : 'conta-dialog').showModal();
  });
  $('conta').addEventListener('click', () => $('conta-dialog').showModal());
  let pedidoInstalacao;
  const botaoInstalar = $('instalar');
  botaoInstalar.hidden = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  window.addEventListener('beforeinstallprompt', evento => {
    evento.preventDefault();
    pedidoInstalacao = evento;
  });
  botaoInstalar.addEventListener('click', async () => {
    const pedido = pedidoInstalacao;
    pedidoInstalacao = undefined;
    if (pedido) {
      try { await pedido.prompt(); return; }
      catch { /* Alguns navegadores cancelam a solicitação quando a aba perde o foco. */ }
    }
    $('instalacao').showModal();
  });
  window.addEventListener('appinstalled', () => {
    pedidoInstalacao = undefined;
    botaoInstalar.hidden = true;
    $('instalacao').close();
  });
  for (const botao of document.querySelectorAll('[data-fechar]')) {
    botao.addEventListener('click', () => {
      if (!botao.closest('form')?.querySelector('button[type="submit"]').disabled) botao.closest('dialog').close();
    });
  }

  const formulario = $('form-operacao');
  const campos = formulario.elements;
  const registrar = formulario.querySelector('button[type="submit"]');
  const previa = 'Informe o saldo bruto do extrato. Estimativa de resgate integral para pessoa física, em 2026.';
  function criarCdb(dadosForm) {
    return {
      classe: 'renda_fixa', produto: 'CDB', emissor: String(dadosForm.get('emissor')).trim(),
      data: dadosForm.get('aplicacaoData'), principal: Number(dadosForm.get('principal')),
      valorBruto: Number(dadosForm.get('valorBruto')), dataValor: dadosForm.get('dataValor'), vencimento: dadosForm.get('vencimento'),
    };
  }
  function previaCdb() {
    if (campos.classe.value !== 'renda_fixa') return;
    const dadosForm = new FormData(formulario);
    const obrigatorios = ['emissor', 'aplicacaoData', 'principal', 'valorBruto', 'dataValor', 'vencimento'];
    $('previa-cdb').textContent = previa;
    if (!obrigatorios.every(campo => dadosForm.get(campo))) return;
    try {
      const r = LicinRendaFixa.calcular(criarCdb(dadosForm));
      $('previa-cdb').textContent = `Após ${r.dias} dias · IOF ${valor(r.iof)} · IR ${valor(r.ir)} · Líquido estimado ${valor(r.liquido)}.`;
    } catch (erro) {
      $('previa-cdb').textContent = erro.message;
    }
  }
  function selecionarClasse() {
    for (const campo of formulario.querySelectorAll('[data-classe]')) {
      campo.hidden = campo.dataset.classe !== campos.classe.value;
      campo.disabled = campo.hidden;
    }
    $('erro-operacao').hidden = true;
    previaCdb();
  }
  campos.classe.addEventListener('change', selecionarClasse);
  formulario.addEventListener('input', previaCdb);
  document.querySelector('[data-novo]').addEventListener('click', () => {
    if (!nuvem.conectado) {
      $('conta-dialog').showModal();
      return;
    }
    formulario.reset();
    for (const nome of ['data', 'aplicacaoData', 'dataValor']) {
      campos[nome].value = hoje;
      campos[nome].max = hoje;
    }
    selecionarClasse();
    $('operacao').showModal();
    campos.classe.focus();
  });
  $('operacao').addEventListener('cancel', evento => {
    if (registrar.disabled) evento.preventDefault();
  });

  function criarOperacao(dadosForm) {
    const classe = dadosForm.get('classe');
    if (classe === 'renda_fixa') {
      const cdb = criarCdb(dadosForm);
      LicinRendaFixa.calcular(cdb);
      return cdb;
    }
    if (classe === 'provento') {
      const pagamento = dadosForm.get('pagamento');
      const dataCom = dadosForm.get('dataCom');
      if (pagamento < dataCom) throw new Error('O pagamento deve ocorrer a partir da data-com.');
      return { classe, ticker: String(dadosForm.get('tickerProvento')).toUpperCase(),
        tipo: dadosForm.get('tipoProvento'), dataCom, pagamento, valorPorAcao: Number(dadosForm.get('valorPorAcao')) };
    }
    const acao = {
      classe, ticker: String(dadosForm.get('ticker')).toUpperCase(), tipo: dadosForm.get('tipo'), data: dadosForm.get('data'),
      quantidade: Number(dadosForm.get('quantidade')), preco: Number(dadosForm.get('preco')), taxas: Number(dadosForm.get('taxas')),
    };
    calcular([...dados.acoes, acao], {}, { permitirSemCotacao: true });
    return acao;
  }

  formulario.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (registrar.disabled) return;
    registrar.disabled = true;
    try {
      const op = criarOperacao(new FormData(formulario));
      const conteudo = JSON.stringify(op);
      if (pendente?.conteudo !== conteudo) pendente = { conteudo, id: crypto.randomUUID() };
      await nuvem.inserir(op, pendente.id);
      pendente = undefined;
      $('operacao').close();
      $('confirmacao').hidden = false;
      $('confirmacao').textContent = 'Lançamento salvo no Supabase.';
      clearTimeout(tempoMensagem);
      tempoMensagem = setTimeout(() => { $('confirmacao').hidden = true; }, 4500);
      atualizarCotacoes();
    } catch (erro) {
      $('erro-operacao').textContent = erro.message;
      $('erro-operacao').hidden = false;
    } finally {
      registrar.disabled = false;
    }
  });

  sincronizarTela();
  navegar(false);
})();
