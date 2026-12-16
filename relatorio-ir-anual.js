(function (raiz) {
  'use strict';
  const carteira = typeof module === 'object' && module.exports ? require('./carteira.js') : raiz.LicinCarteira;
  const recebidos = typeof module === 'object' && module.exports ? require('./recebidos.js') : raiz.LicinRecebidos;
  const reais = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const quantidade = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:8});
  const dataBR = s=>s.split('-').reverse().join('/');
  const zero = Object.freeze({quantidade:0,custo:0,aproximado:false});

  function dataValida(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const dia = new Date(s+'T12:00:00Z');
    return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0,10)===s;
  }
  function anos({acoes=[],proventos=[],hoje}={}) {
    if (!dataValida(hoje)) return [];
    const atual=Number(hoje.slice(0,4));
    const datas=[...acoes.map(a=>a?.data),...proventos.filter(recebidos.valido).map(p=>p.data)]
      .filter(d=>dataValida(d)&&d<=hoje).sort();
    const min=Math.max(1900,Math.min(atual-1,Number(datas[0]?.slice(0,4)??atual)));
    return Array.from({length:atual-min+1},(_,i)=>String(atual-i));
  }

  function retrato(acoes,data,custosIncompletos) {
    if (acoes.some(op=>!dataValida(op?.data))) return {data,estado:'bloqueado',ativos:new Map()};
    const ops=acoes.filter(op=>op.data<=data);
    if (!ops.length) return {data,estado:'sem-historico',ativos:new Map()};
    try {
      const r=carteira.calcular(ops,{}, {permitirSemCotacao:true});
      const ativos=new Map(r.posicoes.filter(p=>p.quantidade>0).map(p=>[p.ticker,
        {quantidade:p.quantidade,custo:p.custo,aproximado:Boolean(p.custoIncompleto || custosIncompletos)}]));
      return {data,estado:'calculado',ativos};
    } catch {
      return {data,estado:'bloqueado',ativos:new Map()};
    }
  }
  function construir({acoes=[],proventos=[],hoje,custosIncompletos=false}, ano) {
    ano=String(ano);
    if (!dataValida(hoje) || !/^(?:19|20|21)\d{2}$/.test(ano) || ano>hoje.slice(0,4)) throw new RangeError('Ano-base inválido.');
    const dezembro=ano+'-12-31';
    const ate=hoje<dezembro?hoje:dezembro;
    const anterior=retrato(acoes,String(Number(ano)-1)+'-12-31',custosIncompletos);
    const atual=retrato(acoes,ate,custosIncompletos);
    const tickers=[...new Set([...anterior.ativos.keys(),...atual.ativos.keys()])].sort();
    function posicao(s,t) {return s.estado==='calculado'?(s.ativos.get(t)??zero):null;}
    const posicoes=tickers.map(ticker=>({ticker,anterior:posicao(anterior,ticker),atual:posicao(atual,ticker)}));
    const creditos=new Map();
    const totais={Dividendo:0,JCP:0};
    const reembolsos=[];
    for(const p of proventos.filter(recebidos.valido)){
      if(!p.data.startsWith(ano+'-') || p.data>ate)continue;
      if(p.tipo==='Reembolso') { reembolsos.push({ticker:p.ticker,data:p.data,centavos:Math.round(p.valorRecebido*100)}); continue; }
      if(!creditos.has(p.ticker))creditos.set(p.ticker,{ticker:p.ticker,Dividendo:0,JCP:0});
      const centavos=Math.round(p.valorRecebido*100);
      creditos.get(p.ticker)[p.tipo]+=centavos;
      totais[p.tipo]+=centavos;
    }
    return {ano,ate,parcial:ate<dezembro,anterior:{data:anterior.data,estado:anterior.estado},
      atual:{data:atual.data,estado:atual.estado},posicoes,
      creditos:[...creditos.values()].sort((a,b)=>a.ticker.localeCompare(b.ticker)),totais,reembolsos:reembolsos.sort((a,b)=>a.data.localeCompare(b.data)||a.ticker.localeCompare(b.ticker))};
  }

  function el(tag,texto,atributos={}) {
    const e=document.createElement(tag);
    if(texto!=null)e.textContent=texto;
    for(const [k,v] of Object.entries(atributos))e.setAttribute(k,v);
    return e;
  }
  function tabela(colunas,linhas,rotulo) {
    const t=el('table',null,{'aria-label':rotulo});
    const h=el('thead'), cab=el('tr'), corpo=el('tbody');
    for(const coluna of colunas)cab.append(el('th',coluna,{scope:'col'}));
    h.append(cab);
    for(const valores of linhas) {
      const linha=el('tr');
      valores.forEach((v,i)=>linha.append(el(i?'td':'th',v,i?{}:{scope:'row'})));
      corpo.append(linha);
    }
    t.append(h,corpo);
    return t;
  }
  function render(r) {
    const saida=el('article',null,{class:'ir-anual-relatorio','aria-label':'Relatório de apoio ao Imposto de Renda'});
    saida.append(el('h2','Relatório anual de apoio ao IR — '+r.ano),
      el('p',r.parcial?'Parcial: dados com data até '+dataBR(r.ate)+'. Ainda não representa o encerramento do ano-base.':'Ano-base encerrado em '+dataBR(r.ate)+'.'),
      el('p','Material para conferência. Não é declaração, informe oficial ou cálculo de imposto. Compare com os extratos, notas e informes da corretora, dos emissores e dos demais custodiante(s).'),
      el('h3','Posição em ações e custo registrado'),
      el('p','O custo é o das operações registradas, não a cotação de mercado. O app não comprova que todo o histórico ou custos fiscais estão completos.'));
    for(const d of [r.anterior,r.atual]){
      if(d.estado==='bloqueado')saida.append(el('p',dataBR(d.data)+': posição indisponível, pois o histórico não fecha. Revise os lançamentos.'));
      if(d.estado==='sem-historico')saida.append(el('p',dataBR(d.data)+': sem histórico registrado até esta data; isso não confirma saldo zero.'));
    }
    if(r.posicoes.length) {
      const fmt=p=>p?[quantidade.format(p.quantidade),reais.format(p.custo)+(p.aproximado?' (aprox.)':'')]:['—','—'];
      saida.append(tabela(['Ativo','Qtd. em '+dataBR(r.anterior.data),'Custo em '+dataBR(r.anterior.data),
        'Qtd. em '+dataBR(r.atual.data),'Custo em '+dataBR(r.atual.data)],r.posicoes.map(p=>[p.ticker,...fmt(p.anterior),...fmt(p.atual)]),'Posição registrada nas datas de corte'));
    }else saida.append(el('p','Não há posições registradas para as datas disponíveis.'));
    if(r.posicoes.some(p=>p.anterior?.aproximado || p.atual?.aproximado))
      saida.append(el('p','Aprox.: taxas, eventos ou custo fiscal incompletos. Confirme o custo nos documentos antes de usar.'));
    saida.append(el('h3','Proventos recebidos'),
      el('p','Créditos registrados, em reais, agrupados por ativo. Não inclui anúncios ou previsões, não indica valor bruto, CNPJ da fonte, IRRF ou tratamento fiscal.'));
    if(r.creditos.length) {
      const fmt=v=>v?reais.format(v/100):'—';
      saida.append(tabela(['Ativo','Dividendos creditados','JCP creditados'],[
        ...r.creditos.map(c=>[c.ticker,fmt(c.Dividendo),fmt(c.JCP)]),
        ['Total registrado',fmt(r.totais.Dividendo),fmt(r.totais.JCP)]],'Proventos efetivamente registrados'));
    } else saida.append(el('p','Nenhum dividendo ou JCP registrado para o período; confira os informes oficiais.'));
    if (r.reembolsos.length) {
      saida.append(el('h3','Reembolsos registrados · conferir no informe'),
        el('p','Estes créditos não foram classificados como dividendos ou JCP nem somados aos seus totais. Confira a natureza e o tratamento fiscal no informe oficial.'),
        tabela(['Data do crédito','Ativo','Valor creditado'],r.reembolsos.map(c=>[dataBR(c.data),c.ticker,reais.format(c.centavos/100)]),'Reembolsos registrados sem classificação fiscal'));
    }
    saida.append(el('p','Este relatório não inclui renda fixa, cripto, outros bens, imposto devido, prejuízos a compensar ou envio à Receita Federal.'));
    return saida;
  }

  function imprimir(relatorio) {
    if(document.getElementById('ir-anual-impressao'))return;
    const copia=relatorio.cloneNode(true);
    copia.id='ir-anual-impressao';
    document.body.append(copia);
    document.body.classList.add('ir-anual-imprimindo');
    function limpar(){
      document.body.classList.remove('ir-anual-imprimindo');
      copia.remove();
      window.removeEventListener('afterprint',limpar);
    }
    window.addEventListener('afterprint',limpar,{once:true});
    try {window.print();}
    catch {limpar();throw new Error('Impressão indisponível.');}
  }
  function montar(elemento,dados=null) {
    const grupo=el('div',null,{class:'ir-anual-controles'});
    const seletor=el('select',null,{'aria-label':'Ano-base do relatório'});
    const rotulo=el('label','Ano-base ');rotulo.append(seletor);
    const botao=el('button','Imprimir / salvar como PDF',{type:'button',class:'btn'});
    const estado=el('p',null,{class:'subtexto',role:'status'});
    const corpo=el('div');
    grupo.append(rotulo,botao);
    elemento.replaceChildren(grupo,estado,corpo);
    function desenhar(){
      corpo.replaceChildren();
      botao.disabled=!dados || !seletor.value;
      if (dados && seletor.value) corpo.append(render(construir(dados,seletor.value)));
    }
    function atualizar(novos){
      dados=novos;
      const disponiveis=anos(dados??{});
      const anterior=seletor.value;
      const atual=dados?.hoje?.slice(0,4);
      seletor.replaceChildren(...disponiveis.map(a=>new Option(a,a)));
      seletor.value=disponiveis.includes(anterior)?anterior:(disponiveis.find(a=>a!==atual)??disponiveis[0]??'');
      seletor.disabled=!disponiveis.length;
      estado.textContent=dados?'O navegador permite escolher “Salvar como PDF” na tela de impressão.':'Entre na sua conta para montar o relatório.';
      desenhar();
    }
    seletor.addEventListener('change',desenhar);
    botao.addEventListener('click',()=>{
      if(!corpo.firstElementChild)return;
      try {imprimir(corpo.firstElementChild);}
      catch {estado.textContent='Seu navegador não conseguiu abrir a impressão. Tente pelo menu de impressão do navegador.';}
    });
    atualizar(dados);
    return {atualizar};
  }
  const api=Object.freeze({anos,construir,montar});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.LicinRelatorioIRAnual=api;
})(globalThis);
