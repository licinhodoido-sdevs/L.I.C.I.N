(function(raiz){
  'use strict';
  const qtd=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:8});
  const titulos=Object.freeze({
    troca_codigo:'Troca de código',grupamento:'Grupamento',bonificacao:'Bonificação',fracao:'Baixa de fração'
  });
  const codigo=x=>typeof x==='string'&&/^[A-Z][A-Z0-9]{1,11}$/.test(x);
  const quantidade=x=>Number.isFinite(x)&&x>0;
  function descrever(e) {
    const q=e.quantidade;
    if(e.tipo==='troca_codigo')return quantidade(q)
      ? qtd.format(q)+(q===1?' ação passou':' ações passaram')+' para '+e.destino+'. Não foi uma venda.'
      : 'A posição passou para '+e.destino+'. Não foi uma venda.';
    if(e.tipo==='grupamento')return quantidade(e.quantidadeAnterior)&&quantidade(e.quantidadePosterior)
      ? qtd.format(e.quantidadeAnterior)+' → '+qtd.format(e.quantidadePosterior)+' ações. Não foi uma venda.'
      : 'A quantidade de ações foi ajustada. Não foi uma venda.';
    if(e.tipo==='bonificacao')return quantidade(q)
      ? qtd.format(q)+(q===1?' ação adicionada':' ações adicionadas')+' à posição. Não foi uma compra.'
      : 'Ações adicionadas à posição. Não foi uma compra.';
    return (quantidade(q)?qtd.format(q)+' ação em fração baixada do saldo. ':'Fração baixada do saldo. ')
      +'Não confirma crédito em dinheiro.';
  }
  function listar(ops,{ticker='',ano=''}={}) {
    return (ops??[]).filter(e=>e?.classe==='evento_acao'&&Object.hasOwn(titulos,e.tipo)&&codigo(e.ticker)&&
      (e.tipo!=='troca_codigo'||codigo(e.destino))&&typeof e.data==='string'&&/^\d{4}-\d\d-\d\d$/.test(e.data)&&
      (!ano||e.data.slice(0,4)===ano)&&(!ticker||e.ticker===ticker||e.tipo==='troca_codigo'&&e.destino===ticker))
      .map(e=>({data:e.data,tipo:e.tipo,titulo:titulos[e.tipo],ticker:e.ticker,
        destino:e.tipo==='troca_codigo'?e.destino:null,ativo:e.tipo==='troca_codigo'?e.ticker+' → '+e.destino:e.ticker,
        detalhe:descrever(e)})).sort((a,b)=>b.data.localeCompare(a.data));
  }
  function montar(cartao) {
    let operacoes=[];
    const ano=cartao.querySelector('[data-evento-ano]'),ativo=cartao.querySelector('[data-evento-ativo]');
    const itens=cartao.querySelector('[data-evento-lista]'),resumo=cartao.querySelector('[data-evento-resumo]');
    const doc=cartao.ownerDocument;
    function opcoes(seletor,rotulo,valores){
      const anterior=seletor.value,assinatura=valores.join(',');
      if(seletor.dataset.opcoes===assinatura)return;
      seletor.replaceChildren(...['',...valores].map(v=>{
        const o=doc.createElement('option');o.value=v;o.textContent=v||rotulo;return o;
      }));
      seletor.value=valores.includes(anterior)?anterior:'';
      seletor.dataset.opcoes=assinatura;
    }
    function mostrar(){
      itens.replaceChildren();
      const registros=listar(operacoes,{ano:ano.value,ticker:ativo.value});
      resumo.textContent=registros.length===1?'1 mudança registrada':registros.length?registros.length+' mudanças registradas':'Nenhuma mudança registrada para esse filtro.';
      for(const e of registros){
        const linha=doc.createElement('li'), cab=doc.createElement('div'), titulo=doc.createElement('strong'), quando=doc.createElement('time');
        titulo.textContent=e.ativo+' · '+e.titulo;
        quando.dateTime=e.data;quando.textContent=e.data.split('-').reverse().join('/');
        cab.append(titulo,quando);
        const detalhe=doc.createElement('p');detalhe.textContent=e.detalhe;
        linha.append(cab,detalhe);itens.append(linha);
      }
    }
    ano.addEventListener('change',mostrar);
    ativo.addEventListener('change',mostrar);
    return {atualizar(ops){
      operacoes=ops;
      const registros=listar(ops);
      opcoes(ano,'Todos os anos',[...new Set(registros.map(e=>e.data.slice(0,4)))].sort().reverse());
      opcoes(ativo,'Todos os ativos',[...new Set(registros.flatMap(e=>[e.ticker,e.destino]).filter(Boolean))].sort());
      mostrar();
    }};
  }
  const api=Object.freeze({listar,montar});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.LicinEventosVisuais=api;
})(globalThis);
