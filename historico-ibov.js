(() => {
  'use strict';

  const dia = 86_400_000;
  const validade = 15 * 60_000;
  const diasPorConsulta = 42;
  const periodos = new Map([['7d', 7], ['30d', 30], ['1a', 365]]);
  const calendario = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const fonte = Object.freeze({ nome: 'B3, via Dados B3', url: 'https://dadosb3.com/indices/IBOV' });
  const leituras = new Map();

  const dataIso = tempo => new Date(tempo).toISOString().slice(0, 10);
  const tempoDaData = data => Date.parse(data + 'T12:00:00-03:00');

  async function lerFechamentos(sinal, de, ate) {
    sinal?.throwIfAborted();
    const url = new URL(fonte.url + '/precos');
    if (de) {
      url.searchParams.set('de', de);
      url.searchParams.set('ate', ate);
    }
    const leitura = leituras.get(url.href);
    if (leitura) return leitura.pontos;

    const limite = AbortSignal.timeout(8000);
    const resposta = await fetch(url.href, {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      signal: sinal ? AbortSignal.any([sinal, limite]) : limite,
    });
    if (!resposta.ok) throw new Error('Histórico do Ibovespa indisponível.');
    const dados = await resposta.json();
    if (dados?.indice !== 'IBOV' || !Array.isArray(dados.serie)) {
      throw new Error('Histórico do Ibovespa indisponível.');
    }

    const fechamentos = new Map();
    for (const linha of dados.serie) {
      const data = linha?.data;
      if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) continue;
      if (de && (data < de || data > ate)) continue;
      const tempo = tempoDaData(data);
      if (!Number.isFinite(tempo) || dataIso(tempo) !== data) continue;
      const valor = linha.fechamento;
      if (typeof valor !== 'number' && typeof valor !== 'string') continue;
      const preco = Number(valor);
      if (Number.isFinite(preco) && preco > 0) fechamentos.set(tempo, { tempo, preco });
    }
    const pontos = [...fechamentos.values()].sort((a, b) => a.tempo - b.tempo);
    if (!pontos.length) throw new Error('Histórico do Ibovespa sem fechamentos.');
    leituras.set(url.href, { pontos, expiraEm: Date.now() + validade });
    return pontos;
  }

  async function consultar(periodo, { sinal } = {}) {
    if (periodo !== 'hoje' && !periodos.has(periodo)) throw new RangeError('Período do Ibovespa inválido.');
    sinal?.throwIfAborted();
    const agora = Date.now();
    for (const [url, leitura] of leituras) {
      if (leitura.expiraEm <= agora) leituras.delete(url);
    }
    const ate = tempoDaData(calendario.format(agora));
    const de = periodo === 'hoje' ? -Infinity : ate - (periodos.get(periodo) - 1) * dia;
    // A API pública limita cada recorte a 30 pregões. Em 42 dias corridos há no máximo 30 dias úteis.
    const inicioRecente = periodo === '1a' ? ate - (diasPorConsulta - 1) * dia : de;
    const consultas = [];
    for (let inicio = de; inicio < inicioRecente; inicio += diasPorConsulta * dia) {
      const fim = Math.min(inicio + (diasPorConsulta - 1) * dia, inicioRecente - dia);
      consultas.push(lerFechamentos(sinal, dataIso(inicio), dataIso(fim)));
    }
    consultas.push(lerFechamentos(sinal).then(pontos => pontos.filter(
      ponto => ponto.tempo >= inicioRecente && ponto.tempo <= ate,
    )));
    const series = await Promise.all(consultas);
    sinal?.throwIfAborted();
    if (periodo === '1a' && !series.at(-1).length) throw new Error('Histórico do Ibovespa sem fechamentos recentes.');
    const pontos = series.flat();
    const resultado = { fonte, granularidade: 'diario' };
    if (periodo === 'hoje') {
      const ultimo = pontos.at(-1);
      if (!ultimo) throw new Error('Último fechamento do Ibovespa indisponível.');
      return {
        ...resultado,
        pontos: [{ ...ultimo }],
        mensagem: 'Série intradiária indisponível. Último fechamento disponível.',
      };
    }
    return { ...resultado, pontos: pontos.map(ponto => ({ ...ponto })) };
  }

  globalThis.LicinHistoricoIbov = Object.freeze({ consultar });
})();
