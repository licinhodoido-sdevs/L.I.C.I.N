(function(raiz) {
  'use strict';

  const iso = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
  const tickerValido = t => typeof t === 'string' && /^[A-Z]{4}[0-9]{1,2}$/.test(t);
  const centavos = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
  const percentual = new Intl.NumberFormat('pt-BR', { style:'percent', maximumFractionDigits:1 });
  const dataBR = d => d.split('-').reverse().join('/');
  const dataAtras = (d,n) => new Date(Date.parse(d+'T12:00:00Z')-n*86_400_000).toISOString().slice(0,10);

  function referencia(pontos, ate, evento) {
    if (!iso(ate)) return null;
    const inicio = dataAtras(ate,365);
    const desde = iso(evento) && evento > inicio ? evento : inicio;
    const datas = new Map(pontos.filter(p => Array.isArray(p) && iso(p[0]) && p[0] >= desde &&
      p[0] <= ate && Number.isFinite(p[1]) && p[1] > 0));
    const historico = [...datas].sort(([a],[b])=>a.localeCompare(b));
    if (historico.length < 2) return null;
    const [dataUltimo,ultimo] = historico.at(-1);
    const [dataPico,pico] = historico.reduce((a,b)=>b[1] >= a[1] ? b : a);
    return { dataPico, pico, dataUltimo, ultimo, queda:ultimo/pico-1, iniciadoPorEvento:desde!==inicio };
  }
  function peso(valor, totalCentavos) {
    return Number.isFinite(valor) && valor >= 0 && Number.isFinite(totalCentavos) && totalCentavos > 0
      ? valor*100/totalCentavos : null;
  }
  function acimaDoLimite(peso, digitado) {
    const limite = Number(digitado);
    return Number.isFinite(peso) && Number.isFinite(limite) && limite > 0 && limite <= 100 && peso > limite / 100;
  }
  function fonteOficial(url) {
    try {
      const u = new URL(url);
      return (!u.username && !u.password && /^https?:$/.test(u.protocol) && /(?:^|\.)cvm\.gov\.br$/i.test(u.hostname))
        ? u.href.replace(/^http:/,'https:') : null;
    } catch { return null; }
  }
  function balanco(base,ticker,hoje) {
    const empresa = base?.empresas?.[base?.tickers?.[ticker]];
    const periodos = Array.isArray(empresa?.periodos) ? empresa.periodos : [];
    return periodos.filter(p=>iso(p?.fim) && p.fim <= hoje && (!p.entregueEm || (iso(p.entregueEm) && p.entregueEm <= hoje)) &&
      fonteOficial(p.documento)).sort((a,b)=>b.fim.localeCompare(a.fim) || (b.entregueEm??'').localeCompare(a.entregueEm??''))[0] ?? null;
  }

  function montar({ painel, hoje, abrirEmpresa }) {
    const limite = painel.querySelector('[data-limite-peso]');
    const lista = painel.querySelector('[data-revisar-lista]');
    const caixaEl = painel.querySelector('[data-revisar-caixa]');
    const status = painel.querySelector('[data-revisar-status]');
    const pacotes = new Map();
    let base, resultado = new Map(), busca, consulta = 0, chave = '', resumo = null;
    let aberto = false, conectado = false, ativos = [], operacoes = [], leitura = 'inicial';

    function ler(caminho) {
      return fetch(caminho,{ credentials:'omit', signal:AbortSignal.timeout(10000), referrerPolicy:'no-referrer' })
        .then(r=>{if(!r.ok) throw new Error('Fonte indisponível.'); return r;});
    }
    function pacote(ano,letra) {
      const k = ano+'/'+letra, anterior = pacotes.get(k);
      if (anterior) return anterior;
      const linha = ler('dados/fechamentos/'+k+'.gz.b64').then(r=>r.text()).then(txt=>
        new Response(new Blob([Uint8Array.from(atob(txt),c=>c.charCodeAt(0))]).stream()
          .pipeThrough(new DecompressionStream('gzip'))).json())
        .catch(()=>{pacotes.delete(k); return null;});
      pacotes.set(k,linha);
      return linha;
    }
    function texto(tag, conteudo, classe) {
      const n=document.createElement(tag); n.textContent=conteudo;
      if (classe) n.className=classe;
      return n;
    }
    function mostrar() {
      painel.hidden = !conectado;
      const caixa = resumo?.linhas?.find(l=>l.chave==='caixa')?.valor;
      caixaEl.textContent = caixa == null ? 'Caixa tático não informado' : 'Caixa tático: '+centavos.format(caixa/100);
      status.textContent = !ativos.length ? 'Nenhuma posição em ações em aberto.' :
        leitura==='carregando' ? 'Buscando fechamentos da B3 e balanços da CVM…' :
        resumo?.total == null ? 'O peso depende do patrimônio completo no Balanceamento.' : '';
      const dados = ativos.map(p=>({ p, ref:resultado.get(p.ticker), b:balanco(base,p.ticker,hoje), peso:peso(p.valor,resumo?.total) }));
      dados.sort((a,b)=>(a.ref?.queda ?? Infinity)-(b.ref?.queda ?? Infinity)||a.p.ticker.localeCompare(b.p.ticker));
      const corpo = dados.map(({p,ref,b,peso})=>{
        const li=texto('li','');
        const titulo = texto('a',p.ticker,'text-link');
        titulo.href = '#acompanhamento';
        titulo.setAttribute('aria-label','Analisar '+p.ticker);
        titulo.addEventListener('click', e=>{
          if (!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey&&abrirEmpresa(p.ticker)) e.preventDefault();
        });
        const info=texto('dl','');
        const campo=(nome,valor,classe)=>{info.append(texto('dt',nome),texto('dd',valor,classe));};
        const excedeu = acimaDoLimite(peso,limite.value);
        campo('Peso no patrimônio',peso == null ? 'Sem dados' : percentual.format(peso));
        if(excedeu) campo('Alerta de peso','Acima do seu limite','negativo');
        campo('Queda desde o pico',ref == null ? 'Sem histórico suficiente' : percentual.format(ref.queda),ref?.queda<0?'negativo':'');
        if (ref) campo('Fechamentos', 'Pico em '+dataBR(ref.dataPico)+' · último em '+dataBR(ref.dataUltimo)+(ref.iniciadoPorEvento?' · desde o último evento registrado':''));
        campo('Último balanço na CVM',b == null?'Sem documento disponível':dataBR(b.fim));
        if (b) {
          const a=texto('a','Abrir balanço','text-link');
          a.href=fonteOficial(b.documento); a.target='_blank'; a.rel='noopener noreferrer';
          info.lastChild.append(' · ',a);
        }
        li.append(titulo,info);
        return li;
      });
      // A cotação atualiza em segundo plano; não remova o link enquanto ele tiver foco.
      if (!lista.contains(document.activeElement)) lista.replaceChildren(...corpo);
    }
    function buscar() {
      if (!aberto || !conectado || !ativos.length || !navigator.onLine) { mostrar(); return; }
      const eventos=operacoes.filter(op=>op.classe==='evento_acao').map(op=>[op.ticker,op.destino,op.tipo,op.data].join(':')).sort().join(',');
      const proximos=ativos.map(p=>p.ticker).sort().join(',')+'|'+eventos;
      if (chave===proximos && busca) { mostrar(); return; }
      chave=proximos;
      resultado=new Map();
      leitura='carregando';
      mostrar();
      const contador=++consulta;
      const selecionados=ativos.map(p=>p.ticker);
      const ano=Number(hoje.slice(0,4));
      const letras=[...new Set(selecionados.map(t=>t[0]))];
      const pacotes=Promise.all([ano-1,ano].flatMap(a=>letras.map(letra=>pacote(a,letra))));
      const empresas=base ? Promise.resolve(base) : ler('dados/empresas.json').then(r=>r.json()).catch(()=>null);
      busca=Promise.all([pacotes,empresas]).then(([arquivos,empresas])=>{
        if (contador!==consulta) return;
        base=empresas;
        for (const ticker of selecionados) {
          const evento=operacoes.filter(op=>op.classe==='evento_acao' &&
            ['grupamento','bonificacao','desdobramento','troca_codigo'].includes(op.tipo) &&
            (op.ticker===ticker||op.destino===ticker) && iso(op.data) && op.data<=hoje)
            .map(op=>op.data).sort().at(-1);
          resultado.set(ticker,referencia(arquivos.flatMap(a=>a?.[ticker]??[]),hoje,evento));
        }
        leitura='pronto';
        if (!base || !arquivos.some(Boolean)) busca=null;
        mostrar();
      });
    }
    limite.addEventListener('input',mostrar);
    lista.addEventListener('focusout',()=>setTimeout(mostrar,0));
    return Object.freeze({
      abrir() { aberto=true; buscar(); },
      atualizar({ ativa, posicoes, acoes, balanceamento }) {
        if (balanceamento!==undefined) resumo=balanceamento;
        if (ativa!==undefined) conectado=ativa;
        if (posicoes) ativos=posicoes.filter(p=>p.quantidade>0&&tickerValido(p.ticker));
        if (acoes) operacoes=acoes;
        if (!conectado) { consulta++; chave=''; busca=null; resumo=null; resultado=new Map(); limite.value=''; }
        if (aberto) buscar();
      },
    });
  }
  const api=Object.freeze({referencia,peso,balanco,acimaDoLimite,montar});
  if (typeof module==='object' && module.exports) module.exports=api;
  else raiz.LicinOportunidades=api;
})(globalThis);
