(() => {
  'use strict';
  const fonte = 'https://alternative.me/crypto/fear-and-greed-index/';
  const imagemOficial = 'https://alternative.me/crypto/fear-and-greed-index.png';
  const endpoint = 'https://api.alternative.me/fng/?limit=1';
  const classificacoes = new Map([
    ['Extreme Fear', ['Medo extremo', 'medo']], ['Fear', ['Medo', 'medo']],
    ['Neutral', ['Neutro', 'neutro']], ['Greed', ['Ganância', 'ganancia']],
    ['Extreme Greed', ['Ganância extrema', 'ganancia']],
  ]);
  const diaUTC = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });

  function ler(resposta, agora = Date.now()) {
    const item = Array.isArray(resposta?.data) ? resposta.data[0] : null;
    const escala = typeof item?.value === 'number' || typeof item?.value === 'string' && /^\d{1,3}$/.test(item.value);
    const valor = escala ? Number(item.value) : NaN;
    const segundos = /^\d{10}$/.test(String(item?.timestamp)) ? Number(item.timestamp) : NaN;
    const classe = classificacoes.get(item?.value_classification);
    if (resposta?.metadata?.error || !Number.isInteger(valor) || valor < 0 || valor > 100 || !classe ||
        !Number.isFinite(segundos) || segundos * 1000 > agora + 300_000) throw new Error('Índice de medo indisponível.');
    return { valor, data: new Date(segundos * 1000), rotulo: classe[0], faixa: classe[1] };
  }

  const desatualizada = (leitura, agora = Date.now()) => agora - leitura.data.getTime() > 36 * 3_600_000;

  async function consultar() {
    const r = await fetch(endpoint, { credentials: 'omit', referrerPolicy: 'no-referrer',
      cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('Índice de medo indisponível.');
    return ler(await r.json());
  }

  function montar(card) {
    const bloco = document.createElement('section');
    bloco.className = 'lg-indice-medo';
    bloco.setAttribute('aria-label', 'Índice de medo e ganância do Bitcoin');
    bloco.innerHTML = `<h4>Índice de medo do Bitcoin</h4>
      <div class="lg-indice-leitura" role="status"><strong></strong><span></span></div>
      <meter min="0" max="100" aria-label="Medo e ganância, de zero a cem" hidden></meter>
      <p class="lg-indice-meta">Atualização diária · <a href="${fonte}" target="_blank" rel="noopener noreferrer">Fonte: Alternative.me</a></p>
      <p class="lg-indice-data"></p>
      <img class="lg-indice-imagem" alt="Gráfico oficial do índice de medo do Bitcoin" referrerpolicy="no-referrer" hidden>`;
    const [valor, rotulo, medidor, rodape] = ['strong', '.lg-indice-leitura span', 'meter', '.lg-indice-data'].map(s => bloco.querySelector(s));
    const grafico = card.querySelector('.lg-grafico');
    if (grafico) grafico.before(bloco);
    else card.append(bloco);
    const imagem = bloco.querySelector('img');
    let darPreferenciaImagem = false;
    imagem.addEventListener('load', () => {
      if (!darPreferenciaImagem) return;
      imagem.hidden = false;
      valor.parentElement.hidden = true;
    });
    imagem.addEventListener('error', () => { imagem.hidden = true; });
    function mostrar(leitura, estado = 'normal') {
      darPreferenciaImagem = !leitura && estado === 'erro';
      if (!darPreferenciaImagem) imagem.hidden = true;
      valor.parentElement.hidden = !imagem.hidden;
      if (darPreferenciaImagem && !imagem.hasAttribute('src')) imagem.src = imagemOficial;
      valor.textContent = leitura ? leitura.valor + ' / 100' : '—';
      rotulo.textContent = leitura?.rotulo ?? (estado === 'offline' ? 'Sem conexão' : estado === 'erro' ? 'Índice indisponível' : 'Consultando…');
      bloco.dataset.faixa = leitura?.faixa ?? '';
      medidor.hidden = !leitura;
      if (leitura) medidor.value = leitura.valor;
      rodape.textContent = leitura ? 'Leitura de ' + diaUTC.format(leitura.data) +
        (desatualizada(leitura) ? ' · Última leitura disponível' : estado !== 'normal' ? ' · Sem nova leitura' : '') : '';
      rodape.hidden = !leitura;
    }
    mostrar(null);
    return mostrar;
  }

  const api = Object.freeze({ ler, consultar, desatualizada, montar });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.LicinIndiceMedo = api;
})();
