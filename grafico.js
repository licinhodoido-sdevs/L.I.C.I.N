(() => {
  const nomeMes = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });

  function serie(acoes, rendaFixa, hoje) {
    const mesesOrigem = [...acoes, ...rendaFixa].map(op => op.data)
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= hoje).sort();
    if (!mesesOrigem.length) return [];
    const [primeiroAno, primeiroMes] = mesesOrigem[0].split('-').map(Number);
    const [ano, mes] = hoje.split('-').map(Number);
    const total = (ano - primeiroAno) * 12 + mes - primeiroMes + 1;
    const calcular=custoPorData(acoes,rendaFixa,hoje);
    return Array.from({ length: total }, (_, i) => {
      const ultimoDia = new Date(Date.UTC(primeiroAno, primeiroMes + i, 0));
      const data = i === total - 1 ? hoje : ultimoDia.toISOString().slice(0, 10);
      return { ...calcular(data), mes: nomeMes.format(ultimoDia).replace('.', '') };
    });
  }

  function selecionarPeriodo(serie, periodo) {
    if (periodo==='tudo') return serie;
    if (typeof periodo==='string' && /^\d{4}$/.test(periodo)) return serie.filter(p=>p.data.startsWith(periodo+'-'));
    return serie.slice(-(Number.isInteger(periodo)&&periodo>0 ? periodo : 12));
  }

  function variacaoCusto(a, b) {
    const [inicio, fim] = a.data <= b.data ? [a, b] : [b, a];
    if(!Number.isFinite(inicio.valor)||!Number.isFinite(fim.valor))return {diferenca:null,percentual:null};
    const diferenca = fim.valor - inicio.valor;
    return { diferenca, percentual: inicio.valor > 0 ? diferenca / inicio.valor * 100 : null };
  }

  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const moedaComSinal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', signDisplay: 'exceptZero' });
  const percentualComSinal = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const dataBR = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  // A série contábil continua nula se o custo final não estiver confirmado.
  function amostra(p) {
    const parcial=!Number.isFinite(p.valor)&&Number.isFinite(p.subtotal);
    return {...p,parcial,valor:parcial?p.subtotal:Number.isFinite(p.valor)?p.valor:null};
  }
  function leitura(p) {
    if(p.valor===null)return 'Sem dados'+(p.motivo?' · '+p.motivo:'');
    return moeda.format(p.valor)+(p.parcial?' · subtotal · custo a conferir':'');
  }

  function grafico(elemento, historicoMensal, periodo) {
    const janela = selecionarPeriodo(historicoMensal, periodo).map(amostra);
    if (!janela.length) {
      elemento.innerHTML = '<p class="subtexto">Sem dados neste período.</p>';
      return;
    }
    const largura = elemento.clientWidth || 600;
    const altura = 249;
    const margem = 49;
    const base = 217;
    const maior = Math.max(...janela.map(ponto => ponto.valor), 1000);
    const ordem = 10 ** Math.floor(Math.log10(maior / 4));
    const intervalo = Math.ceil(maior / (ordem * 4)) * ordem;
    const teto = intervalo * 4;
    const pontos = janela.map((ponto, indice) => ({
      ...ponto,
      x: margem + (largura - margem - 14) * (janela.length===1 ? .5 : indice / (janela.length - 1)),
      y: ponto.valor===null ? null : base - (base - 13) * ponto.valor / teto,
    }));
    const grade = Array.from({ length: 5 }, (_, indice) => {
      const y = base - (base - 13) * indice / 4;
      const valorMil = decimal.format(intervalo * indice / 1000);
      return `<path d="M${margem - 4} ${y}H${largura - 14}" stroke="var(--line)"/>
        <text x="0" y="${y + 3}" fill="var(--muted)" font-size="10">R$ ${indice ? valorMil + ' mil' : '0'}</text>`;
    });
    const linha = curvaTemporal(pontos.map(p=>p.parcial?null:p.y),i=>pontos[i].x,v=>v);
    const parcial = curvaTemporal(pontos.map(p=>p.parcial?p.y:null),i=>pontos[i].x,v=>v);
    const area = pontos.some(p=>p.parcial||p.y===null)?'':linha+'L'+pontos.at(-1).x+' '+base+'H'+pontos[0].x+'Z';
    const passo = Math.max(1, Math.ceil(janela.length / Math.max(3, Math.floor((largura-60)/64))));
    const lacuna=pontos.some(p=>p.valor===null);
    const aviso = !pontos.some(p=>p.valor!==null) ? 'Sem dados neste período' :
      parcial ? 'Tracejado · subtotal com custos a conferir' : lacuna?'Há períodos sem dados':'';
    const instrucao = aviso|| 'Selecione dois pontos para comparar o custo.';
    elemento.innerHTML = `
      ${aviso?'<small class="subtexto">'+aviso+'</small>':''}
      ${pontos.length > 1 || lacuna ? `<div class="grafico-custo-leitura" data-variacao-custo role="status">${instrucao}</div>` : ''}
      <svg class="grafico-custo-svg" viewBox="0 0 ${largura} ${altura}" style="height:${altura}px" role="group" aria-label="Custo em carteira por mês">
        <defs><linearGradient id="sombra-grafico" x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop offset="0%" stop-color="var(--destaque-vinho)" stop-opacity=".26"/>
          <stop offset="100%" stop-color="var(--destaque-vinho)" stop-opacity="0"/>
        </linearGradient></defs>
        ${grade.join('')}
        <path data-area-custo d="${area}" fill="url(#sombra-grafico)"/>
        <path data-linha-custo d="${linha}" fill="none" stroke="var(--destaque-vinho)" stroke-width="2.25" stroke-linejoin="round"/>
        <path data-subtotal d="${parcial}" fill="none" stroke="var(--destaque-vinho)" stroke-dasharray="5 3" stroke-width="2.25"/>
        ${pontos.map(({ x, y, data, mes, valor }, indice) => {
          const descricao = `${dataBR.format(new Date(data))} · ${leitura(pontos[indice])}`;
          const rotulo = indice % passo === (janela.length - 1) % passo;
          return `<g tabindex="0" role="button" aria-pressed="false" aria-label="${descricao}" data-ponto="${descricao}">
            <line x1="${x}" x2="${x}" y1="10" y2="${base}" stroke="transparent" stroke-width="18"/>
            ${valor===null ? `<text x="${x}" y="115" text-anchor="middle" fill="var(--muted)" font-size="16">–</text>` : `
            <circle cx="${x}" cy="${y}" r="2.7" fill="var(--destaque-vinho)"/>
            <circle cx="${x}" cy="${y}" r="6" fill="var(--panel)" stroke="var(--destaque-vinho)" opacity="0" pointer-events="none"/>
`}
            ${rotulo ? `<text x="${x}" y="238" text-anchor="middle" fill="var(--muted)" font-size="10">${periodo === "tudo" ? mes + "/" + data.slice(2,4) : mes}</text>` : ''}
          </g>`;
        }).join('')}
      </svg>
      <span class="grafico-ponto-balao" data-grafico-balao aria-hidden="true" hidden></span>`;
    const balao = elemento.querySelector('[data-grafico-balao]');
    const resumo = elemento.querySelector('[data-variacao-custo]');
    const botoes = [...elemento.querySelectorAll('[data-ponto]')];
    const svg = elemento.querySelector('svg');
    let fixado = null, ativo = null, selecao = [], gesto = null, bloquearClique = false;
    let legenda = '', sentido = '';
    function anunciar() { if (resumo) resumo.textContent = legenda || instrucao; }
    function aplicarSelecao(indices, narrar = true) {
      for (const i of selecao) botoes[i].setAttribute('aria-pressed', 'false');
      selecao = indices;
      for (const i of selecao) botoes[i].setAttribute('aria-pressed', 'true');
      if (!resumo) return;
      legenda = selecao.length ? 'Selecione outro ponto.' : '';
      sentido = '';
      if(selecao.some(i=>pontos[i].valor===null)){
        legenda='Sem dados para comparar';
      } else if(selecao.some(i=>pontos[i].parcial)){
        legenda='Custo a conferir';
      } else if (selecao.length === 2) {
        const { diferenca, percentual } = variacaoCusto(pontos[selecao[0]], pontos[selecao[1]]);
        const taxa = percentual === null ? '' : ' · ' + percentualComSinal.format(percentual / 100);
        legenda = 'Variação do custo: ' + moedaComSinal.format(diferenca) + taxa;
        sentido = diferenca > 0 ? 'alta' : diferenca < 0 ? 'queda' : 'estavel';
      }
      if (narrar) anunciar();
    }
    function selecionar(ponto, indice) {
      fixado = ponto;
      if (resumo) {
        if (selecao.length !== 1) aplicarSelecao([indice]);
        else if (selecao[0] !== indice) aplicarSelecao([selecao[0], indice]);
      }
      mostrar(ponto);
    }
    function mostrar(ponto) {
      if (ativo) ativo.removeAttribute('data-ponto-ativo');
      ativo = ponto;
      if (!ponto) { balao.hidden = true; return; }
      const ancora = ponto.querySelector('circle, text').getBoundingClientRect();
      const caixa = elemento.getBoundingClientRect();
      if (!caixa.width || !ancora.width) { balao.hidden = true; return; }
      balao.textContent = ponto.dataset.ponto;
      if (ponto === fixado && legenda) {
        const detalhe = document.createElement('span');
        detalhe.className = 'grafico-custo-delta';
        detalhe.textContent = legenda;
        if (sentido) detalhe.dataset.sentido = sentido;
        balao.append(detalhe);
      }
      balao.hidden = false;
      const x = (ancora.x + ancora.width / 2) - caixa.x;
      const y = (ancora.y + ancora.height / 2) - caixa.y;
      const bw = balao.offsetWidth, bh = balao.offsetHeight;
      const cima = y - bh - 10;
      balao.style.left = Math.max(2, Math.min(x - bw / 2, caixa.width - bw - 2)) + 'px';
      balao.style.top = Math.max(2, cima >= 2 ? cima : Math.min(y + 10, caixa.height - bh - 2)) + 'px';
      ponto.setAttribute('data-ponto-ativo', '');
    }
    function pontoEmX(clienteX) {
      const caixa = svg.getBoundingClientRect();
      const x = (clienteX - caixa.left) * largura / caixa.width;
      return Math.max(0, Math.min(pontos.length - 1,
        Math.round((x - margem) * (pontos.length - 1) / (largura - margem - 14))));
    }
    if (resumo) {
      svg.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        bloquearClique = false;
        const caixa = svg.getBoundingClientRect();
        const y = (e.clientY - caixa.top) * altura / caixa.height;
        if (y < 0 || y > base + 7) return;
        gesto = { id: e.pointerId, x: e.clientX, y: e.clientY, inicio: pontoEmX(e.clientX),
          anterior: selecao, fixadoAnterior: fixado, arrastando: false };
      });
      svg.addEventListener('pointermove', e => {
        if (!gesto || gesto.id !== e.pointerId) return;
        if (!gesto.arrastando) {
          const dx = Math.abs(e.clientX - gesto.x), dy = Math.abs(e.clientY - gesto.y);
          if (dy > 8 && dy > dx) { gesto = null; return; }
          if (dx < 8) return;
          gesto.arrastando = true;
          bloquearClique = true;
          svg.setPointerCapture(e.pointerId);
        }
        const fim = pontoEmX(e.clientX);
        const indices = fim === gesto.inicio ? [fim] : [gesto.inicio, fim];
        if (fixado === botoes[fim] && selecao.length === indices.length && indices.every((i, j) => selecao[j] === i)) return;
        fixado = botoes[fim];
        aplicarSelecao(indices, false);
        mostrar(fixado);
      });
      svg.addEventListener('pointerup', e => {
        if (!gesto || gesto.id !== e.pointerId) return;
        if (gesto.arrastando) {
          fixado?.focus({ preventScroll: true });
          anunciar();
        }
        gesto = null;
      });
      svg.addEventListener('pointercancel', e => {
        if (!gesto || gesto.id !== e.pointerId) return;
        if (gesto.arrastando) {
          fixado = gesto.fixadoAnterior;
          aplicarSelecao(gesto.anterior);
          mostrar(fixado);
        }
        gesto = null;
      });
      svg.addEventListener('pointerleave', () => { if (gesto && !gesto.arrastando) gesto = null; });
    }
    for (const [indice, ponto] of botoes.entries()) {
      ponto.addEventListener('pointerenter', e => { if (!gesto?.arrastando && e.pointerType !== 'touch') mostrar(ponto); });
      ponto.addEventListener('focus', () => mostrar(ponto));
      ponto.addEventListener('pointerleave', () => mostrar(document.activeElement === ponto ? ponto : fixado));
      ponto.addEventListener('blur', () => mostrar(fixado));
      ponto.addEventListener('click', e => { if (!bloquearClique || e.detail === 0) selecionar(ponto, indice); });
      ponto.addEventListener('keydown', e => {
        if (e.key === 'Escape') { fixado = null; aplicarSelecao([]); mostrar(null); }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selecionar(ponto, indice); }
      });
    }
  }

  function serieDiaria(acoes, rf, hoje, mes) {
    if (!/^\d{4}-(0[1-9]|1[012])$/.test(mes)) return [];
    const [ano,m] = mes.split('-').map(Number);
    const calcular=custoPorData(acoes,rf,hoje);
    return Array.from({length:new Date(Date.UTC(ano,m,0)).getUTCDate()}, (_,i)=>{
      const data = mes+'-'+String(i+1).padStart(2,'0');
      return calcular(data);
    });
  }

  function custoPorData(acoes,rf,hoje) {
    const ops = [...acoes,...rf];
    const inicio = ops.map(o=>o.data).sort()[0];
    // A venda altera quantidade e baixa custo médio. Sua taxa afeta o resultado, não o custo remanescente.
    const historico = acoes.map(o=>o.tipo==='compra' && o.taxas==null ? {...o,taxas:null}
      : o.tipo==='venda' && o.taxas===null ? Object.fromEntries(Object.entries(o).filter(([k])=>k!=='taxas')) : o);
    let anterior,mesAnterior;
    const movimento=new Set(acoes.map(o=>o.data));
    return data=>{
      const falta = motivo=>({data,valor:null,motivo});
      if(data>hoje) return falta('Data futura');
      if(!inicio || data<inicio) return falta('Sem histórico');
      try {
        if(!anterior || data.slice(0,7)!==mesAnterior || movimento.has(data)){
          mesAnterior=data.slice(0,7);
          anterior=null;
          anterior=LicinCarteira.calcular(historico.filter(o=>o.data<=data),{}, {permitirSemCotacao:true});
        }
        const c=anterior;
        const parcial=c.posicoes.some(p=>p.quantidade && p.custoIncompleto);
        let valor=c.custo;
        for(const o of rf.filter(o=>o.data<=data)){
          if(o.conferencia && (!o.conferencia.dia || o.conferencia.dia<=data)) return falta('Resgate a conferir');
          const principal=LicinRendaFixa.principalCdbNaData(o,data);
          if(!Number.isFinite(principal)) return falta('Principal a conferir');
          valor+=principal;
        }
        if(!Number.isFinite(valor))return falta('Custo a conferir');
        const subtotal=Math.round(valor*100)/100;
        if(parcial)return subtotal>0?{...falta('Custo a conferir'),subtotal}:falta('Custo a conferir');
        return {data,valor:subtotal};
      } catch { return falta('Custo a conferir'); }
    };

  }

  // Amostras equidistantes. Tangentes harmônicas limitadas pelos declives vizinhos.
  function curvaTemporal(valores,x,y){
    const v=valores.map(a=>Number.isFinite(a)?y(a):null);
    function inclinacao(i){
      if(v[i-1]==null || v[i+1]==null)return 0;
      if(Math.abs((x(i+1)-x(i))-(x(i)-x(i-1)))>1e-6)return 0;
      const a=v[i]-v[i-1], b=v[i+1]-v[i];
      return a*b>0 ? 2*a*b/(a+b) : 0;
    }
    return v.map((h,i)=>{
      if(h===null)return '';
      if(v[i-1]==null)return 'M'+x(i)+' '+h;
      const passo=(x(i)-x(i-1))/3;
      return 'C'+[x(i-1)+passo,v[i-1]+inclinacao(i-1)/3,x(i)-passo,h-inclinacao(i)/3,x(i),h].join(' ');
    }).join('');
  }

  function graficoDiario(el,pontos,escolhido,aoSelecionar) {
    const moeda=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
    pontos=pontos.map(amostra);
    const valores=pontos.map(p=>p.valor).filter(v=>v!==null);
    const min=Math.min(...valores), max=Math.max(...valores);
    const x=i=>10+280*i/(pontos.length-1);
    const y=v=>max===min?55:98-86*(v-min)/(max-min);
    const d=curvaTemporal(pontos.map(p=>p.parcial?null:p.valor),x,y);
    const parcial=curvaTemporal(pontos.map(p=>p.parcial?p.valor:null),x,y);
    const eixo=pontos.map((p,i)=>{
      const label=i===0 || i===pontos.length-1 || ((i+1)%5===0 && pontos.length-i>3);
      return '<line x1="'+x(i)+'" x2="'+x(i)+'" y1="108" y2="'+(label?115:112)+'" stroke="currentColor" opacity=".75"/>'+
        (label?'<text x="'+x(i)+'" y="129" fill="currentColor" text-anchor="middle" font-size="12">'+(i+1)+'</text>':'');
    }).join('');
    const marcas=pontos.map((p,i)=>p.valor===null?'':'<circle cx="'+x(i)+'" cy="'+y(p.valor)+'" r="2.25" fill="currentColor"/>').join('');
    el.innerHTML='<section class="dias-custo"><output aria-live="polite"></output><svg viewBox="0 0 300 136" preserveAspectRatio="none" aria-hidden="true"><g class="eixo">'+eixo+'</g><path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><g class="amostras">'+marcas+'</g><circle class="escolha" r="4" stroke="var(--panel)" stroke-width="1.5" fill="currentColor"/></svg><div class="cal-custo" role="group" aria-label="Custo por dia"></div><small>Custo de aquisição em R$ · Dias tracejados sem valor confirmado</small></section>';
    el.querySelector('path').setAttribute('d',d);
    if(parcial){
      const linha=el.querySelector('path'),extra=linha.cloneNode(false);
      extra.setAttribute('stroke-dasharray','5 3');extra.setAttribute('d',parcial);
      linha.after(extra);
      el.querySelector('small').textContent='Linha tracejada · subtotal com custos a conferir';
    }
    const cal=el.querySelector('.cal-custo'), dot=el.querySelector('.escolha');
    for (const nome of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']){
      const span=document.createElement('span');span.textContent=nome;cal.append(span);
    }
    function selecionar(i,foco){
      const p=pontos[i];
      if(!p || p.motivo==='Data futura')return;
      aoSelecionar(p.data);
      el.querySelector('output').textContent=botoes[i].ariaLabel;
      dot.style.display=p.valor===null?'none':'';
      dot.setAttribute('cx',x(i));dot.setAttribute('cy',p.valor===null?0:y(p.valor));
      botoes.forEach((b,j)=>{b.tabIndex=i===j?0:-1;b.setAttribute('aria-pressed',String(i===j));});
      if(foco)botoes[i].focus({preventScroll:true});
    }
    const botoes=pontos.map((p,i)=>{
      const b=document.createElement('button');b.type='button';b.textContent=i+1;
      b.ariaLabel=p.data.slice(5).split('-').reverse().join('/')+' · '+leitura(p);
      if(!i)b.style.gridColumnStart=1+new Date(p.data+'T00:00:00Z').getUTCDay();
      if(p.motivo==='Data futura')b.disabled=true;
      else if(p.valor===null||p.parcial)b.className='lacuna';
      b.onclick=()=>selecionar(i,true);
      b.onkeydown=e=>{
        const pos={ArrowLeft:i-1,ArrowRight:i+1,ArrowDown:i+7,ArrowUp:i-7,Home:0,End:ultimo}[e.key];
        if(Number.isInteger(pos)){e.preventDefault();selecionar(pos,true);}
      };
      cal.append(b);return b;
    });
    el.querySelector('svg').onclick=e=>selecionar(Math.max(0,Math.min(pontos.length-1,Math.round((300*(e.clientX-e.currentTarget.getBoundingClientRect().left)/e.currentTarget.clientWidth-10)*(pontos.length-1)/280))),false);
    const ultimo=pontos.map(p=>p.motivo!=='Data futura').lastIndexOf(true);
    const i=pontos.findIndex(p=>p.data===escolhido);
    dot.style.display='none';
    if(ultimo>=0)selecionar(i>=0 && i<=ultimo?i:ultimo,false);
  }
  globalThis.LicinGrafico = { curvaTemporal, serieDiaria, graficoDiario, serie, grafico, selecionarPeriodo, variacaoCusto };
})();
