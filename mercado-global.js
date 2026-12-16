(() => {
  'use strict';

  const intervalo = 60_000;
  const intervaloIbov = 15 * intervalo;
  const zona = 'America/Sao_Paulo';
  const real = new Intl.NumberFormat('pt-BR', {
    style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  const percentual = new Intl.NumberFormat('pt-BR', {
    style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero',
  });
  const pontos = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const taxa = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const variacaoSelic = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const painelCopom = 'https://www.b3.com.br/pt_br/produtos-e-servicos/negociacao/juros/dashboard-publico-opcoes-de-copom/';
  const pontosFormato = { format: n => pontos.format(n) + ' pts' };
  const taxaFormato = { format: n => taxa.format(n) + '% a.a.' };
  const diaHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: zona });
  const dia = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: zona });
  const hora = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: zona });
  const reuniao = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zona });
  const dataIso = new Intl.DateTimeFormat('sv-SE', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' });
  const fontes = {
    awesome: { nome: 'AwesomeAPI', url: 'https://docs.awesomeapi.com.br/api-de-moedas' },
    bcb: { nome: 'Banco Central', url: 'https://dadosabertos.bcb.gov.br/dataset/1-taxa-de-cambio---livre---dolar-americano-venda---diario' },
    mb: { nome: 'Mercado Bitcoin', url: 'https://api.mercadobitcoin.net/api/v4/docs' },
    ibov: { nome: 'B3, via Dados B3', url: 'https://dadosb3.com/indices/IBOV' },
  };

  function numero(valor) {
    if (typeof valor !== 'number' && (typeof valor !== 'string' || !valor.trim())) return null;
    const n = Number(valor);
    return Number.isFinite(n) ? n : null;
  }

  function positivo(valor) {
    const n = numero(valor);
    return n !== null && n > 0 ? n : null;
  }

  function cotadoEm(epoch) {
    const n = positivo(epoch);
    if (n === null) return null;
    // Os endpoints publicam segundos. O Mercado Bitcoin também documenta nanossegundos.
    const ms = n >= 1e17 ? n / 1e6 : n >= 1e11 ? n : n * 1000;
    const data = new Date(ms);
    return Number.isFinite(data.getTime()) && data.getUTCFullYear() >= 2000 ? data : null;
  }

  async function dadosPublicos(url, headers) {
    const resposta = await fetch(url, {
      headers, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!resposta.ok) throw new Error('O provedor não respondeu com uma cotação.');
    return resposta.json();
  }

  async function consultarCopom() {
    const { supabase, supabasePublicavel } = LicinProjeto;
    const { decisao, pregao, cenarios } = await dadosPublicos(`${supabase}/functions/v1/licin-probabilidades-copom`,
      { apikey: supabasePublicavel });
    return { decisao, data: new Date(pregao + 'T12:00:00-03:00'), cenarios };
  }

  async function consultarDolar() {
    const { USDBRL: dolar } = await dadosPublicos('https://economia.awesomeapi.com.br/json/last/USD-BRL');
    const preco = positivo(dolar?.ask);
    const data = cotadoEm(dolar?.timestamp);
    if (dolar?.code !== 'USD' || dolar.codein !== 'BRL' || !preco || !data) throw new Error('Dólar indisponível.');
    const variacao = numero(dolar.pctChange);
    return {
      preco, data, fonte: fontes.awesome, referencia: 'Dólar comercial · venda',
      variacao: variacao === null ? null : variacao / 100, rotuloVariacao: 'no dia',
      detalhes: [['Compra', positivo(dolar.bid)], ['Mínima', positivo(dolar.low)], ['Máxima', positivo(dolar.high)]],
    };
  }

  async function consultarPtax() {
    const linhas = await dadosPublicos('https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/2?formato=json');
    if (!Array.isArray(linhas)) throw new Error('PTAX indisponível.');
    const fechamentos = [];
    for (const linha of linhas) {
      const dataBr = String(linha?.data ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      const preco = positivo(linha?.valor);
      if (!dataBr || !preco) continue;
      const data = new Date(`${dataBr[3]}-${dataBr[2]}-${dataBr[1]}T12:00:00-03:00`);
      if (Number.isFinite(data.getTime()) && dia.format(data) === linha.data) fechamentos.push({ preco, data });
    }
    fechamentos.sort((a, b) => b.data - a.data);
    const [fechamento, anterior] = fechamentos;
    if (!fechamento) throw new Error('PTAX indisponível.');
    return {
      ...fechamento, fonte: fontes.bcb, referencia: 'PTAX de fechamento · venda', diaria: true,
      variacao: anterior ? fechamento.preco / anterior.preco - 1 : null, rotuloVariacao: 'vs. PTAX anterior',
      detalhes: anterior ? [['PTAX anterior', anterior.preco]] : [],
    };
  }

  async function consultarBitcoin() {
    const linhas = await dadosPublicos('https://api.mercadobitcoin.net/api/v4/tickers?symbols=BTC-BRL');
    const btc = Array.isArray(linhas) && linhas.find(item => item?.pair === 'BTC-BRL');
    const preco = positivo(btc?.last);
    const data = cotadoEm(btc?.date);
    if (!preco || !data) throw new Error('Bitcoin indisponível.');
    const abertura = positivo(btc.open);
    return {
      preco, data, fonte: fontes.mb, referencia: 'Último preço na corretora',
      variacao: abertura === null ? null : preco / abertura - 1, rotuloVariacao: 'vs. abertura',
      detalhes: [['Abertura', abertura], ['Mínima', positivo(btc.low)], ['Máxima', positivo(btc.high)]],
    };
  }

  async function consultarIbovespa() {
    const { indice, serie } = await dadosPublicos('https://dadosb3.com/indices/IBOV/precos');
    if (indice !== 'IBOV' || !Array.isArray(serie)) throw new Error('Ibovespa indisponível.');
    const fechamentos = new Map();
    for (const linha of serie) {
      if (typeof linha?.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(linha.data)) continue;
      const preco = positivo(linha.fechamento);
      const data = new Date(linha.data + 'T12:00:00-03:00');
      if (preco && Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === linha.data) {
        fechamentos.set(linha.data, { preco, data });
      }
    }
    const [fechamento, anterior] = [...fechamentos.values()].sort((a, b) => b.data - a.data);
    if (!fechamento) throw new Error('Ibovespa indisponível.');
    return {
      ...fechamento, fonte: fontes.ibov, referencia: 'Fechamento do pregão', diaria: true,
      variacao: anterior ? fechamento.preco / anterior.preco - 1 : null, rotuloVariacao: 'no pregão',
      detalhes: anterior ? [['Fechamento anterior', anterior.preco]] : [],
    };
  }

  function elemento(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto) el.textContent = texto;
    return el;
  }

  function numeroDeMercado(elemento,texto){
    if(globalThis.LicinNumerosVivos)globalThis.LicinNumerosVivos.mostrar(elemento,texto);
    else elemento.textContent=texto;
  }

  function montarFaixa(raiz) {
    const titulo = elemento('span', 'lg-faixa-titulo', 'Dólar');
    const preco = elemento('strong', 'lg-faixa-valor', '—');
    const status = elemento('small', 'lg-faixa-status', 'Buscando USD/BRL…');
    raiz.classList.add('lg-faixa');
    raiz.setAttribute('role', 'status');
    raiz.replaceChildren(titulo, preco, status);
    return (dado, estado, consultaEm) => {
      numeroDeMercado(preco,dado ? real.format(dado.preco) : '—');
      if (!dado) {
        status.textContent = estado === 'offline' ? 'Sem conexão' :
          estado === 'erro' ? 'Cotação indisponível' : 'Buscando USD/BRL…';
        raiz.removeAttribute('title');
        return;
      }
      const antiga = Date.now() - dado.data.getTime() > (dado.diaria ? 4 * 86400000 : 15 * 60000);
      const detalhe = consultaEm ? 'Consultado ' + hora.format(new Date(consultaEm)) : 'Aguardando consulta';
      const aviso = estado === 'offline' ? ' · sem conexão' : estado === 'erro' || antiga ? ' · última' : '';
      status.textContent = `${dado.diaria ? 'PTAX · ' : ''}${detalhe}${aviso}`;
      raiz.title = `${dado.referencia} · ${dado.diaria ? dia.format(dado.data) : diaHora.format(dado.data)}`;
    };
  }

  function montarCartao(raiz, { titulo, par, formato, relogioConsulta }) {
    const card = elemento('article', 'cartao lg-cartao');
    const topo = elemento('div', 'lg-topo');
    topo.append(elemento('h3', '', titulo), elemento('span', 'lg-par', par));
    const valor = elemento('strong', 'lg-valor', '—');
    const variacao = elemento('span', 'lg-variacao');
    const linha = elemento('div', 'lg-cotacao');
    linha.append(valor, variacao);
    const referencia = elemento('p', 'lg-referencia', 'Buscando cotação…');
    const detalhes = elemento('dl', 'lg-detalhes');
    const rodape = elemento('details', 'lg-fonte');
    const fonte = elemento('a');
    const data = elemento('time', 'lg-data');
    fonte.target = '_blank';
    fonte.rel = 'noopener noreferrer';
    rodape.append(elemento('summary', '', 'Fonte'), fonte);
    rodape.hidden = true;
    data.hidden = true;
    card.append(topo, linha, referencia, data, detalhes, rodape);
    raiz.append(card);
    function mostrar(dado, estado, consultaEm) {
      if (!dado) {
        referencia.textContent = estado === 'offline' ? 'Sem conexão.' :
          estado === 'erro' ? 'Cotação indisponível agora.' : 'Buscando cotação…';
        return;
      }
      numeroDeMercado(valor,formato.format(dado.preco));
      variacao.hidden = dado.variacao === null;
      if (!variacao.hidden) {
        numeroDeMercado(variacao,`${percentual.format(dado.variacao)} ${dado.rotuloVariacao}`);
        variacao.classList.toggle('positivo', dado.variacao > 0);
        variacao.classList.toggle('negativo', dado.variacao < 0);
      }
      const antiga = Date.now() - dado.data.getTime() > (dado.diaria ? 4 * 86400000 : 15 * 60000);
      const aviso = estado === 'offline' ? ' · sem conexão' : estado === 'erro' || antiga ? ' · última leitura' : '';
      referencia.textContent = dado.referencia + aviso;
      const leituras=dado.detalhes.filter(([, numero])=>numero!==null);
      const linhas=[...detalhes.children];
      if(linhas.length!==leituras.length||leituras.some(([rotulo],i)=>linhas[i]?.firstElementChild?.textContent!==rotulo)){
        detalhes.replaceChildren(...leituras.map(([rotulo,numero])=>{
          const medida=elemento('div');
          medida.append(elemento('dt','',rotulo),elemento('dd','',formato.format(numero)));
          return medida;
        }));
      }else leituras.forEach(([,numero],i)=>numeroDeMercado(linhas[i].lastElementChild,formato.format(numero)));
      fonte.textContent = dado.fonte.nome;
      fonte.href = dado.fonte.url;
      if (relogioConsulta && consultaEm) {
        const consultado = new Date(consultaEm);
        data.dateTime = consultado.toISOString();
        data.textContent = 'Consultado às ' + hora.format(consultado) + ' (Brasília)';
        data.title = 'Cotação da fonte: ' + (dado.diaria ? dia.format(dado.data) : diaHora.format(dado.data));
      } else {
        data.dateTime = dado.diaria ? dado.data.toISOString().slice(0, 10) : dado.data.toISOString();
        data.textContent = dado.diaria ? dia.format(dado.data) : `${diaHora.format(dado.data)} BRT`;
      }
      data.hidden = false;
      rodape.hidden = false;
    }
    return { card, mostrar };
  }

  function montarProbabilidadesCopom(card) {
    const secao = elemento('section', 'lg-agenda');
    const status = elemento('p', 'lg-grafico-nota', 'Buscando probabilidades…');
    status.setAttribute('role', 'status');
    const lista = elemento('ul', 'lg-cenarios');
    const nota = elemento('p', 'lg-grafico-nota', '* Estimativas de mercado com base nas opções de Copom da B3. A lista mostra os cenários com probabilidade acima de zero.');
    const fonte = elemento('a', 'lg-agenda-link', 'Ver painel da B3');
    fonte.href = painelCopom;
    fonte.target = '_blank';
    fonte.rel = 'noopener noreferrer';
    secao.append(elemento('h4', '', 'Probabilidades para a próxima decisão do Copom'),
      elemento('p', 'lg-grafico-nota', 'Movimento previsto para a meta da Taxa Selic* — em %'), status, lista, nota, fonte);
    card.append(secao);
    return (dados, estado) => {
      const leituraValida = dados && dados.decisao >= dataIso.format(new Date()) &&
        Date.now() - dados.data.getTime() < 8 * 86_400_000;
      if (!leituraValida) {
        lista.replaceChildren();
        status.textContent = estado === 'offline' ? 'Sem conexão.' : 'Probabilidades indisponíveis agora.';
        return;
      }
      const dataDecisao = dia.format(new Date(dados.decisao + 'T12:00:00-03:00'));
      const aviso = estado === 'offline' ? ' · sem conexão' : estado === 'erro' ? ' · última leitura' : '';
      status.textContent = `Decisão em ${dataDecisao} · Pregão de ${dia.format(dados.data)}${aviso}`;
      const linhas = dados.cenarios.map(({ movimento, probabilidade }) => {
        const valor = variacaoSelic.format(Math.abs(movimento)) + ' p.p.';
        const rotulo = movimento === 0 ? 'Manutenção' : `${movimento < 0 ? 'Corte' : 'Alta'} de ${valor}`;
        const linha = elemento('li');
        const barra = elemento('span', 'lg-cenario-barra');
        barra.setAttribute('aria-hidden', 'true');
        barra.style.setProperty('--probabilidade', `${probabilidade}%`);
        linha.append(elemento('span', '', rotulo), elemento('strong', '', taxa.format(probabilidade) + '%'), barra);
        return linha;
      });
      lista.replaceChildren(...linhas);
    };
  }

  function montarAgenda(card) {
    const agenda = elemento('section', 'lg-agenda');
    const lista = elemento('ul', 'lg-reunioes');
    const aviso = elemento('p', 'lg-grafico-nota');
    const oficial = elemento('a', 'lg-agenda-link', 'Calendário do Banco Central');
    oficial.target = '_blank';
    oficial.rel = 'noopener noreferrer';
    oficial.href = 'https://www.bcb.gov.br/controleinflacao/copom';
    agenda.append(elemento('h4', '', 'Próximas reuniões do Copom'), lista, aviso, oficial);
    card.append(agenda);
    return dados => {
      const hoje = dataIso.format(new Date());
      const proximas = dados?.reunioes.filter(item => item.fim >= hoje).slice(0, 3) ?? [];
      if (dados?.agendaUrl) oficial.href = dados.agendaUrl;
      const linhas = proximas.map(({ inicio, fim }) => elemento('li', '',
        reuniao.formatRange(new Date(inicio + 'T12:00:00-03:00'), new Date(fim + 'T12:00:00-03:00'))));
      lista.replaceChildren(...linhas);
      aviso.textContent = !dados ? 'Carregando calendário…' : proximas.length ? '' : 'Calendário de próximas reuniões indisponível.';
    };
  }

  let iniciou = false;
  function iniciar() {
    if (iniciou) return;
    const faixa = document.querySelector('[data-licin-cambio]');
    const painel = document.querySelector('[data-licin-mercado-global]');
    if (!faixa && !painel) return;
    iniciou = true;
    const graficos = [];
    let leituraSelic;
    let promessaSelic;
    async function carregarSelic() {
      if (leituraSelic && Date.now() - leituraSelic.consultado < 900_000) return leituraSelic.dados;
      if (!promessaSelic) {
        promessaSelic = LicinSelic.consultar().then(dados => {
          if (!dados.reunioes.length && leituraSelic) {
            dados = { ...dados, reunioes: leituraSelic.dados.reunioes };
          }
          leituraSelic = { dados, consultado: Date.now() };
          return dados;
        }).finally(() => { promessaSelic = undefined; });
      }
      return promessaSelic;
    }
    function comGrafico(opcoes, historico) {
      const cartao = montarCartao(painel, opcoes);
      const grafico = LicinGraficosMercado.montar(cartao.card, { nome: opcoes.titulo, formato: opcoes.formato, ...historico });
      graficos.push(grafico);
      return cartao;
    }
    const series = [{
      intervalo, mostrar: faixa ? [montarFaixa(faixa)] : [],
      async consultar(anterior) {
        try {
          return await consultarDolar();
        } catch (erro) {
          if (navigator.onLine === false || (anterior && Date.now() - anterior.data.getTime() <= 86400000)) {
            throw erro;
          }
          return consultarPtax();
        }
      },
    }];
    if (painel) {
      painel.classList.add('lg-painel');
      painel.replaceChildren();
      series[0].mostrar.push(comGrafico({ titulo: 'Dólar', par: 'USD/BRL', formato: real, relogioConsulta: true },
        { consultar: LicinHistoricoMercado.consultarDolar }).mostrar);
      const btc = comGrafico({ titulo: 'Bitcoin', par: 'BTC/BRL', formato: real }, { consultar: LicinHistoricoMercado.consultarBitcoin });
      const mostrarMedo = LicinIndiceMedo.montar(btc.card);
      const ibov = comGrafico({ titulo: 'Ibovespa', par: 'IBOV', formato: pontosFormato }, {
        graficoAmpliado: true,
        widgetNoDia: true,
        async consultar(periodo, contexto) {
          const dados = await LicinHistoricoIbov.consultar(periodo, contexto);
          return { ...dados, mensagem: 'Fechamentos diários do Ibovespa.' };
        },
      });
      ibov.card.classList.add('lg-ibov');
      const selic = comGrafico({ titulo: 'Selic', par: 'Meta do Copom', formato: taxaFormato }, {
        periodoInicial: '1a',
        degraus: true,
        async consultar(periodo) {
          const dados = await carregarSelic();
          return { fonte: dados.fonte, granularidade: 'diario', pontos: LicinHistoricoMercado.recortar(dados.pontos, periodo),
            mensagem: periodo === 'hoje' ? 'Meta vigente no dia.' : 'Meta anual definida pelo Copom.' };
        },
      });
      const mostrarProbabilidades = montarProbabilidadesCopom(selic.card);
      const mostrarAgenda = montarAgenda(selic.card);
      mostrarAgenda();
      series.push(
        {
          intervalo, consultar: consultarBitcoin, mostrar: [btc.mostrar],
        },
        {
          intervalo: 3_600_000, somenteVisivel: true, consultar: LicinIndiceMedo.consultar, mostrar: [mostrarMedo],
        },
        {
          intervalo: intervaloIbov, consultar: consultarIbovespa, mostrar: [ibov.mostrar],
        },
        {
          intervalo: intervaloIbov, somenteVisivel: true, consultar: consultarCopom, mostrar: [mostrarProbabilidades],
        },
        {
          intervalo: intervaloIbov,
          somenteVisivel: true,
          async consultar() {
            try {
              const dados = await carregarSelic();
              mostrarAgenda(dados);
              const ultimo = dados.pontos.at(-1);
              return { preco: ultimo.preco, data: new Date(ultimo.tempo), fonte: dados.fonte, diaria: true,
                referencia: 'Meta anual definida pelo Copom', variacao: null, detalhes: [] };
            } catch (erro) {
              mostrarAgenda(leituraSelic?.dados ?? { reunioes: [] });
              throw erro;
            }
          },
          mostrar: [selic.mostrar],
        },
      );
    }

    function exibir(serie) {
      const estado = navigator.onLine === false ? 'offline' : serie.erro ? 'erro' : 'normal';
      serie.mostrar.forEach(mostrar => mostrar(serie.dado, estado, serie.consultaEm));
    }
    async function atualizarSerie(serie, reconectou) {
      if (serie.somenteVisivel && painel.closest('[data-pagina]')?.hidden) return;
      const agora = Date.now();
      // Um fechamento só muda uma vez por pregão e tem cota pública de consultas.
      const aguardar = reconectou && (serie.intervalo === intervalo || !serie.dado) ? 0 :
        serie.intervalo === intervalo ? 50_000 : serie.intervalo;
      if (serie.carregando || agora - (serie.consultaEm ?? -Infinity) < aguardar) return;
      serie.consultaEm = agora;
      serie.carregando = true;
      try {
        const novo = await serie.consultar(serie.dado);
        serie.erro = Boolean(serie.dado && novo.data < serie.dado.data);
        if (!serie.erro) serie.dado = novo;
      } catch {
        serie.erro = true;
      } finally {
        serie.carregando = false;
        exibir(serie);
      }
    }
    function atualizar(reconectou = false) {
      for (const grafico of graficos) void grafico.atualizar();
      if (navigator.onLine === false) {
        series.forEach(exibir);
        return;
      }
      if (!document.hidden) void Promise.all(series.map(serie => atualizarSerie(serie, reconectou)));
    }
    document.addEventListener('visibilitychange', () => atualizar());
    window.addEventListener('online', () => {
      series.forEach(exibir);
      atualizar(true);
    });
    window.addEventListener('offline', () => atualizar());
    const pagina = painel?.closest('[data-pagina]');
    if (pagina) new MutationObserver(() => atualizar()).observe(pagina, { attributes: true, attributeFilter: ['hidden'] });
    setInterval(atualizar, intervalo);
    setTimeout(atualizar, 0);
  }

  globalThis.LicinMercadoGlobal = Object.freeze({ iniciar });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, { once: true });
  else iniciar();
})();
