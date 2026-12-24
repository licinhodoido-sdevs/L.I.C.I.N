(function (raiz) {
  'use strict';
  const recebidos = typeof module === 'object' && module.exports ? require('./recebidos.js') : raiz.LicinRecebidos;
  const carteira = typeof module === 'object' && module.exports ? require('./carteira.js') : raiz.LicinCarteira;
  const formato = casas => new Intl.NumberFormat('pt-BR', {
    useGrouping: false, minimumFractionDigits: casas === 2 ? 2 : 0, maximumFractionDigits: casas,
  });
  const reais = formato(2);
  const quantidades = formato(8);
  const numero = (valor, fmt = reais) => Number.isFinite(valor) && valor >= 0 ? fmt.format(valor) : '';
  const dataBR = iso => textoData(iso) ? iso.split('-').reverse().join('/') : '';
  function textoData(texto) {
    if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
    const data = new Date(texto + 'T00:00:00Z');
    return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === texto;
  }
  function celula(valor) {
    let s = String(valor ?? '');
    // Proteção contra fórmulas, também quando o prefixo é mascarado por espaços ou controles.
    if (/^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(s.trimStart()) || /^[\t\r\n]/.test(s)) s = "'" + s;
    return /[";\r\n\t]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  }
  const tiposEvento = Object.freeze({ troca_codigo:'Troca de código', grupamento:'Grupamento', fracao:'Baixa de fração', bonificacao:'Bonificação' });
  const cabecalho = Object.freeze({
    lancamentos: ['Data da operação','Classe','Tipo','Ativo ou emissor','Quantidade','Preço unitário (R$)','Valor bruto da operação ou principal (R$)','Taxas (R$)','Observação','Quantidade anterior','Novo código','Custo fiscal registrado (R$)','Vencimento'],
    proventos: ['Data do crédito','Ativo','Tipo','Valor creditado (R$)','Origem','Observação'],
  });
  function registros(dados, modo) {
    if (modo === 'proventos') return (dados?.proventos ?? []).filter(recebidos.valido);
    return [
      ...(dados?.acoes ?? []).filter(op => op?.classe === 'acao' && ['compra','venda'].includes(op.tipo) ||
        op?.classe === 'evento_acao' && Object.hasOwn(tiposEvento, op.tipo)),
      ...(dados?.rendaFixa ?? []).filter(op => op?.classe === 'renda_fixa').flatMap(op=>{
        if(!op.historicoCdb)return [op];
        const R=typeof module==='object'&&module.exports?require('./renda-fixa.js'):raiz.LicinRendaFixa;
        return R.movimentosCdb(op).map(m=>({...m,classe:'renda_fixa',emissor:op.emissor,finalidade:op.finalidade,tipoCdb:m.tipo}));
      }),
    ].filter(op => textoData(op.data));
  }
  function linha(op) {
    if(op.classe==='renda_fixa'&&op.tipoCdb==='resgate')return [dataBR(op.data),op.finalidade==='caixa_tatico'?'Caixa tático (CDB)':'Renda fixa','Resgate',op.emissor,'','',numero(op.valorBruto),'','Principal retirado: '+numero(op.principal)+'; líquido recebido: '+numero(op.valorLiquido),'','','',''];
    if (op.classe === 'renda_fixa') return [dataBR(op.data),op.finalidade==='caixa_tatico'?'Caixa tático (CDB)':'Renda fixa','Aplicação',op.emissor,'','',numero(op.principal),'','Principal registrado; não é valor de resgate.','','','',dataBR(op.vencimento)];
    if (op.classe === 'evento_acao') return [dataBR(op.data),'Evento societário',tiposEvento[op.tipo],op.ticker,numero(op.quantidadePosterior ?? op.quantidade,quantidades),'','','',op.tipo === 'bonificacao' && op.custoFiscal == null ? 'Custo fiscal não informado' : '',numero(op.quantidadeAnterior,quantidades),op.destino,numero(op.custoFiscal),''];
    return [dataBR(op.data),op.segmento ? carteira.categorias[op.segmento] ?? 'Ações' : 'Ações',op.tipo === 'compra' ? 'Compra' : 'Venda',op.ticker,numero(op.quantidade,quantidades),numero(op.preco),numero(op.quantidade*op.preco),numero(op.taxas),op.taxas == null ? 'Taxas não informadas' : '','','','',''];
  }
  function anos(dados) {
    return [...new Set([...registros(dados,'lancamentos'), ...registros(dados,'proventos')].map(op=>op.data.slice(0,4)))].sort().reverse();
  }
  function gerar(dados, ano, modo) {
    ano = String(ano);
    if (!/^\d{4}$/.test(ano) || !Object.hasOwn(cabecalho,modo)) throw new RangeError('Ano ou tipo de exportação inválido.');
    const selecionados = registros(dados, modo).filter(op=>op.data.startsWith(ano+'-')).sort((a,b)=>a.data.localeCompare(b.data));
    const linhas = selecionados.map(op=> modo === 'proventos'
      ? [dataBR(op.data),op.ticker,op.tipo,numero(op.valorRecebido),'Extrato B3',op.tipo==='Reembolso'?'Classificação fiscal não avaliada':'Bruto e IRRF não informados']
      : linha(op));
    return {nome:'LICIN-'+modo+'-'+ano+'.csv', contagem:linhas.length,
      csv:'\uFEFF'+[cabecalho[modo], ...linhas].map(valores=>valores.map(celula).join(';')).join('\r\n')+'\r\n'};
  }
  function montar({painel, obterDados}) {
    const seletor=painel.querySelector('select');
    const botoes=[...painel.querySelectorAll('button[data-exportar]')];
    const status=painel.querySelector('[role=status]');
    const estado = { chave:'', ultima:'' };
    function atualizar() {
      const dados=obterDados();
      const opcoes=dados?anos(dados):[];
      const chave=opcoes.join(',');
      const anterior=seletor.value;
      if (chave !== estado.chave) {
        seletor.replaceChildren(...opcoes.map(a=>new Option(a,a)));
        if (opcoes.includes(anterior)) seletor.value=anterior;
        estado.chave=chave;
      }
      seletor.disabled=!opcoes.length;
      const capacidades=Object.fromEntries(Object.keys(cabecalho).map(m=>[m,Boolean(dados&&seletor.value&&registros(dados,m).some(op=>op.data.startsWith(seletor.value+'-')))]));
      for (const botao of botoes) botao.disabled=!capacidades[botao.dataset.exportar];
      const mensagem=!dados?'Entre na conta para exportar.':!opcoes.length?'Não há lançamentos nem créditos para exportar.':'';
      if (mensagem || estado.ultima) status.textContent=mensagem || '';
      estado.ultima=mensagem;
    }
    seletor.addEventListener('change',()=>{status.textContent='';atualizar();});
    for (const botao of botoes) botao.addEventListener('click',()=>{
      const dados=obterDados();
      if (!dados || !seletor.value) return;
      const arquivo=gerar(dados,seletor.value,botao.dataset.exportar);
      if (!arquivo.contagem) return;
      const endereco=URL.createObjectURL(new Blob([arquivo.csv],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');
      link.href=endereco;link.download=arquivo.nome;link.hidden=true;
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(endereco),1000);
      status.textContent=arquivo.contagem+(arquivo.contagem===1?' registro no arquivo baixado.':' registros no arquivo baixado.');
    });
    return {atualizar};
  }

  const api=Object.freeze({anos,celula,gerar,montar});
  if (typeof module === 'object' && module.exports) module.exports=api;
  else raiz.LicinExportacaoAnual=api;
})(globalThis);
