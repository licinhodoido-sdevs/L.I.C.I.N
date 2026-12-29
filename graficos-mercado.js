(() => {
  'use strict';

  const periodos = [['hoje', 'Hoje'], ['7d', '7 dias'], ['30d', '30 dias'], ['1a', '1 ano']];
  const zona = 'America/Sao_Paulo';
  const rotuloDia = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: zona });
  const rotuloAno = new Intl.DateTimeFormat('pt-BR', { month: '2-digit', year: '2-digit', timeZone: zona });
  const dataLonga = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: zona });
  const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: zona });
  const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: zona });
  const linkIbov = 'https://br.tradingview.com/symbols/BMFBOVESPA-IBOV/';

  function desenhar(alvo, resultado, { nome, formato, degraus, graficoAmpliado }, periodo) {
    const amostras=resultado.pontos;
    const valido=p=>Number.isFinite(p?.tempo)&&Number.isFinite(p.preco);
    const pontos=amostras.filter(valido);
    if(!pontos.length){alvo.textContent='Sem dados publicados para esse período.';return;}
    const primeira = pontos[0].tempo;
    const ultima = pontos.at(-1).tempo;
    const min = Math.min(...pontos.map(p => p.preco));
    const max = Math.max(...pontos.map(p => p.preco));
    const folga = (max - min) * .15 || Math.max(max * .002, .02);
    const largura = 420;
    const esquerda = 92;
    const direita = largura - 23;
    const altura = graficoAmpliado ? 220 : 146;
    const topo = 14;
    const base = altura - 25;
    const intradiario = resultado.granularidade === 'intradiario';
    const rotulo = intradiario ? hora : periodo === '1a' ? rotuloAno : rotuloDia;
    const completo = intradiario ? dataHora : dataLonga;
    const x = tempo => primeira === ultima ? (esquerda + direita) / 2 :
      esquerda + (tempo - primeira) / (ultima - primeira) * (direita - esquerda);
    const y = preco => base - (preco - min + folga) / (max - min + 2 * folga) * (base - topo);
    const suave=globalThis.LicinGrafico?.curvaTemporal;
    // Mantém o eixo de tempo real. Em espaçamentos irregulares reduz as tangentes a zero.
    const linha = !degraus && suave ?
      suave(amostras.map(p=>valido(p)?p.preco:null),i=>x(amostras[i].tempo),y) :
      amostras.map((ponto, i) => {
      if(!valido(ponto))return '';
      if(i && !valido(amostras[i-1]))return 'M'+x(ponto.tempo)+' '+y(ponto.preco);
      if (i === 0) return 'M' + x(ponto.tempo) + ' ' + y(ponto.preco);
      return degraus ? 'H' + x(ponto.tempo) + 'V' + y(ponto.preco) : 'L' + x(ponto.tempo) + ' ' + y(ponto.preco);
    }).join('');
    const grade = [max, (max + min) / 2, min].filter((valor, i, valores) => valores.indexOf(valor) === i).map(valor => {
      return '<path class="lg-grade" d="M' + esquerda + ' ' + y(valor) + 'H' + direita + '"/>' +
        '<text x="' + (esquerda - 7) + '" y="' + (y(valor) + 4) + '" text-anchor="end">' + formato.format(valor) + '</text>';
    }).join('');
    const datas = primeira === ultima ? [primeira] : [primeira, ultima];
    alvo.innerHTML = '<div class="lg-plot"><svg viewBox="0 0 420 ' + altura + '" role="img" tabindex="0">' + grade +
      '<path class="lg-linha" d="' + linha + '"/>' +
      datas.map(tempo => '<text x="' + x(tempo) + '" y="' + (altura - 3) + '" text-anchor="middle">' + rotulo.format(tempo) + '</text>').join('') +
      '<circle r="4" class="lg-marcador"/></svg><div class="lg-tooltip" aria-hidden="true"></div></div>';

    const svg = alvo.querySelector('svg');
    const marcador = svg.querySelector('circle');
    const plot = alvo.querySelector('.lg-plot');
    const leitura = plot.querySelector('.lg-tooltip');

    function posicionar() {
      const limites = plot.getBoundingClientRect();
      const marca = marcador.getBoundingClientRect();
      const margem = 4;
      const folga = 5;
      const larguraCaixa = leitura.offsetWidth;
      const alturaCaixa = leitura.offsetHeight;
      const xMarca = (marca.left + marca.right) / 2;
      const minimoX = Math.max(limites.left, 0) + margem;
      const maximoX = Math.min(limites.right, document.documentElement.clientWidth) - larguraCaixa - margem;
      const minimoY = limites.top + margem;
      const maximoY = limites.bottom - alturaCaixa - margem;
      const acima = marca.top - alturaCaixa - folga;
      const abaixo = marca.bottom + folga;
      const xCaixa = Math.max(minimoX, Math.min(maximoX, xMarca - larguraCaixa / 2));
      const yCaixa = acima >= minimoY ? acima : abaixo;
      leitura.style.left = (xCaixa - limites.left) + 'px';
      leitura.style.top = (Math.max(minimoY, Math.min(maximoY, yCaixa)) - limites.top) + 'px';
    }
    let indice = pontos.length - 1;
    function selecionar(novo) {
      indice = Math.min(pontos.length - 1, Math.max(0, novo));
      const ponto = pontos[indice];
      marcador.setAttribute('cx', x(ponto.tempo));
      marcador.setAttribute('cy', y(ponto.preco));
      leitura.textContent = completo.format(ponto.tempo) + ' · ' + formato.format(ponto.preco);
      svg.setAttribute('aria-label', nome + ' · ' + leitura.textContent + ' · Use as setas para percorrer os dados.');
      posicionar();
    }
    function selecionarPonteiro(evento) {
      const matriz = svg.getScreenCTM();
      if (!matriz) return;
      const px = new DOMPoint(evento.clientX, evento.clientY).matrixTransform(matriz.inverse()).x;
      const tempo = primeira + (px - esquerda) / (direita - esquerda) * (ultima - primeira);
      const proximo = pontos.reduce((melhor, ponto, i) =>
        Math.abs(ponto.tempo - tempo) < Math.abs(pontos[melhor].tempo - tempo) ? i : melhor, 0);
      selecionar(proximo);
    }
    svg.addEventListener('pointermove', selecionarPonteiro);
    svg.addEventListener('pointerdown', evento => {
      if (!evento.isPrimary || evento.button !== 0) return;
      svg.focus({ preventScroll: true });
      selecionarPonteiro(evento);
    });
    svg.addEventListener('pointerleave', () => { if (document.activeElement !== svg) selecionar(pontos.length - 1); });
    svg.addEventListener('keydown', evento => {
      if (evento.key !== 'ArrowLeft' && evento.key !== 'ArrowRight') return;
      evento.preventDefault();
      selecionar(indice + (evento.key === 'ArrowLeft' ? -1 : 1));
    });
    selecionar(indice);
    const redimensionamento = new ResizeObserver(posicionar);
    redimensionamento.observe(plot);
    return () => redimensionamento.disconnect();
  }

  function criar(tag, classe, texto) {
    const el = document.createElement(tag);
    el.className = classe;
    if (texto) el.textContent = texto;
    return el;
  }

  function widgetIbov() {
    const iframe = criar('iframe', 'lg-widget');
    iframe.title = 'Gráfico do Ibovespa no dia via TradingView';
    iframe.referrerPolicy = 'no-referrer';
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    // A versão mini pode ficar reduzida dentro do iframe; o comparador de símbolo
    // suporta ocupar o contêiner e mantém a leitura da cotação sobre a linha.
    const config = {
      symbols: [['Ibovespa', 'BMFBOVESPA:IBOV|1D']], dateRanges: ['1d|5'],
      autosize: true, width: '100%', height: '100%',
      chartOnly: true, hideDateRanges: true, hideMarketStatus: true, hideSymbolLogo: true,
      showVolume: false, showMA: false, noTimeScale: false, timeHoursFormat: '24-hours',
      valuesTracking: '1', changeMode: 'price-only', scaleMode: 'Normal', chartType: 'area',
      colorTheme: document.documentElement.dataset.tema === 'claro' ? 'light' : 'dark',
      lineColor: '#e0bb61', topColor: 'rgba(224, 187, 97, 0.2)', bottomColor: 'rgba(224, 187, 97, 0.02)',
    };
    const url = new URL('https://www.tradingview-widget.com/embed-widget/symbol-overview/?locale=br');
    url.hash = encodeURIComponent(JSON.stringify(config));
    iframe.src = url.href;
    return iframe;
  }

  function montar(cartao, opcoes) {
    const { nome, consultar, widgetNoDia, periodoInicial = 'hoje' } = opcoes;
    const area = criar('section', 'lg-grafico');
    const controles = criar('div', 'lg-periodos');
    controles.setAttribute('role', 'group');
    controles.setAttribute('aria-label', 'Período do gráfico de ' + nome);
    const saida = criar('div', 'lg-grafico-saida');
    const nota = criar('p', 'lg-grafico-nota');
    const fonte = criar('details', 'lg-fonte');
    const link = criar('a', '');
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    fonte.append(criar('summary', '', 'Fonte do gráfico'), link);
    fonte.hidden = true;
    area.append(controles, saida, nota, fonte);
    cartao.append(area);
    const cache = new Map();
    let periodo = periodoInicial;
    let requisicao;
    let exibido;
    let limparGrafico;

    function mostrarFonte(origem) {
      fonte.hidden = !origem;
      if (!origem) return;
      link.href = origem.url;
      link.textContent = origem.nome;
    }

    function mostrar(dado) {
      if (exibido === dado) return;
      exibido = dado;
      limparGrafico?.();
      limparGrafico = undefined;
      mostrarFonte(dado.fonte);
      nota.textContent = dado.mensagem || '';
      if (dado.pontos.length) limparGrafico = desenhar(saida, dado, opcoes, periodo);
      else saida.textContent = dado.vazio || 'Sem dados publicados para esse período.';
    }

    async function atualizar() {
      const pagina = cartao.closest('[data-pagina]');
      if (document.hidden || pagina?.hidden) return;
      if (periodo === 'hoje' && widgetNoDia) {
        if (navigator.onLine === false) {
          if (!saida.querySelector('iframe')) saida.textContent = 'Sem conexão para abrir o gráfico do dia.';
          return;
        }
        if (!saida.querySelector('iframe')) {
          const credito = criar('a', 'lg-agenda-link', 'Ibovespa no TradingView');
          credito.href = linkIbov;
          credito.target = '_blank';
          credito.rel = 'noopener noreferrer';
          saida.replaceChildren(widgetIbov(), credito);
        }
        nota.textContent = 'Dados da B3 com atraso de 15 minutos.';
        mostrarFonte({ nome: 'TradingView · Ibovespa', url: linkIbov });
        return;
      }
      const anterior = cache.get(periodo);
      if (anterior) mostrar(anterior.dado);
      if (navigator.onLine === false) {
        if (!anterior) saida.textContent = 'Sem conexão para carregar o gráfico.';
        else nota.textContent = 'Último histórico carregado · sem conexão.';
        return;
      }
      if (anterior && Date.now() - anterior.consultado < (periodo === 'hoje' ? 55_000 : 900_000)) {
        nota.textContent = anterior.dado.mensagem || '';
        return;
      }
      if (requisicao) return;
      const pedido = { periodo, controlador: new AbortController() };
      requisicao = pedido;
      if (!anterior) saida.textContent = 'Carregando gráfico…';
      try {
        const dado = await consultar(periodo, { sinal: pedido.controlador.signal });
        if (requisicao !== pedido) return;
        cache.set(periodo, { dado, consultado: Date.now() });
        if (!saida.contains(document.activeElement) || !anterior) mostrar(dado);
      } catch {
        if (requisicao !== pedido) return;
        if (anterior) nota.textContent = 'O histórico novo não carregou. Exibindo a última leitura.';
        else saida.textContent = 'Histórico indisponível agora.';
      } finally {
        if (requisicao === pedido) requisicao = undefined;
      }
    }

    const botoes = periodos.map(([chave, rotulo]) => {
      const botao = criar('button', '', rotulo);
      botao.type = 'button';
      botao.setAttribute('aria-pressed', String(chave === periodo));
      botao.addEventListener('click', () => {
        if (chave === periodo) return;
        requisicao?.controlador.abort();
        requisicao = undefined;
        exibido = undefined;
        limparGrafico?.();
        limparGrafico = undefined;
        periodo = chave;
        for (const controle of botoes) controle.setAttribute('aria-pressed', String(controle === botao));
        saida.replaceChildren();
        nota.textContent = '';
        mostrarFonte(null);
        void atualizar();
      });
      controles.append(botao);
      return botao;
    });
    return { atualizar };
  }

  globalThis.LicinGraficosMercado = Object.freeze({ montar });
})();
