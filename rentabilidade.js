(function (raiz) {
  'use strict';
  const ordenado = pontos => [...pontos].sort((a,b) => a.data.localeCompare(b.data));
  function carteira(pontos) {
    const dados = ordenado(pontos);
    let anterior = null, acumulado = 1, resultadoAcumulado = 0;
    return dados.map(p => {
      const fluxo = p.fluxo ?? 0, proventos = p.proventos ?? 0;
      if (!Number.isFinite(p.valor) || p.valor < 0 || !Number.isFinite(fluxo) || !Number.isFinite(proventos)) {
        anterior = null;
        return { data: p.data, indice: null };
      }
      // Convenção: fluxos de compra/venda no fim do dia; créditos separados.
      let indice = acumulado;
      if (anterior > 0) {
        const razao = (p.valor - fluxo + proventos) / anterior;
        if (!Number.isFinite(razao) || razao <= 0) indice = null;
        else { indice = acumulado *= razao; resultadoAcumulado += p.valor - fluxo + proventos - anterior; }
      }
      anterior = p.valor;
      return { data: p.data, indice, resultadoAcumulado };
    });
  }
  function variacao(pontos, a, b) {
    const [de, ate] = [a,b].sort();
    const inicio = pontos.find(p => p.data === de)?.indice;
    const fim = pontos.find(p => p.data === ate)?.indice;
    if (!Number.isFinite(inicio) || inicio <= 0 || !Number.isFinite(fim) ||
        pontos.some(p => p.data >= de && p.data <= ate && !Number.isFinite(p.indice))) return null;
    return fim / inicio - 1;
  }
  function cdi(pontos) {
    let indice = 1;
    return ordenado(pontos).filter(p => Number.isFinite(p.taxa) && p.taxa > -100)
      .map(p => ({ data: p.data, indice: indice *= 1 + p.taxa / 100 }));
  }
  const mesNumero = data => Number(data.slice(0,4))*12 + Number(data.slice(5,7))-1;
  function porMes(pontos, hoje, {soDatasObservadas=false,ateReferencia=null}={}) {
    if(soDatasObservadas) return [];
    const grupos = new Map();
    for(const ponto of ordenado(pontos)) {
      if(ponto.data>hoje) continue;
      const mes=ponto.data.slice(0,7);
      if(!grupos.has(mes)) grupos.set(mes,[]);
      grupos.get(mes).push(ponto);
    }
    const anos=new Map(), aceitavel=p=>p&&p.coberturaCompleta===true&&Number.isFinite(p.indice)&&p.indice>0;
    let anterior, anteriorMes, base, iniciado=false, interrompido=false;
    const anoAtual=hoje.slice(0,4), mesAtual=hoje.slice(0,7);
    const ultimoMes=[...grupos.keys()].at(-1);
    for(const [mes, grupo] of grupos) {
      const ano=mes.slice(0,4), i=Number(mes.slice(5,7))-1;
      const fim=grupo.at(-1);
      const aval = mesNumero(mes)-mesNumero(anteriorMes??mes)===1&&aceitavel(anterior)&&grupo.every(aceitavel);
      const razao = aval ? fim.indice/anterior.indice : null;
      const retorno = Number.isFinite(razao) && razao>0 ? razao-1 : null;
      if(!anos.has(ano)) anos.set(ano,{ano,meses:Array(12).fill(null),anual:null,acumulado:null,parcial:null});
      const linha=anos.get(ano);
      linha.meses[i]=retorno;
      if(retorno!==null&&!iniciado) { base=anterior.indice; iniciado=true; }
      else if(retorno===null&&iniciado) interrompido=true;
      linha.acumulado=iniciado&&!interrompido&&Number.isFinite(fim.indice/base)?fim.indice/base-1:null;
      if(mes===mesAtual||(mes===ultimoMes&&ateReferencia&&fim.data<ateReferencia)) linha.parcial=fim.data;
      anterior=fim; anteriorMes=mes;
    }
    for(const linha of anos.values()) {
      const n=linha.ano===anoAtual?Number(hoje.slice(5,7)):12;
      const janela=linha.meses.slice(0,n);
      if(!((linha.ano<anoAtual)&&linha.parcial)&&janela.every(x=>x!==null)) {
        const retorno=janela.reduce((produto,x)=>produto*(1+x),1)-1;
        if(Number.isFinite(retorno)) linha.anual=retorno;
      }
      if(linha.ano<anoAtual&&(!grupos.has(linha.ano+'-12')||linha.meses[11]===null)) linha.acumulado=null;
      if(linha.ano===anoAtual&&(!linha.parcial||linha.meses[n-1]===null)) linha.acumulado=null;
    }
    return [...anos.values()].reverse();
  }
  function mostrarTabela(elemento, pontos, hoje, opcoes={}) {
    const linhas=porMes(pontos,hoje,opcoes);
    const nota=opcoes.soDatasObservadas
      ? 'A renda fixa tem pontos observados, mas não há dados suficientes para retornos mensais comparáveis.'
      : linhas.length ? 'Mesmos filtros do gráfico. — indica falta de base ou de cobertura. O acumulado começa no primeiro mês calculável do recorte e não atravessa lacunas.'
      : 'Ainda não há histórico comparável neste recorte.';
    elemento.querySelector('[data-rent-nota]').textContent=nota;
    const area=elemento.querySelector('[data-rent-area]');
    area.hidden=!linhas.length;
    const html=document.createElement('tbody');
    const pt=new Intl.NumberFormat('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2});
    for(const linha of linhas) {
      const tr=html.insertRow();
      const ano=document.createElement('th');
      ano.scope='row';
      ano.textContent=linha.ano;
      tr.append(ano);
      const adicionar=(r,parcial)=>{
        const celula=tr.insertCell();
        celula.textContent=r===null?'—':pt.format(Math.abs(r)<0.00005?0:r);
        if(r===null) celula.setAttribute('aria-label','Sem base ou cobertura');
        else if(Math.abs(r)>=0.00005) celula.className=r>0?'positivo':'negativo';
        if(parcial&&r!==null) {
          const tag=document.createElement('small');
          tag.textContent='até '+parcial.slice(8,10)+'/'+parcial.slice(5,7);
          celula.append(tag);
        }
      };
      linha.meses.forEach((r,i)=>adicionar(r,linha.parcial&&i===Number(linha.parcial.slice(5,7))-1?linha.parcial:null));
      adicionar(linha.anual,linha.parcial);
      adicionar(linha.acumulado,linha.parcial);
    }
    elemento.querySelector('tbody').replaceWith(html);
  }
  const api = Object.freeze({ carteira, variacao, cdi, porMes, mostrarTabela });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.LicinRentabilidade = api;
})(globalThis);
