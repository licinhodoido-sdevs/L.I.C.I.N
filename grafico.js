(() => {
  const nomeMes = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });

  function serie(acoes, rendaFixa, hoje) {
    const mesesOrigem = [...acoes, ...rendaFixa].map(op => op.data)
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= hoje).sort();
    if (!mesesOrigem.length) return [];
    const [primeiroAno, primeiroMes] = mesesOrigem[0].split('-').map(Number);
    const [ano, mes] = hoje.split('-').map(Number);
    const total = (ano - primeiroAno) * 12 + mes - primeiroMes + 1;
    return Array.from({ length: total }, (_, i) => {
      const ultimoDia = new Date(Date.UTC(primeiroAno, primeiroMes + i, 0));
      const data = i === total - 1 ? hoje : ultimoDia.toISOString().slice(0, 10);
      const acoesNaData = acoes.filter(op => op.data <= data);
      const { custo } = LicinCarteira.calcular(acoesNaData, {}, { permitirSemCotacao: true });
      const principal = rendaFixa.filter(op => op.data <= data).reduce((soma, op) => soma + (op.historicoCdb ? LicinRendaFixa.principalCdbNaData(op,data) : op.principal), 0);
      return { data, mes: nomeMes.format(ultimoDia).replace('.', ''), valor: custo + principal };
    });
  }

  function selecionarPeriodo(serie, periodo) {
    if (periodo==='tudo') return serie;
    if (typeof periodo==='string' && /^\d{4}$/.test(periodo)) return serie.filter(p=>p.data.startsWith(periodo+'-'));
    return serie.slice(-(Number.isInteger(periodo)&&periodo>0 ? periodo : 12));
  }

  function variacaoCusto(a, b) {
    const [inicio, fim] = a.data <= b.data ? [a, b] : [b, a];
    const diferenca = fim.valor - inicio.valor;
    return { diferenca, percentual: inicio.valor > 0 ? diferenca / inicio.valor * 100 : null };
  }

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const moedaComSinal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', signDisplay: 'exceptZero' });
  const percentualComSinal = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const dataBR = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  function grafico(elemento, historicoMensal, periodo) {
    const janela = selecionarPeriodo(historicoMensal, periodo);
    if (!janela.length) {
      elemento.innerHTML = '<p class="subtexto">Registre um lançamento para acompanhar o custo da carteira.</p>';
      return;
    }
    const largura = elemento.clientWidth || 600;
    const altura = 249;
    const margem = 49;
    const base = 217;
    const maior = Math.max(...janela.map(ponto => ponto.valor), 1000);
    const ordem = 10 ** Math.floor(Math.log10(maior / 4));
    const intervalo = Math.ceil(maior / (ordem * 4)) * ordem;
    const teto = intervalo * 4;
    const pontos = janela.map((ponto, indice) => ({
      ...ponto,
      x: margem + (largura - margem - 14) * (janela.length===1 ? .5 : indice / (janela.length - 1)),
      y: base - (base - 13) * ponto.valor / teto,
    }));
    const grade = Array.from({ length: 5 }, (_, indice) => {
      const y = base - (base - 13) * indice / 4;
      const valorMil = decimal.format(intervalo * indice / 1000);
      return `<path d="M${margem - 4} ${y}H${largura - 14}" stroke="var(--line)"/>
        <text x="0" y="${y + 3}" fill="var(--muted)" font-size="10">R$ ${indice ? valorMil + ' mil' : '0'}</text>`;
    });
    const linha = pontos.map(p => `${p.x},${p.y}`).join(' ');
    const area = `${pontos[0].x},${base} ${linha} ${pontos.at(-1).x},${base}`;
    const passo = Math.max(1, Math.ceil(janela.length / Math.max(3, Math.floor((largura-60)/64))));
    const instrucao = 'Selecione dois pontos para comparar o custo.';
    elemento.innerHTML = `
      ${pontos.length > 1 ? `<div class="grafico-custo-leitura" data-variacao-custo role="status">${instrucao}</div>` : ''}
      <svg class="grafico-custo-svg" viewBox="0 0 ${largura} ${altura}" style="height:${altura}px" role="group" aria-label="Custo em carteira por mês">
        <defs><linearGradient id="sombra-grafico" x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop offset="0%" stop-color="var(--destaque-vinho)" stop-opacity=".26"/>
          <stop offset="100%" stop-color="var(--destaque-vinho)" stop-opacity="0"/>
        </linearGradient></defs>
        ${grade.join('')}
        <polygon points="${area}" fill="url(#sombra-grafico)"/>
        <polyline points="${linha}" fill="none" stroke="var(--destaque-vinho)" stroke-width="2.25" stroke-linejoin="round"/>
        ${pontos.map(({ x, y, data, mes, valor }, indice) => {
          const descricao = `${dataBR.format(new Date(data))} · ${moeda.format(valor)}`;
          const rotulo = indice % passo === (janela.length - 1) % passo;
          return `<g tabindex="0" role="button" aria-pressed="false" aria-label="${descricao}" data-ponto="${descricao}">
            <line x1="${x}" x2="${x}" y1="10" y2="${base}" stroke="transparent" stroke-width="18"/>
            <circle cx="${x}" cy="${y}" r="2.7" fill="var(--destaque-vinho)"/>
            <circle cx="${x}" cy="${y}" r="6" fill="var(--panel)" stroke="var(--destaque-vinho)" opacity="0" pointer-events="none"/>
            ${rotulo ? `<text x="${x}" y="238" text-anchor="middle" fill="var(--muted)" font-size="10">${periodo === "tudo" ? mes + "/" + data.slice(2,4) : mes}</text>` : ''}
          </g>`;
        }).join('')}
      </svg>
      <span class="grafico-ponto-balao" data-grafico-balao aria-hidden="true" hidden></span>`;
    const balao = elemento.querySelector('[data-grafico-balao]');
    const resumo = elemento.querySelector('[data-variacao-custo]');
    const botoes = [...elemento.querySelectorAll('[data-ponto]')];
    const svg = elemento.querySelector('svg');
    let fixado = null, ativo = null, selecao = [], gesto = null, bloquearClique = false;
    let legenda = '', sentido = '';
    function anunciar() { if (resumo) resumo.textContent = legenda || instrucao; }
    function aplicarSelecao(indices, narrar = true) {
      for (const i of selecao) botoes[i].setAttribute('aria-pressed', 'false');
      selecao = indices;
      for (const i of selecao) botoes[i].setAttribute('aria-pressed', 'true');
      if (!resumo) return;
      legenda = selecao.length ? 'Selecione outro ponto.' : '';
      sentido = '';
      if (selecao.length === 2) {
        const { diferenca, percentual } = variacaoCusto(pontos[selecao[0]], pontos[selecao[1]]);
        const taxa = percentual === null ? '' : ' · ' + percentualComSinal.format(percentual / 100);
        legenda = 'Variação do custo: ' + moedaComSinal.format(diferenca) + taxa;
        sentido = diferenca > 0 ? 'alta' : diferenca < 0 ? 'queda' : 'estavel';
      }
      if (narrar) anunciar();
    }
    function selecionar(ponto, indice) {
      fixado = ponto;
      if (resumo) {
        if (selecao.length !== 1) aplicarSelecao([indice]);
        else if (selecao[0] !== indice) aplicarSelecao([selecao[0], indice]);
      }
      mostrar(ponto);
    }
    function mostrar(ponto) {
      if (ativo) ativo.removeAttribute('data-ponto-ativo');
      ativo = ponto;
      if (!ponto) { balao.hidden = true; return; }
      const ancora = ponto.querySelector('circle').getBoundingClientRect();
      const caixa = elemento.getBoundingClientRect();
      if (!caixa.width || !ancora.width) { balao.hidden = true; return; }
      balao.textContent = ponto.dataset.ponto;
      if (ponto === fixado && legenda) {
        const detalhe = document.createElement('span');
        detalhe.className = 'grafico-custo-delta';
        detalhe.textContent = legenda;
        if (sentido) detalhe.dataset.sentido = sentido;
        balao.append(detalhe);
      }
      balao.hidden = false;
      const x = (ancora.x + ancora.width / 2) - caixa.x;
      const y = (ancora.y + ancora.height / 2) - caixa.y;
      const bw = balao.offsetWidth, bh = balao.offsetHeight;
      const cima = y - bh - 10;
      balao.style.left = Math.max(2, Math.min(x - bw / 2, caixa.width - bw - 2)) + 'px';
      balao.style.top = Math.max(2, cima >= 2 ? cima : Math.min(y + 10, caixa.height - bh - 2)) + 'px';
      ponto.setAttribute('data-ponto-ativo', '');
    }
    function pontoEmX(clienteX) {
      const caixa = svg.getBoundingClientRect();
      const x = (clienteX - caixa.left) * largura / caixa.width;
      return Math.max(0, Math.min(pontos.length - 1,
        Math.round((x - margem) * (pontos.length - 1) / (largura - margem - 14))));
    }
    if (resumo) {
      svg.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        bloquearClique = false;
        const caixa = svg.getBoundingClientRect();
        const y = (e.clientY - caixa.top) * altura / caixa.height;
        if (y < 0 || y > base + 7) return;
        gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, inicio: pontoEmX(e.clientX),
          anterior: selecao, fixadoAnterior: fixado, arrastando: false };
      });
      svg.addEventListener('pointermove', e => {
        if (!gesto || gesto.id !== e.pointerId) return;
        if (!gesto.arrastando) {
          const dx = Math.abs(e.clientX - gesto.x), dy = Math.abs(e.clientY - gesto.y);
          if (dy > 8 && dy > dx) { gesto = null; return; }
          if (dx < 8) return;
          gesto.arrastando = true;
          bloquearClique = true;
          svg.setPointerCapture(e.pointerId);
        }
        const fim = pontoEmX(e.clientX);
        const indices = fim === gesto.inicio ? [fim] : [gesto.inicio, fim];
        if (fixado === botoes[fim] && selecao.length === indices.length && indices.every((i, j) => selecao[j] === i)) return;
        fixado = botoes[fim];
        aplicarSelecao(indices, false);
        mostrar(fixado);
      });
      svg.addEventListener('pointerup', e => {
        if (!gesto || gesto.id !== e.pointerId) return;
        if (gesto.arrastando) {
          fixado?.focus({ preventScroll: true });
          anunciar();
        }
        gesto = null;
      });
      svg.addEventListener('pointercancel', e => {
        if (!gesto || gesto.id !== e.pointerId) return;
        if (gesto.arrastando) {
          fixado = gesto.fixadoAnterior;
          aplicarSelecao(gesto.anterior);
          mostrar(fixado);
        }
        gesto = null;
      });
      svg.addEventListener('pointerleave', () => { if (gesto && !gesto.arrastando) gesto = null; });
    }
    for (const [indice, ponto] of botoes.entries()) {
      ponto.addEventListener('pointerenter', e => { if (!gesto?.arrastando && e.pointerType !== 'touch') mostrar(ponto); });
      ponto.addEventListener('focus', () => mostrar(ponto));
      ponto.addEventListener('pointerleave', () => mostrar(document.activeElement === ponto ? ponto : fixado));
      ponto.addEventListener('blur', () => mostrar(fixado));
      ponto.addEventListener('click', e => { if (!bloquearClique || e.detail === 0) selecionar(ponto, indice); });
      ponto.addEventListener('keydown', e => {
        if (e.key === 'Escape') { fixado = null; aplicarSelecao([]); mostrar(null); }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selecionar(ponto, indice); }
      });
    }
  }

  globalThis.LicinGrafico = { serie, grafico, selecionarPeriodo, variacaoCusto };
})();
