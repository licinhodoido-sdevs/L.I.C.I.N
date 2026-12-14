(function(raiz){
  'use strict';
  const pct = new Intl.NumberFormat('pt-BR', {style:'percent', maximumFractionDigits:2, signDisplay:'exceptZero'});
  const reais = new Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL', signDisplay:'exceptZero'});
  const pontos = new Intl.NumberFormat('pt-BR', {maximumFractionDigits:2, signDisplay:'exceptZero'});
  const dia = new Intl.DateTimeFormat('pt-BR', {dateStyle:'short', timeZone:'UTC'});
  const paleta = ['var(--destaque-vinho)','var(--up)','var(--gold)','#5e8fe1'];
  function montar(elemento, entradas) {
    const datas = [...new Set(entradas.flatMap(s=>s.pontos.map(p=>p.data)))].sort();
    if (datas.length < 2) {
      elemento.replaceChildren(document.createTextNode('Histórico insuficiente para comparar neste período.'));
      return;
    }
    const series = entradas.map(({nome,pontos},i)=>({nome,pontos,cor:paleta[i],base:pontos[0]?.data}));
    const curvas = series.map(s => datas.map(d => s.base !== datas[0] ? null : raiz.LicinRentabilidade.variacao(s.pontos,s.base,d)));
    const valores = curvas.flat().filter(Number.isFinite);
    const max=Math.max(.01,...valores), min=Math.min(-.01,...valores);
    const largura=720, inicio=55, fim=705, cima=17, baixo=210;
    const x=i=>inicio+(fim-inicio)*i/(datas.length-1), y=v=>baixo-(baixo-cima)*(v-min)/(max-min);
    elemento.innerHTML = `<svg viewBox="0 0 720 230" role="img" aria-label="Gráfico de rentabilidade. Arraste para comparar duas datas." style="width:100%;height:auto;touch-action:pan-y">
    ${Array.from({length:5},(_,i)=>{const v=min+(max-min)*i/4;return `<text x="1" y="${y(v)+4}" fill="var(--muted)" font-size="11">${pct.format(v)}</text><path d="M${inicio} ${y(v)}H${fim}" stroke="var(--line)" />`;}).join('')}
    <rect data-trecho y="${cima}" height="${baixo-cima}" fill="var(--destaque-vinho)" opacity=".18" hidden />
    ${curvas.map((curva,j)=>{let vazio=true;const d=curva.map((v,i)=>{if(v==null){vazio=true;return '';}const s=(vazio?'M':'L')+x(i)+' '+y(v);vazio=false;return s;}).join(' ');return `<path d="${d}" fill="none" stroke="${series[j].cor}" stroke-width="2.3"/>`;}).join('')}
    <line data-data-grafico y1="${cima}" y2="${baixo}" stroke="var(--muted)" stroke-dasharray="3 3"/>
    <rect data-toque-grafico x="${inicio}" y="0" width="${fim-inicio}" height="225" fill="transparent" />
    </svg><div class="av-filtros"><label>De <input type="range" min="0" max="${datas.length-1}" value="0" data-de aria-label="Início do intervalo"></label> <label>Até <input type="range" min="0" max="${datas.length-1}" value="${datas.length-1}" data-ate aria-label="Fim do intervalo"></label></div>
    <div data-valores role="status"></div>`;
    const svg=elemento.querySelector('svg'), alvo=elemento.querySelector('[data-toque-grafico]'), faixa=elemento.querySelector('[data-trecho]');
    const marca=elemento.querySelector('[data-data-grafico]'), de=elemento.querySelector('[data-de]'), ate=elemento.querySelector('[data-ate]');
    const saida=elemento.querySelector('[data-valores]');
    function mostrar(a,b) {
      const [i,j]=[a,b].sort((x,y)=>x-y);
      faixa.toggleAttribute('hidden',i===j);
      faixa.setAttribute('x',x(i)); faixa.setAttribute('width',x(j)-x(i));
      for(const k of ['x1','x2']) marca.setAttribute(k,x(j));
      const data=i=>dia.format(new Date(datas[i]+'T12:00:00Z'));
      const dataTxt=document.createElement('strong');
      dataTxt.textContent=data(i)+' a '+data(j);
      saida.replaceChildren(dataTxt,...series.map(s=>{
        const linha=document.createElement('div');
        const v=i===j?0:raiz.LicinRentabilidade.variacao(s.pontos,datas[i],datas[j]);
        const valor = document.createElement('strong');
        valor.className = v > 0 ? 'positivo' : v < 0 ? 'negativo' : '';
        const a=s.pontos.find(p=>p.data===datas[i]), b=s.pontos.find(p=>p.data===datas[j]);
        const delta = v==null ? '' : s.nome==='Carteira de ações' && Number.isFinite(a?.resultadoAcumulado) && Number.isFinite(b?.resultadoAcumulado)
          ? reais.format(b.resultadoAcumulado-a.resultadoAcumulado)+' · ' :
          ['Ibovespa','IFIX'].includes(s.nome) && Number.isFinite(a?.indice) && Number.isFinite(b?.indice)
          ? pontos.format(b.indice-a.indice)+' pts · ' : '';
        valor.textContent = v==null ? 'sem dados no intervalo' : delta + pct.format(v);
        linha.append(s.nome+': ',valor);
        return linha;
      }));
    }
    let arrasto=null;
    const indice=e=>Math.max(0,Math.min(datas.length-1,Math.round(((e.clientX-svg.getBoundingClientRect().left)/svg.getBoundingClientRect().width*largura-inicio)/(fim-inicio)*(datas.length-1))));
    alvo.addEventListener('pointerdown',e=>{arrasto=indice(e);alvo.setPointerCapture(e.pointerId);mostrar(0,arrasto);});
    alvo.addEventListener('pointermove',e=>{if(arrasto!==null)mostrar(arrasto,indice(e));});
    alvo.addEventListener('pointerup',e=>{if(arrasto===null)return;const j=indice(e);de.value=arrasto===j?0:arrasto;ate.value=j;arrasto=null;mostrar(+de.value,+ate.value);});
    alvo.addEventListener('pointercancel',()=>{arrasto=null;mostrar(+de.value,+ate.value);});
    for(const seletor of [de,ate])seletor.addEventListener('input',()=>mostrar(+de.value,+ate.value));
    mostrar(0,datas.length-1);
  }
  raiz.LicinGraficoComparar=Object.freeze({montar});
})(globalThis);
