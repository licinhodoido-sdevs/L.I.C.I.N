(() => {
  'use strict';

  const codigoValido = /^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/;
  const normalizar = texto => texto.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
  const catalogos=new Map(), pedidos=new Map();
  const fontes={acao:['stock',null],bdr:['bdr','bdr'],fii:['fund','fii'],etf:['fund','etf'],etf_rf:['fund','etf']};
  const nomes={acao:'Ações e units da B3',bdr:'BDRs',fii:'FIIs',etf:'ETFs',etf_rf:'ETFs'};

  async function carregarCatalogo(categoria) {
    const [tipo,subtipo]=fontes[categoria];
    const url=new URL('https://brapi.dev/api/quote/list');
    url.searchParams.set('type',tipo);
    if(subtipo)url.searchParams.set('subType',subtipo);
    const resposta = await fetch(url, {
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(10000),
    });
    if (!resposta.ok) throw new Error('Catálogo indisponível.');
    const { stocks } = await resposta.json();
    if (!Array.isArray(stocks)) throw new Error('Catálogo inválido.');

    const ativos = new Map();
    for (const ativo of stocks) {
      const { stock: codigo, name: nome, type, subType } = ativo ?? {};
      if (type !== tipo || (subtipo && subType !== subtipo) || typeof codigo !== 'string' || !codigoValido.test(codigo) ||
          typeof nome !== 'string' || !nome.trim() || ativos.has(codigo)) continue;
      ativos.set(codigo, { codigo, nome: nome.trim(), busca: normalizar(nome) });
    }
    if (!ativos.size) throw new Error('Catálogo vazio.');
    return [...ativos.values()];
  }

  function buscar(texto,catalogo) {
    const termo = normalizar(texto);
    const codigos = [], nomes = [];
    let exato;
    for (const ativo of catalogo) {
      if (ativo.codigo === termo) exato = ativo;
      else if (ativo.codigo.startsWith(termo)) codigos.push(ativo);
      else if (ativo.busca.includes(termo)) nomes.push(ativo);
    }
    return [...(exato ? [exato] : []), ...codigos, ...nomes].slice(0, 8);
  }

  function ligar(campo) {
    const entrada = campo.querySelector('input');
    const lista = campo.querySelector('ul');
    const estado = campo.querySelector('p');
    let ativo = -1;
    let aberto = false;
    const categoria=()=>Object.hasOwn(fontes,campo.dataset.categoriaBusca)?campo.dataset.categoriaBusca:'acao';

    function status(mensagem) {
      estado.textContent = mensagem;
      estado.hidden = !mensagem;
    }

    function exibirLista(visivel) {
      lista.hidden = !visivel;
      entrada.setAttribute('aria-expanded', String(visivel));
      entrada.removeAttribute('aria-activedescendant');
      ativo = -1;
    }

    function fechar() {
      aberto = false;
      exibirLista(false);
      status('');
    }

    function renderizar() {
      const cat=categoria();
      lista.setAttribute('aria-label',nomes[cat]);
      const opcoes = buscar(entrada.value,catalogos.get(cat)??[]).map(({ codigo, nome }, indice) => {
        const item = document.createElement('li');
        item.id = `${lista.id}-${indice}`;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', 'false');
        item.dataset.codigo = codigo;
        const simbolo = document.createElement('strong');
        simbolo.textContent = codigo;
        const descricao = document.createElement('span');
        descricao.textContent = nome;
        item.append(simbolo, descricao);
        return item;
      });
      lista.replaceChildren(...opcoes);
      exibirLista(Boolean(opcoes.length));
      status(opcoes.length ? '' : 'Nenhum resultado. Você pode digitar o código na B3.');
    }

    async function abrir() {
      if (entrada.matches(':disabled')) return;
      aberto = true;
      const cat=categoria();
      if (catalogos.has(cat)) {renderizar();return;}
      status('Carregando ativos…');
      if(!pedidos.has(cat))pedidos.set(cat,carregarCatalogo(cat).then(dados=>catalogos.set(cat,dados)).finally(()=>pedidos.delete(cat)));
      try {
        await pedidos.get(cat);
        if(aberto&&cat===categoria())renderizar();
      } catch {
        if(aberto&&cat===categoria())status('Lista indisponível. Você pode digitar o código na B3.');
      }
    }

    function selecionar(item) {
      entrada.value = item.dataset.codigo;
      fechar();
    }

    entrada.addEventListener('focus', abrir);
    entrada.addEventListener('click', () => { if (!aberto) abrir(); });
    entrada.addEventListener('input', abrir);
    entrada.addEventListener('blur', fechar);
    entrada.closest('dialog').addEventListener('close', fechar);
    entrada.closest('form')?.elements.classe?.addEventListener('change',fechar);
    lista.addEventListener('mousedown', evento => evento.preventDefault());
    lista.addEventListener('click', evento => {
      const item = evento.target.closest('[role="option"]');
      if (item) selecionar(item);
    });
    entrada.addEventListener('keydown', evento => {
      if (evento.isComposing) return;
      if (evento.key === 'Escape' && aberto) {
        evento.preventDefault();
        evento.stopPropagation();
        fechar();
      } else if (evento.key === 'Enter' && ativo >= 0) {
        evento.preventDefault();
        selecionar(lista.children[ativo]);
      } else if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
        evento.preventDefault();
        if (!aberto) abrir();
        if (lista.hidden) return;
        const opcoes = lista.children;
        opcoes[ativo]?.setAttribute('aria-selected', 'false');
        const passo = evento.key === 'ArrowDown' ? 1 : -1;
        ativo = ativo === -1 && passo === -1 ? opcoes.length - 1 :
          (ativo + passo + opcoes.length) % opcoes.length;
        opcoes[ativo].setAttribute('aria-selected', 'true');
        entrada.setAttribute('aria-activedescendant', opcoes[ativo].id);
        opcoes[ativo].scrollIntoView({ block: 'nearest' });
      }
    });
  }

  document.querySelectorAll('[data-busca-ativo]').forEach(ligar);
})();
