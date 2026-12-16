(() => {
  'use strict';

  const recebidos = globalThis.LicinRecebidos ?? (typeof require==='function' ? require('./recebidos.js') : null);
  const rendimento = globalThis.LicinRendaProventos ?? (typeof require==='function' ? require('./renda-proventos.js') : null);
  const taxaProventos = new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:2});
  const tiposDisponiveis = ['Dividendo', 'JCP'];
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const moedaUnitario = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 8 });
  const nomesMes = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
  const mesesAno = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const dataBR = iso => iso.split('-').reverse().join('/');
  const diasEntre = (inicio, fim) => (Date.parse(fim) - Date.parse(inicio)) / 86400000;
  function centavosExatos(evento) {
    const unidades = BigInt(Math.round(evento.valorPorAcao * 1e8));
    return (unidades * BigInt(evento.quantidadeElegivel) + 500000n) / 1000000n;
  }
  const totalBrutoCentavos = evento => Number(centavosExatos(evento));
  const formatarCentavos = centavos => moeda.format(`${centavos / 100n}.${String(centavos % 100n).padStart(2, '0')}`);
  const valorBruto = evento => formatarCentavos(centavosExatos(evento));

  const fonteCemigJcp15 = 'https://ri.cemig.com.br/docs/Aviso-aos-Acionistas-Cemig-2026-12-14-zFn6kzBP.pdf';
  const fonteIsaJcp22 = 'https://ri.isaenergiabrasil.com.br/pt/informacoes-financeiras/remuneracao-aos-acionistas';
  function aliquotaJcp(evento) {
    if (evento.tipo !== 'JCP' || evento.oficial !== true) return null;
    if (/^CMIG[34]$/.test(evento.ticker) && evento.aprovadoEm?.startsWith('2025-') &&
        evento.pagamento === '2026-12-30' && evento.fonteRi === fonteCemigJcp15) return 150n;
    // O RI aponta duas datas de aprovação divergentes para essa parcela, ambas
    // em dezembro de 2026; não inferimos o dia da aprovação.
    if (!evento.aprovadoEm && /^ISAE[34]$/.test(evento.ticker) && evento.dataCom==='2026-12-10' &&
        evento.pagamento==='2026-12-22' && evento.valorPorAcao===.302575 && evento.fonteRi===fonteIsaJcp22) return 175n;
    return evento.aprovadoEm?.startsWith('2026-') && evento.pagamento.startsWith('2026-') ? 175n : null;
  }
  function centavosComFator(evento, fator) {
    const unidades = BigInt(Math.round(evento.valorPorAcao * 1e8));
    return (unidades * BigInt(evento.quantidadeElegivel) * fator + 500000000n) / 1000000000n;
  }
  function irrfJcpEstimado(evento) {
    const aliquota = aliquotaJcp(evento);
    return aliquota == null ? null : centavosComFator(evento, aliquota);
  }

  function resumoAnual(direitos, ano) {
    const meses = mesesAno.map(mes => ({ mes, Dividendo: 0n, JCP: 0n }));
    const totais = { Dividendo: 0n, JCP: 0n };
    const pagamentos = direitos.filter(evento => evento.pagamento.slice(0, 4) === String(ano));
    for (const evento of pagamentos) {
      const mes = Number(evento.pagamento.slice(5, 7)) - 1;
      const centavos = centavosExatos(evento);
      meses[mes][evento.tipo] += centavos;
      totais[evento.tipo] += centavos;
    }
    return { meses, totais, pagamentos };
  }

  function resumoCreditos(entradas, ano) {
    const {anos,itens,totais} = recebidos.resumo(entradas,ano);
    const meses = mesesAno.map(()=>({Dividendo:0n,JCP:0n}));
    for(const e of itens) {
      const mes = meses[Number(e.data.slice(5,7))-1];
      mes[e.tipo] = (mes[e.tipo] ?? 0n) + BigInt(Math.round(e.valorRecebido*100));
    }
    return {anos,itens,meses,totais:Object.fromEntries(Object.entries(totais).map(([tipo,n])=>[tipo,BigInt(n)]))};
  }

  function obterDireitos(anuncios, quantidadeNaData) {
    return anuncios.map(evento => ({
      ...evento,
      quantidadeElegivel: quantidadeNaData
        ? quantidadeNaData(evento.ticker, evento.dataCom)
        : evento.quantidadeElegivel,
    })).filter(evento => evento.quantidadeElegivel > 0)
      .sort((a, b) => a.pagamento.localeCompare(b.pagamento));
  }

  function calcularAvisos(agenda, referencia, { dias = 7, tipos = tiposDisponiveis, lidos = new Set() } = {}) {
    return obterDireitos(agenda).map(evento => ({
      ...evento,
      diasAte: diasEntre(referencia, evento.pagamento),
      lido: lidos.has(evento.id),
    })).filter(evento => tipos.includes(evento.tipo) && evento.diasAte >= 0 && evento.diasAte <= dias);
  }

  function quando(dias) {
    if (dias === 0) return 'Hoje';
    if (dias === 1) return 'Amanhã';
    return 'Em ' + dias + ' dias';
  }

  function calendario(iso) {
    const mes = nomesMes.format(new Date(iso)).replace('.', '');
    return `<time class="av-data" datetime="${iso}" aria-label="${dataBR(iso)}">
      <span>${mes}</span><strong>${iso.slice(-2)}</strong></time>`;
  }

  function resumoEvento(evento) {
    return `<li class="av-linha">
      ${calendario(evento.pagamento)}
      <div class="av-ident"><strong>${evento.ticker}</strong><small>${evento.tipo}</small></div>
      <span class="av-valor">${valorBruto(evento)}</span>
    </li>`;
  }

  function fonteEmissor(evento) {
    try {
      const url = new URL(evento.fonteRi);
      return url.protocol === 'https:' && !url.username && !url.password
        ? url.href.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
        : null;
    } catch { return null; }
  }

  function linhaAgenda(evento, situacao = '', referencia = '') {
    const fonte = fonteEmissor(evento);
    const ex = evento.dataExRi;
    const dataExConfirmada = fonte && /^\d{4}-\d{2}-\d{2}$/.test(ex) && ex > evento.dataCom && ex <= evento.pagamento &&
      Number.isFinite(Date.parse(ex)) && new Date(ex).toISOString().slice(0,10) === ex;
    const retencao = irrfJcpEstimado(evento);
    const imposto = retencao != null
      ? '<small>IRRF estimado: ' + formatarCentavos(retencao) + (aliquotaJcp(evento) === 150n ? ' (15%, conforme aviso da Cemig)</small>' : ' (17,5%, hipótese de crédito em 2026)</small>') +
        '<small>Líquido estimado: ' + formatarCentavos(centavosComFator(evento,1000n-aliquotaJcp(evento))) + '</small>'
      : '<small>IRRF a confirmar no informe do emissor</small>';
    return `<li class="av-linha av-linha-agenda">
      ${calendario(evento.pagamento)}
      <div class="av-ident"><strong>${evento.ticker}</strong>
        <small>${evento.tipo} · Data-com ${dataBR(evento.dataCom)}</small>
        <small>${dataExConfirmada ? 'Data-ex ' + dataBR(ex) : 'Data-ex não confirmada na fonte consultada'}</small>
        <small>${evento.quantidadeElegivel} ações × ${moedaUnitario.format(evento.valorPorAcao)} por ação</small>
        ${evento.dataCom > referencia && referencia ? '<small>Projeção se mantiver a posição até a data-com</small>' : ''}
        ${imposto}
        ${evento.avisoValor ? '<small>A divulgação também informa um valor atualizado por ação; confira a fonte.</small>' : ''}
        ${fonte ? '<small><a href="' + fonte + '" target="_blank" rel="noopener noreferrer">Ver divulgação da empresa</a></small>' : ''}
        ${situacao ? `<small>${situacao}</small>` : ''}
      </div><div class="av-total"><small>Valor bruto</small><strong>${valorBruto(evento)}</strong></div>
    </li>`;
  }

  function linhaAviso(evento) {
    const textoBotao = evento.lido ? 'Marcar como não lido' : 'Marcar como lido';
    return `<li class="av-aviso">
      <div class="av-aviso-topo"><strong>${evento.ticker}</strong><span>${quando(evento.diasAte)}</span></div>
      <div>${evento.tipo} · ${valorBruto(evento)} brutos</div>
      <small>Pagamento previsto em ${dataBR(evento.pagamento)}.</small>
      <button type="button" class="av-leitura" data-leitura="${evento.id}" aria-label="${textoBotao} · ${evento.ticker}">${textoBotao}</button>
    </li>`;
  }

  function lista(itens, htmlLinha, mensagemVazia) {
    return itens.length
      ? `<ul class="av-lista">${itens.map(item => htmlLinha(item)).join('')}</ul>`
      : `<p class="av-vazio">${mensagemVazia}</p>`;
  }

  function situacaoPagamento(pagamento, referencia) {
    if (pagamento < referencia) return 'Data prevista já passou · crédito a conferir';
    return pagamento === referencia ? 'Pagamento previsto para hoje' : 'Pagamento futuro previsto';
  }

  function linhaMensal(rotulo, recebido) {
    return `<tr><th scope="row">${rotulo}</th><td>${formatarCentavos(recebido.Dividendo)}</td>
      <td>${formatarCentavos(recebido.JCP)}</td><td>${formatarCentavos(recebido.Reembolso ?? 0n)}</td><td><strong>${formatarCentavos(recebido.Dividendo + recebido.JCP + (recebido.Reembolso ?? 0n))}</strong></td></tr>`;
  }

  function filtrarAgenda(pagamentos,prazos,referencia,{ano='',tipo=''}={}){
    const futuros=pagamentos.filter(e=>e.pagamento>=referencia);
    const abertos=prazos.map(e=>({...e,limites:e.limites.filter(d=>d>=referencia)})).filter(e=>e.limites.length);
    const hoje=Number(referencia.slice(0,4));
    const anos=[...new Set([hoje,hoje+1,hoje+2].map(String)
      .concat(futuros.map(e=>e.pagamento.slice(0,4)),abertos.flatMap(e=>e.limites.map(d=>d.slice(0,4)))))].sort();
    const doTipo=e=>!tipo||e.tipo===tipo;
    const doAno=d=>!ano||d.slice(0,4)===ano;
    return {anos,
      pagamentos:futuros.filter(e=>doTipo(e)&&doAno(e.pagamento)),
      prazos:abertos.filter(doTipo).map(e=>({...e,limites:e.limites.filter(doAno)})).filter(e=>e.limites.length),
    };
  }
  function painelProventos(entradas, direitos, referencia, ano, oficiais) {
    const creditos = recebidos.resumo(entradas).itens.filter(e=>e.data<=referencia);
    const inicio12 = new Date(referencia.slice(0,7)+'-01T00:00:00Z');
    inicio12.setUTCMonth(inicio12.getUTCMonth()-11);
    const piso = inicio12.toISOString().slice(0,10);
    const ultimos = creditos.filter(e=>e.data>=piso);
    const soma = itens=>itens.reduce((n,e)=>n+Math.round(e.valorRecebido*100),0);
    const total12 = soma(ultimos);
    const meses = mesesAno.map((_,i)=>({mes:ano+'-'+String(i+1).padStart(2,'0'),recebido:0,previsto:0,previstoLiquido:0,previsoesSemLiquido:0}));
    const detalhes = [];
    for(const e of creditos) {
      if(!e.data.startsWith(ano+'-')) continue;
      const valor = Math.round(e.valorRecebido*100);
      meses[Number(e.data.slice(5,7))-1].recebido += valor;
      detalhes.push({...e,status:'recebido',valor,data:e.data});
    }
    const dividendosPorEmissor = new Map();
    const chaveEmissor = (ticker, data) => ticker.slice(0,4)+':'+data.slice(0,7);
    function somaDividendo(chave,bruto) {
      dividendosPorEmissor.set(chave, (dividendosPorEmissor.get(chave) ?? 0n) + bruto);
    }
    // Some direitos conhecidos no mês (incluindo passados), além de créditos sem
    // anúncio equivalente. Se não for possível parear, preferimos superestimar o teto.
    const unidadesDoDireito = e=>BigInt(Math.round(e.valorPorAcao*1e8))*BigInt(e.quantidadeElegivel);
    for (const e of direitos) {
      if(e.tipo==='Dividendo') somaDividendo(chaveEmissor(e.ticker,e.pagamento),unidadesDoDireito(e));
    }
    for (const c of creditos) {
      if(c.tipo!=='Dividendo') continue;
      const equivalentes=direitos.filter(e=>e.tipo===c.tipo && e.ticker===c.ticker && e.pagamento===c.data &&
        totalBrutoCentavos(e)===Math.round(c.valorRecebido*100));
      if(equivalentes.length!==1 || creditos.filter(e=>e.tipo===c.tipo && e.ticker===c.ticker && e.data===c.data).length!==1)
        somaDividendo(chaveEmissor(c.ticker,c.data),BigInt(Math.round(c.valorRecebido*100))*1000000n);
    }
    for(const e of direitos) {
      if(!tiposDisponiveis.includes(e.tipo) || e.pagamento < referencia || !e.pagamento.startsWith(ano+'-')) continue;
      const valor = totalBrutoCentavos(e);
      const aliquota = aliquotaJcp(e);
      const avisoCemigExato = /^CMIG[34]$/.test(e.ticker) && e.pagamento === '2026-12-30' &&
        e.fonteRi === fonteCemigJcp15 && e.dataCom === '2026-04-30' && e.aprovadoEm === '2026-04-30' &&
        e.valorPorAcao === .118177943;
      const cobertura = !oficiais || (oficiais.desatualizado !== true &&
        (oficiais.fontes?.[e.ticker]?.estado==='ok' || avisoCemigExato));
      const podeEstimarDividendo = e.tipo==='Dividendo' && e.oficial===true && cobertura && e.pagamento >= '2026-01-01' &&
        dividendosPorEmissor.get(chaveEmissor(e.ticker,e.pagamento)) <= 50000n*100000000n;
      let valorLiquido = aliquota == null ? (podeEstimarDividendo ? valor : null) : Number(centavosComFator(e,1000n-aliquota));
      const creditosNoDia = creditos.filter(c=>c.data===e.pagamento && c.ticker===e.ticker && c.tipo===e.tipo);
      if (creditosNoDia.length) {
        const previsoesNoDia=direitos.filter(d=>d.pagamento===e.pagamento && d.ticker===e.ticker && d.tipo===e.tipo);
        if(creditosNoDia.length===1 && previsoesNoDia.length===1 && valorLiquido!=null &&
          Math.round(creditosNoDia[0].valorRecebido*100)===valorLiquido) continue;
        // Sem identificador de evento, não duplicamos no gráfico uma previsão possivelmente creditada.
        valorLiquido=null;
      }
      const mes=meses[Number(e.pagamento.slice(5,7))-1];
      mes.previsto += valor;
      if(valorLiquido == null) mes.previsoesSemLiquido++;
      else mes.previstoLiquido += valorLiquido;
      detalhes.push({...e,status:'previsto',valor,valorLiquido,data:e.pagamento});
    }
    detalhes.sort((a,b)=>b.data.localeCompare(a.data)||a.ticker.localeCompare(b.ticker));
    return {meses,detalhes,empresas:recebidos.porEmpresa(ultimos,'tudo'),
      resumo:{total12,media12:Math.round(total12/12),totalHistorico:soma(creditos)}};
  }
  const escapePainel = s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const coresPainel = ['#9a3654','#677abf','#369477','#b88543','#896ab5','#bb6271','#3f8496'];
  const brl = n=>moeda.format(n/100);

  function posicionarLeitura(grafico, leitura, botao, barras) {
    if (!botao || leitura.hidden || !grafico.clientWidth) return;
    const area = grafico.getBoundingClientRect();
    const selecionado = botao.getBoundingClientRect();
    const topo = Math.min(...[...barras].map(barra=>barra.getBoundingClientRect().top)) - area.top;
    const margem = 3;
    const largura = leitura.offsetWidth;
    const altura = leitura.offsetHeight;
    const centro = selecionado.left - area.left + selecionado.width / 2;
    const limiteX = Math.max(margem, area.width - largura - margem);
    const limiteY = Math.max(margem, area.height - altura - margem);
    const acima = topo - altura - 4;
    leitura.style.left = Math.max(margem, Math.min(limiteX, centro - largura / 2)) + 'px';
    leitura.style.top = Math.max(margem, Math.min(limiteY, acima >= margem ? acima : topo + 4)) + 'px';
  }

  function renderPainel(painel, modelo, mes, filtro, serieAnual, ano) {
    const {resumo,empresas,detalhes,meses}=modelo;
    painel.querySelector('[data-pv-resumo]').innerHTML =
      [['Média mensal · últimos 12 meses',resumo.media12],['Recebido nos últimos 12 meses',resumo.total12],['Histórico recebido',resumo.totalHistorico]]
        .map(([nome,n])=>'<div><dt>'+nome+'</dt><dd>'+brl(n)+'</dd></div>').join('');
    const pontos=serieAnual??meses;
    const max = Math.max(1,...pontos.map(e=>e.recebido+e.previstoLiquido));
    const barras=painel.querySelector('[data-pv-barras]');
    barras.dataset.modo=serieAnual?'anual':'mensal';
    barras.setAttribute('aria-label',serieAnual?'Anos da carteira':'Meses do ano');
    const valores = (rotulo,e) => [rotulo,'Recebido líquido: '+brl(e.recebido),
      'Falta receber: '+(e.previsoesSemLiquido && !e.previstoLiquido ? 'indisponível' : brl(e.previstoLiquido)),
      ...(e.previsoesSemLiquido ? ['Previsão parcial'] : [])];
    barras.innerHTML = pontos.map((e,i)=>{
      const rotulo=serieAnual?e.ano:mesesAno[i];
      const data=serieAnual?rotulo:e.mes.slice(5)+'/'+e.mes.slice(0,4);
      const titulo=valores(data,e).join(' · ');
      const atributo = serieAnual?'data-pv-ano="'+e.ano+'"':'data-pv-mes="'+e.mes+'"';
      return '<button type="button" class="pv-mes" '+atributo+' aria-pressed="'+(serieAnual?ano===e.ano:mes===e.mes)+'" aria-label="'+titulo+'"><span class="pv-colunas" aria-hidden="true"><i class="pv-barra-recebido" style="--pv-altura:'+(e.recebido/max*100)+'%"></i><i class="pv-barra-previsto" style="--pv-altura:'+(e.previstoLiquido/max*100)+'%"></i></span><span>'+rotulo+'</span></button>';
    }).join('');
    const m=meses.find(e=>e.mes===mes);
    const a=serieAnual?.find(e=>e.ano===ano);
    const leitura=painel.querySelector('[data-pv-valores]');
    leitura.hidden = !a && !m;
    leitura.textContent = a ? valores(ano,a).join('\n') : m ? valores(m.mes.slice(5)+'/'+ano,m).join('\n') : '';
    const ativo=barras.querySelector('[aria-pressed="true"]');
    posicionarLeitura(barras.parentElement,leitura,ativo,ativo?.querySelectorAll('.pv-colunas i'));
    painel.querySelector('[data-pv-parcial]').hidden = !pontos.some(e=>e.previsoesSemLiquido);
    let acumulado=0;
    const cores=empresas.map((e,i)=>{
      const inicio=acumulado;
      acumulado+=(e.fatia*100);
      return coresPainel[i%coresPainel.length]+' '+Math.min(100,inicio)+'% '+(i===empresas.length-1?100:Math.min(100,acumulado))+'%';
    });
    const distrib=painel.querySelector('[data-pv-distrib]');
    distrib.innerHTML=empresas.length ? '<div class="pv-anel" aria-hidden="true" style="--pv-distrib:conic-gradient('+cores.join(',')+')"></div><ul class="pv-lista">'+empresas.map((e,i)=>
      '<li><i style="--pv-cor:'+coresPainel[i%coresPainel.length]+'"></i><span><strong>'+escapePainel(e.nome)+'</strong><small>'+escapePainel(e.tickers.join(' / '))+'</small></span><span>'+taxaProventos.format(e.fatia)+'<small>'+brl(e.total)+'</small></span></li>').join('')+'</ul>' : '<p class="av-contexto">Nenhum crédito confirmado nos últimos 12 meses.</p>';
    painel.querySelector('[data-pv-detalhes]').innerHTML=detalhes.filter(e=>(!mes||e.data.startsWith(mes))&&(!filtro||e.status===filtro)).map(e=>
      '<tr><th scope="row">'+escapePainel(e.ticker)+'</th><td>'+escapePainel(e.tipo)+'</td><td><span class="pv-situacao pv-'+e.status+'">'+(e.status==='recebido'?'Recebido':'Previsto')+'</span></td><td>'+ (e.dataCom?escapePainel(dataBR(e.dataCom)):'—')+'</td><td>'+escapePainel(dataBR(e.data))+'</td><td>'+(e.quantidadeElegivel??'—')+'</td><td>'+(e.status==='previsto'?brl(e.valor):'—')+'</td><td>'+(e.status==='previsto'?(e.valorLiquido==null?'Indisponível':brl(e.valorLiquido)):'—')+'</td><td>'+(e.status==='recebido'?brl(e.valor):'—')+'</td></tr>').join('') ||
      '<tr><td colspan="9">Nenhum lançamento para o filtro selecionado.</td></tr>';
  }

  function montar({ agenda, painel, contador, resumo, dataReferencia, quantidadeNaData, obterAnuncios, obterRecebidos = () => [], obterOperacoes = () => [] }) {
    const lidos = new Set();
    let oficiais = null;
    let baseRendimento, creditosRendimento;
    const rendimentos = new Map();
    agenda.innerHTML = `<section class="av-agenda av-anual">
      <div class="av-cabecalho-anual"><h2>Proventos por ano</h2>
        <label class="av-filtro">Ano do pagamento <select name="av-ano"></select></label>
      </div>
      <p class="av-contexto">Só entram no total os pagamentos que constam como creditados no extrato.</p>
      <p data-av-rendimento class="av-rendimento" aria-live="polite"></p>
      <p class="av-contexto">Percentual = proventos creditados (dividendos, JCP e reembolsos) ÷ média diária do custo das ações no período. Não inclui valorização e não é uma previsão.</p>
      <section class="pv-painel" aria-labelledby="pv-titulo">
        <h3 id="pv-titulo">Visão dos proventos</h3>
        <p class="av-contexto">O resumo e a distribuição usam somente créditos confirmados. O gráfico e a tabela seguem o ano selecionado acima.</p>
        <dl class="pv-resumo" data-pv-resumo></dl>
        <div class="pv-grade">
          <div class="pv-bloco"><div class="pv-evolucao"><h4>Evolução de proventos</h4><label class="av-filtro">Período
            <select name="pv-modo"><option value="mensal">Mensal</option><option value="anual">Anual</option></select></label></div>
            <p class="pv-legenda"><span>Recebido líquido</span><span>Falta receber (líquido estimado)</span></p>
            <div class="pv-grafico">
              <div class="pv-barras" data-pv-barras aria-label="Meses do ano"></div>
              <div class="pv-leitura" data-pv-valores role="status" hidden></div>
            </div><p class="av-contexto pv-parcial" data-pv-parcial hidden>Previsão parcial: o gráfico não inclui pagamentos sem estimativa líquida. Consulte os valores brutos na tabela.</p>
          </div>
          <div class="pv-bloco"><h4>Distribuição por empresa · últimos 12 meses</h4>
            <div class="pv-distrib" data-pv-distrib></div>
          </div>
        </div>
        <div class="pv-filtros"><h4>Detalhes dos proventos</h4>
          <label class="av-filtro">Mês <select name="pv-filtro-mes"><option value="">Todos os meses</option></select></label>
          <label class="av-filtro">Situação <select name="pv-filtro"><option value="">Todas</option><option value="recebido">Recebidos</option><option value="previsto">Previstos</option></select></label>
        </div>
        <div class="av-rolagem" tabindex="0" role="region" aria-label="Detalhes dos proventos">
          <table class="av-mensal pv-tabela"><thead><tr><th scope="col">Ativo</th><th scope="col">Tipo</th><th scope="col">Situação</th><th scope="col">Data-com</th><th scope="col">Pagamento</th><th scope="col">Qtd.</th><th scope="col">Bruto previsto</th><th scope="col">Líquido previsto</th><th scope="col">Líquido recebido</th></tr></thead><tbody data-pv-detalhes></tbody></table>
        </div>
        <p class="av-contexto">Falta receber é o líquido estimado dos pagamentos ainda previstos. Nos dividendos, a estimativa supõe pessoa física residente e considera apenas os pagamentos conhecidos no app. O crédito pode divergir por centavos, arredondamento ou IRRF. Anúncios sem dia confirmado aparecem em Próximos pagamentos.</p>
      </section>
      <details class="av-detalhes"><summary>Comparar anos</summary>
        <div class="av-rolagem"><table class="av-mensal"><thead><tr><th>Ano</th><th>Proventos recebidos</th><th>Custo médio</th><th>% sobre o custo</th></tr></thead><tbody data-av-comparacao></tbody></table></div>
      </details>
      <div class="av-rolagem" tabindex="0" role="region" aria-label="Proventos mensais">
        <table class="av-mensal"><thead><tr><th scope="col">Mês</th><th scope="col">Dividendos recebidos</th>
          <th scope="col">JCP recebido</th><th scope="col">Reembolsos</th><th scope="col">Total recebido</th></tr></thead>
          <tbody data-av-meses></tbody><tfoot data-av-totais></tfoot>
        </table>
      </div>
      <details class="av-detalhes"><summary>Recebidos por empresa <span data-av-empresas-contagem></span></summary>
        <p class="av-contexto">Fatia do total de dividendos, JCP e reembolsos creditados no ano selecionado. Não inclui pagamentos previstos.</p>
        <p class="av-contexto" data-av-empresas-vazio hidden>Nenhum crédito registrado nesse ano.</p>
        <div class="av-rolagem" role="region" aria-label="Recebidos por empresa" tabindex="0" data-av-empresas-wrap>
          <table class="av-mensal"><thead><tr><th scope="col">Empresa</th><th scope="col">Dividendos</th><th scope="col">JCP</th><th scope="col">Reembolsos</th>
            <th scope="col">Total recebido</th><th scope="col">Fatia do total</th></tr></thead><tbody data-av-empresas></tbody></table>
        </div>
      </details>
      <details class="av-detalhes"><summary>Créditos do ano <span data-av-contagem></span></summary>
        <div data-av-creditos></div>
      </details>
    </section><section class="av-agenda">
      <h2>Próximos pagamentos</h2>
      <p class="av-contexto">Pagamentos previstos a partir de ${dataBR(dataReferencia)}</p>
      <div class="av-agenda-filtros">
        <label class="av-filtro">Ano <select name="av-agenda-ano"><option value="">Todos os anos</option></select></label>
        <label class="av-filtro">Tipo de provento
          <select name="av-agenda-tipo"><option value="">Todos</option><option value="Dividendo">Dividendos</option><option value="JCP">JCP</option></select>
        </label>
      </div><div data-agenda-lista aria-live="polite"></div><div data-av-prazos></div>
      <details class="av-detalhes"><summary>Detalhes dos dados</summary>
        <p data-av-auto class="av-contexto"></p>
        <p class="av-contexto">As previsões são brutas. Confirme datas, IRRF e valores no informe do emissor. <a href="https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp224.htm" target="_blank" rel="noopener">Regra do JCP</a> · <a href="https://www.planalto.gov.br/ccivil_03/leis/l9250compilado.htm" target="_blank" rel="noopener">Regra dos dividendos</a></p>
      </details>
    </section>`;
    painel.innerHTML = `<div class="av-painel">
      <fieldset class="av-preferencias"><legend>Receber avisos de pagamento</legend>
        <div class="av-tipos">
          <label><input type="checkbox" value="Dividendo" checked> Dividendos</label>
          <label><input type="checkbox" value="JCP" checked> JCP</label>
        </div>
        <label class="av-filtro">Antecedência
          <select name="av-prazo">
            <option value="0">No dia do pagamento</option><option value="7" selected>Até 7 dias antes</option><option value="30">Até 30 dias antes</option>
          </select>
        </label>
      </fieldset>
      <p data-status class="av-contexto" role="status"></p><div data-avisos-lista></div></div>`;

    const seletorAno = agenda.querySelector('[name="av-ano"]');
    const painelProvs = agenda.querySelector('.pv-painel');
    const modoPainel = painelProvs.querySelector('[name="pv-modo"]');
    const graficoLeitura = painelProvs.querySelector('.pv-grafico');
    const barrasLeitura = graficoLeitura.querySelector('[data-pv-barras]');
    const leituraPainel = graficoLeitura.querySelector('[data-pv-valores]');
    function reposicionarLeitura() {
      const ativo=barrasLeitura.querySelector('[aria-pressed="true"]');
      posicionarLeitura(graficoLeitura,leituraPainel,ativo,ativo?.querySelectorAll('.pv-colunas i'));
    }
    if(typeof ResizeObserver==='function') new ResizeObserver(reposicionarLeitura).observe(graficoLeitura);
    barrasLeitura.addEventListener('scroll',reposicionarLeitura,{passive:true});
    const filtroPainel = painelProvs.querySelector('[name="pv-filtro"]');
    const mesPainel = painelProvs.querySelector('[name="pv-filtro-mes"]');
    painelProvs.addEventListener('change',atualizar);
    painelProvs.addEventListener('click',evento=>{
      const anual=evento.target.closest('[data-pv-ano]');
      if(anual) {
        const ano=anual.dataset.pvAno;
        seletorAno.value=ano;
        mesPainel.value='';
        atualizar();
        painelProvs.querySelector('[data-pv-ano="'+ano+'"]')?.focus();
        return;
      }
      const alvo = evento.target.closest('[data-pv-mes]');
      if(!alvo) return;
      const mes=alvo.dataset.pvMes;
      mesPainel.value=mesPainel.value===mes?'':mes;
      atualizar();
      painelProvs.querySelector('[data-pv-mes="'+mes+'"]')?.focus();
    });
    const filtroAgenda = agenda.querySelector('[name="av-agenda-tipo"]');
    const anoAgenda = agenda.querySelector('[name="av-agenda-ano"]');
    const listaAgenda = agenda.querySelector('[data-agenda-lista]');
    const status = painel.querySelector('[data-status]');
    const prazo = painel.querySelector('select');
    const listaPainel = painel.querySelector('[data-avisos-lista]');
    const checkboxes = [...painel.querySelectorAll('input[type="checkbox"]')];

    function atualizarAnual(direitos) {
      const anoAtual = dataReferencia.slice(0, 4);
      const creditos = obterRecebidos();
      const anos = [...new Set([anoAtual, ...direitos.map(evento => evento.pagamento.slice(0, 4)), ...resumoCreditos(creditos, 'tudo').anos])].sort().reverse();
      const selecionado = anos.includes(seletorAno.value) ? seletorAno.value : anoAtual;
      if (seletorAno.dataset.anos !== anos.join(',')) {
        seletorAno.replaceChildren(...anos.map(ano => new Option(ano, ano)));
        seletorAno.dataset.anos = anos.join(',');
      }
      seletorAno.value = selecionado;
      if(mesPainel.dataset.ano!==selecionado) {
        const atual=mesPainel.value.slice(5);
        mesPainel.replaceChildren(new Option('Todos os meses',''),...mesesAno.map((m,i)=>new Option(m,selecionado+'-'+String(i+1).padStart(2,'0'))));
        mesPainel.dataset.ano=selecionado;
        mesPainel.value=atual?selecionado+'-'+atual:'';
      }
      const modelo=painelProventos(creditos,direitos,dataReferencia,selecionado,oficiais);
      const serieAnual = modoPainel.value==='anual' ? [...anos].reverse().map(ano=>{
        const {meses}=ano===selecionado?modelo:painelProventos(creditos,direitos,dataReferencia,ano,oficiais);
        return meses.reduce((n,m)=>({ano,recebido:n.recebido+m.recebido,previstoLiquido:n.previstoLiquido+m.previstoLiquido,previsoesSemLiquido:n.previsoesSemLiquido+m.previsoesSemLiquido}),{ano,recebido:0,previstoLiquido:0,previsoesSemLiquido:0});
      }) : null;
      renderPainel(painelProvs,modelo,mesPainel.value,filtroPainel.value,serieAnual,selecionado);
      const anteriores=anos.filter(a=>a<=anoAtual);
      const operacoes=obterOperacoes();
      if (operacoes !== baseRendimento || creditos !== creditosRendimento) {
        rendimentos.clear();
        baseRendimento=operacoes;
        creditosRendimento=creditos;
      }
      function rendimentoDoAno(ano) {
        if (!rendimentos.has(ano)) rendimentos.set(ano,rendimento.anual(operacoes,creditos,ano,dataReferencia));
        return rendimentos.get(ano);
      }
      const medida=rendimentoDoAno(selecionado);
      const textoTaxa=m=>m.taxa==null?'Sem base de custo':taxaProventos.format(m.taxa)+(m.taxaEstimada?' (estimado)':'');
      const rotulo=medida.acumulado?' · acumulado até '+dataBR(medida.ate):'';
      agenda.querySelector('[data-av-rendimento]').innerHTML = `<strong>${textoTaxa(medida)}</strong> sobre o custo médio${rotulo}`;
      agenda.querySelector('[data-av-comparacao]').innerHTML = anteriores.map(a=>{
        const m=a===selecionado?medida:rendimentoDoAno(a);
        return `<tr><th scope="row">${a}${m.acumulado?' (até agora)':''}</th><td>${moeda.format(m.creditado)}</td><td>${m.custoMedio>0?moeda.format(m.custoMedio):'—'}</td><td>${textoTaxa(m)}</td></tr>`;
      }).join('');
      const extratos = resumoCreditos(creditos,selecionado);
      agenda.querySelector('[data-av-meses]').innerHTML = mesesAno.map((m,i) => linhaMensal(m, extratos.meses[i])).join('');
      agenda.querySelector('[data-av-totais]').innerHTML = linhaMensal('Ano', extratos.totais);
      const empresas = recebidos.porEmpresa(creditos,selecionado);
      agenda.querySelector('[data-av-empresas-contagem]').textContent = '(' + empresas.length + ')';
      agenda.querySelector('[data-av-empresas-vazio]').hidden = empresas.length !== 0;
      agenda.querySelector('[data-av-empresas-wrap]').hidden = empresas.length === 0;
      agenda.querySelector('[data-av-empresas]').innerHTML = empresas.map(e => `<tr><th scope="row">${e.nome}<small class="av-codigos">${e.tickers.join(' / ')}</small></th>
        <td>${formatarCentavos(BigInt(e.Dividendo))}</td><td>${formatarCentavos(BigInt(e.JCP))}</td><td>${formatarCentavos(BigInt(e.Reembolso ?? 0))}</td>
        <td><strong>${formatarCentavos(BigInt(e.total))}</strong></td><td>${taxaProventos.format(e.fatia)}</td></tr>`).join('');
      agenda.querySelector('[data-av-contagem]').textContent = '(' + extratos.itens.length + ')';
      agenda.querySelector('[data-av-creditos]').innerHTML = lista(extratos.itens,
        e=>`<li class="av-linha">${calendario(e.data)}<div class="av-ident"><strong>${e.ticker}</strong><small>${e.tipo} recebido</small></div><span class="av-valor">${moeda.format(e.valorRecebido)}</span></li>`,'Nenhum crédito registrado nesse ano.');

    }

    function atualizar() {
      const manuais = obterAnuncios();
      const anuncios = oficiais ? LicinProventosPublicos.combinar(manuais, oficiais.eventos) : manuais;
      const direitos = obterDireitos(anuncios, quantidadeNaData);
      atualizarAnual(direitos);
      const previstos = direitos.filter(evento => evento.pagamento >= dataReferencia);
      const avisos = calcularAvisos(previstos, dataReferencia, {
        dias: Number(prazo.value),
        tipos: checkboxes.filter(campo => campo.checked).map(campo => campo.value),
        lidos,
      });
      const naoLidos = avisos.filter(evento => !evento.lido).length;
      const descricao = naoLidos === 1 ? '1 aviso não lido' : naoLidos + ' avisos não lidos';
      contador.textContent = String(naoLidos);
      contador.hidden = naoLidos === 0;
      const sino = contador.closest('button');
      if (sino) sino.setAttribute('aria-label', 'Notificações de proventos · ' + descricao);
      status.textContent = descricao + ' · ' + dataBR(dataReferencia);
      listaPainel.innerHTML = lista(avisos, linhaAviso, 'Nenhum aviso para os tipos e a antecedência selecionados.');
      const prazosBase=oficiais?.prazos??[];
      const {anos}=filtrarAgenda(previstos,prazosBase,dataReferencia);
      const ano=anos.includes(anoAgenda.value)?anoAgenda.value:'';
      if(anoAgenda.dataset.anos!==anos.join(',')){
        anoAgenda.replaceChildren(new Option('Todos os anos',''),...anos.map(a=>new Option(a,a)));
        anoAgenda.dataset.anos=anos.join(',');
        anoAgenda.value=ano;
      }
      const visiveis=filtrarAgenda(previstos,prazosBase,dataReferencia,{ano,tipo:filtroAgenda.value});
      listaAgenda.innerHTML = lista(visiveis.pagamentos, evento => linhaAgenda(evento, '', dataReferencia),
        'Nenhum pagamento com data confirmada para '+(ano||'este filtro')+'.');
      resumo.innerHTML = lista(previstos.slice(0, 3), resumoEvento, 'Nenhum pagamento previsto para esta carteira.');
      if (previstos.length) resumo.insertAdjacentHTML('beforeend', '<small class="av-nota">Valores brutos previstos</small>');
      agenda.querySelector('[data-av-prazos]').innerHTML = visiveis.prazos.length
        ? visiveis.prazos.map(e=>'<p class="av-contexto"><strong>'+e.ticker+' · '+e.tipo+' com prazo, sem dia confirmado</strong><br>Data-com '+dataBR(e.dataCom)+
          ' · Data-ex '+dataBR(e.dataEx)+' · '+moedaUnitario.format(e.valorPorAcao)+' por ação, por parcela. '+e.limites.map(d=>'Até '+dataBR(d)).join(' · ')+
          '. <a href="'+fonteEmissor({fonteRi:e.url})+'" target="_blank" rel="noopener noreferrer">Ver divulgação da empresa</a></p>').join('') : '';
      const situacoes = (oficiais?.ativos ?? []).map(t => {
        const f = oficiais.fontes?.[t];
        if (!f) return t+': consulte os comunicados (sem coleta numérica automática)';
        if (f.estado === 'parcial') return t+': alguns comunicados precisam de conferência';
        if (f.estado !== 'ok') return t+': fonte não confirmada nesta atualização'+(f.consultadoEm?' (última leitura '+dataBR(f.consultadoEm)+')':'');
        return t+': consultado em '+dataBR(f.consultadoEm);
      });
      const cobertura = oficiais?.cobertos?.length ? 'Consulta automática disponível para ' + oficiais.cobertos.join(', ') + '.' :
        'Cobertura automática parcial. Avisos oficiais do RI aparecem quando confirmados; ausência de aviso não significa ausência de pagamento.';
      agenda.querySelector('[data-av-auto]').textContent =
        (situacoes.length ? situacoes.join(' · ')+'. Ausência de item não confirma ausência de pagamento.' : cobertura) +
        (oficiais?.desatualizado?' Não foi possível consultar a base nesta sessão.':'');
    }

    painel.addEventListener('change', atualizar);
    seletorAno.addEventListener('change', atualizar);
    filtroAgenda.addEventListener('change', atualizar);
    anoAgenda.addEventListener('change', atualizar);
    listaPainel.addEventListener('click', evento => {
      const botao = evento.target.closest('button[data-leitura]');
      if (!botao) return;
      const id = botao.dataset.leitura;
      if (lidos.has(id)) lidos.delete(id);
      else lidos.add(id);
      atualizar();
      listaPainel.querySelector(`[data-leitura="${CSS.escape(id)}"]`)?.focus();
    });
    atualizar();
    return {
      atualizar,
      limparLeituras() { lidos.clear(); },
      definirProventosPublicos(estado) {
        oficiais = estado;
        atualizar();
      },
    };
  }

  const api = { calcularAvisos, obterDireitos, totalBrutoCentavos, resumoAnual, resumoCreditos, montar, irrfJcpEstimado, linhaAgenda, filtrarAgenda, painelProventos };
  globalThis.LicinAvisos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
