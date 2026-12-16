(() => {
  'use strict';

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const inteiro = new Intl.NumberFormat('pt-BR');
  const formatarMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });
  const nomesDosMeses = Array.from({ length: 12 }, (_, i) => formatarMes.format(new Date(Date.UTC(2024, i, 1))));
  const instancias = new WeakMap();
  const iniciarTotais = () => ({ compra: 0n, venda: 0n });

  function formatarValor(centavos) {
    const fracao = String(centavos % 100n).padStart(2, '0');
    return moeda.formatToParts(centavos / 100n).map(p => p.type === 'fraction' ? fracao : p.value).join('');
  }

  function anoVazio() {
    return { meses: Array.from({ length: 12 }, iniciarTotais), total: iniciarTotais(), vendas: [] };
  }

  function resumir(operacoes, hoje) {
    const anos = new Map([[hoje.slice(0, 4), anoVazio()]]);
    operacoes.forEach((op, ordem) => {
      const { data, tipo, ticker, quantidade, preco } = op;
      if (tipo !== 'compra' && tipo !== 'venda') return;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hoje) return;
      const instante = new Date(data + 'T00:00:00Z');
      if (!Number.isFinite(instante.getTime()) || instante.toISOString().slice(0, 10) !== data) return;
      const centavos = Math.round(preco * 100);
      if (!Number.isSafeInteger(quantidade) || quantidade <= 0 || !Number.isSafeInteger(centavos) ||
          centavos <= 0 || centavos / 100 !== preco) return;
      const [ano, mes] = data.split('-');
      if (!anos.has(ano)) anos.set(ano, anoVazio());
      const faixa = anos.get(ano);
      const bruto = BigInt(quantidade) * BigInt(centavos);
      faixa.meses[Number(mes) - 1][tipo] += bruto;
      faixa.total[tipo] += bruto;
      if (tipo === 'venda') faixa.vendas.push({ data, ticker, quantidade, bruto, ordem });
    });
    for (const faixa of anos.values()) {
      faixa.vendas.sort((a, b) => b.data.localeCompare(a.data) || b.ordem - a.ordem);
    }
    return anos;
  }

  function criar(tag, texto, classe) {
    const elemento = document.createElement(tag);
    if (texto) elemento.textContent = texto;
    if (classe) elemento.className = classe;
    return elemento;
  }

  function rotuloMes(indice, valores) {
    return nomesDosMeses[indice] + ' · Compras ' + formatarValor(valores.compra) + ' · Vendas ' + formatarValor(valores.venda);
  }

  function posicionarLeitura(grafico, leitura, botao, barras) {
    if (!botao || leitura.hidden || !grafico.clientWidth) return;
    const area = grafico.getBoundingClientRect();
    const selecionado = botao.getBoundingClientRect();
    const topo = Math.min(...[...barras].map(barra=>barra.getBoundingClientRect().top)) - area.top;
    const margem = 3;
    const largura = leitura.offsetWidth;
    const altura = leitura.offsetHeight;
    const centro = selecionado.left - area.left + selecionado.width / 2;
    const limiteX = Math.max(margem, area.width - largura - margem);
    const limiteY = Math.max(margem, area.height - altura - margem);
    const acima = topo - altura - 4;
    leitura.style.left = Math.max(margem, Math.min(limiteX, centro - largura / 2)) + 'px';
    leitura.style.top = Math.max(margem, Math.min(limiteY, acima >= margem ? acima : topo + 4)) + 'px';
  }

  function montar(container) {
    const painel = criar('section', '', 'cartao fluxo-mensal');
    painel.innerHTML = '<header class="fluxo-topo"><div><h2>Compras e vendas por mês</h2>' +
      '<p class="subtexto">Volume bruto negociado, antes das taxas.</p></div>' +
      '<label>Ano <select data-fluxo-ano></select></label></header>' +
      '<div class="fluxo-total" aria-label="Totais do ano"><span class="fluxo-compra">Compras <strong data-fluxo-compra></strong></span>' +
      '<span class="fluxo-venda">Vendas <strong data-fluxo-venda></strong></span></div>' +
      '<div class="fluxo-grafico"><div class="fluxo-barras" role="group" aria-label="Volumes mensais" data-fluxo-barras></div>' +
      '<div class="fluxo-leitura" role="status" data-fluxo-mes-atual hidden></div></div>' +
      '<header class="fluxo-topo fluxo-topo-vendas"><h3>Histórico de vendas</h3>' +
      '<label>Mês <select data-fluxo-filtro></select></label></header>' +
      '<p class="subtexto" data-fluxo-lista-vazia hidden></p>' +
      '<div class="tabela-area" role="region" aria-label="Histórico de vendas" tabindex="0" data-fluxo-tabela>' +
      '<table><thead><tr><th scope="col">Data</th><th scope="col">Ativo</th><th scope="col">Quantidade</th><th scope="col">Valor bruto</th>' +
      '</tr></thead><tbody></tbody></table></div>';
    container.replaceChildren(painel);

    const pegar = seletor => painel.querySelector(seletor);
    const controleAno = pegar('[data-fluxo-ano]');
    const controleMes = pegar('[data-fluxo-filtro]');
    const quadro = pegar('[data-fluxo-barras]');
    const moldura = quadro.parentElement;
    const leitura = pegar('[data-fluxo-mes-atual]');
    function reposicionarLeitura() {
      const botao = quadro.querySelector('[aria-pressed="true"]');
      posicionarLeitura(moldura,leitura,botao,botao?.querySelectorAll('.fluxo-barra'));
    }
    if(typeof ResizeObserver==='function') new ResizeObserver(reposicionarLeitura).observe(moldura);

    controleMes.replaceChildren(new Option('Todos', ''), ...nomesDosMeses.map((nome, i) => new Option(nome, String(i))));
    let ano = '';
    let mes = '';
    let anos;
    let operacoesAnteriores;
    let diaAnterior;

    function vendas() {
      const faixa = anos.get(ano);
      const filtradas = mes === '' ? faixa.vendas : faixa.vendas.filter(linha => Number(linha.data.slice(5, 7)) === Number(mes) + 1);
      const linhas = filtradas.map(({ data, ticker, quantidade, bruto }) => {
        const tr = criar('tr');
        const dia = criar('time', data.split('-').reverse().join('/'));
        dia.dateTime = data;
        const primeira = criar('td');
        primeira.append(dia);
        tr.append(primeira, criar('td', ticker), criar('td', inteiro.format(quantidade)), criar('td', formatarValor(bruto)));
        return tr;
      });
      pegar('tbody').replaceChildren(...linhas);
      const aviso = pegar('[data-fluxo-lista-vazia]');
      pegar('[data-fluxo-tabela]').hidden = !linhas.length;
      aviso.hidden = !!linhas.length;
      aviso.textContent = mes === '' ? 'Nenhuma venda neste ano.' : 'Nenhuma venda em ' + nomesDosMeses[Number(mes)] + '.';
    }

    function selecionarMes(novoMes) {
      mes = novoMes;
      controleMes.value = mes;
      for (const botao of quadro.children) botao.setAttribute('aria-pressed', String(botao.dataset.mes === mes));
      leitura.hidden = mes === '';
      leitura.textContent = mes === '' ? '' :
        rotuloMes(Number(mes), anos.get(ano).meses[Number(mes)]).split(' · ').join('\n').replace('\n','/'+ano+'\n');
      reposicionarLeitura();
      vendas();
    }

    function renderizarAno() {
      const faixa = anos.get(ano);
      pegar('[data-fluxo-compra]').textContent = formatarValor(faixa.total.compra);
      pegar('[data-fluxo-venda]').textContent = formatarValor(faixa.total.venda);
      let maximo = 1n;
      for (const valores of faixa.meses) {
        for (const tipo of ['compra', 'venda']) if (valores[tipo] > maximo) maximo = valores[tipo];
      }
      const meses = faixa.meses.map((valores, i) => {
        const botao = criar('button', '', 'fluxo-coluna');
        botao.type = 'button';
        botao.dataset.mes = String(i);
        botao.setAttribute('aria-label', rotuloMes(i, valores));
        const par = criar('span', '', 'fluxo-par');
        par.setAttribute('aria-hidden', 'true');
        for (const tipo of ['compra', 'venda']) {
          const barra = criar('span', '', 'fluxo-barra fluxo-' + tipo);
          if (valores[tipo] === 0n) barra.classList.add('fluxo-barra-zero');
          barra.style.height = Number(valores[tipo] * 1000n / maximo) / 10 + '%';
          par.append(barra);
        }
        const rotulo = criar('span', nomesDosMeses[i].slice(0, 3), 'fluxo-legenda-mes');
        rotulo.setAttribute('aria-hidden', 'true');
        botao.append(par, rotulo);
        botao.addEventListener('click', () => selecionarMes(mes === String(i) ? '' : String(i)));
        return botao;
      });
      quadro.replaceChildren(...meses);
      selecionarMes(mes);
    }

    controleAno.addEventListener('change', () => { ano = controleAno.value; renderizarAno(); });
    controleMes.addEventListener('change', () => selecionarMes(controleMes.value));
    return (operacoes, hoje) => {
      if (operacoes === operacoesAnteriores && hoje === diaAnterior) return;
      operacoesAnteriores = operacoes;
      diaAnterior = hoje;
      anos = resumir(operacoes, hoje);
      const lista = [...anos.keys()].sort().reverse();
      if (!anos.has(ano)) {
        ano = lista[0];
        mes = '';
      }
      controleAno.replaceChildren(...lista.map(item => new Option(item, item)));
      controleAno.value = ano;
      renderizarAno();
    };
  }

  function mostrar(container, operacoes, hoje) {
    if (!container) return;
    if (!instancias.has(container)) instancias.set(container, montar(container));
    instancias.get(container)(operacoes, hoje);
  }

  const api = Object.freeze({ mostrar, resumir });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.LicinFluxoMensal = api;
})();
