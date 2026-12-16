(() => {
  'use strict';

  const CVM = 'https://dados.cvm.gov.br';
  const CVM_DOCUMENTOS = 'https://www.rad.cvm.gov.br/ENET/frmConsultaExternaCVM.aspx';
  const BRAPI = 'https://brapi.dev/docs/acoes';
  const PUBLICOS = ['PETR4', 'VALE3', 'MGLU3', 'ITUB4'];
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const unitario = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 6 });
  const compacto = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 2 });
  const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
  const dataISO = /^\d{4}-\d{2}-\d{2}$/;
  const codigo = /^[A-Z]{4}[0-9]{1,2}$/;
  const fecha = n => Number.isFinite(n) ? moeda.format(n) : '—';
  const dataBR = data => typeof data === 'string' && dataISO.test(data.slice(0, 10)) ? data.slice(0, 10).split('-').reverse().join('/') : '—';
  const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function link(url, titulo, classe = 'text-link') {
    try {
      const alvo = new URL(url);
      if (alvo.protocol === 'http:' && /(?:^|\.)cvm\.gov\.br$/i.test(alvo.hostname)) alvo.protocol = 'https:';
      if (alvo.protocol !== 'https:' || alvo.username || alvo.password) return '';
      return '<a class="' + classe + '" href="' + html(alvo.href) + '" target="_blank" rel="noopener noreferrer">' + html(titulo) + '</a>';
    } catch { return ''; }
  }

  function detalhes(conteudo) {
    return conteudo ? '<details><summary>Detalhes e fontes</summary>' + conteudo + '</details>' : '';
  }

  async function obterJSON(url, ausente = false) {
    const resposta = await fetch(url, { signal: AbortSignal.timeout(12000), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (resposta.status === 404 && ausente) return null;
    if (!resposta.ok) throw new Error('Fonte indisponível.');
    return resposta.json();
  }

  function acompanharSetor(setor, nome) {
    const texto = (setor + ' ' + nome).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (/banco|intermediacao financ|bancario/.test(texto)) return 'Confira carteira de crédito, inadimplência acima de 90 dias, provisões, ROE e índice de Basileia.';
    if (/energia eletr|eletric|transmiss|geracao|distribuicao de energia/.test(texto)) return 'Confira geração ou energia distribuída, disponibilidade das instalações, receita regulatória, perda de energia e investimentos.';
    if (/petroleo|mineracao|siderurgia|metalurgia/.test(texto)) return 'Confira volumes, preço realizado, custo por unidade, investimentos e dívida.';
    if (/varejo|comercio/.test(texto)) return 'Confira vendas nas mesmas lojas, margens, estoques e geração de caixa.';
    if (/seguro|previdencia/.test(texto)) return 'Confira prêmios, sinistralidade, índice combinado, provisões e solvência.';
    if (/saneamento|agua e esgoto/.test(texto)) return 'Confira volume faturado, perdas, tarifas, investimentos e endividamento.';
    if (/telecomunic/.test(texto)) return 'Confira base de clientes, receita por cliente, cancelamentos, investimentos e dívida.';
    return 'Compare o desempenho operacional, a geração de caixa, o endividamento e os riscos citados no release.';
  }

  function celula(valor) {
    return Number.isFinite(valor) ? '<span title="' + html(fecha(valor)) + '">' + html(compacto.format(valor)) + '</span>' : '—';
  }

  function linha(rotulo, atual, anterior) {
    return '<tr><th scope="row">' + html(rotulo) + '</th><td>' + celula(atual) + '</td><td>' + celula(anterior) + '</td></tr>';
  }

  function destaquesRi(p, empresa) {
    if (!p) return '';
    const titulo=p.tipo==='DFP'?'O que mudou no ano':'O que mudou no trimestre';
    const variacao = new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'});
    const itens = LicinDestaquesRi.destaques(p, empresa?.setor);
    const comparacao = itens.map(m=>'<li><strong>'+html(m.rotulo)+'</strong><div>'+celula(m.valor)+
      ' <small>vs. '+celula(m.anterior)+' em '+html(dataBR(m.referenciaAnterior))+'</small>'+
      (m.variacao==null?'':' <b>'+html(variacao.format(m.variacao))+'</b>')+'</div></li>').join('');
    const dica = p.tipo==='4T'?'O 4T foi calculado a partir do anual menos nove meses. Não há comparação direta nesta ficha.':
      'Sem números comparáveis para este período. Veja o relatório original.';
    const acoes=[
      ['resumo','Lucro e proventos'],['comparar-balancos','Comparar balanços'],['historico','Histórico anual'],['linha-tempo','Minha posição'],['resultado','Balanço'],['setor','Indicadores'],['documentos','Comunicados'],['valor','Modelos de valor'],
    ].map(([id,r])=>'<button type="button" class="btn" data-secao-empresa="'+id+'">'+r+'</button>').join('');
    return '<section class="cartao analise-cartao analise-ampla analise-destaques"><header class="analise-topo"><h2>'+
      titulo+'</h2><span>'+html(LicinResumoRi.rotulo(p))+'</span></header>'+
      (comparacao?'<ul class="analise-destaques-lista">'+comparacao+'</ul>':'<p>'+dica+'</p>')+
      '<p>Os valores de cada comparação vêm da demonstração. As datas podem variar entre indicadores de saldo e de resultado.</p>'+
      detalhes(link(p.documento,'Ler a demonstração'))+
      '<nav class="analise-atalhos" aria-label="Seções desta empresa">'+acoes+'</nav></section>';
  }
  const secao = (id, conteudo, ampla=false) => '<div class="analise-bloco'+(ampla?' analise-ampla':'')+
    '" tabindex="-1" data-bloco-empresa="'+id+'">'+conteudo+'</div>';

  function resumoRi(p, empresa) {
    const r=p?.ri;
    if(!r) return '<section class="cartao analise-cartao"><h2>Lucro, caixa e proventos</h2><p>Sem dados do mesmo período para comparar.</p>' +
      detalhes(link(p?.documento,'Abrir demonstração na CVM'))+'</section>';
    const campo=(nome,valor)=>'<div><dt>'+html(nome)+'</dt><dd>'+
      (Number.isFinite(valor)?celula(valor):'Não disponível')+'</dd></div>';
    const financeiro=/banc|financeir|segur/i.test((empresa?.setor??'')+' '+(empresa?.nome??''));
    const fonte = p.tipo==='4T' ? detalhes(link(p.documento,'Abrir anual (DFP) na CVM')+' · '+link(p.documentoNoveMeses,'Abrir nove meses (ITR) na CVM')) :
      detalhes(link(p.documento,'Abrir demonstração na CVM'));
    return '<section class="cartao analise-cartao analise-ampla"><h2>Lucro, caixa e proventos</h2><p>'+html(dataBR(r.inicio))+' a '+html(dataBR(r.fim))+
      (p.tipo==='4T'?' · Calculado: ano menos nove meses.':r.inicio!==p.inicio?' · Acumulado; a DRE abaixo pode ser só do trimestre.':'')+
      '</p><dl class="analise-valores">'+campo('Lucro líquido',r.lucro)+campo('Caixa gerado nas operações',r.caixaOperacional)+
      campo('Proventos pagos pela empresa',r.proventosPagos)+'</dl>'+
      '<p>Pagamentos classificados no fluxo de financiamento. Não são os proventos da sua conta nem os valores só anunciados.'+
      (financeiro?' Em bancos e seguradoras, o caixa operacional não mede sozinho a capacidade de distribuir.':'')+'</p>'+fonte+'</section>';
  }

  function historicoRi(serie, periodos) {
    // Enquanto uma coleta antiga ainda não tem a série expandida, reutiliza somente o DFP anual.
    const linhas = Array.isArray(serie) ? serie : periodos.filter(p => p.tipo === 'DFP' && p.ri && p.ri.inicio===p.inicio)
      .map(p => ({ ...p.ri, ano:p.fim.slice(0,4), escopo:p.escopo, documento:p.documento }));
    const conteudo = linhas.map(p => '<tr><th scope="row">'+html(p.ano) +
      '<br><small>' + html(dataBR(p.inicio))+' a '+html(dataBR(p.fim))+' · '+html(p.escopo)+'</small></th>' +
      '<td>'+celula(p.lucro)+'</td><td>'+celula(p.proventosPagos)+'</td><td>'+
      (link(p.documento,'DFP na CVM')||'—')+'</td></tr>').join('');
    return '<section class="cartao analise-cartao"><h2>Histórico anual da empresa</h2>'+
      '<p>Lucro líquido e dividendos e JCP pagos pela empresa, não os recebimentos da sua carteira. “—” significa que o dado não foi identificado, não zero.</p>'+
      (conteudo?'<div class="tabela-area" role="region" aria-label="Histórico anual da empresa" tabindex="0"><table>'+
      '<thead><tr><th scope="col">Ano</th><th scope="col">Lucro líquido</th><th scope="col">Proventos pagos</th><th scope="col">Fonte</th></tr></thead><tbody>'+
      conteudo+'</tbody></table></div>':'<p>Sem dados anuais disponíveis para esta empresa.</p>')+'</section>';
  }

  function comparadorBalancos(opcoes, selecao) {
    const grupos=new Map();
    for(const p of opcoes) {
      const k=p.modo+'|'+p.escopo;
      if(!grupos.has(k))grupos.set(k,[]);
      grupos.get(k).push(p);
    }
    for(const [k,op] of grupos) if(op.length<2) grupos.delete(k);
    const topo='<section class="cartao analise-cartao"><h2>Comparar balanços</h2>';
    if(!grupos.size) return topo+'<p>Ainda não há dois períodos do mesmo tipo e escopo com dados disponíveis.</p></section>';
    const grupo=grupos.has(selecao.grupo)?selecao.grupo:grupos.keys().next().value;
    const candidatos=grupos.get(grupo);
    const b=candidatos.find(p=>p.id===selecao.b)??candidatos[0];
    const a=candidatos.find(p=>p.id===selecao.a&&p.id!==b.id)??candidatos.find(p=>p.id!==b.id);
    const nomeGrupo=k=>{
      const [modo,escopo]=k.split('|');
      return (modo==='anual'?'Anual':'Trimestral')+' · '+escopo;
    };
    const option=(v,rotulo,atual,desabilitado=false)=>'<option value="'+html(v)+'"'+(v===atual?' selected':'')+
      (desabilitado?' disabled':'')+'>'+html(rotulo)+'</option>';
    const select=(nome,id,opts)=>'<label>'+nome+'<select data-comparar-balancos="'+id+'">'+opts+'</select></label>';
    const rotulo=p=>dataBR(p.inicio)+' a '+dataBR(p.fim);
    const opts=(atual,outro)=>candidatos.map(p=>option(p.id,p.rotulo+' ('+rotulo(p)+')',atual,p.id===outro)).join('');
    const delta=LicinCompararBalancos.comparar(a,b);
    const cel=(p,k)=>Number.isFinite(p.valores[k])?celula(p.valores[k])+
      (p.calculados.includes(k)?'<small class="balancos-calculado">Calculado</small>':''):'—';
    const linhas=[['Lucro líquido','lucro'],['Caixa operacional','caixaOperacional'],['Proventos pagos pela empresa','proventosPagos']]
      .map(([nome,k])=>'<tr><th scope="row">'+nome+'</th><td>'+cel(a,k)+'</td><td>'+cel(b,k)+'</td><td>'+celula(delta?.[k])+'</td></tr>').join('');
    const fonte=(p,letra)=>p.documentos.map((url,i)=>link(url,'Relatório '+letra+(p.documentos.length>1?' ('+(i+1)+')':''))).filter(Boolean).join(' · ');
    return topo+'<p>Escolha dois períodos do mesmo tipo e escopo.</p><div class="balancos-controles">'+
      select('Tipo de comparação','grupo',[...grupos.keys()].map(k=>option(k,nomeGrupo(k),grupo)).join(''))+
      select('Período A','a',opts(a.id,b.id))+select('Período B','b',opts(b.id,a.id))+
      '</div><div class="tabela-area" role="region" aria-label="Comparação de balanços" tabindex="0"><table>'+
      '<thead><tr><th scope="col">Indicador</th><th scope="col">A · '+html(a.rotulo)+'</th><th scope="col">B · '+html(b.rotulo)+
      '</th><th scope="col">Diferença (B − A)</th></tr></thead><tbody>'+linhas+'</tbody></table></div>'+
      '<p>“—” significa dado indisponível. “Calculado” é o acumulado menos o acumulado do trimestre anterior. Os proventos são os pagos pela empresa, não o que caiu na sua conta.</p>'+
      '<p>'+[fonte(a,'A'),fonte(b,'B')].filter(Boolean).join(' · ')+'</p></section>';
  }

  function linhaTempo(registros, detalhesAbertos) {
    const {primeiraCompra,itens}=registros;
    const formataQuantidade=new Intl.NumberFormat('pt-BR');
    const linha=e=>{
      let rotulo, texto, fonte='';
      if(e.tipo==='balanco') {
        const p={tipo:e.formulario,fim:e.fim,inicio:e.inicio};
        rotulo=e.formulario==='DFP'?'Balanço anual divulgado':'Balanço trimestral divulgado';
        texto=LicinResumoRi.rotulo(p);
        fonte=e.documento?link(e.documento,'Ver balanço na CVM'):'';
      } else if(e.tipo==='compra'||e.tipo==='venda') {
        rotulo=e.tipo==='compra'?'Compra registrada':'Venda registrada';
        texto=e.ticker+' · '+formataQuantidade.format(e.quantidade)+' '+(e.quantidade===1?'unidade':'unidades')+
          (e.preco==null?'':' · '+unitario.format(e.preco)+' por unidade');
      } else {
        rotulo=e.tipo==='JCP'?'JCP recebido':e.tipo==='Reembolso'?'Reembolso recebido':'Dividendo recebido';
        texto=e.ticker+' · '+fecha(e.valorRecebido);
      }
      return '<li><time datetime="'+html(e.data)+'">'+html(dataBR(e.data))+'</time><div><strong>'+html(rotulo)+'</strong><small>'+html(texto)+'</small>'+fonte+'</div></li>';
    };
    const lista = eventos => '<ol class="analise-linha-tempo">'+eventos.map(linha).join('')+'</ol>';
    return '<section class="cartao analise-cartao"><h2>Linha do tempo da sua posição</h2>'+
      (primeiraCompra ? '<p>Desde a primeira compra registrada, em <strong>'+dataBR(primeiraCompra)+
        '</strong>. Mais recentes primeiro. Mostra só os balanços disponíveis e proventos já creditados no extrato.</p>'+
        lista(itens.slice(0,12))+(itens.length>12?'<details data-linha-tempo-antigos'+(detalhesAbertos?' open':'')+
          '><summary>Ver eventos anteriores ('+(itens.length-12)+')</summary>'+lista(itens.slice(12))+'</details>':'')
        : '<p>Não há compra registrada para iniciar esta linha do tempo.</p>')+'</section>';
  }

  function resultado(periodos, indice) {
    const p = periodos[indice];
    if (!p) return '<section class="cartao analise-cartao"><h2>Balanço e resultado</h2><p>Sem demonstração vinculada a este ativo. Consulte os documentos oficiais da CVM.</p>' + link(CVM_DOCUMENTOS, 'Consultar na CVM') + '</section>';
    const comparacao = LicinValuation.resultado(p.lucro, p.lucroAnterior);
    const destaque = comparacao ? '<p class="analise-destaque ' +
      (comparacao.diferenca > 0 ? 'positivo' : comparacao.diferenca < 0 ? 'negativo' : '') + '">' +
      html(comparacao.rotulo) + (comparacao.variacao == null ? '' : ' · ' + html(percentual.format(comparacao.variacao))) +
      ' <span>em relação ao mesmo período anterior</span></p>' : '<p>Sem lucro comparável no mesmo período anterior.</p>';
    const dados = linha(p.rotuloReceita || 'Receita', p.receita, p.receitaAnterior) + linha(p.rotuloLucro || 'Lucro líquido', p.lucro, p.lucroAnterior);
    const momento = dataBR(p.inicio) === '—' ? dataBR(p.fim) : dataBR(p.inicio) + ' a ' + dataBR(p.fim);
    const opcoes = periodos.map((periodo, i) => '<option value="' + i + '"' + (i === indice ? ' selected' : '') + '>' +
      html(LicinResumoRi.rotulo(periodo)) + '</option>').join('');
    return '<section class="cartao analise-cartao"><div class="analise-topo"><h2>Balanço e resultado</h2><label>Período <select data-periodo-empresa>' + opcoes + '</select></label></div>' +
      '<p>' + html(momento) + ' · ' + html(p.escopo || 'escopo não identificado') +
      (p.entregueEm ? ' · Entregue em ' + dataBR(p.entregueEm) : '') + '</p>' + destaque +
      '<div class="tabela-area" role="region" aria-label="Comparação de resultados" tabindex="0"><table><thead><tr><th scope="col">DRE</th><th scope="col">Período</th><th scope="col">Ano anterior</th></tr></thead><tbody>' +
      dados + '</tbody></table></div><dl class="analise-valores"><div><dt>Ativo total</dt><dd>' + celula(p.ativo) +
      '</dd></div><div><dt>Passivo exigível</dt><dd>' + celula(p.passivo) + '</dd></div><div><dt>Patrimônio líquido</dt><dd>' +
      celula(p.patrimonio) + '</dd></div></dl>' + detalhes(link(p.documento, 'Abrir demonstração na CVM')) + '</section>';
  }

  function secaoSetor(empresa, periodo) {
    const metricas = Array.isArray(periodo?.metricas) ? periodo.metricas.filter(item => Number.isFinite(item.valor)) : [];
    const lista = metricas.map(item => '<div><dt>' + html(item.rotulo) + '</dt><dd>' + celula(item.valor) + '</dd>' +
      (Number.isFinite(item.anterior) && item.referenciaAnterior ?
        '<dd class="analise-valor-anterior">' + html(dataBR(item.referenciaAnterior)) + ' · ' + celula(item.anterior) + '</dd>' : '') + '</div>').join('');
    return '<section class="cartao analise-cartao"><h2>Indicadores do setor</h2>' +
      (lista ? '<dl class="analise-valores">' + lista + '</dl>' : '<p>Sem indicadores setoriais comparáveis na demonstração selecionada.</p>') +
      '<p>' + html(acompanharSetor(empresa?.setor || '', empresa?.nome || '')) + '</p></section>';
  }

  function listarDocumentos(itens) {
    return '<ul class="analise-documentos">' + itens.map(item => {
      const titulo = item.titulo || item.tipo || 'Documento';
      return '<li><span>' + html(dataBR(item.data)) + '</span>' + (link(item.url, titulo) || html(titulo)) +
        '<small>' + html(item.tipo || 'CVM') + '</small></li>';
    }).join('') + '</ul>';
  }

  function pontosRelease(release) {
    const texto = release?.resumo;
    const pontos = Array.isArray(texto) ? texto : Array.isArray(texto?.destaques) ? texto.destaques : [];
    if (!pontos.length) return '<p>Sem resumo disponível para este release. Abra o original para consultar os destaques.</p>';
    return '<ul class="analise-release">' + pontos.slice(0, 10).map(ponto => {
      const item = typeof ponto === 'string' ? ponto : ponto.texto || ponto.resumo || ponto.trecho || '';
      return item ? '<li>' + html(item) + '</li>' : '';
    }).join('') + '</ul>';
  }

  function documentos(dados, estado, empresa, ticker, hoje) {
    const releases = Array.isArray(dados?.releases) ? dados.releases : [];
    const fatos = Array.isArray(dados?.fatos) ? dados.fatos : [];
    const agenda = Array.isArray(dados?.agenda) ? dados.agenda : [];
    const divulgacoes = (Array.isArray(dados?.divulgacoes) ? dados.divulgacoes : dados?.proximaDivulgacao ? [dados.proximaDivulgacao] : [])
      .filter(item => dataISO.test(item?.data) && item.data >= hoje);
    const proximo = divulgacoes[0];
    const release = releases[0];
    const releaseComResumo = releases.find(item => Array.isArray(item.resumo) && item.resumo.length);
    const busca = 'https://news.google.com/search?' + new URLSearchParams({
      q: empresa?.nome ? '"' + empresa.nome + '" OR ' + ticker : ticker, hl: 'pt-BR', gl: 'BR', ceid: 'BR:pt-419',
    });
    const recorte = dados?.dadosAte ? 'Arquivo disponível até ' + dataBR(dados.dadosAte) :
      dados?.geradoEm ? 'Base consultada em ' + dataBR(dados.geradoEm) : '';
    return '<section class="cartao analise-cartao"><h2>Divulgação de resultados</h2>' +
      (proximo ? '<p>Próxima divulgação em <strong>' + dataBR(proximo.data) + '</strong></p>' + link(proximo.url, 'Ver calendário da empresa') :
        '<p>Sem data futura confirmada no calendário disponível.</p>' + (agenda[0] ? link(agenda[0].url, 'Abrir calendário publicado') : '')) +
      (divulgacoes.length > 1 ? '<details><summary>Outras datas confirmadas</summary>' + listarDocumentos(divulgacoes.slice(1)) + '</details>' : '') +
      (release ? '<h3>Último release</h3><p>' + html(dataBR(release.data)) + ' · ' + html(release.titulo || 'Resultados') +
        '</p>' + (releaseComResumo === release || !releaseComResumo ? pontosRelease(release) : '') + link(release.url, 'Ler o release oficial') +
        (releaseComResumo && releaseComResumo !== release ? '<h3>Destaques de outro release</h3><p>' + html(dataBR(releaseComResumo.data)) + ' · ' +
          html(releaseComResumo.titulo) + '</p>' + pontosRelease(releaseComResumo) + link(releaseComResumo.url, 'Abrir fonte dos destaques') : '') : '<p>' +
        (estado === 'carregando' ? 'Buscando releases na CVM…' : 'Sem release vinculado no catálogo.') + '</p>') +
      (releases.length > 1 ? '<details><summary>Releases anteriores</summary>' + listarDocumentos(releases.slice(1)) + '</details>' : '') + '</section>' +
      '<section class="cartao analise-cartao analise-ampla"><div class="analise-topo"><h2>Fatos relevantes e comunicados</h2>' +
      link(busca, 'Buscar notícias na imprensa') + '</div><p>' + html(recorte) + '</p>' +
      (fatos.length ? listarDocumentos(fatos.slice(0, 6)) : '<p>' +
        (estado === 'carregando' ? 'Buscando comunicados na CVM…' : estado === 'erro' ? 'A lista de comunicados está indisponível.' : 'Sem comunicados neste recorte.') + '</p>') +
      (fatos.length > 6 ? '<details><summary>Mais comunicados</summary>' + listarDocumentos(fatos.slice(6)) + '</details>' : '') +
      detalhes(link(CVM_DOCUMENTOS, 'Consultar todos os documentos na CVM')) + '</section>';
  }

  function valorar(graham, bazin, config, cotacao, ticker) {
    const numGraham = LicinValuation.graham(graham.lpa, graham.vpa);
    const dadosAuto = bazin?.soma;
    const valorInput = config?.proventos ?? (Number.isFinite(dadosAuto) ? String(Number(dadosAuto.toFixed(8))) : '');
    const taxa = config?.taxa ?? '6';
    const etiqueta = config?.proventos != null ? 'Proventos informados nesta sessão.' :
      bazin ? (bazin.fonte ? 'Histórico do RI: ' + bazin.pagamentos + (bazin.grupos?' grupos de pagamentos':' pagamentos') +
        ' nos 12 meses até ' + dataBR(bazin.fim) + (bazin.tipoTotal ? ' · '+bazin.tipoTotal : '') + '.' :
        bazin.pagamentos + ' pagamentos confirmados de ' + dataBR(bazin.limite) + ' a ' + dataBR(bazin.fim) + '.') :
        PUBLICOS.includes(ticker) ? 'Sem série comparável confirmada. Você pode informar os valores do RI.' :
          'Sem série automática para este ativo. Você pode informar os valores do RI.';
    const valor = Number(taxa) >= 0.01 && Number(taxa) <= 100 ? LicinValuation.bazin(Number(valorInput), Number(taxa)) : null;
    return '<section class="cartao analise-cartao analise-ampla"><div class="analise-topo"><h2>Graham e Bazin</h2>' +
      '<p data-analise-cotacao' + (cotacao?.preco > 0 ? '' : ' hidden') + '>' + mostrarCotacao(cotacao) + '</p>' +
      '</div><div class="analise-formulas"><article><h3>Preço justo · Número de Graham</h3><strong class="analise-preco">' + html(fecha(numGraham)) +
      '</strong><p>√(22,5 × lucro por ação em 12 meses × valor patrimonial por ação)</p>' +
      (numGraham ? '<p>LPA ' + html(unitario.format(graham.lpa)) + ' · VPA médio aproximado ' + html(unitario.format(graham.vpa)) +
        ' · balanço de ' + dataBR(graham.fim) + '</p>' : '<p>Exige LPA e VPA positivos, com dados compatíveis com o ativo.</p>') +
      (graham.criterio ? '<p>'+html(graham.criterio)+'</p>' : '') +
      detalhes(link(graham.fonte,'Fonte do lucro por ação') + link(graham.fonteAnterior,'Demonstração anual usada')) +
      '</article><article><h3>Preço teto · Bazin</h3><strong data-preco-bazin class="analise-preco">' + html(fecha(valor)) +
      '</strong><p>Proventos brutos por ação em 12 meses ÷ taxa alvo</p><div class="analise-bazin">' +
      '<label>Dividendos + JCP (R$)<input data-bazin="proventos" type="number" min="0" step="any" inputmode="decimal" value="' + html(valorInput) +
      '"></label><label>Taxa alvo (%)<input data-bazin="taxa" type="number" min="0.01" max="100" step="any" inputmode="decimal" value="' +
      html(taxa) + '"></label></div><p data-bazin-fonte>' + html(etiqueta) + '</p>' +
      (bazin?.fonte ? detalhes(link(bazin.fonte,'Histórico de proventos no RI') +
        (bazin.links??[]).filter(u=>u!==bazin.fonte).slice(0,10).map((u,i)=>link(u,'Aviso oficial '+(i+1))).join('')) :
        (PUBLICOS.includes(ticker) ? detalhes(link(BRAPI,'Fonte dos proventos')) : '')) + '</article></div>' +
      '<p class="analise-nota">Os modelos usam dados históricos. Compare a qualidade do lucro, a dívida e os riscos do negócio antes de usar o valor como referência.</p></section>';
  }

  function mostrarCotacao(cotacao) {
    return cotacao?.preco > 0 ? '<span data-analise-cotacao-rotulo>' + (cotacao.data ? 'Cotação de ' + dataBR(cotacao.data) : 'Fechamento') + '</span> · <strong data-analise-cotacao-numero>' + html(fecha(cotacao.preco)) + '</strong>' : '';
  }

  function montar({ seletor, saida, hoje, abrirConta }) {
    let base;
    let erroBase = false;
    let pedidoBase;
    let iniciada = false;
    let conectado = false;
    let tickers = [];
    let cotacoes = {};
    let operacoesPosicao = [], creditosPosicao = [], renderizada = '';
    let periodo = 0;
    let escolhida = '';
    let pedido = 0;
    let comunicados = null;
    let estado = '';
    let dividendos;
    let dadosRi = {};
    let bazinRi = {}, grahamRi = {};
    let historicoAnual = {};
    let pedidoHistorico;
    let pedidoDividendos;
    const configuracoes = new Map();
    const escolhasBalancos = new Map();
    const documentosCarregados = new Map();

    function render() {
      if (!iniciada) return;
      if (!conectado) {
        saida.innerHTML = '<section class="cartao analise-cartao"><h2>Empresas da carteira</h2><p>Entre para selecionar as empresas em que você tem posição.</p><button type="button" class="btn principal" data-analise-conta>Entrar</button></section>';
        return;
      }
      if (!tickers.length) {
        saida.innerHTML = '<section class="cartao analise-cartao"><h2>Empresas da carteira</h2><p>As empresas aparecem aqui quando você lança uma compra.</p></section>';
        return;
      }
      const empresa = base?.empresas?.[base?.tickers?.[escolhida]];
      const periodos = LicinResumoRi.periodos(Array.isArray(empresa?.periodos) ? empresa.periodos : [], dadosRi[base?.tickers?.[escolhida]]);
      const fichaAnual = historicoAnual[base?.tickers?.[escolhida]];
      const opcoesBalancos = LicinCompararBalancos.opcoes(periodos,fichaAnual);
      const antigosAbertos = renderizada === escolhida && saida.querySelector('[data-linha-tempo-antigos]')?.open;
      const linhaTempoPosicao = LicinLinhaTempoPosicao.montar({ticker:escolhida,hoje,porTicker:base?.tickers,operacoes:operacoesPosicao,creditos:creditosPosicao,periodos});
      const focoBazin = saida.contains(document.activeElement) ? document.activeElement.dataset.bazin : null;
      saida.innerHTML = '<div class="analise-empresa"><h2>' + html(empresa?.nome || escolhida) + '</h2>' +
        (empresa?.setor ? '<p>' + html(empresa.setor) + ' · ' + html(escolhida) + '</p>' : '') +
        detalhes(link(empresa?.ri, 'Site da empresa informado à CVM') + link(CVM, 'Dados públicos da CVM')) +
        (base ? '<p>Balanços consultados em ' + dataBR(base.atualizadoEm) + '</p>' :
          '<p role="status">' + (erroBase ? 'Dados de balanços indisponíveis agora.' : 'Carregando balanços da CVM…') + '</p>') +
        '</div><div class="analise-grade">' + destaquesRi(periodos[periodo],empresa) +
        secao('resumo',resumoRi(periodos[periodo],empresa),true) +
        secao('comparar-balancos',comparadorBalancos(opcoesBalancos,escolhasBalancos.get(escolhida)??{}),true) +
        secao('historico',historicoRi(fichaAnual, periodos),true) +
        secao('linha-tempo',linhaTempo(linhaTempoPosicao,antigosAbertos),true) +
        secao('resultado',resultado(periodos, periodo)) + secao('setor',secaoSetor(empresa, periodos[periodo])) +
        secao('documentos',documentos(comunicados, estado, empresa, escolhida, hoje),true) +
        secao('valor',valorar(LicinValuation.dadosGraham(base,escolhida,empresa,grahamRi), LicinValuation.pagamentosOficiais12m(bazinRi,escolhida,hoje) ?? dividendos?.[escolhida], configuracoes.get(escolhida), cotacoes[escolhida], escolhida),true) + '</div>';
      renderizada = escolhida;
      if (focoBazin === 'taxa' || focoBazin === 'proventos') saida.querySelector('[data-bazin="' + focoBazin + '"]')?.focus({ preventScroll: true });
    }

    async function selecionar(ticker) {
      escolhida = ticker;
      periodo = 0;
      comunicados = null;
      estado = 'carregando';
      const versao = ++pedido;
      render();
      if (!iniciada || !conectado || !ticker) return;
      const empresa = base?.empresas?.[base?.tickers?.[ticker]];
      const codigoCvm = String(Number(empresa?.codigoCvm));
      if (/^\d{1,8}$/.test(codigoCvm) && Number(codigoCvm) > 0) {
        try {
          if (!documentosCarregados.has(codigoCvm)) documentosCarregados.set(codigoCvm, obterJSON('dados/comunicados/' + codigoCvm + '.json', true));
          const resposta = await documentosCarregados.get(codigoCvm);
          if (versao !== pedido) return;
          comunicados = resposta;
        } catch {
          documentosCarregados.delete(codigoCvm);
          if (versao !== pedido) return;
          estado = 'erro';
          render();
          return;
        }
      }
      estado = 'pronto';
      render();
    }

    function carregarDividendos() {
      if (pedidoDividendos || !conectado || !tickers.length || !navigator.onLine) return;
      pedidoDividendos = obterJSON('https://brapi.dev/api/v2/stocks/dividends?symbols=' + PUBLICOS.join(','))
        .then(dados => {
          dividendos = Object.fromEntries((Array.isArray(dados.results) ? dados.results : [])
            .filter(item => !item.changed && PUBLICOS.includes(item.symbol))
            .map(item => [item.symbol, LicinValuation.pagamentos12m(item.data, hoje)]));
          if (conectado && PUBLICOS.includes(escolhida)) render();
        }).catch(() => { pedidoDividendos = null; });
    }

    function carregarBase() {
      if (base || pedidoBase || !conectado || !tickers.length || !navigator.onLine) return;
      if (!pedidoHistorico) {
        pedidoHistorico = obterJSON('dados/ri-historico-anual.json').then(dados => {
          historicoAnual = dados || {};
          if (base && !saida.contains(document.activeElement)) render();
        }).catch(() => { pedidoHistorico = null; });
      }
      pedidoBase = Promise.all([obterJSON('dados/empresas.json'),obterJSON('dados/ri-resumos.json').catch(()=>({})),
        obterJSON('dados/bazin-ri.json').catch(()=>({})), obterJSON('dados/graham-ri.json').catch(()=>({}))
      ]).then(([dados,ri,dividendosRi,lucrosRi]) => {
        base = dados;
        dadosRi = ri;
        bazinRi = dividendosRi ?? {};
        grahamRi = lucrosRi ?? {};
        selecionar(escolhida);
      }).catch(() => { erroBase = true; render(); }).finally(() => { pedidoBase = null; });
    }

    function atualizar({ estaConectado, ativos, precos, operacoes = [], creditos = [] }) {
      conectado = estaConectado;
      operacoesPosicao = conectado ? operacoes : [];
      creditosPosicao = conectado ? creditos : [];
      cotacoes = precos || {};
      const novos = conectado ? [...new Set(ativos.filter(ticker => codigo.test(ticker)))].sort() : [];
      const mudou = novos.join(',') !== tickers.join(',');
      tickers = novos;
      if (!conectado) { configuracoes.clear(); escolhasBalancos.clear(); }
      if (mudou) {
        seletor.replaceChildren(...tickers.map(ticker => new Option(ticker, ticker)));
        seletor.closest('label').hidden = !tickers.length;
        seletor.value = tickers.includes(escolhida) ? escolhida : tickers[0] || '';
        selecionar(seletor.value);
      } else if (!tickers.length) render();
      else if (iniciada && !saida.contains(document.activeElement)) render();
      if (iniciada) {
        carregarBase();
        carregarDividendos();
      }
    }

    function abrir() {
      if (iniciada) return;
      iniciada = true;
      render();
      carregarBase();
      carregarDividendos();
    }

    seletor.addEventListener('change', () => selecionar(seletor.value));
    saida.addEventListener('click', evento => {
      if (evento.target.closest('[data-analise-conta]')) abrirConta();
      const id=evento.target.closest('button[data-secao-empresa]')?.dataset.secaoEmpresa;
      if (!['resumo','comparar-balancos','historico','linha-tempo','resultado','setor','documentos','valor'].includes(id)) return;
      const bloco=saida.querySelector('[data-bloco-empresa="'+id+'"]');
      if (!bloco) return;
      bloco.focus({preventScroll:true});
      bloco.scrollIntoView({block:'start'});
    });
    saida.addEventListener('change', evento => {
      const campo = evento.target.dataset.compararBalancos;
      if (['grupo','a','b'].includes(campo)) {
        if(campo==='grupo') escolhasBalancos.set(escolhida,{grupo:evento.target.value});
        else {
          const bloco=evento.target.closest('[data-bloco-empresa]');
          escolhasBalancos.set(escolhida,Object.fromEntries([...bloco.querySelectorAll('[data-comparar-balancos]')].map(e=>[e.dataset.compararBalancos,e.value])));
        }
        render();
        saida.querySelector('[data-comparar-balancos="'+campo+'"]')?.focus({preventScroll:true});
        return;
      }
      if (!evento.target.matches('[data-periodo-empresa]')) return;
      periodo = Number(evento.target.value);
      render();
      saida.querySelector('[data-periodo-empresa]')?.focus();
    });
    saida.addEventListener('input', evento => {
      const campo = evento.target;
      if (!campo.matches('[data-bazin]')) return;
      const valores = configuracoes.get(escolhida) || {};
      valores[campo.dataset.bazin] = campo.value;
      configuracoes.set(escolhida, valores);
      const proventos = saida.querySelector('[data-bazin="proventos"]');
      const taxa = saida.querySelector('[data-bazin="taxa"]');
      saida.querySelector('[data-preco-bazin]').textContent = fecha(
        proventos.validity.valid && taxa.validity.valid ? LicinValuation.bazin(proventos.valueAsNumber, taxa.valueAsNumber) : null,
      );
      if (campo === proventos) saida.querySelector('[data-bazin-fonte]').textContent = 'Proventos informados nesta sessão.';
    });

    function atualizarPrecos(precos) {
      cotacoes = precos;
      const linha = saida.querySelector('[data-analise-cotacao]');
      if (!linha) return;
      const atual=cotacoes[escolhida];
      const numero=linha.querySelector('[data-analise-cotacao-numero]');
      if(atual?.preco>0&&numero&&globalThis.LicinNumerosVivos){
        linha.querySelector('[data-analise-cotacao-rotulo]').textContent=atual.data?'Cotação de '+dataBR(atual.data):'Fechamento';
        globalThis.LicinNumerosVivos.mostrar(numero,fecha(atual.preco));
        linha.hidden=false;
      }else{
        const conteudo=mostrarCotacao(atual);
        if (linha.innerHTML !== conteudo) linha.innerHTML = conteudo;
        linha.hidden = !conteudo;
      }
    }

    function selecionarTicker(ticker) {
      if (!conectado || !tickers.includes(ticker)) return false;
      seletor.value = ticker;
      abrir();
      selecionar(ticker);
      return true;
    }
    return { abrir, atualizar, atualizarPrecos, selecionarTicker };
  }

  globalThis.LicinAcompanhamento = Object.freeze({ montar });
})();
