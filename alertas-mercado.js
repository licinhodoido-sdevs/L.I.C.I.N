(() => {
  'use strict';

  const formatoData = /^\d{4}-\d{2}-\d{2}$/;
  const textoData = iso => iso.split('-').reverse().join('/');
  const intervalo = 60_000;

  function elemento(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto) el.textContent = texto;
    return el;
  }

  function fonteOficial(texto) {
    try {
      const url = new URL(texto);
      return url.protocol === 'https:' && !url.username && !url.password &&
        (url.hostname === 'rad.cvm.gov.br' || url.hostname === 'www.rad.cvm.gov.br') ? url.href : null;
    } catch {
      return null;
    }
  }

  function listaAlertas(alertas) {
    const lista = elemento('ol', 'am-lista');
    for (const alerta of alertas) {
      const item = elemento('li');
      const cabe = elemento('p', 'am-contexto');
      const data = elemento('time', '', textoData(alerta.data));
      data.dateTime = alerta.data;
      cabe.append(elemento('span', '', alerta.categoria), data);
      const empresa = elemento('p', 'am-empresa', alerta.empresa);
      const frase = elemento('p', 'am-titulo', alerta.titulo);
      const detalhes = elemento('details', 'am-detalhes');
      const fonte = elemento('a', 'text-link', 'Abrir comunicado oficial');
      fonte.href = alerta.url;
      fonte.target = '_blank';
      fonte.rel = 'noopener noreferrer';
      detalhes.append(elemento('summary', '', 'Detalhes'), fonte);
      item.append(cabe, empresa, frase, detalhes);
      lista.append(item);
    }
    return lista;
  }

  function iniciar() {
    const painel = document.querySelector('[data-licin-alertas-mercado]');
    if (!painel) return;
    const resumo = document.querySelector('[data-licin-alertas-mercado-resumo]');
    const titulo = elemento('h2', '', 'Alertas de mercado');
    const status = elemento('p', 'am-status', 'Buscando alertas…');
    const corpo = elemento('div');
    let leitura;
    let carregando = false;
    let assinatura;
    painel.classList.add('cartao', 'am-painel');
    titulo.id = 'alertas-mercado-titulo';
    painel.setAttribute('aria-labelledby', titulo.id);
    status.setAttribute('role', 'status');
    painel.replaceChildren(titulo, status, corpo);

    function estado(problema) {
      const recorte = leitura ? 'Comunicados catalogados até ' + textoData(leitura.dadosAte) + '.' : '';
      const texto = [recorte, problema].filter(Boolean).join(' ');
      if (status.textContent !== texto) status.textContent = texto;
    }

    function renderizar(dados) {
      const alertas = dados.alertas.slice(0, 24).flatMap(item => {
        const url = fonteOficial(item?.url);
        if (!url || !formatoData.test(item.data) || !['empresa', 'categoria', 'titulo'].every(campo => typeof item[campo] === 'string' && item[campo].trim())) return [];
        return [{ ...item, url }];
      });
      const novos = JSON.stringify(alertas);
      if (novos === assinatura) return;
      assinatura = novos;
      corpo.replaceChildren();
      if (resumo) {
        resumo.replaceChildren();
        resumo.hidden = !alertas.length;
        if (alertas.length) {
          const atalho = elemento('a', 'am-atalho', 'Alertas de mercado');
          atalho.href = '#acompanhamento';
          resumo.append(atalho);
        }
      }
      if (!alertas.length) {
        corpo.append(elemento('p', 'am-status', 'Nenhum alerta neste recorte.'));
        return;
      }
      corpo.append(listaAlertas(alertas.slice(0, 4)));
      if (alertas.length > 4) {
        const mais = elemento('details', 'am-mais');
        mais.append(elemento('summary', '', 'Mais alertas'), listaAlertas(alertas.slice(4)));
        corpo.append(mais);
      }
    }

    async function atualizar() {
      if (carregando || document.hidden) return;
      if (!navigator.onLine) {
        estado('Sem internet.');
        return;
      }
      carregando = true;
      try {
        const resposta = await fetch('dados/alertas-mercado.json', {
          cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(8000),
        });
        if (!resposta.ok) throw new Error('Alertas indisponíveis.');
        const dados = await resposta.json();
        if (!formatoData.test(dados.dadosAte) || !Array.isArray(dados.alertas)) throw new Error('Formato inválido.');
        leitura = dados;
        renderizar(dados);
        estado(navigator.onLine ? '' : 'Sem internet.');
      } catch {
        estado(navigator.onLine ? 'Consulta indisponível agora.' : 'Sem internet.');
      } finally {
        carregando = false;
      }
    }

    document.addEventListener('visibilitychange', atualizar);
    window.addEventListener('online', atualizar);
    window.addEventListener('offline', () => estado('Sem internet.'));
    setInterval(atualizar, intervalo);
    atualizar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, { once: true });
  else iniciar();
})();
