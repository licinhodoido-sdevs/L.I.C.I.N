(function(raiz){
  'use strict';
  const pct = new Intl.NumberFormat('pt-BR', {style:'percent', maximumFractionDigits:2, signDisplay:'exceptZero'});
  const reais = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL', signDisplay:'exceptZero'});
  const pontos = new Intl.NumberFormat('pt-BR', {maximumFractionDigits:2, signDisplay:'exceptZero'});
  const dia = new Intl.DateTimeFormat('pt-BR', {day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'});
  const diaEixo = new Intl.DateTimeFormat('pt-BR', {dateStyle:'short',timeZone:'UTC'});
  const paleta = ['var(--linha-carteira)','var(--up)','var(--gold)','#5e8fe1'];
  const estiloLinha=i=>({cor:paleta[i],largura:i===0?4.2:1.9});
  const corIntervalo=v=>v>0?"var(--up)":v<0?"var(--down)":"var(--muted)";
  function inicioComum(datas,series) {
    if(!series.length)return null;
    const indices=series.map(s=>new Map(s.pontos.map(p=>[p.data,p.indice])));
    const completo=data=>indices.every(m=>Number.isFinite(m.get(data))&&m.get(data)>0);
    return datas.find((d,i)=>i+1<datas.length&&completo(d)&&completo(datas[i+1]))??null;
  }
  function trechos(series,datas){
    const indices=series.map(s=>new Map(s.pontos.map(p=>[p.data,p.indice])));
    const primeiro=indices[0]??new Map();
    const tem=t=>Number.isFinite(primeiro.get(t))&&primeiro.get(t)>0;
    const inicios=datas.flatMap((t,i)=>i===0||tem(t)!==tem(datas[i-1])?[i]:[]);
    const curvas=series.map(()=>Array(datas.length).fill(null));
    let marco=null,ativos=0;
    for(let k=0;k<inicios.length;k++){
      const i=inicios[k],fim=inicios[k+1]??datas.length,ativa=tem(datas[i]),janela=datas.slice(i,fim);
      const comparaveis=series.filter((_,j)=>j!==0||ativa);
      if(ativa)ativos++;
      const baseComum=inicioComum(janela,comparaveis)??datas[i];
      if(ativa&&marco==null)marco=baseComum;
      indices.forEach((map,j)=>{
        const base=map.get(baseComum);
        if(!Number.isFinite(base)||base<=0)return;
        for(let p=datas.indexOf(baseComum);p<fim;p++){
          const valor=map.get(datas[p]);
          if(!Number.isFinite(valor)||valor<=0)break;
          curvas[j][p]=valor/base-1;
        }
      });
    }
    return {curvas,inicios,marco,ativos};
  }
  function caminhoTrechos(curva,x,y,inicios){
    const suave=globalThis.LicinGrafico?.curvaTemporal;
    if(suave){
      const limites=[...new Set([0,...inicios,curva.length])].sort((a,b)=>a-b);
      return limites.slice(1).map((fim,k)=>{
        const inicio=limites[k];
        return suave(curva.slice(inicio,fim),i=>x(inicio+i),y);
      }).join(' ');
    }
    const quebras=new Set(inicios);let vazio=true;
    return curva.map((v,i)=>{
      if(v==null){vazio=true;return '';}
      const p=(vazio||quebras.has(i)?'M':'L')+x(i)+' '+y(v);
      vazio=false;return p;
    }).join(' ');
  }
  function intervaloEfetivo(a,b,primeiraBase){
    const [i,j]=[a,b].sort((x,y)=>x-y);
    const de=primeiraBase>=0&&i<primeiraBase&&primeiraBase<j?primeiraBase:i;
    return {i,j,de,ajustado:de!==i};
  }
  let desenho=0;
  function montar(elemento, entradas) {
    const datas = [...new Set(entradas.flatMap(s=>s.pontos.map(p=>p.data)))].sort();
    if (datas.length < 2) {
      elemento.replaceChildren(document.createTextNode('Histórico insuficiente para comparar neste período.'));
      return;
    }
    const series = entradas.map(({nome,pontos},i)=>({nome,pontos,...estiloLinha(i),base:pontos[0]?.data}));
    const {curvas,inicios,marco,ativos}=trechos(series,datas);
    const valores = curvas.flat().filter(Number.isFinite);
    const max=Math.max(.01,...valores), min=Math.min(-.01,...valores);
    const compacto=elemento.clientWidth<520, largura=compacto?410:720, inicio=compacto?72:55, fim=largura-15, cima=17, baixo=210;
    const x=i=>inicio+(fim-inicio)*i/(datas.length-1), y=v=>baixo-(baixo-cima)*(v-min)/(max-min);
    const ticks=[...new Set(Array.from({length:compacto?3:4},(_,i)=>Math.round(i*(datas.length-1)/(compacto?2:3))))];
    const clipId='comparar-faixa-'+ ++desenho;
    const caminha=curva=>caminhoTrechos(curva,x,y,inicios);
    elemento.innerHTML = `<div class="comparar-figura"><div class="comparar-valores" data-valores role="status"></div><p class="comparar-cobertura" data-cobertura hidden></p><svg viewBox="0 0 ${largura} 240" role="img" aria-label="Gráfico de rentabilidade. Arraste para comparar duas datas." style="width:100%;height:auto;touch-action:pan-y">
    ${Array.from({length:5},(_,i)=>{const v=min+(max-min)*i/4;return `<text x="1" y="${y(v)+4}" fill="var(--muted)" font-size="${compacto?15:11}">${pct.format(v)}</text><path d="M${inicio} ${y(v)}H${fim}" stroke="var(--line)" />`;}).join('')}
    <defs><clipPath id="${clipId}"><rect data-recorte y="${cima}" height="${baixo-cima}" width="0"/></clipPath></defs>
    <rect data-trecho y="${cima}" height="${baixo-cima}" fill="var(--muted)" opacity=".20" hidden />
    ${[...curvas.keys()].slice(1).concat(0).map(j=>`<path data-serie="${j}" d="${caminha(curvas[j])}" fill="none" stroke="${series[j].cor}" stroke-width="${series[j].largura}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
    <path data-linha-intervalo d="${caminha(curvas[0])}" fill="none" stroke="var(--muted)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#${clipId})"/>

    <line data-data-grafico y1="${cima}" y2="${baixo}" stroke="var(--muted)" stroke-dasharray="3 3"/>
    ${ticks.map((i,n)=>`<path d="M${x(i)} ${baixo}v5" stroke="var(--muted)"/><text x="${x(i)}" y="233" text-anchor="${n===0?'start':n===ticks.length-1?'end':'middle'}" fill="var(--muted)" font-size="16">${diaEixo.format(new Date(datas[i]+'T12:00:00Z'))}</text>`).join('')}

    <rect data-toque-grafico x="${inicio}" y="0" width="${fim-inicio}" height="225" fill="transparent" />
    </svg><div class="comparar-datas" data-datas-intervalo></div></div><div class="av-filtros comparar-teclado"><label>De <input type="range" min="0" max="${datas.length-1}" value="0" data-de aria-label="Início do intervalo"></label> <label>Até <input type="range" min="0" max="${datas.length-1}" value="${datas.length-1}" data-ate aria-label="Fim do intervalo"></label></div>
    `;
    const svg=elemento.querySelector('svg'), alvo=elemento.querySelector('[data-toque-grafico]'), faixa=elemento.querySelector('[data-trecho]');
    const marca=elemento.querySelector('[data-data-grafico]'), de=elemento.querySelector('[data-de]'), ate=elemento.querySelector('[data-ate]');
    const datasIntervalo=elemento.querySelector('[data-datas-intervalo]');
    const saida=elemento.querySelector('[data-valores]'),recorte=elemento.querySelector('[data-recorte]'),linhaIntervalo=elemento.querySelector('[data-linha-intervalo]');
    const cobertura=elemento.querySelector('[data-cobertura]');
    const linhaVisivel=curvas[0].some((v,i)=>i>0&&!inicios.includes(i)&&Number.isFinite(v)&&Number.isFinite(curvas[0][i-1]));
    if(!linhaVisivel||ativos>1||marco&&marco!==datas[0]){
      cobertura.hidden=false;
      cobertura.textContent=!linhaVisivel
        ? (series[0].pontos.every(p=>p.situacao==='sem-posicao')?'Sem posição nessa categoria neste período.':'Minha carteira: histórico insuficiente para desenhar a linha neste período.')
        : ativos>1?'A carteira recomeça em 0% depois de ficar sem posição ou sem dados; os trechos anteriores continuam visíveis.'
        :'Comparação da carteira a partir de '+dia.format(new Date(marco+'T12:00:00Z'))+', primeira data com histórico comum.';
    }
    const basesValidas=new Set(series[0].pontos.filter(p=>Number.isFinite(p.indice)&&p.indice>0).map(p=>p.data));
    const primeiraBase=datas.findIndex(d=>basesValidas.has(d));
    function mostrar(a,b) {
      const {i:inicioSelecionado,j,de:i,ajustado}=intervaloEfetivo(a,b,primeiraBase);
      const variacaoCarteira=i===j?0:raiz.LicinRentabilidade.variacao(series[0].pontos,datas[i],datas[j]);
      const cor=corIntervalo(variacaoCarteira);
      faixa.toggleAttribute('hidden',i===j);
      faixa.setAttribute('fill',cor);linhaIntervalo.setAttribute('stroke',cor);
      for(const parte of [faixa,recorte]){parte.setAttribute('x',x(i));parte.setAttribute('width',x(j)-x(i));}
      for(const k of ['x1','x2']) marca.setAttribute(k,x(j));
      const data=i=>dia.format(new Date(datas[i]+'T12:00:00Z'));
      const dataTxt=document.createElement('strong');
      dataTxt.textContent='Rentabilidade no intervalo';
      datasIntervalo.textContent=ajustado ? 'Seleção: '+data(inicioSelecionado)+' a '+data(j)+' · Cálculo desde '+data(i)+' (primeira data da carteira)' : i===j?data(i):data(i)+' a '+data(j);
      saida.replaceChildren(dataTxt,...series.map((s,indice)=>{
        const linha=document.createElement('div');
        linha.className='comparar-serie'+(indice===0?' comparar-carteira-destaque':'');
        const nome=document.createElement('span'), cor=document.createElement('i');
        cor.style.background=s.cor;cor.setAttribute('aria-hidden','true');
        nome.append(cor,s.nome);
        const v=i===j?0:raiz.LicinRentabilidade.variacao(s.pontos,datas[i],datas[j]);
        const valor = document.createElement('strong');
        valor.className = v > 0 ? 'positivo' : v < 0 ? 'negativo' : '';
        const a=s.pontos.find(p=>p.data===datas[i]), b=s.pontos.find(p=>p.data===datas[j]);
        const delta = v==null ? '' : indice===0 && Number.isFinite(a?.resultadoAcumulado) && Number.isFinite(b?.resultadoAcumulado)
          ? reais.format(b.resultadoAcumulado-a.resultadoAcumulado) :
          ['Ibovespa','IFIX'].includes(s.nome) && Number.isFinite(a?.indice) && Number.isFinite(b?.indice)
          ? pontos.format(b.indice-a.indice)+' pts' : '';
        const semPosicao=indice===0&&s.pontos.some(p=>p.data>=datas[i]&&p.data<=datas[j]&&p.situacao==='sem-posicao');
        valor.textContent = v==null ? (semPosicao?'intervalo inclui período sem posição':'sem dados no intervalo') : pct.format(v);
        valor.title=valor.textContent;
        valor.classList.toggle('comparar-sem-dados',v==null);
        const detalhe=document.createElement('small');
        detalhe.className='comparar-detalhe';
        detalhe.textContent=delta;
        detalhe.title=delta;
        linha.append(nome,valor,detalhe);
        return linha;
      }));
    }
    let arrasto=null;
    const indice=e=>Math.max(0,Math.min(datas.length-1,Math.round(((e.clientX-svg.getBoundingClientRect().left)/svg.getBoundingClientRect().width*largura-inicio)/(fim-inicio)*(datas.length-1))));
    alvo.addEventListener('pointerdown',e=>{arrasto=indice(e);alvo.setPointerCapture(e.pointerId);mostrar(arrasto,arrasto);});
    alvo.addEventListener('pointermove',e=>{if(arrasto!==null)mostrar(arrasto,indice(e));});
    alvo.addEventListener('pointerup',e=>{if(arrasto===null)return;const j=indice(e);de.value=arrasto===j?0:arrasto;ate.value=j;arrasto=null;mostrar(+de.value,+ate.value);});
    alvo.addEventListener('pointercancel',()=>{arrasto=null;mostrar(+de.value,+ate.value);});
    for(const seletor of [de,ate])seletor.addEventListener('input',()=>mostrar(+de.value,+ate.value));
    de.value=marco?datas.indexOf(marco):0;
    mostrar(+de.value,datas.length-1);
  }
  raiz.LicinGraficoComparar=Object.freeze({montar,corIntervalo,estiloLinha,inicioComum,trechos,caminhoTrechos,intervaloEfetivo});
})(globalThis);
