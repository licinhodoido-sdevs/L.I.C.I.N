(() => {
  const nomeMes = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });

  function serie(acoes, rendaFixa, hoje) {
    if (acoes.length === 0 && rendaFixa.length === 0) return [];
    const [ano, mes] = hoje.split('-').map(Number);
    return Array.from({ length: 12 }, (_, i) => {
      const ultimoDia = new Date(Date.UTC(ano, mes - 11 + i, 0));
      const data = i === 11 ? hoje : ultimoDia.toISOString().slice(0, 10);
      const acoesNaData = acoes.filter(op => op.data <= data);
      const { custo } = LicinCarteira.calcular(acoesNaData, {}, { permitirSemCotacao: true });
      const principal = rendaFixa.filter(op => op.data <= data).reduce((total, op) => total + op.principal, 0);
      return { data, mes: nomeMes.format(ultimoDia).replace('.', ''), valor: custo + principal };
    });
  }

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const dataBR = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  function grafico(elemento, historicoMensal, periodo) {
    if (!historicoMensal.length) {
      elemento.innerHTML = '<p class="subtexto">Registre um lançamento para acompanhar o custo da carteira.</p>';
      return;
    }
    const janela = historicoMensal.slice(-periodo);
    const largura = elemento.clientWidth || 600;
    const altura = 174;
    const margem = 49;
    const base = 148;
    const maior = Math.max(...janela.map(ponto => ponto.valor), 1000);
    const ordem = 10 ** Math.floor(Math.log10(maior / 4));
    const intervalo = Math.ceil(maior / (ordem * 4)) * ordem;
    const teto = intervalo * 4;
    const pontos = janela.map((ponto, indice) => ({
      ...ponto,
      x: margem + (largura - margem - 14) * indice / (janela.length - 1),
      y: base - (base - 13) * ponto.valor / teto,
    }));
    const grade = Array.from({ length: 5 }, (_, indice) => {
      const y = base - (base - 13) * indice / 4;
      const valorMil = decimal.format(intervalo * indice / 1000);
      return `<path d="M${margem - 4} ${y}H${largura - 14}" stroke="var(--line)"/>
        <text x="0" y="${y + 3}" fill="var(--muted)" font-size="10">R$ ${indice ? valorMil + ' mil' : '0'}</text>`;
    });
    const linha = pontos.map(p => `${p.x},${p.y}`).join(' ');
    const area = `${margem},${base} ${linha} ${largura - 14},${base}`;
    const passo = largura < 410 && periodo === 12 ? 2 : 1;
    elemento.innerHTML = `
      <svg viewBox="0 0 ${largura} ${altura}" style="height:${altura}px" role="group" aria-label="Custo em carteira por mês">
        <defs><linearGradient id="sombra-grafico" x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop offset="0%" stop-color="var(--gold)" stop-opacity=".26"/>
          <stop offset="100%" stop-color="var(--gold)" stop-opacity="0"/>
        </linearGradient></defs>
        ${grade.join('')}
        <polygon points="${area}" fill="url(#sombra-grafico)"/>
        <polyline points="${linha}" fill="none" stroke="var(--gold)" stroke-width="2.25" stroke-linejoin="round"/>
        ${pontos.map(({ x, y, data, mes, valor }, indice) => {
          const descricao = `${dataBR.format(new Date(data))} · ${moeda.format(valor)}`;
          const rotulo = indice % passo === (periodo - 1) % passo;
          return `<g tabindex="0" role="img" aria-label="${descricao}" data-ponto="${descricao}">
            <title>${descricao}</title>
            <line x1="${x}" x2="${x}" y1="10" y2="${base}" stroke="transparent" stroke-width="18"/>
            <circle cx="${x}" cy="${y}" r="2.7" fill="var(--gold)"/>
            <circle cx="${x}" cy="${y}" r="6" fill="var(--panel)" stroke="var(--gold)" opacity="0" pointer-events="none"/>
            ${rotulo ? `<text x="${x}" y="166" text-anchor="middle" fill="var(--muted)" font-size="10">${mes}</text>` : ''}
          </g>`;
        }).join('')}
      </svg>
      <p id="valor-grafico"></p>`;
    const legenda = elemento.querySelector('#valor-grafico');
    const ultimo = pontos.at(-1);
    const padrao = `${dataBR.format(new Date(ultimo.data))} · ${moeda.format(ultimo.valor)}`;
    legenda.textContent = padrao;
    for (const ponto of elemento.querySelectorAll('[data-ponto]')) {
      for (const evento of ['pointerenter', 'focus']) {
        ponto.addEventListener(evento, () => { legenda.textContent = ponto.dataset.ponto; });
      }
      for (const evento of ['pointerleave', 'blur']) {
        ponto.addEventListener(evento, () => {
          legenda.textContent = elemento.contains(document.activeElement) && document.activeElement.dataset.ponto
            ? document.activeElement.dataset.ponto : padrao;
        });
      }
    }
  }

  globalThis.LicinGrafico = { serie, grafico };
})();
