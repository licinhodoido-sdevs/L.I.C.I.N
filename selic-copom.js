(() => {
  'use strict';

  const zona = 'America/Sao_Paulo';
  const milissegundosDia = 86_400_000;
  const quantidadePontos = 400;
  const janelaDias = 450;
  const serieUrl = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados';
  const feedUrl = 'https://www.bcb.gov.br/api/exportarics/sitebcb/agendaics?lista=Reuni%C3%B5es%20do%20Copom';
  const agendaUrl = 'https://www.bcb.gov.br/acessoinformacao/calendariobc?agenda=Reuni%C3%B5es+do+Copom&tituloAgenda=Calend%C3%A1rio+do+Copom';
  const fonte = Object.freeze({
    nome: 'Banco Central · SGS 432',
    url: 'https://dadosabertos.bcb.gov.br/dataset/432-taxa-de-juros---meta-selic-definida-pelo-copom',
  });
  const formatoDia = new Intl.DateTimeFormat('en-GB', {
    calendar: 'gregory', timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const formatoFuso = new Intl.DateTimeFormat('en-GB', { timeZone: zona, timeZoneName: 'longOffset' });

  function diaEmSaoPaulo() {
    const partes = Object.fromEntries(formatoDia.formatToParts(new Date()).map(({ type, value }) => [type, value]));
    return `${partes.year}-${partes.month}-${partes.day}`;
  }

  function instanteUtc(dia) {
    return Date.parse(dia + 'T00:00:00Z');
  }

  function diaValido(dia) {
    const instante = instanteUtc(dia);
    return Number.isFinite(instante) && new Date(instante).toISOString().slice(0, 10) === dia;
  }

  function instanteEmSaoPaulo(dia) {
    const parte = formatoFuso.formatToParts(instanteUtc(dia) + milissegundosDia / 2)
      .find(item => item.type === 'timeZoneName');
    return Date.parse(dia + 'T00:00:00' + parte.value.slice(3));
  }

  function inverterDia(dia, separadorOrigem, separadorDestino) {
    return dia.split(separadorOrigem).reverse().join(separadorDestino);
  }

  async function consultarPublico(url, sinal) {
    const prazo = AbortSignal.timeout(8_000);
    return fetch(url, {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      signal: sinal ? AbortSignal.any([sinal, prazo]) : prazo,
    });
  }

  async function consultarSerie(hoje, sinal) {
    const primeiroDia = new Date(instanteUtc(hoje) - (janelaDias - 1) * milissegundosDia).toISOString().slice(0, 10);
    // O filtro por quantidade do SGS limita a resposta a 99 registros.
    const parametros = new URLSearchParams({
      formato: 'json',
      dataInicial: inverterDia(primeiroDia, '-', '/'),
      dataFinal: inverterDia(hoje, '-', '/'),
    });
    const resposta = await consultarPublico(`${serieUrl}?${parametros}`, sinal);
    if (!resposta.ok) throw new Error('A série histórica da meta Selic está indisponível.');

    const registros = await resposta.json();
    if (!Array.isArray(registros)) throw new Error('Resposta inválida para a meta Selic.');

    const porDia = new Map();
    for (const registro of registros) {
      if (typeof registro?.data !== 'string' || !/^\d{2}\/\d{2}\/\d{4}$/.test(registro.data)) continue;
      const dia = inverterDia(registro.data, '/', '-');
      if (!diaValido(dia) || dia < primeiroDia || dia > hoje) continue;
      const valor = registro.valor;
      if (typeof valor !== 'number' && (typeof valor !== 'string' || !/^\d+(?:\.\d+)?$/.test(valor))) continue;
      const preco = Number(valor);
      if (Number.isFinite(preco) && preco >= 0) porDia.set(dia, preco);
    }
    if (!porDia.size) throw new Error('A série da meta Selic veio sem registros válidos.');

    return [...porDia.keys()].sort().slice(-quantidadePontos)
      .map(dia => ({ tempo: instanteEmSaoPaulo(dia), preco: porDia.get(dia) }));
  }

  async function consultarAgenda(hoje, sinal) {
    const resposta = await consultarPublico(feedUrl, sinal);
    if (!resposta.ok) return [];
    const calendario = (await resposta.text()).replace(/\r?\n[ \t]/g, '');
    if (!/^BEGIN:VCALENDAR\r?$/m.test(calendario)) return [];

    // O calendário do BC publica uma entrada por dia de reunião, na data local.
    const diasPublicados = new Set();
    for (const [, evento] of calendario.matchAll(/^BEGIN:VEVENT\r?\n([\s\S]*?)^END:VEVENT\r?$/gm)) {
      if (!/^SUMMARY:Reunião do Copom\r?$/m.test(evento) || /^STATUS:CANCELLED\r?$/m.test(evento)) continue;
      const data = /^DTSTART;TZID=America\/Sao_Paulo:(\d{4})(\d{2})(\d{2})T\d{6}\r?$/m.exec(evento);
      if (!data) continue;
      const dia = `${data[1]}-${data[2]}-${data[3]}`;
      if (diaValido(dia)) diasPublicados.add(dia);
    }

    const reunioes = [];
    for (const dia of [...diasPublicados].sort()) {
      const anterior = reunioes.at(-1);
      if (anterior && instanteUtc(dia) - instanteUtc(anterior.fim) === milissegundosDia) {
        anterior.fim = dia;
      } else {
        reunioes.push({ inicio: dia, fim: dia });
      }
    }
    return reunioes.filter(({ fim }) => fim >= hoje);
  }

  async function consultar({ sinal } = {}) {
    sinal?.throwIfAborted();
    const hoje = diaEmSaoPaulo();
    const [pontos, reunioes] = await Promise.all([
      consultarSerie(hoje, sinal),
      consultarAgenda(hoje, sinal).catch(() => []),
    ]);
    sinal?.throwIfAborted();
    return { pontos, reunioes, fonte, agendaUrl };
  }

  globalThis.LicinSelic = Object.freeze({ consultar });
})();
