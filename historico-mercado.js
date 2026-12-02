(() => {
  'use strict';

  const zona = 'America/Sao_Paulo';
  const dia = 86_400_000;
  const calendario = new Intl.DateTimeFormat('sv-SE', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dias = { hoje: 1, '7d': 7, '30d': 30, '1a': 365 };
  const fonteDolar = { nome: 'Banco Central · PTAX', url: 'https://dadosabertos.bcb.gov.br/dataset/dolar-americano-usd-todos-os-boletins-diarios' };
  const fonteBtc = { nome: 'Mercado Bitcoin', url: 'https://api.mercadobitcoin.net/api/v4/docs#tag/Market-Data/operation/listCandles' };

  function limites(periodo, agora = Date.now()) {
    if (!Object.hasOwn(dias, periodo)) throw new RangeError('Período de gráfico inválido.');
    const hoje = Date.parse(calendario.format(agora) + 'T00:00:00-03:00');
    const inicio = hoje - (dias[periodo] - 1) * dia;
    if (periodo !== '1a') return { inicio, fim: agora };
    const anoAnterior = new Date(hoje);
    const mes = anoAnterior.getUTCMonth();
    anoAnterior.setUTCFullYear(anoAnterior.getUTCFullYear() - 1);
    if (anoAnterior.getUTCMonth() !== mes) anoAnterior.setUTCDate(0);
    return { inicio: +anoAnterior, fim: agora };
  }

  function recortar(pontos, periodo, agora = Date.now()) {
    const { inicio, fim } = limites(periodo, agora);
    const unicos = new Map();
    for (const ponto of pontos) {
      if (Number.isFinite(ponto?.tempo) && ponto.tempo >= inicio && ponto.tempo <= fim &&
          Number.isFinite(ponto.preco) && ponto.preco >= 0) unicos.set(ponto.tempo, ponto);
    }
    return [...unicos.values()].sort((a, b) => a.tempo - b.tempo);
  }

  async function obter(url, sinal) {
    const timeout = AbortSignal.timeout(10_000);
    const resposta = await fetch(url, {
      signal: sinal ? AbortSignal.any([sinal, timeout]) : timeout,
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (!resposta.ok) throw new Error('O histórico ficou indisponível.');
    return resposta.json();
  }

  function meiaNoite(data) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return NaN;
    const tempo = Date.parse(data + 'T00:00:00-03:00');
    return Number.isFinite(tempo) && calendario.format(tempo) === data ? tempo : NaN;
  }

  function partes(tempo) {
    return calendario.format(tempo).split('-');
  }

  async function consultarDolar(periodo, { sinal } = {}) {
    const { inicio, fim } = limites(periodo);
    if (periodo === 'hoje') {
      const [ano, mes, dia] = partes(inicio);
      const url = new URL('https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaDia(moeda=@moeda,dataCotacao=@dataCotacao)');
      url.searchParams.set('@moeda', "'USD'");
      url.searchParams.set('@dataCotacao', "'" + mes + '-' + dia + '-' + ano + "'");
      url.searchParams.set('$format', 'json');
      const { value } = await obter(url, sinal);
      if (!Array.isArray(value)) throw new Error('Boletins PTAX inválidos.');
      const pontos = value.map(linha => {
        const data = String(linha?.dataHoraCotacao ?? '').match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})/);
        const tempo = data && Number.isFinite(meiaNoite(data[1])) ? Date.parse(data[1] + 'T' + data[2] + '-03:00') : NaN;
        return { tempo, preco: Number(linha?.cotacaoVenda) || NaN };
      });
      return { pontos: recortar(pontos, periodo, fim), fonte: fonteDolar, granularidade: 'intradiario',
        mensagem: 'Boletins de venda da PTAX.', vazio: 'Ainda não há boletins PTAX de hoje.' };
    }
    const url = new URL('https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados');
    url.searchParams.set('formato', 'json');
    url.searchParams.set('dataInicial', partes(inicio).reverse().join('/'));
    url.searchParams.set('dataFinal', partes(fim).reverse().join('/'));
    const linhas = await obter(url, sinal);
    if (!Array.isArray(linhas)) throw new Error('Histórico PTAX inválido.');
    const pontos = linhas.map(linha => ({
      tempo: meiaNoite(String(linha?.data ?? '').split('/').reverse().join('-')), preco: Number(linha?.valor) || NaN,
    }));
    return { pontos: recortar(pontos, periodo, fim), fonte: fonteDolar, granularidade: 'diario', mensagem: 'Fechamentos diários da PTAX de venda.' };
  }

  async function consultarBitcoin(periodo, { sinal } = {}) {
    const { inicio, fim } = limites(periodo);
    const hoje = periodo === 'hoje';
    const url = new URL('https://api.mercadobitcoin.net/api/v4/candles');
    url.searchParams.set('symbol', 'BTC-BRL');
    url.searchParams.set('resolution', hoje ? '15m' : '1d');
    url.searchParams.set('to', Math.floor(fim / 1000));
    if (hoje) url.searchParams.set('from', Math.floor(inicio / 1000));
    else url.searchParams.set('countback', dias[periodo] + 5);
    const { t, c } = await obter(url, sinal);
    if (!Array.isArray(t) || !Array.isArray(c) || t.length !== c.length) throw new Error('Histórico de Bitcoin inválido.');
    const pontos = t.map((tempo, i) => {
      const ms = Number(tempo) * 1000;
      const data = new Date(ms);
      const instante = hoje ? ms : Number.isFinite(+data) ? meiaNoite(data.toISOString().slice(0, 10)) : NaN;
      return { tempo: instante, preco: Number(c[i]) || NaN };
    });
    return { pontos: recortar(pontos, periodo, fim), fonte: fonteBtc, granularidade: hoje ? 'intradiario' : 'diario',
      mensagem: hoje ? 'Velas de 15 minutos em reais.' : 'Velas diárias em reais. Dia de negociação em UTC.' };
  }

  globalThis.LicinHistoricoMercado = Object.freeze({ limites, recortar, consultarDolar, consultarBitcoin });
})();
