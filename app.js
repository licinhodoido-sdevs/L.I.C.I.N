let painelDesatualizado64=false;
function limparPainel63(){
 painelDesatualizado64=true;
 const host=document.getElementById('composicao63');
 if(host){host.replaceChildren();host.hidden=true}
 globalThis.LicinRFRealizado?.([]);
}
addEventListener('offline',limparPainel63);
addEventListener('pageshow',e=>{if(e.persisted)limparPainel63()});
const LicinComposicao=(()=>{
 const nomes={acao:'Ações e units',fii:'FIIs',etf:'ETFs',etf_rf:'ETFs de renda fixa',bdr:'BDRs',rf:'Renda fixa estrutural',tat:'Caixa aplicado · CDB',cripto:'Cripto',livre:'Caixa livre'}
 const cores=['#efb76b','#ed94b5','#b89bde','#abaafb','#82aedb','#70c6b6','#cbd884','#f88275','#f5dacd']
 const real=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
 const cent=x=>Number.isFinite(x)&&x>=0&&Number.isSafeInteger(Math.round(x*100))?Math.round(x*100):null
 function montar(posicoes,cdbs,cripto,livro,total){
  const mapa=new Map(),linhas=[]
  let ok=cent(total)!==null
  const add=(k,v)=>{
   if(!Object.hasOwn(nomes,k)){ok=false;return}
   const n=cent(v)
   if(n===null||mapa.get(k)===null){ok=false;mapa.set(k,null)}
   else mapa.set(k,(mapa.get(k)||0)+n)
  }
  for(const p of posicoes)if(p.quantidade>0)add(p.segmento||'acao',p.valor)
  for(const l of cdbs)add(LicinRendaFixa.caixaTatico(l.operacao)?'tat':'rf',l.operacao.dataValor?l.calculo.bruto:null)
  if(cripto!==0)add('cripto',cripto)
  let reserva=null
  if(livro){
   add('livre',livro.caixa);reserva=cent(livro.reserva)
   if(reserva===null||reserva>mapa.get('livre')){ok=false;reserva=null}
  }
  Object.keys(nomes).forEach((k,i)=>{if(mapa.has(k))linhas.push({k,nome:nomes[k],n:mapa.get(k),cor:cores[i]})})
  const soma=linhas.reduce((s,l)=>s+l.n,0)
  return {linhas,reserva,total:ok&&soma===cent(total)?soma:null,livro:!!livro}
 }
 let pct=false
 function render(...args){
  const host=document.getElementById('composicao63')
  if(!host)return
  const x=montar(...args)
  host.replaceChildren();host.hidden=!x.linhas.length
  const el=(pai,tag,s='')=>{const e=document.createElement(tag);e.textContent=s;pai.append(e);return e}
  const top=el(host,'div');el(top,'h2','Composição do patrimônio')
  const bt=el(top,'button');bt.type='button';bt.disabled=!x.total
  const faixa=el(host,'div');faixa.className='faixa63';faixa.setAttribute('aria-hidden','true')
  const rows=x.linhas.map(l=>{
   if(x.total&&l.n){const i=el(faixa,'i');i.style.flex=String(l.n);i.style.background=l.cor}
   const linha=el(host,'div');linha.className='linha63'
   el(linha,'i').style.background=l.cor;el(linha,'span',l.nome)
   return [el(linha,'strong'),l.n]
  })
  function pintar(){
   const modo=pct&&!!x.total
   bt.textContent=modo?'Ver em R$':'Ver em %'
   for(const [e,n] of rows)e.textContent=n===null?'A conferir':modo?(n/x.total).toLocaleString('pt-BR',{style:'percent',maximumFractionDigits:2}):real(n)
  }
  bt.onclick=()=>{pct=!pct;pintar()};pintar()
  if(x.total===null)el(host,'p','Composição incompleta. Confira saldos e cotações.')
  if(!x.livro)el(host,'p','Caixa livre não informado. O total considera os investimentos registrados.')
  else if(x.reserva!==null)el(host,'p','O caixa livre já inclui '+real(x.reserva)+' de proventos.')
 }
 return {montar,render}
})();
(()=>{
 'use strict';
 const reais=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const moeda=n=>n==null?'Pendente':reais.format(n/100);
 const percentual=n=>n==null?'—':n.toLocaleString('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2});
 function cents(n){
   if(!Number.isFinite(n)||n<0||Math.abs(n*100-Math.round(n*100))>1e-5||!Number.isSafeInteger(Math.round(n*100)))return null;
   return Math.round(n*100);
 }
 const soma=(a,b)=>a==null||b==null||!Number.isSafeInteger(a+b)?null:a+b;
 function agrupar(ops,periodo,ate){
   const n={dia:10,mes:7,ano:4}[periodo];
   if(!n)throw Error('Período inválido');
   const grupos=new Map(),vistos=new Set(),contas=new Set();
   for(const op of ops){
     if(!op.id||contas.has(op.id))throw Error('Confira as aplicações repetidas.');
     contas.add(op.id);
     const registros=op.historicoCdb?.resgates??[];
     const lista=op.conferencia?[...registros,{id:op.conferencia.evento,data:op.conferencia.dia,pendente:true}]:registros;
     for(const r of lista){
       if(!/^\d{4}-\d{2}-\d{2}$/.test(r.data)||!Number.isFinite(Date.parse(r.data))||new Date(r.data).toISOString().slice(0,10)!==r.data)throw Error('Confira a data do resgate.');
       if(r.data>ate)continue;
       const chave=JSON.stringify([op.id,r.id]);
       if(!r.id||vistos.has(chave))throw Error('Confira os resgates repetidos.');
       vistos.add(chave);
       const data=r.data.slice(0,n);
       const g=grupos.get(data)??{data,principal:0,bruto:0,liquido:0,ir:0,iof:0,quantidade:0};
       grupos.set(data,g);g.quantidade++;
       const bruto=cents(r.valorBruto),liq=cents(r.valorLiquido);
       const lotes=new Set();
       const p=r.alocacoes?.length?r.alocacoes.reduce((acc,a)=>{
         if(!a.loteId||lotes.has(a.loteId))return null;
         lotes.add(a.loteId);return soma(acc,cents(a.principal));
       },0):null;
       const valido=!r.pendente&&p>0&&bruto>0&&liq!==null&&liq<=bruto;
       g.principal=soma(g.principal,valido?p:null);
       g.bruto=soma(g.bruto,valido?bruto-p:null);
       g.liquido=soma(g.liquido,valido?liq-p:null);
       const taxas=(op.tributosRF??[]).filter(x=>x.id===r.id&&x.dia===r.data);
       const t=taxas.length===1?taxas[0]:null;
       // Só exibir parcelas documentadas. A diferença não identifica o tributo.
       const confere=v=>v==null||(Number.isSafeInteger(v)&&v>=0&&v<=bruto-liq);
       const ok=valido&&t&&t.bruto===bruto&&t.liquido===liq&&t.principal===p&&
         confere(t.ir)&&confere(t.iof)&&(t.ir==null||t.iof==null||t.ir+t.iof===bruto-liq);
       g.ir=soma(g.ir,ok?t.ir??null:null);g.iof=soma(g.iof,ok?t.iof??null:null);
     }
   }
   return [...grupos.values()].sort((a,b)=>b.data.localeCompare(a.data)).map(g=>({...g,
     pctBruto:g.principal?g.bruto/g.principal:null,pctLiquido:g.principal?g.liquido/g.principal:null}));
 }
 function observar(ops,ate){
   const RF=globalThis.LicinRendaFixa;
   const datas=new Set(),ids=new Set();
   const fontes=ops.map(op=>{
     if(!op.id||ids.has(op.id))throw Error('Aplicação repetida');
     ids.add(op.id);
     const h=op.historicoCdb;
     const saldos=h?.saldos??[{data:op.dataValor,valorBruto:op.valorBruto}];
     const mapa=new Map();
     const inicio=h?h.lotes.map(l=>l.data).sort()[0]:op.data;
     for(const s of saldos){
       if(!s.data||s.data>ate||s.data<inicio)continue;
       if(mapa.has(s.data))throw Error('Saldo repetido');
       mapa.set(s.data,s);datas.add(s.data);
     }
     if(op.conferencia?.dia<=ate)datas.add(op.conferencia.dia);
     return {op,inicio,mapa};
   });
   return [...datas].sort().map(data=>{
     let principal=0,bruto=0,liquido=0;
     const falta=motivo=>({data,principal:null,bruto:null,liquido:null,motivo});
     for(const {op,inicio,mapa} of fontes){
       if(!inicio)return falta('Início a conferir');
       if(data<inicio)continue;
       if(op.conferencia&&(!op.conferencia.dia||data>=op.conferencia.dia))return falta('Resgate a conferir');
       let p;
       try{p=cents(RF.principalCdbNaData(op,data))}catch{return falta('Principal a conferir')}
       if(p===null)return falta('Principal a conferir');
       const saldo=mapa.get(data),b=cents(saldo?.valorBruto);
       if(p===0){
         if(b===0||(!saldo&&op.historicoCdb&&RF.saldoCdbNaData(op,data)===0))continue;
         return falta('Principal a conferir');
       }
       if(b===null)return falta('Sem saldo na data');
       principal=soma(principal,p);bruto=soma(bruto,b-p);
       // Extensão de leitura opcional. O contrato atual não fornece líquido confirmado.
       const l=cents(saldo?.valorLiquidoConfirmado);
       liquido=soma(liquido,l===null||l>b?null:l-p);
     }
     if(!principal||bruto===null)return falta('Sem base aberta confirmada');
     return {data,principal,bruto,liquido,pctBruto:bruto/principal,pctLiquido:liquido===null?null:liquido/principal};
   });
 }
 function janela(observacoes,modo,janela,ate){
   const largura={dia:10,mes:7,ano:4}[modo],porPeriodo=new Map();
   for(const p of observacoes){
     if(p.data>ate)continue;
     const chave=p.data.slice(0,largura);
     porPeriodo.set(chave,p);
   }
   const chaves=[...porPeriodo.keys()];
   if(!chaves.length)return [];
   let tamanho=12;
   if(modo==='dia')tamanho=new Date(Date.UTC(+janela.slice(0,4),+janela.slice(5),0)).getUTCDate();
   if(modo==='ano')tamanho=Number(ate.slice(0,4))-Number(chaves[0])+1;
   return Array.from({length:tamanho},(_,i)=>{
     const chave=modo==='ano'?String(+chaves[0]+i):janela+'-'+String(i+1).padStart(2,'0');
     const p=porPeriodo.get(chave);
     return {chave,...(p||{bruto:null,liquido:null,motivo:'Sem observação'}),futuro:chave>ate.slice(0,largura)};
   });
 }
 function desenhar(selecao,ate){
   const alvo=$('rf-curva'),saida=$('rf-aberto').querySelector('output'),seletor=$('rf-janela');
   alvo.replaceChildren();saida.replaceChildren();
   const obs=observar(selecao,ate);
   const opcoes=[...new Set(obs.map(p=>p.data.slice(0,periodo==='dia'?7:4)))].reverse();
   const anterior=seletor.value;
   seletor.replaceChildren(...opcoes.map(k=>new Option(k.split('-').reverse().join('/'),k)));
   if(opcoes.includes(anterior))seletor.value=anterior;
   seletor.hidden=periodo==='ano'||!obs.length;
   if(!obs.length){saida.textContent='Sem saldos observados.';return;}
   const serie=janela(obs,periodo,seletor.value,ate);
   const valores=serie.flatMap(p=>[p.bruto,p.liquido]).filter(Number.isFinite);
   const min=Math.min(...valores),max=Math.max(...valores);
   const x=i=>13+254*i/Math.max(1,serie.length-1),y=v=>max===min?45:80-72*(v-min)/(max-min);
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   svg.setAttribute('viewBox','0 0 280 111');svg.setAttribute('aria-hidden','true');
   const passo=Math.ceil(serie.length/7);
   const linha=k=>{
     const v=serie.map(p=>p[k]);
     return '<g class="rf-'+k+'"><path fill="none" stroke="currentColor" stroke-width="2" d="'+LicinGrafico.curvaTemporal(v,x,y)+'"/>'+v.map((n,i)=>n==null?'':'<circle cx="'+x(i)+'" cy="'+y(n)+'" r="2.8" fill="currentColor"/>').join('')+'</g>';
   };
   svg.innerHTML=linha('bruto')+linha('liquido')+serie.map((p,i)=>{
     const ultimo=i===serie.length-1;
     return '<path d="M'+x(i)+' 87v4" stroke="currentColor"/>'+((ultimo||i%passo===0&&serie.length-1-i>=passo/2)?'<text x="'+x(i)+'" y="105" text-anchor="middle" font-size="11" fill="currentColor">'+(periodo==='ano'?p.chave:i+1)+'</text>':'');
   }).join('')+'<line stroke="currentColor" stroke-dasharray="3 3" y1="4" y2="86"/>';
   alvo.append(svg);
   const controles=document.createElement('div');controles.className='rf-navegar';alvo.append(controles);
   const botao=(texto,nome)=>{
     const b=document.createElement('button');b.type='button';b.textContent=texto;b.setAttribute('aria-label',nome);controles.append(b);return b;
   };
   const ant=botao('‹','Anterior'),rot=document.createElement('span');controles.append(rot);
   const prox=botao('›','Próximo');
   let indice;
   function selecionar(i){
     const p=serie[i];if(!p||p.futuro)return;
     indice=i;ant.disabled=i===0;prox.disabled=!serie[i+1]||serie[i+1].futuro;
     const regua=svg.querySelector('line');for(const k of ['x1','x2'])regua.setAttribute(k,x(i));
     rot.textContent=p.chave.split('-').reverse().join('/');
     saida.replaceChildren();
     function texto(tag,txt,classe=''){const e=document.createElement(tag);e.textContent=txt;e.className=classe;saida.append(e)}
     texto('small',p.data?'Observação de '+p.data.split('-').reverse().join('/'):'Sem saldo registrado');
     if(p.bruto===null){texto('strong',p.motivo);return;}
     texto('strong','Bruto  '+moeda(p.bruto)+' · '+percentual(p.pctBruto),'rf-bruto');
     texto('strong',p.liquido===null?'Líquido a conferir':'Líquido  '+moeda(p.liquido)+' · '+percentual(p.pctLiquido),'rf-liquido');
     texto('small','Principal aplicado: '+moeda(p.principal));
   }
   ant.onclick=()=>selecionar(indice-1);prox.onclick=()=>selecionar(indice+1);
   controles.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();selecionar(indice+(e.key==='ArrowLeft'?-1:1))}};
   svg.onclick=e=>selecionar(Math.round(((e.clientX-svg.getBoundingClientRect().left)*280/svg.clientWidth-13)*(serie.length-1)/254));
   selecionar(serie.map(p=>!!p.data).lastIndexOf(true));
 }
 if(typeof module!=='undefined'){module.exports=Object.assign(agrupar,{observar,janela});return}

 const $=id=>document.getElementById(id),abrir=$('rf-abrir'),dialog=$('rf-realizado'),filtro=$('rf-filtro'),lista=$('rf-lista');
 let ops=[],periodo='mes';
 function pintar(){
   lista.replaceChildren();
   let linhas;
   try{
     const itens=filtro.value===''?ops:[ops[Number(filtro.value)]];
     const ate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
     desenhar(itens,ate);
     linhas=agrupar(itens,periodo,ate);
     if(periodo!=='ano' && $('rf-janela').value)linhas=linhas.filter(p=>p.data.startsWith($('rf-janela').value));
   }catch{lista.textContent='Confira os registros antes de calcular.';return}
   if(!linhas.length){lista.textContent='Sem resgates registrados. O saldo aplicado não é rendimento.';return}
   const max=Math.max(1,...linhas.flatMap(g=>[Math.abs(g.bruto??0),Math.abs(g.liquido??0)]));
   for(const g of linhas){
     const bloco=document.createElement('article');lista.append(bloco);
     const rotulo=g.data.split('-').reverse().join('/');
     const titulo=document.createElement('h3');titulo.textContent=rotulo+' · '+g.quantidade+(g.quantidade===1?' resgate':' resgates');bloco.append(titulo);
     for(const [label,v,pc] of [['Bruto',g.bruto,g.pctBruto],['Líquido',g.liquido,g.pctLiquido]]){
       const row=document.createElement('div');row.className='rf-valor';
       const valor=document.createElement('strong');valor.textContent=moeda(v)+(v==null?'':' · '+percentual(pc));
       row.append(label,valor);bloco.append(row);
       if(v!==null){
         const barra=document.createElement('div');barra.className='rf-trilho';
         const parte=document.createElement('i');parte.style.width=Math.abs(v)/max*50+'%';
         parte.style[v<0?'right':'left']='50%';barra.append(parte);bloco.append(barra);
       }
     }
     const texto=document.createElement('p');texto.textContent='IR: '+moeda(g.ir)+'  ·  IOF: '+moeda(g.iof);bloco.append(texto);
     const base=document.createElement('small');base.textContent='Principal resgatado: '+moeda(g.principal);bloco.append(base);
   }
 }
 abrir.onclick=()=>{pintar();dialog.showModal()};
 filtro.onchange=pintar;
 $('rf-janela').onchange=pintar;
 for(const b of dialog.querySelectorAll('[data-rf]'))b.onclick=()=>{
   periodo=b.dataset.rf;
   for(const x of dialog.querySelectorAll('[data-rf]'))x.setAttribute('aria-pressed',String(b===x));
   pintar();
 };
 globalThis.LicinRFRealizado=itens=>{
   if(dialog.open)dialog.close();lista.replaceChildren();
   $('rf-curva').replaceChildren();$('rf-janela').replaceChildren();$('rf-aberto').querySelector('output').replaceChildren();
   ops=navigator.onLine?itens:[];abrir.hidden=!ops.length;
   filtro.replaceChildren(new Option('Total de renda fixa',''),...ops.map((o,i)=>new Option((o.emissor||'CDB')+' · '+o.data.split('-').reverse().join('/')+' · '+(i+1),i)));
 };
})();

(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const diaLocal = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
  const hoje = diaLocal.format(new Date());
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const moedaSinal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', signDisplay: 'exceptZero' });
  const inteiro = new Intl.NumberFormat('pt-BR');
  const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
  const percentualSinal = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const horaLocal = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const momentoCotacao = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
  const classeSinal = n => n > 0 ? 'positivo' : n < 0 ? 'negativo' : '';
  const valor = (n, formato = moeda) => n == null ? '—' : formato.format(n);
  const dataBR = iso => iso.split('-').reverse().join('/');
  const escapeHTML = texto => String(texto).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const vazia = () => ({ acoes: [], rendaFixa: [], proventos: [] });
  let dados = vazia();
  let cotacoes = {};
  let detalhesCotacoes = {};
  let pedidoPrecos = 0;
  let consultaPrecos;
  let aguardaOperacao = false;
  let periodo = 12, diaAtivo=false, diaEscolhido=null;
  let historicoMensal = [];
  let dataGrafico=hoje;
  let ultimaLarguraGrafico = 0, comparar = false, pedidoComparar = 0;
  let tempoMensagem;
  let pendente;
  let edicao = null;
  let cdbMovimento = null;
  let cdbVinculo = null;
  let cdbGrafico = null;
  let consultaProventos = 0;
  let focoFichaEmpresa = false;
  let valorClasseCripto = null;
  let saldoCriptoTotal = 0, operacoesCriptoResumo=null, posicoesCriptoResumo=[];
  let cotacoesDiaCripto={}, consultaDiaCripto={chave:'',quando:0,pendente:false};

  let informesNovidades = [], proventosNovidades = [], novidadesParciais = false;
  let consultaNovidades = 0;
  let atualizacaoNovidades = { chave:'', feita:0 };
  const novidadesLidas = new Set();
  const tickerValido = /^[A-Z]{4}[0-9]{1,2}$/;
  const diaValido = /^\d{4}-\d{2}-\d{2}$/;
  const { serie, grafico } = LicinGrafico;
  const { calcular } = LicinCarteira;
  const carteiraAtual = () => calcular(dados.acoes, cotacoes, { permitirSemCotacao: true });
  const eventosAcoes = new Set(['troca_codigo','grupamento','fracao','bonificacao']);
  const eventosVisuais = LicinEventosVisuais.montar($('historico-mudancas'));
  const temCustosPendentes = () => dados.acoes.some(op => op.taxas === null || op.classe === 'evento_acao');
  const fracionario = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 8});

  const avisos = LicinAvisos.montar({
    agenda: $('agenda'),
    painel: $('painel-avisos'),
    contador: $('contador'),
    resumo: $('proximos'),
    dataReferencia: hoje,
    obterRecebidos: () => dados.proventos,
    obterOperacoes: () => dados.acoes,
    obterAnuncios: () => dados.proventos.filter(op =>
      tickerValido.test(op.ticker) && diaValido.test(op.dataCom) && diaValido.test(op.pagamento) &&
      /^[0-9a-f-]{36}$/.test(op.id) && ['Dividendo', 'JCP'].includes(op.tipo)),
    quantidadeNaData(ticker, data) {
      const historico = dados.acoes.filter(op => op.data <= data);
      return calcular(historico, {}, { permitirSemCotacao: true }).posicoes.find(p => p.ticker === ticker)?.quantidade ?? 0;
    },
  });

  let patrimonioCarregado66=false;
  const nuvem = LicinNuvem.montar({
    elemento: $('conta-conteudo'),
    onDados(dadosRemotos) {
      // Valide o histórico antes de substituir a carteira mostrada.
      calcular(dadosRemotos.acoes, {}, { permitirSemCotacao: true });
      dadosRemotos.rendaFixa.forEach(LicinRendaFixa.calcular);
      patrimonioCarregado66=!!nuvem.conectado;
      if (!nuvem.conectado) avisos.limparLeituras();
      if (JSON.stringify(dados) === JSON.stringify(dadosRemotos) && !painelDesatualizado64) return;
      painelDesatualizado64=false;
      dados = dadosRemotos;
      sincronizarTela();
      if($('operacao').open&&!edicao){selecionarVendaB3();selecionarResgateCdb();}
    },
    onEstado({ conectado, nomeCarteira }) {
      const marcaCarteira = $('marca-carteira');
      marcaCarteira.textContent = conectado ? nomeCarteira : '';
      marcaCarteira.hidden = !conectado;
      pendente = undefined;
      if (!conectado) {
        limparPainel63();
        diaAtivo=false; diaEscolhido=null; $('mes-custo').replaceChildren();
        dados = vazia();
        cotacoes = {};
        detalhesCotacoes = {};
        cotacoesDiaCripto={};consultaDiaCripto={chave:'',quando:0,pendente:false};
        consultaPrecos = undefined;
        pedidoPrecos++;
        aguardaOperacao = false;
        edicao = null;
        $('operacao').close();
        $('form-operacao').reset();
        cdbMovimento=null; $('cdb-movimento').close(); $('form-cdb-movimento').reset();
        cdbVinculo=null; $('cdb-vinculo').close(); $('form-cdb-vinculo').reset();
        $('cdb-opcoes').close(); delete $('cdb-opcoes').dataset.id; $('cdb-opcoes-detalhe').textContent='';
        cdbGrafico=null; $('cdb-rendimentos').close(); $('grafico-cdb-rendimentos').textContent=''; $('cdb-grafico-estimativa').textContent='';
        $('cdb-mov-atual').textContent=''; $('cdb-lotes-resgate').replaceChildren();
        $('notificacoes').close();
        $('confirmacao').hidden = true;
        consultaProventos++;
        consultaNovidades++;
        atualizacaoNovidades = {chave:'', feita:0};
        informesNovidades = proventosNovidades = [];
        novidadesLidas.clear();
        mostrarNovidades();
        avisos.definirProventosPublicos(null);
        avisos.limparLeituras();
        sincronizarTela();
      }
      if(!conectado)patrimonioCarregado66=false;
      metasCripto.conectar(conectado);
      balanceamento.conectar(conectado);
      cripto.conectar(conectado);
      historicoCripto.conectar(conectado);
      if (!conectado) impostoCripto.limpar();
      exportacaoAnual.atualizar();
      atualizarEstadoConexao();
      $('estado-dados').textContent = conectado
        ? 'Seus lançamentos estão no projeto Supabase do Licin.'
        : 'Entre na sua conta para carregar a carteira do Supabase.';
      atualizarAnalise(carteiraAtual().posicoes);
      mostrarFiscal();
      atualizarProventosPublicos();
      atualizarCotacoes();
      navegar(false);
      if (conectado && aguardaOperacao) {
        aguardaOperacao = false;
        if ($('conta-dialog').open) {
          $('conta-dialog').close();
          abrirOperacao();
        }
      }
    },
  });

  const exportacaoAnual = LicinExportacaoAnual.montar({
    painel: $('exportacao-anual'),
    obterDados: () => nuvem.conectado ? dados : null,
  });
  const analise = LicinAcompanhamento.montar({
    seletor: $('analise-ticker'), saida: $('analise-empresa'), hoje,
    abrirConta: () => $('conta-dialog').showModal(),
  });
  LicinRecuperar.montar();
  const irMensal=LicinImpostoVendas.montar($('imposto-vendas'),hoje,()=>nuvem.conectado?dados.acoes:null);
  const irAnual = LicinRelatorioIRAnual.montar($('ir-anual'));

  const oportunidades = LicinOportunidades.montar({
    painel: $('oportunidades-revisar'), hoje,
    abrirEmpresa: ticker => {
      if (!analise.selecionarTicker(ticker)) return false;
      $('analise-ticker').focus();
      return true;
    },
  });

  const metasCripto=LicinBalanceamento.painelMoedas($('mc65'),nuvem);
  const balanceamento = LicinBalanceamento.montar({
    form: $('form-balanceamento'), feedback: $('status-balanceamento'),
    paineis: [
      { tabela: $('ativos-balanceamento'), informe: $('ativos-balanceamento-info') },
      { tabela: $('balanceamento-resumo'), informe: $('balanceamento-resumo-info') },
    ],
    ler: nuvem.lerBalanceamento, salvar: nuvem.salvarBalanceamento,
    onResumo: resumo => {metasCripto.classe(resumo?.metaConfirmada);oportunidades.atualizar({ balanceamento: resumo })},
  });

  const invalidarMoedas=()=>{metasCripto.patrimonio(null,null);metasCripto.atualizar(posicoesCriptoResumo,false)};
  window.addEventListener('offline',invalidarMoedas);
  window.addEventListener('pageshow',e=>{if(e.persisted)invalidarMoedas()});
  const cripto = LicinCripto.montar({
    painel:$('painel-cripto'),form:$('form-cripto'),corpo:$('posicoes-cripto'),status:$('status-cripto'),
    ler:nuvem.lerCripto,salvar:nuvem.salvarCripto,
    emBitcoin(saldo,totalCripto,linhas,quantidadesLidas) {
      const completa=quantidadesLidas&&navigator.onLine&&Array.isArray(operacoesCriptoResumo);
      metasCripto.atualizar(linhas,completa);
      valorClasseCripto=LicinBalanceamento.dividir(linhas,{},completa).total;
      saldoCriptoTotal=totalCripto;
      posicoesCriptoResumo=linhas;
      const carteira=carteiraAtual(), {valor,posicoes}=carteira;
      const cdbs=dados.rendaFixa.map(operacao=>({operacao,calculo:LicinRendaFixa.calcular(operacao)}));
      const saldos=LicinRendaFixa.separarSaldos(cdbs);
      balanceamento.atualizar({acoes:valor,renda_fixa:saldos.renda_fixa,caixa_aplicado:saldos.caixa_aplicado,cripto:valorClasseCripto});
      mostrarResumoCompleto(carteira,posicoes.filter(p=>p.quantidade>0),cdbs,saldos.total);
      consultarDiaCripto();
    },
  });

  const historicoCripto = LicinCripto.montarHistorico({
    painel:$('historico-cripto'),ler:nuvem.lerHistoricoCripto,salvar:nuvem.salvarOperacaoCripto,aoMudar(saldos,ops){operacoesCriptoResumo=ops;cripto.definirSaldos(saldos);if(comparar)atualizarGrafico();},
  });

  const impostoCripto = LicinImpostoCripto.montar({
    painel:$('ir-cripto'), atalho:$('ir-atalho-cripto'), hoje,
    operacoes:()=>nuvem.conectado ? historicoCripto.operacoes() : null,
  });

  const agendaCarteira = LicinCalendarioCarteira.montar({painel:$('agenda-carteira')});
  function atualizarAnalise(posicoes) {
    const ativos = posicoes.filter(p => p.quantidade > 0).map(p => p.ticker).sort();
    analise.atualizar({ estaConectado: nuvem.conectado, ativos, precos: detalhesCotacoes, operacoes: dados.acoes, creditos: dados.proventos });
    LicinAlertasMercado.atualizarCarteira(nuvem.conectado ? ativos : []);
    agendaCarteira.atualizar(nuvem.conectado ? ativos : []);
    if (nuvem.conectado) atualizarNovidades(ativos);
  }

  async function atualizarProventosPublicos() {
    const ativos = carteiraAtual().posicoes.filter(p => p.quantidade > 0).map(p => p.ticker).sort();
    const consulta = ++consultaProventos;
    if (!nuvem.conectado || !ativos.length) {
      avisos.definirProventosPublicos(null);
      return;
    }
    if (!navigator.onLine || document.hidden) return;
    try {
      const resposta = await LicinProventosPublicos.consultar(ativos);
      if (consulta === consultaProventos && nuvem.conectado) {
        avisos.definirProventosPublicos(resposta);
        agendaCarteira.definirProventos(resposta);
        const piso = new Date(Date.parse(hoje+'T12:00:00Z') - 30*86400000).toISOString().slice(0,10);
        proventosNovidades = resposta.eventos.filter(e => e.aprovadoEm >= piso && e.aprovadoEm <= hoje)
          .map(e => ({id:'provento:'+e.id,data:e.aprovadoEm,ticker:e.ticker,titulo:e.tipo+' anunciado',url:null}));
        mostrarNovidades();
      }
    } catch { /* A última lista lida permanece disponível em memória. */ }
  }

  function mostrarNovidades() {
    const ativos = nuvem.conectado ? carteiraAtual().posicoes.filter(p => p.quantidade > 0).map(p => p.ticker) : [];
    LicinAlertasMercado.atualizarCarteira(ativos, informesNovidades);
    const itens = [...informesNovidades, ...proventosNovidades].sort((a,b)=>b.data.localeCompare(a.data));
    const n = itens.filter(i=>!novidadesLidas.has(i.id)).length;
    $('painel-novidades').hidden = !nuvem.conectado;
    $('bolinha-novidades').hidden = n === 0;
    $('menu-analises').setAttribute('aria-label', n ? 'Análises: '+n+' notificações não lidas' : 'Análises');
    $('status-novidades').textContent = (n ? n+' não lidas' : 'Nenhuma novidade não lida') +
      (novidadesParciais ? ' · Cobertura parcial das fontes.' : ' · Últimos 30 dias.');
    $('ler-novidades').disabled = n === 0;
    const render = itens.map(i=>{
      const li = document.createElement('li'), a = document.createElement('a');
      a.href = i.url ?? '#proventos';
      if (i.url) { a.target='_blank'; a.rel='noopener noreferrer'; }
      a.textContent = dataBR(i.data)+' · '+i.ticker+' · '+i.titulo;
      if (i.destaqueProvento) {
        const rotulo = document.createElement('strong');
        rotulo.textContent = i.destaqueProvento+' · ';
        li.append(rotulo);
      }
      a.addEventListener('click',()=>{ novidadesLidas.add(i.id); setTimeout(mostrarNovidades,0); });
      li.append(a);
      if (!novidadesLidas.has(i.id)) li.append(' • Nova');
      return li;
    });
    $('lista-novidades').replaceChildren(...render);
  }
  $('ler-novidades').addEventListener('click',()=>{
    for (const item of [...informesNovidades,...proventosNovidades]) novidadesLidas.add(item.id);
    mostrarNovidades();
  });
  async function atualizarNovidades(ativos) {
    if (!navigator.onLine || document.hidden) return;
    const chave = ativos.join(',');
    if (chave === atualizacaoNovidades.chave && Date.now()-atualizacaoNovidades.feita < 900000) return;
    if (chave !== atualizacaoNovidades.chave) informesNovidades = [];
    atualizacaoNovidades = { chave, feita:Date.now() };
    const consulta = ++consultaNovidades;
    if (!ativos.length) { mostrarNovidades(); return; }
    try {
      const r = await LicinNovidades.carregar(ativos,hoje);
      if (consulta !== consultaNovidades || !nuvem.conectado) return;
      informesNovidades = r.itens;
      novidadesParciais = r.parcial;
    } catch {
      if (consulta !== consultaNovidades || !nuvem.conectado) return;
      novidadesParciais = true;
    }
    mostrarNovidades();
  }

  function mostrarFiscal() {
    const acoes=LicinCarteira.acoesApenas(dados.acoes);
    const custosIncompletos=acoes.some(op=>op.taxas===null||op.classe==='evento_acao');
    irAnual.atualizar(nuvem.conectado ? {acoes,proventos:dados.proventos,hoje,custosIncompletos} : null);
    if (custosIncompletos) {
      $('fiscal-acoes').innerHTML = '<article class="cartao fiscal-acoes"><h2>Apuração pelo histórico</h2>' +
        '<p>Estimativa automática indisponível: há compras ou vendas sem taxas informadas, ou eventos societários no histórico. Não trate esses valores como zero. Confira as notas e os custos fiscais no ReVar ou use acima a simulação com valores conferidos.</p></article>';
      return;
    }
    LicinFiscalAcoes.mostrar($('fiscal-acoes'), { operacoes: acoes, hoje, conectado: nuvem.conectado });
  }

  function atualizarEstadoConexao(falha = false) {
    $('estado-carteira').textContent = nuvem.restaurando ? 'Restaurando sua conta' : !navigator.onLine || falha
      ? (nuvem.conectado ? 'Exibindo a última leitura' : 'Conexão indisponível')
      : nuvem.conectado ? 'Carteira conectada' : 'Aguardando login';
    $('estado-entrada').textContent = nuvem.restaurando
      ? (!navigator.onLine || falha ? 'A carteira será carregada quando a conexão voltar.' : 'Carregando sua carteira do Supabase…')
      : 'Entre para acessar sua carteira.';
    $('entrar-carteira').textContent = nuvem.restaurando ? 'Ver conta' : 'Entrar';
  }

  function mostrarRecebidos() {
    const seletor = $('ano-recebidos');
    const { itens, totais, anos } = LicinRecebidos.resumo(dados.proventos, seletor.value);
    if (seletor.dataset.anos !== anos.join(',')) {
      const ano = seletor.value;
      seletor.replaceChildren(new Option('Todos', 'tudo'), ...anos.map(a => new Option(a, a)));
      seletor.value = anos.includes(ano) ? ano : 'tudo';
      seletor.dataset.anos = anos.join(',');
      if (ano !== seletor.value) return mostrarRecebidos();
    }
    $('totais-recebidos').innerHTML = itens.length
      ? `Dividendos: <strong class="cotacao-destaque">${valor(totais.Dividendo / 100)}</strong> · JCP: <strong class="cotacao-destaque">${valor(totais.JCP / 100)}</strong>${totais.Reembolso ? ` · Reembolsos: <strong class="cotacao-destaque">${valor(totais.Reembolso / 100)}</strong>` : ''}`
      : 'Nenhum crédito registrado neste período.';
    $('itens-recebidos').innerHTML = itens.map(e => `<tr><td>${dataBR(e.data)}</td><td>${escapeHTML(e.ticker)}</td><td>${escapeHTML(e.tipo)}</td><td class="cotacao-destaque">${valor(e.valorRecebido)}</td></tr>`).join('');
  }
  $('ano-recebidos').addEventListener('change', mostrarRecebidos);
  const formCredito = $('form-credito');
  formCredito.elements.data.max = hoje;
  let salvandoCredito = false, creditoPendente = null;
  formCredito.addEventListener('submit', async evento=>{
    evento.preventDefault();
    if (!nuvem.conectado || salvandoCredito) return;
    const f = formCredito.elements;
    const dadosCredito = {classe:'provento_creditado',ticker:f.ticker.value.trim().toUpperCase(),
      tipo:f.tipo.value,data:f.data.value,valorRecebido:f.valor.valueAsNumber};
    const status = $('status-credito');
    if (!LicinRecebidos.valido(dadosCredito) || dadosCredito.data > hoje) { status.textContent='Confira a data, o ativo e o valor creditado.'; return; }
    const chave = JSON.stringify(dadosCredito);
    if (dados.proventos.some(e=>e.classe===dadosCredito.classe&&e.ticker===dadosCredito.ticker&&e.tipo===dadosCredito.tipo&&e.data===dadosCredito.data&&e.valorRecebido===dadosCredito.valorRecebido) &&
        !window.confirm('Já existe um crédito igual neste dia. Salvar como outro pagamento?')) return;
    if (!creditoPendente || creditoPendente.chave!==chave) creditoPendente={chave,id:crypto.randomUUID()};
    const id = creditoPendente.id;
    salvandoCredito=true;
    const botao=formCredito.querySelector('button');
    botao.disabled=true;
    try {
      await nuvem.inserir(dadosCredito,id);
      creditoPendente=null;
      formCredito.reset();
      status.textContent='Crédito registrado. Ele aparece no ano do pagamento.';
      await nuvem.recarregar();
    } catch {
      status.textContent='Não consegui confirmar o lançamento. Você pode tentar de novo sem duplicar.';
    } finally { salvandoCredito=false; botao.disabled=false; }
  });


  async function atualizarGrafico() {
    const hoje=dataGrafico;
    ultimaLarguraGrafico = $('grafico').clientWidth;
    const pedido = ++pedidoComparar;
    const tabelaRent=$('rentabilidade-mensal');
    tabelaRent.hidden=true;
    const mes=$('mes-custo'), dia=$('dia-custo');
    dia.hidden=comparar;
    mes.hidden=comparar || !historicoMensal.length;
    dia.disabled=!historicoMensal.length;
    dia.setAttribute('aria-pressed',String(diaAtivo&&!comparar));
    for(const b of document.querySelectorAll('[data-periodo]'))
      b.setAttribute('aria-pressed',String((comparar||!diaAtivo)&&b.dataset.periodo===String(periodo)));
    $('ano-grafico').classList.toggle('ano-em-uso',!!$('ano-grafico').value && (comparar||!diaAtivo));
    if(!comparar && diaAtivo && mes.value){
      const pontos=LicinGrafico.serieDiaria(dados.acoes,dados.rendaFixa,hoje,mes.value);
      LicinGrafico.graficoDiario($('grafico'),pontos,diaEscolhido,d=>diaEscolhido=d);
      return;
    }
    if (!comparar) { grafico($('grafico'), historicoMensal, periodo); return; }
    const categoria=$('categoria-grafico'), escolhida=categoria.value;
    const opcoes=LicinCompararCarteira.categorias({acoes:dados.acoes});
    if(categoria.options.length!==opcoes.length||opcoes.some(([id],i)=>categoria.options[i]?.value!==id)){
      categoria.replaceChildren(...opcoes.map(([id,nome])=>new Option(nome,id)));
      categoria.value=opcoes.some(([id])=>id===escolhida)?escolhida:'todas';
    }
    const criptos=historicoCripto.operacoes();
    const janela=LicinGrafico.selecionarPeriodo(historicoMensal,periodo);
    const primeiraCripto=criptos?.map(o=>o.data).sort()[0];
    const fimMes=new Date(hoje+'T12:00:00Z');
    if(typeof periodo==='number')fimMes.setUTCMonth(fimMes.getUTCMonth()-periodo+1,1);
    const inicioPeriodo=typeof periodo==='number'?fimMes.toISOString().slice(0,10):periodo==='tudo'?null:periodo+'-01-01';
    const comCrypto=['cripto','todas'].includes(categoria.value)&&primeiraCripto;
    const janelaCripto=comCrypto?(inicioPeriodo&&inicioPeriodo>primeiraCripto?inicioPeriodo:primeiraCripto):null;
    const de=[janela[0]?.data,janelaCripto].filter(Boolean).sort()[0]?.slice(0,7)+'-01';
    const ate=janela.at(-1)?.data??(comCrypto?(typeof periodo==='string'&&periodo!=='tudo'&&periodo!==hoje.slice(0,4)?periodo+'-12-31':hoje):null);
    if (!ate || !nuvem.conectado) { $('grafico').textContent='Não há posições neste período.'; return; }
    $('grafico').textContent='Carregando fechamentos e referências…';
    try {
      const {series,parciais,soDatasObservadas,ateReferencia}=await LicinCompararCarteira.montar({acoes:dados.acoes,proventos:dados.proventos,
        de,ate,criptos:criptos??[],rendaFixa:dados.rendaFixa,categoria:categoria.value,historicoCriptoOk:criptos!==null,
        comProventos:$('proventos-grafico').value==='com'});
      if(pedido!==pedidoComparar || !nuvem.conectado)return;
      LicinGraficoComparar.montar($('grafico'),series);
      LicinRentabilidade.mostrarTabela(tabelaRent,series[0].pontos,hoje,{soDatasObservadas,ateReferencia});
      tabelaRent.hidden=false;
      if(parciais.length||soDatasObservadas){
        const aviso=document.createElement('p');
        aviso.className='comparar-cobertura';
        aviso.textContent=(parciais.length?'Rentabilidade parcial: faltam dados de '+parciais.join(', ')+'. ':'')+
          (soDatasObservadas?'CDB: somente datas com valores informados; não há cotações diárias.':'O cálculo usa apenas os valores conhecidos nas duas pontas de cada trecho.');
        $('grafico').prepend(aviso);
      }
    } catch {
      if(pedido===pedidoComparar)$('grafico').textContent='Os históricos não estão disponíveis para todo este período.';
    }
  }
  $('modo-comparar').addEventListener('click',()=>{
    comparar = !comparar;
    $('modo-comparar').setAttribute('aria-pressed',String(comparar));
    $('modo-comparar').textContent=comparar?'Mostrar custo':'Comparar rentabilidade';
    $('titulo-evolucao').textContent=comparar?'Comparar rentabilidade':'Evolução do custo em carteira';
    $('categoria-grafico').hidden=!comparar;
    $('proventos-grafico').hidden=!comparar;
    $('nota-evolucao').textContent=comparar?'Arraste para comparar datas. Compras e vendas são fluxos, não lucro. Retorno antes de taxas e impostos das operações; créditos recebidos opcionais. Cripto: fechamentos em reais da Binance. Caixa tático não entra.':'Custo de aquisição das posições registradas';
    atualizarGrafico();
  });

  for(const id of ['categoria-grafico','proventos-grafico'])$(id).addEventListener('change',atualizarGrafico);

  function preencherResultado(id, n) {
    if(id==='res-aberto')LicinNumerosVivos.mostrar($(id),valor(n,moedaSinal));
    else $(id).textContent = valor(n, moedaSinal);
    $(id).className = classeSinal(n);
  }

  function preencherPercentualSobreCusto(id, lucro, custo, ocultarSemBase = false) {
    const elemento = $(id);
    const taxa = LicinCarteira.taxaSobreCusto(lucro, custo);
    elemento.className = classeSinal(taxa);
    if(id==='pat-aberto-percentual')LicinNumerosVivos.mostrar(elemento,valor(taxa,percentualSinal));
    else elemento.textContent = valor(taxa, percentualSinal);
    elemento.hidden = ocultarSemBase && taxa === null;
  }

  let cadastroAlocacao=null, consultaAlocacao=null, ultimaAlocacao=null;
  const seletorAlocacao=$('alocacao-modo');
  const coresAlocacao=['#d4af37','#a8576a','#547e9e','#568974','#aa7656','#805989','#7e7d4c','#aa6865'];
  seletorAlocacao.addEventListener('change',()=>{
    if(ultimaAlocacao)apresentarAlocacao(...ultimaAlocacao);
  });
  function renderConcentracao(posicoes,modo) {
    const raiz=$('alocacao');
    raiz.replaceChildren();
    if(!posicoes.length){raiz.textContent='Nenhuma posição na B3 em carteira.';return;}
    if(!cadastroAlocacao){
      raiz.textContent='Carregando o cadastro das empresas…';
      if(!consultaAlocacao){
        consultaAlocacao=fetch('dados/empresas.json',{credentials:'omit',signal:AbortSignal.timeout(8000)})
          .then(r=>{if(!r.ok)throw Error('Cadastro indisponível.');return r.json();})
          .then(base=>{
            if(!base?.tickers||!base?.empresas)throw Error('Cadastro inválido.');
            cadastroAlocacao=base;
            if(ultimaAlocacao&&seletorAlocacao.value!=='ativo')apresentarAlocacao(...ultimaAlocacao);
          })
          .catch(()=>{if(seletorAlocacao.value!=='ativo')raiz.textContent='Não foi possível carregar o cadastro. Troque a visão para tentar de novo.';})
          .finally(()=>{consultaAlocacao=null;});
      }
      return;
    }
    const {total,grupos,incompleto}=LicinConcentracao.agrupar(posicoes,cadastroAlocacao,modo);
    if(incompleto){raiz.textContent='Aguardando cotações da B3 para calcular os pesos.';return;}
    if(!(total>0)){raiz.textContent='Nenhuma posição na B3 em carteira.';return;}
    const container=document.createElement('div');
    container.className='concentracao-grade';
    const figura=document.createElement('div');
    figura.className='concentracao-anel';
    figura.setAttribute('aria-hidden','true');
    const centro=document.createElement('span');
    centro.textContent=valor(total);
    figura.append(centro);
    const detalhe=document.createElement('p');
    detalhe.className='alocacao-detalhe';
    detalhe.setAttribute('aria-live','polite');
    detalhe.textContent='Toque num item para ver quais ativos entram.';
    const legenda=document.createElement('div');
    legenda.className='concentracao-lista';
    let soma=0;
    const fatias=grupos.map((g,i)=>{
      const cor=coresAlocacao[i%coresAlocacao.length],peso=g.valor/total,inicio=soma;
      soma+=peso;
      const botao=document.createElement('button');
      botao.type='button';
      botao.setAttribute('aria-pressed','false');
      const marcador=document.createElement('i');
      marcador.style.background=cor;
      marcador.setAttribute('aria-hidden','true');
      const nome=document.createElement('span');
      nome.textContent=g.nome;
      const cifras=document.createElement('strong');
      const medidas=valor(g.valor)+' · '+percentual.format(peso);
      cifras.textContent=medidas;
      botao.append(marcador,nome,cifras);
      botao.addEventListener('click',()=>{
        for (const b of legenda.querySelectorAll('[aria-pressed="true"]')) b.setAttribute('aria-pressed','false');
        botao.setAttribute('aria-pressed','true');
        detalhe.textContent=g.nome+' · '+medidas+' · '+g.tickers.join(', ');
      });
      legenda.append(botao);
      return cor+' '+(inicio*100)+'% '+(i===grupos.length-1?100:soma*100)+'%';
    });
    figura.style.background='conic-gradient('+fatias.join(',')+')';
    container.append(figura,legenda);
    raiz.append(container,detalhe);
  }

  function apresentarAlocacao(posicoes, cdbs, custoTotal) {
    ultimaAlocacao=[posicoes,cdbs,custoTotal];
    const modo=seletorAlocacao.value;
    $('alocacao-contexto').textContent=modo==='ativo'?'Participação no custo em carteira':'Peso pelo valor atual das posições na B3. Não inclui CDB, cripto nem caixa.';
    if(modo!=='ativo'){renderConcentracao(posicoes,modo);return;}
    const grupos = new Map(posicoes.map(p => [p.ticker, p.custo]));
    for (const { operacao, calculo } of cdbs) {
      const chave = LicinRendaFixa.rotulo(operacao) + ' · ' + operacao.emissor;
      grupos.set(chave, (grupos.get(chave) || 0) + calculo.principal);
    }
    $('alocacao').textContent = '';
    if (!custoTotal) {
      $('alocacao').textContent = 'Nenhum ativo em carteira.';
      return;
    }
    const cores = ['#d4af37', '#a8576a', '#8f6275', '#d39595'];
    const barra = document.createElement('div');
    barra.className = 'alocacao-barra';
    barra.setAttribute('role', 'group');
    barra.setAttribute('aria-label', 'Custo em carteira por ativo');
    const detalhe = document.createElement('p');
    detalhe.className = 'alocacao-detalhe';
    detalhe.setAttribute('aria-live', 'polite');
    detalhe.textContent = 'Toque na barra para ver o custo por ativo.';
    const legenda = document.createElement('div');
    legenda.className = 'alocacao-legenda';
    [...grupos].sort((a, b) => b[1] - a[1]).forEach(([nome, custo], i) => {
      const cor = cores[i % cores.length];
      const fracao = custo / custoTotal;
      const parte = document.createElement('button');
      parte.type = 'button';
      const descricao = nome + ' · ' + valor(custo) + ' em custo · ' + percentual.format(fracao);
      parte.setAttribute('aria-label', descricao);
      parte.setAttribute('aria-pressed', 'false');
      parte.title = descricao;
      parte.addEventListener('click', () => {
        for (const anterior of barra.querySelectorAll('[aria-pressed="true"]')) anterior.setAttribute('aria-pressed','false');
        parte.setAttribute('aria-pressed','true');
        detalhe.textContent = descricao;
      });
      parte.style.flexGrow = fracao;
      parte.style.background = cor;
      barra.append(parte);
      const item = document.createElement('span');
      const marcador = document.createElement('i');
      marcador.style.background = cor;
      marcador.setAttribute('aria-hidden', 'true');
      item.append(marcador, nome + ' · ' + percentual.format(fracao));
      legenda.append(item);
    });
    $('alocacao').append(barra, detalhe, legenda);
  }

  function mostrarDiaPatrimonio() {
    if(dados.i5){
      $('pat-dia-reais').hidden=true; $('pat-dia-parcial').hidden=true; $('pat-dia').dataset.estado='indisponivel';
      $('pat-dia-ajuda').textContent='Movimentos do caixa a conferir para a variação diária.';
      LicinNumerosVivos.mostrar($('pat-dia-numero'),'—');return;
    }
    const dia=diaLocal.format(new Date());
    const medida=LicinPatrimonioDia.calcular({dia,...dados,criptos:historicoCripto.operacoes(),
      cotacoesB3:detalhesCotacoes,cotacoesCripto:cotacoesDiaCripto,criptoManual:cripto.saldosManuaisSemHistorico()});
    const {texto,estado}=LicinPatrimonioDia.exibir(medida.taxa);
    $('pat-dia').dataset.estado=estado;
    const reais=$('pat-dia-reais');
    reais.hidden=medida.reais===null;
    const reaisDia=medida.reais===null?null:Math.round(Math.abs(medida.reais)*100)*Math.sign(medida.reais)/100;
    reais.dataset.estado=reaisDia>0?'alta':reaisDia<0?'queda':'zero';
    LicinNumerosVivos.mostrar(reais,valor(reaisDia,moedaSinal));
    $('pat-dia-parcial').hidden=true;
    $('pat-dia').setAttribute('aria-describedby','pat-dia-ajuda');
    $('pat-dia-ajuda').textContent=medida.taxa===null?(medida.parcial?'Aguardando os dados do dia para calcular o total.':'Sem posição para calcular a variação do dia.'):
      'Variação em relação ao fechamento anterior na B3 e à meia-noite nas criptos, sem contar aportes ou proventos como lucro.';
    LicinNumerosVivos.mostrar($('pat-dia-numero'),texto);
  }
  async function consultarDiaCripto(){
    if(!nuvem.conectado||document.hidden||!navigator.onLine)return;
    const dia=diaLocal.format(new Date());
    const ops=historicoCripto.operacoes();
    if(!ops)return;
    const moedas=LicinPatrimonioDia.ativosCripto(ops,dia);
    const chave=[dia,...moedas].join('|'), agora=Date.now();
    if(consultaDiaCripto.chave===chave&&(consultaDiaCripto.pendente||agora-consultaDiaCripto.quando<55000))return;
    const q={chave,quando:agora,pendente:true};consultaDiaCripto=q;
    const precos=moedas.length?await LicinPatrimonioDia.consultarCripto(moedas,dia):{};
    if(consultaDiaCripto!==q||!nuvem.conectado)return;
    q.pendente=false;
    cotacoesDiaCripto=precos;
    cripto.definirCotacoesDia(precos);
  }
function atualizarPatrimonio(b3,cdb,nB3,nCdb) {
    const patrimonio=b3==null||saldoCriptoTotal==null?null:b3+cdb+saldoCriptoTotal+(dados.i5?.caixa??0);
    LicinNumerosVivos.mostrar($('pat-valor'),valor(patrimonio));
    mostrarDiaPatrimonio();

    if(dados.i5){
      $('pat-ativos').textContent='Somente leitura · '+'Caixa incluído '+valor(dados.i5.caixa)+' · Reserva incluída no caixa '+valor(dados.i5.reserva);
      return patrimonio;
    }
    $('pat-ativos').textContent=patrimonio==null?'Aguardando cotações para apurar o total.':
       `${nB3} ${nB3===1?'ativo':'ativos'} da B3 · ${nCdb} ${nCdb===1?'aplicação':'aplicações'}${saldoCriptoTotal>0?' · inclui criptomoedas':''}`;
    LicinTaca.render($('taca-marca'),patrimonio??0);
    return patrimonio;
  }
  function mostrarResumoCompleto(carteira,posicoes,cdbs,saldoRendaFixa){
    const custoCripto=LicinCripto.custoEmCarteira(operacoesCriptoResumo,posicoesCriptoResumo);
    const {investido,emAberto}=LicinCripto.resumoTotal({
      saldoB3:carteira.valor,saldoRendaFixa,saldoCripto:saldoCriptoTotal,
      custoB3:carteira.custo,
      custoRendaFixa:cdbs.reduce((total,p)=>total+p.calculo.principal,0),custoCripto,
    });
    const totalComposicao=atualizarPatrimonio(carteira.valor,saldoRendaFixa,posicoes.length,cdbs.length);
    const coberto=patrimonioCarregado66&&nuvem.conectado&&navigator.onLine&&!painelDesatualizado64&&!document.documentElement.hasAttribute("data-i5-falha")
      &&LicinComposicao.montar(posicoes,cdbs,saldoCriptoTotal,dados.i5,totalComposicao).total!==null&&Number.isFinite(saldoRendaFixa)&&(!dados.i5||Number.isFinite(dados.i5.caixa));
    metasCripto.patrimonio(coberto?totalComposicao:null,operacoesCriptoResumo);
    if(navigator.onLine&&!document.documentElement.hasAttribute("data-i5-falha")) LicinComposicao.render(posicoes,cdbs,saldoCriptoTotal,dados.i5,totalComposicao);
    LicinNumerosVivos.mostrar($('res-custo'),valor(investido));
    preencherResultado('res-aberto',emAberto);
    preencherPercentualSobreCusto('pat-aberto-percentual',emAberto,investido);
    $('res-aberto-escopo').textContent=investido==null?'Custo de parte da carteira indisponível':
      emAberto==null?'Aguardando cotações da carteira inteira':'Carteira inteira, incluindo criptomoedas';
  }
  function mostrarValores(carteira, posicoes, cdbs) {
    const custoTotal = carteira.custo + cdbs.reduce((total, p) => total + p.calculo.principal, 0);
    const saldosCdb = LicinRendaFixa.separarSaldos(cdbs);
    oportunidades.atualizar({ ativa:nuvem.conectado,posicoes,acoes:dados.acoes });
    balanceamento.atualizar({ acoes:carteira.valor,renda_fixa:saldosCdb.renda_fixa,caixa_aplicado:saldosCdb.caixa_aplicado,cripto:valorClasseCripto });
    mostrarResumoCompleto(carteira,posicoes,cdbs,saldosCdb.total);
    $('aviso-custos-b3').hidden = !temCustosPendentes();
    preencherResultado('res-vendas', carteira.realizado);
    preencherPercentualSobreCusto('res-vendas-percentual', carteira.realizado, carteira.custoVendido, true);
    return custoTotal;
  }

  const colunasPosicoes = LicinPosicoes.colunas;
  let colunasVisiveis = LicinPosicoes.colunasVisiveis();
  $('cabecalho-posicoes').innerHTML = colunasPosicoes.map(([id, rotulo]) =>
    `<th scope="col" data-coluna="${id}">${rotulo}</th>`).join('');
  $('colunas-posicoes').insertAdjacentHTML('beforeend', colunasPosicoes.filter(([id]) => id !== 'ativo')
    .map(([id, rotulo]) => `<label><input type="checkbox" value="${id}" checked> ${rotulo}</label>`).join(''));
  $('colunas-posicoes').addEventListener('change', () => {
    colunasVisiveis = LicinPosicoes.colunasVisiveis([...$('colunas-posicoes').querySelectorAll(':checked')].map(el => el.value));
    aplicarColunas();
  });
  function aplicarColunas() {
    $('tabela-posicoes').querySelectorAll('[data-coluna]').forEach(celula => {
      celula.hidden = !colunasVisiveis.includes(celula.dataset.coluna);
    });
    const vazia = $('posicoes').querySelector('[data-posicoes-vazias]');
    if (vazia) vazia.colSpan = colunasVisiveis.length;
  }
  function origemCotacao(q, agora = new Date()) {
    if (!q) return '';
    const tipo = q.modalidade === 'fechamento' ? 'Fechamento' : 'brapi';
    const ms = Date.parse(q.data);
    if (!Number.isFinite(ms)) return tipo + ' · sem horário';
    if (ms > agora.getTime()) return tipo + ' · horário a conferir';
    const aberta = ['aberta', 'leilao'].includes(LicinPregao.estado(agora).codigo);
    const aviso = aberta && agora.getTime() - ms > 3600000 ? ' · Desatualizada (>1 h)' : '';
    return tipo + ' · ' + momentoCotacao.format(new Date(ms)) + aviso;
  }

  function textoVariacao(cotacao, quantidade) {
    const dia = LicinPosicoes.variacaoDia(cotacao, quantidade);
    if (dia) return `${dia.estimada ? "≈ " : ""}${moedaSinal.format(dia.valor)} · ${percentual.format(dia.porcentagem)}`;
    return Number.isFinite(cotacao?.variacaoPercentual) ? percentual.format(cotacao.variacaoPercentual / 100) : '—';
  }

  function atualizarValoresDeMercado() {
    const carteira = carteiraAtual();
    const posicoes = carteira.posicoes.filter(p => p.quantidade > 0);
    const cdbs = dados.rendaFixa.map(operacao => ({ operacao, calculo: LicinRendaFixa.calcular(operacao) }));
    const custoTotal=mostrarValores(carteira, posicoes, cdbs);
    const assinaturaAlocacao=p=>JSON.stringify(p.map(x=>[x.ticker,x.valor]).sort());
    const mudou=!ultimaAlocacao||assinaturaAlocacao(ultimaAlocacao[0])!==assinaturaAlocacao(posicoes);
    ultimaAlocacao=[posicoes,cdbs,custoTotal];
    if(seletorAlocacao.value!=='ativo'&&mudou)apresentarAlocacao(...ultimaAlocacao);
    const porTicker = new Map(posicoes.map(p => [p.ticker, p]));
    for (const linha of $('posicoes').querySelectorAll('[data-ticker-posicao]')) {
      const p = porTicker.get(linha.dataset.tickerPosicao);
      if (!p) continue;
      const cotacao = detalhesCotacoes[p.ticker];
      const celula = linha.querySelector('[data-preco-posicao]');
      const numero = celula.querySelector('[data-numero-cotacao]');
      const preco = valor(cotacoes[p.ticker]);
      LicinNumerosVivos.mostrar(numero,preco);
      numero.classList.toggle('cotacao-destaque', cotacoes[p.ticker] != null);
      const fonte = celula.querySelector('[data-modalidade-cotacao]');
      fonte.textContent = origemCotacao(cotacao);
      fonte.hidden = !cotacao;
      celula.title = fonte.textContent;
      LicinNumerosVivos.mostrar(linha.querySelector('[data-valor-posicao]'),valor(p.valor));
      LicinNumerosVivos.mostrar(linha.querySelector('[data-coluna=dia]'),textoVariacao(cotacao,p.quantidade));
      const resultado = linha.querySelector('[data-resultado-posicao]');
      resultado.className = classeSinal(p.naoRealizado);
      LicinNumerosVivos.mostrar(resultado.querySelector('[data-resultado-numero]'),valor(p.naoRealizado,moedaSinal));
      const margem=resultado.querySelector('[data-resultado-margem]');
      margem.hidden=p.naoRealizado==null||p.custo<=0;
      LicinNumerosVivos.mostrar(margem,margem.hidden?'':percentual.format(p.naoRealizado/p.custo));
    }
    analise.atualizarPrecos(detalhesCotacoes);
  }

  function mostrarCarteira(carteira) {
    if(navigator.onLine&&!document.documentElement.hasAttribute('data-i5-falha'))globalThis.LicinRFRealizado?.(dados.rendaFixa.map(o=>({...o,tributosRF:(dados.i5?.realizados??[]).filter(x=>x.lote===o.id)})));
    const posicoes = carteira.posicoes.filter(p => p.quantidade > 0).sort((a, b) => b.custo - a.custo);
    atualizarAnalise(posicoes);
    const cdbs = dados.rendaFixa.map(operacao => ({ operacao, calculo: LicinRendaFixa.calcular(operacao) }));
    apresentarAlocacao(posicoes, cdbs, mostrarValores(carteira, posicoes, cdbs));

    const abertas = posicoes.map(p => `<tr data-ticker-posicao="${escapeHTML(p.ticker)}">
      <td data-coluna="ativo"><a href="#acompanhamento" data-analisar="${escapeHTML(p.ticker)}" class="atalho-analise" aria-label="Analisar ${escapeHTML(p.ticker)}"><strong>${escapeHTML(p.ticker)}</strong><small>${p.segmento ? escapeHTML(LicinCarteira.categorias[p.segmento]) : 'Analisar'}</small></a></td>
      <td data-coluna="quantidade">${inteiro.format(p.quantidade)}</td>
      <td data-coluna="medio">${valor(p.precoMedio)}</td><td data-coluna="cotacao" data-preco-posicao><span data-numero-cotacao${cotacoes[p.ticker] != null ? ' class="cotacao-destaque"' : ''}>${valor(cotacoes[p.ticker])}</span><small data-modalidade-cotacao${!detalhesCotacoes[p.ticker] ? ' hidden' : ''}>${escapeHTML(origemCotacao(detalhesCotacoes[p.ticker]))}</small></td>
      <td data-coluna="saldo" data-valor-posicao>${valor(p.valor)}</td><td data-coluna="dia">${textoVariacao(detalhesCotacoes[p.ticker], p.quantidade)}</td>
      <td data-coluna="aberto" data-resultado-posicao class="${classeSinal(p.naoRealizado)}"><span data-resultado-numero>${valor(p.naoRealizado, moedaSinal)}</span> <small data-resultado-margem${p.naoRealizado==null||p.custo<=0?' hidden':''}>${p.naoRealizado!=null&&p.custo>0?percentual.format(p.naoRealizado/p.custo):''}</small></td>
      <td data-coluna="realizado" class="${classeSinal(p.realizado)}">${valor(p.realizado, moedaSinal)}</td>
    </tr>`);
    $('posicoes').innerHTML = abertas.join('') || '<tr><td data-posicoes-vazias colspan="8">Nenhuma posição em aberto.</td></tr>';
    aplicarColunas();
    $('renda-fixa').innerHTML = cdbs.map(({ operacao, calculo }) => `<tr>
      <td><strong>${LicinRendaFixa.rotulo(operacao)}</strong><small>${escapeHTML(operacao.emissor)}${LicinRendaFixa.caixaTatico(operacao) ? ' · CDB' : ''}</small>${Number.isFinite(operacao.percentualCdi) ? '<small>' + fracionario.format(operacao.percentualCdi) + '% CDI</small>' : ''}</td>
      <td>${dataBR(operacao.vencimento)}</td><td>${valor(calculo.principal)}</td>
      <td>${valor(calculo.bruto)}<small>Em ${dataBR(operacao.dataValor)}</small></td>
      <td>${operacao.id ? '<button type="button" class="btn cdb-menu-botao" data-cdb-opcoes="' + escapeHTML(operacao.id) + '" aria-label="Ações do CDB de ' + escapeHTML(operacao.emissor) + '">Ações</button>' : '—'}</td>
    </tr>`).join('') || '<tr><td colspan="5">Nenhuma aplicação registrada.</td></tr>';

    const historico = [
      ...dados.acoes.map(op => {
        if (op.classe !== 'evento_acao') return { ...op, nome: op.segmento ? op.ticker + ' · ' + LicinCarteira.categorias[op.segmento] : op.ticker, preco: valor(op.preco), tipo: op.tipo === 'compra' ? 'Compra' : 'Venda' };
        const rotulos = { troca_codigo: 'Troca de código', grupamento: 'Grupamento', fracao: 'Baixa de fração', bonificacao: 'Bonificação' };
        return { ...op, nome: op.tipo === 'troca_codigo' ? op.ticker + ' → ' + op.destino : op.ticker,
          tipo: rotulos[op.tipo] ?? 'Evento', quantidade: op.quantidadePosterior ?? op.quantidade, preco: '—' };
      }),
      ...dados.rendaFixa.flatMap(op => LicinRendaFixa.movimentosCdb(op).map(m=>({ ...op,movimentoId:op.historicoCdb?m.id:null,data:m.data,nome: LicinRendaFixa.rotulo(op) + ' · ' + op.emissor, tipo:m.tipo==='resgate'?'Resgate':'Aplicação', preco: valor(m.valorBruto), resgateCdb:m.tipo==='resgate'&&Number.isFinite(m.valorBruto)&&Number.isFinite(m.valorLiquido)?{bruto:m.valorBruto,liquido:m.valorLiquido}:null }))),
      ...dados.proventos.filter(op => diaValido.test(op.dataCom) && ['Dividendo', 'JCP'].includes(op.tipo))
        .map(op => ({ data: op.dataCom, nome: op.ticker, tipo: 'Aviso · ' + op.tipo, preco: valor(op.valorPorAcao, moedaUnitario) })),
    ].reverse().sort((a, b) => b.data.localeCompare(a.data));
    $('historico').innerHTML = historico.map(op => `<tr>
      <td><time datetime="${escapeHTML(op.data)}">${escapeHTML(dataBR(op.data))}</time></td>
      <td><strong>${escapeHTML(op.nome)}</strong></td><td>${escapeHTML(op.tipo)}</td>
      <td>${op.quantidade ? fracionario.format(op.quantidade) : '—'}</td><td>${op.resgateCdb?'Bruto '+valor(op.resgateCdb.bruto)+'<small>Líquido recebido '+valor(op.resgateCdb.liquido)+'</small>':op.preco}</td><td>${op.resgateCdb?valor((Math.round(op.resgateCdb.bruto*100)-Math.round(op.resgateCdb.liquido*100))/100)+'<small>Desconto total</small>':op.taxas === null ? 'Não informada' : valor(op.taxas)}</td>
      <td>${op.movimentoId ? '<button type="button" class="btn" data-cdb-corrigir="'+escapeHTML(op.movimentoId)+'" data-cdb-id="'+escapeHTML(op.id)+'">Editar</button>' : ['acao','renda_fixa'].includes(op.classe) && op.id ? '<button type="button" class="btn" data-editar="' + escapeHTML(op.id) + '" aria-label="Editar ' + (op.classe === 'renda_fixa' ? 'CDB de ' + escapeHTML(op.emissor) : escapeHTML(op.tipo) + ' de ' + escapeHTML(op.ticker)) + '">Editar</button>' : '—'}</td>
    </tr>`).join('') || '<tr><td colspan="7">Nenhum lançamento registrado.</td></tr>';
    eventosVisuais.atualizar(dados.acoes);
    LicinFluxoMensal.mostrar($('fluxo-mensal'), dados.acoes.filter(op => !eventosAcoes.has(op.tipo)), hoje);
  }

  const moedaUnitario = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 8 });

  function prepararPeriodos(){
    const antiga=dataGrafico;
    dataGrafico=diaLocal.format(new Date());
    const hoje=dataGrafico;
    historicoMensal = serie(dados.acoes, dados.rendaFixa, hoje);
    const meses=$('mes-custo'), anterior=meses.value;
    const nome=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
    meses.replaceChildren(new Option('Detalhar mês',''), ...historicoMensal.slice().reverse().map(p=>new Option(nome.format(new Date(p.data+'T00:00:00Z')),p.data.slice(0,7))));
    if(diaAtivo){
      const acompanhar=anterior===antiga.slice(0,7) && (!diaEscolhido || diaEscolhido===antiga);
      meses.value=acompanhar?hoje.slice(0,7):anterior;
      if(acompanhar)diaEscolhido=null;
    }
    if(!meses.value){diaAtivo=false;diaEscolhido=null;}
    const anos = [...new Set(historicoMensal.map(p=>p.data.slice(0,4)))].reverse();
    const seletor = $('ano-grafico');
    const ano = seletor.value;
    seletor.replaceChildren(new Option('Ano',''), ...anos.map(v=>new Option(v,v)));
    seletor.disabled = !anos.length;
    seletor.value = anos.includes(ano) ? ano : '';
    if (ano && !anos.includes(ano)) periodo=12;
  }
  function retomarGrafico(){
    if(document.hidden || !nuvem.conectado || dataGrafico===diaLocal.format(new Date()))return;
    prepararPeriodos();
    atualizarGrafico();
  }
  window.addEventListener('focus',retomarGrafico);
  window.addEventListener('pageshow',retomarGrafico);
  document.addEventListener('visibilitychange',retomarGrafico);
  // A aba pode permanecer em primeiro plano durante a meia-noite.
  setInterval(retomarGrafico,60000);
  function sincronizarTela() {
    prepararPeriodos();

    mostrarCarteira(carteiraAtual());
    atualizarGrafico();
    avisos.atualizar();
    mostrarRecebidos();
    exportacaoAnual.atualizar();
    irMensal.atualizar();
    mostrarFiscal();
  }

  function tickersParaCotacao(abertas){
    const dia=diaLocal.format(new Date());
    return [...new Set([...abertas.map(p=>p.ticker),...dados.acoes
      .filter(o=>o.data===dia&&o.tipo==='venda'&&o.classe!=='evento_acao').map(o=>o.ticker)])].sort();
  }
  async function atualizarCotacoes() {
    const abertas=nuvem.conectado?carteiraAtual().posicoes.filter(p=>p.quantidade>0):[];
    const ativos=nuvem.conectado?tickersParaCotacao(abertas):[];
    const fechamentos=abertas.filter(p=>p.segmento).map(p=>p.ticker);
    const status = $('estado-cotacoes');
    if (!ativos.length) {
      pedidoPrecos++;
      consultaPrecos = undefined;
      cotacoes = {};
      detalhesCotacoes = {};
      status.textContent = 'As cotações aparecem depois de lançar uma compra.';
      return;
    }
    if (!navigator.onLine) {
      pedidoPrecos++;
      consultaPrecos = undefined;
      status.textContent = 'Sem internet. As últimas cotações disponíveis continuam na tela.';
      return;
    }
    if (document.hidden) return;
    const assinatura = ativos.join(',');
    if (consultaPrecos === assinatura) return;
    const pedido = ++pedidoPrecos;
    consultaPrecos = assinatura;
    if (!Object.keys(detalhesCotacoes).length) status.textContent = 'Consultando cotações…';
    let precos;
    try {
      precos = await nuvem.comSessao(credenciais => LicinMercado.consultar(ativos, {...credenciais,fechamentos}));
    } catch {
      if (pedido === pedidoPrecos) {
        try { precos = await LicinMercado.consultar(ativos,{fechamentos}); }
        catch { precos = {}; }
      }
    } finally {
      if (pedido === pedidoPrecos) consultaPrecos = undefined;
    }
    if (pedido !== pedidoPrecos || !nuvem.conectado) return;
    const posicoesAtuais = tickersParaCotacao(carteiraAtual().posicoes.filter(p => p.quantidade > 0));
    if (posicoesAtuais.join(',') !== assinatura) return;
    const atualizadas = new Set();
    detalhesCotacoes = Object.fromEntries(ativos.flatMap(ticker => {
      const anterior = detalhesCotacoes[ticker];
      const novo = precos?.[ticker];
      if (novo && (!anterior?.data || (novo.data && Date.parse(novo.data) >= Date.parse(anterior.data)))) atualizadas.add(ticker);
      const item = atualizadas.has(ticker) ? novo : anterior;
      return item ? [[ticker, item]] : [];
    }));
    cotacoes = Object.fromEntries(Object.entries(detalhesCotacoes).map(([ticker, item]) => [ticker, Math.round(item.preco * 100) / 100]));
    const ausentes = ativos.filter(ticker => !Object.hasOwn(cotacoes, ticker));
    const pendentes = ativos.filter(ticker => !atualizadas.has(ticker) && detalhesCotacoes[ticker]);
    status.textContent = ['Tentativa de consulta às ' + horaLocal.format(new Date()) + '. Horários da fonte em cada ativo (Brasília).',
      pendentes.length ? 'Última leitura exibida para ' + pendentes.join(', ') + '.' : '',
      ausentes.length ? 'Sem cotação para ' + ausentes.join(', ') + '.' : ''].filter(Boolean).join(' ');
    atualizarValoresDeMercado();
  }

  function navegar(focar) {
    const paginas = [...document.querySelectorAll('[data-pagina]')];
    const destino = paginas.find(p => '#' + p.id === location.hash) || paginas[0];
    const pedirConta = !nuvem.conectado && destino.id !== 'acompanhamento';
    $('carteira-entrada').hidden = !pedirConta;
    for (const pagina of paginas) pagina.hidden = pedirConta || pagina !== destino;
    for (const link of document.querySelectorAll('.lateral nav a')) {
      if (link.hash === '#' + destino.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (destino.id === 'resumo') atualizarGrafico();
    if (destino.id === 'acompanhamento') { analise.abrir(); oportunidades.abrir(); agendaCarteira.abrir(); }
    if (focar) {
      if (focoFichaEmpresa && destino.id === 'acompanhamento' && !pedirConta) {
        $('analise-empresa').focus({preventScroll:true});
        $('analise-empresa').scrollIntoView({block:'start'});
      } else {
        (pedirConta ? $('carteira-entrada') : destino).querySelector('h1').focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
      focoFichaEmpresa=false;
    }
  }

  async function atualizarConectado() {
    if ((!nuvem.conectado && !nuvem.restaurando) || document.hidden || !navigator.onLine) return;
    try {
      await nuvem.recarregar();
      atualizarEstadoConexao();
    } catch {
      atualizarEstadoConexao(true);
    }
  }
  function atualizarEmSegundoPlano() {
    if (document.hidden || !navigator.onLine) return;
    void atualizarConectado();
    void atualizarCotacoes();
    void atualizarProventosPublicos();
    void balanceamento.recarregar();
    void cripto.consultar();
  }
  setInterval(atualizarEmSegundoPlano, 60_000);
  window.addEventListener('offline', () => { atualizarEstadoConexao(); atualizarCotacoes(); });
  window.addEventListener('online', () => { atualizarEstadoConexao(); atualizarEmSegundoPlano(); });
  document.addEventListener('visibilitychange', atualizarEmSegundoPlano);
  $('posicoes').addEventListener('click', evento => {
    const atalho = evento.target.closest('a[data-analisar]');
    if (!atalho || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
    if (!analise.selecionarTicker(atalho.dataset.analisar)) return;
    focoFichaEmpresa=true;
    if (location.hash === '#acompanhamento') { evento.preventDefault(); navegar(true); }
  });
  window.addEventListener('hashchange', () => navegar(true));
  $('dia-custo').addEventListener('click',()=>{
    const mes=$('mes-custo');
    if(!mes.value)mes.selectedIndex=1;
    diaAtivo=!!mes.value;
    atualizarGrafico();
  });
  $('mes-custo').addEventListener('change',()=>{
    diaAtivo=!!$('mes-custo').value;
    diaEscolhido=null;
    atualizarGrafico();
  });
  const controlesPeriodo = document.querySelectorAll('[data-periodo]');
  for (const botao of controlesPeriodo) {
    botao.addEventListener('click', () => {
      diaAtivo=false; $('mes-custo').value='';
      periodo = botao.dataset.periodo === 'tudo' ? 'tudo' : Number(botao.dataset.periodo);
      $('ano-grafico').value = '';
      for (const controle of controlesPeriodo) controle.setAttribute('aria-pressed', String(controle === botao));
      atualizarGrafico();
    });
  }
  $('ano-grafico').addEventListener('change', () => {
      diaAtivo=false; $('mes-custo').value='';
    periodo = $('ano-grafico').value || 12;
    for (const controle of controlesPeriodo) controle.setAttribute('aria-pressed', String(periodo === 12 && controle.dataset.periodo === '12'));
    atualizarGrafico();
  });
  LicinPregao.montar($('pregao-b3'));
  LicinPregao.montar($('pregao-b3-ativos'));
  new ResizeObserver(() => {
    const largura = $('grafico').clientWidth;
    if (largura > 0 && largura !== ultimaLarguraGrafico) atualizarGrafico();
  }).observe($('grafico'));

  $('tema').addEventListener('click', () => {
    const raiz = document.documentElement;
    raiz.dataset.tema = raiz.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    const titulo = raiz.dataset.tema === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro';
    $('tema').title = titulo;
    $('tema').setAttribute('aria-label', titulo);
  });
  $('sino').addEventListener('click', () => {
    $(nuvem.conectado ? 'notificacoes' : 'conta-dialog').showModal();
  });
  $('conta').addEventListener('click', () => $('conta-dialog').showModal());
  $('entrar-carteira').addEventListener('click', () => $('conta-dialog').showModal());
  for (const botao of document.querySelectorAll('[data-fechar]')) {
    botao.addEventListener('click', () => {
      if (!botao.closest('form')?.querySelector('button[type="submit"]').disabled) botao.closest('dialog').close();
    });
  }

  const formulario = $('form-operacao');
  const campos = formulario.elements;
  const registrar = formulario.querySelector('button[type="submit"]');
  const previa = 'Informe o saldo bruto do extrato. A estimativa de resgate usa as regras vigentes conferidas em 15/12/2026.';
  function criarCdb(dadosForm) {
    return {
      classe: 'renda_fixa', produto: 'CDB',
      ...(dadosForm.get('finalidadeCdb')==='caixa_tatico'?{finalidade:'caixa_tatico'}:{}), emissor: String(dadosForm.get('emissor')).trim(),
      data: dadosForm.get('aplicacaoData'), principal: Number(dadosForm.get('principal')),
      valorBruto: Number(dadosForm.get('valorBruto')), dataValor: dadosForm.get('dataValor'), vencimento: dadosForm.get('vencimento'),
      ...(dadosForm.get('percentualCdi') !== '' && dadosForm.get('percentualCdi') != null ? {percentualCdi: Number(dadosForm.get('percentualCdi'))} : {}),
    };
  }
  let consultaTaxaCdi, taxaCdi = null;
  function carregarTaxaCdi() {
    if(consultaTaxaCdi)return consultaTaxaCdi;
    consultaTaxaCdi=(async()=>{
      for(const ano of [Number(hoje.slice(0,4)),Number(hoje.slice(0,4))-1]) {
        const relativo='dados/referencias/'+ano+'.json';
        const caminhos=location.origin==='https://appassets.androidplatform.net'?
          ['https://licinhodoido-sdevs.github.io/L.I.C.I.N/'+relativo,relativo]:[relativo];
        for(const caminho of caminhos){
          try {
            const resposta=await fetch(caminho,{credentials:'omit',signal:AbortSignal.timeout(8000)});
            if(!resposta.ok)continue;
            const dados=await resposta.json();
            const taxa=LicinRendaFixa.taxaCdiRecente(dados.cdi,hoje);
            if(taxa)return taxa;
          }catch{/* CDI indisponível não impede o lançamento. */}
        }
      }
      return null;
    })().then(taxa=>{taxaCdi=taxa??false;return taxaCdi;});
    return consultaTaxaCdi;
  }

  function previaCdi(dadosForm) {
    const saida = $('previa-cdi');
    saida.textContent = '';
    const percent = Number(dadosForm.get('percentualCdi'));
    const saldo = dadosForm.get('valorBruto');
    if (!(percent > 0) || saldo == null || saldo === '') return;
    if (!consultaTaxaCdi) void carregarTaxaCdi().then(()=>previaCdb());
    if (!taxaCdi) {
      saida.textContent = taxaCdi === false ? 'Estimativa CDI indisponível: sem taxa publicada.' : 'Consultando CDI de referência…';
      return;
    }
    const base = {saldoBruto:Number(saldo),percentualCdi:percent,...taxaCdi};
    const dia = LicinRendaFixa.estimarCdi({...base,diasUteis:1});
    const mes = LicinRendaFixa.estimarCdi({...base,diasUteis:21});
    if (!dia || !mes) return;
    saida.textContent = 'Estimativa bruta (não confirmada) a partir do saldo informado: '+valor(dia.rendimentoEstimado)+' em 1 dia útil; '+valor(mes.rendimentoEstimado)+' em 21 dias úteis. CDI de '+dataBR(taxaCdi.dataTaxa)+' mantido constante no cenário.';
  }
  function previaCdb() {
    if (campos.classe.value !== 'renda_fixa' || (!edicao && campos.tipoCdb.value==='resgate')) return;
    const dadosForm = new FormData(formulario);
    previaCdi(dadosForm);
    const obrigatorios = ['emissor', 'aplicacaoData', 'principal', 'valorBruto', 'dataValor', 'vencimento'];
    $('previa-cdb').textContent = previa;
    if (!obrigatorios.every(campo => dadosForm.get(campo))) return;
    try {
      const r = LicinRendaFixa.calcular(criarCdb(dadosForm));
      if(r.ir===null){$('previa-cdb').textContent='Saldo informado pode ser salvo. A estimativa de impostos não está disponível para esse caso.';return;}
      $('previa-cdb').textContent = `Após ${r.dias} dias · IOF ${valor(r.iof)} · IR ${valor(r.ir)} · Líquido estimado ${valor(r.liquido)}.`;
    } catch (erro) {
      $('previa-cdb').textContent = erro.message;
    }
  }
  function preencherOpcoes(seletor,opcoes,rotulo) {
    const anterior=seletor.value;
    seletor.replaceChildren(new Option(rotulo,'',true,true),...opcoes.map(o=>new Option(o.texto,o.id)));
    if(opcoes.some(o=>o.id===anterior))seletor.value=anterior;
  }
  function selecionarVendaB3() {
    const venda=Object.hasOwn(LicinCarteira.categorias,campos.classe.value)&&campos.tipo.value==='venda'&&!edicao;
    const busca=formulario.querySelector('[data-categoria-busca]');
    busca.hidden=venda;campos.ticker.disabled=venda;
    $('campo-ticker-venda').hidden=!venda;campos.tickerVenda.disabled=!venda;
    campos.quantidade.max='10000000';
    if(!venda)return;
    const posicoes=LicinVendaAtivos.b3(dados.acoes,campos.classe.value,campos.data.value);
    preencherOpcoes(campos.tickerVenda,posicoes.map(p=>({id:p.ticker,texto:p.ticker+' · '+fracionario.format(p.quantidade)+' disponíveis'})),posicoes.length?'Selecione um ativo':'Nenhum ativo disponível nesta data');
    const pos=posicoes.find(p=>p.ticker===campos.tickerVenda.value);
    if(pos)campos.quantidade.max=String(Math.floor(pos.quantidade));
    $('saldo-ticker-venda').textContent=pos?'Saldo na data: '+fracionario.format(pos.quantidade):'Escolha uma posição que você possui na data da venda.';
  }
  function selecionarResgateCdb() {
    const cdb=campos.classe.value==='renda_fixa';
    const resgate=cdb&&!edicao&&campos.tipoCdb.value==='resgate';
    $('campo-tipo-cdb').hidden=Boolean(edicao);campos.tipoCdb.disabled=Boolean(edicao)||!cdb;
    $('campo-cdb-resgate').hidden=!resgate;campos.cdbResgate.disabled=!resgate;
    $('cdb-cadastro-campos').hidden=resgate;$('cdb-cadastro-campos').disabled=resgate;
    registrar.textContent=resgate?'Continuar para resgate':edicao?'Salvar edição':'Registrar';
    if(resgate){
      const cdbs=LicinVendaAtivos.cdbs(dados.rendaFixa);
      preencherOpcoes(campos.cdbResgate,cdbs.map(op=>({id:op.id,texto:LicinRendaFixa.rotulo(op)+' · '+op.emissor+' · aplicação '+dataBR(op.data)+' · venc. '+dataBR(op.vencimento)+' · '+valor(op.valorBruto)})),cdbs.length?'Selecione o CDB':'Nenhum CDB disponível');
    }
    previaCdb();
  }
  function selecionarClasse() {
    for (const campo of formulario.querySelectorAll('[data-classe]')) {
      campo.hidden = campo.hasAttribute('data-mercado-b3') ? !Object.hasOwn(LicinCarteira.categorias,campos.classe.value) : campo.dataset.classe !== campos.classe.value;
      campo.disabled = campo.hidden;
    }
    formulario.querySelector('[data-categoria-busca]').dataset.categoriaBusca=campos.classe.value;
    registrar.hidden=campos.classe.value==='cripto';
    $('dica-classe-etf').hidden=!['etf','etf_rf'].includes(campos.classe.value);
    $('erro-operacao').hidden = true;
    selecionarVendaB3();selecionarResgateCdb();
  }
  campos.classe.addEventListener('change', selecionarClasse);
  campos.tipo.addEventListener('change',selecionarVendaB3);
  campos.data.addEventListener('change',selecionarVendaB3);
  campos.tickerVenda.addEventListener('change',selecionarVendaB3);
  campos.tipoCdb.addEventListener('change',selecionarResgateCdb);
  formulario.addEventListener('input', previaCdb);
  function abrirOperacao(original = null) {
    if (!nuvem.conectado) {
      aguardaOperacao = !original;
      $('conta-dialog').showModal();
      return;
    }
    edicao = original;
    formulario.reset();
    campos.classe.disabled = Boolean(edicao);
    for(const nome of ['aplicacaoData','principal','valorBruto','dataValor','vencimento','percentualCdi']) campos[nome].disabled=Boolean(edicao?.historicoCdb);
    campos.taxas.required = edicao?.taxas !== null;
    $('titulo-operacao').textContent = edicao ? 'Editar lançamento' : 'Novo lançamento';
    registrar.textContent = edicao ? 'Salvar edição' : 'Registrar';
    const dataOperacao = diaLocal.format(new Date());
    for (const nome of ['data', 'aplicacaoData', 'dataValor']) {
      campos[nome].value = dataOperacao;
      campos[nome].max = dataOperacao;
    }
    if (edicao) {
      campos.classe.value = edicao.classe === 'renda_fixa' ? 'renda_fixa' : edicao.segmento ?? 'acao';
      if (edicao.classe === 'renda_fixa') {
        campos.finalidadeCdb.value = edicao.finalidade === 'caixa_tatico' ? 'caixa_tatico' : 'normal';
        campos.aplicacaoData.value = edicao.data;
        campos.percentualCdi.value = edicao.percentualCdi ?? '';
        for (const nome of ['emissor','principal','valorBruto','dataValor','vencimento']) campos[nome].value = edicao[nome];
      } else {
        for (const nome of ['ticker','tipo','data','quantidade','preco','taxas']) campos[nome].value = edicao[nome];
      }
    }
    selecionarClasse();
    $('operacao').showModal();
    (edicao?.classe === 'renda_fixa' ? campos.emissor : edicao ? campos.ticker : campos.classe).focus();
  }
  document.querySelector('[data-novo]').addEventListener('click', () => abrirOperacao());
  $('abrir-lancamento-cripto').addEventListener('click',()=>{
    $('operacao').close();
    const detalhes=$('novo-lancamento-cripto');
    detalhes.open=true;
    if(location.hash!=='#lancamentos')location.hash='lancamentos';
    requestAnimationFrame(()=>{detalhes.scrollIntoView({block:'nearest'});detalhes.querySelector('[name=moeda]').focus();});
  });
  const formCdbMov = $('form-cdb-movimento');
  function criarMovimentoCdb(original,tipo,dadosForm,id,corrigir=false) {
    const data=dadosForm.get('data'), saldo={data,valorBruto:Number(dadosForm.get('saldoBruto'))};
    if(dadosForm.get('saldoBruto')==null||dadosForm.get('saldoBruto')==='')throw new Error('Informe o saldo bruto após o movimento.');
    let movimento={tipo,id,data};
    if(tipo==='aporte'){
      movimento={...movimento,principal:Number(dadosForm.get('principal')),vencimento:dadosForm.get('vencimento'),
        ...(dadosForm.get('percentualCdi')!==''&&dadosForm.get('percentualCdi')!=null?{percentualCdi:Number(dadosForm.get('percentualCdi'))}:{})};
    }else if(tipo==='resgate'){
      movimento={...movimento,valorBruto:Number(dadosForm.get('resgateBruto')),valorLiquido:Number(dadosForm.get('resgateLiquido')),
        alocacoes:[...dadosForm.entries()].filter(([k,v])=>k.startsWith('lote:')&&v!==''&&Number(v)>0).map(([k,v])=>({loteId:k.slice(5),principal:Number(v)}))};
    }
    return corrigir ? LicinRendaFixa.corrigirMovimentoCdb(original,id,movimento,saldo) : LicinRendaFixa.reaplicarCdb(original,movimento,saldo);
  }
  function abrirMovimentoCdb(operacao,tipo,correcao=null) {
    if(!nuvem.conectado||!operacao||!['aporte','saldo','resgate'].includes(tipo))return;
    cdbMovimento={operacao:{...operacao},tipo,id:correcao?.id??crypto.randomUUID(),corrigir:Boolean(correcao)};
    formCdbMov.reset();
    const c=formCdbMov.elements;
    c.data.value=diaLocal.format(new Date());c.data.max=c.data.value;c.data.min=operacao.dataValor;
    c.vencimento.value=operacao.vencimento;c.percentualCdi.value=operacao.percentualCdi??'';
    c.data.readOnly=Boolean(correcao);
    $('cdb-tipo-correcao').hidden=!correcao;c.tipoCorrecao.disabled=!correcao;c.tipoCorrecao.value=tipo;
    if(correcao){
      c.data.value=correcao.data;c.data.min=correcao.data;
      c.saldoBruto.value=operacao.historicoCdb.saldos.find(x=>x.data===correcao.data)?.valorBruto??'';
      c.principal.value=correcao.principal??'';c.vencimento.value=correcao.vencimento??operacao.vencimento;
      c.percentualCdi.value=correcao.percentualCdi??'';
      c.resgateBruto.value=tipo==='resgate'?correcao.valorBruto:'';
      c.resgateLiquido.value=tipo==='resgate'?correcao.valorLiquido:'';
    }
    for(const f of formCdbMov.querySelectorAll('[data-cdb-tipo]')){f.hidden=f.dataset.cdbTipo!==tipo;f.disabled=f.hidden;}
    $('titulo-cdb-movimento').textContent=correcao?'Corrigir movimento — '+operacao.emissor:({aporte:'Novo aporte',saldo:'Atualizar saldo',resgate:'Registrar resgate'})[tipo]+' — '+operacao.emissor;
    $('cdb-mov-atual').textContent='Saldo anterior: '+valor(operacao.valorBruto)+' em '+dataBR(operacao.dataValor)+'. Principal: '+valor(operacao.principal)+'.';
    $('erro-cdb-movimento').hidden=true;
    const lotes=operacao.historicoCdb?.lotes??[{id:operacao.id,data:operacao.data,principal:operacao.principal}];
    const restantes=new Map(lotes.map(l=>[l.id,Math.round(l.principal*100)]));
    for(const r of operacao.historicoCdb?.resgates??[])if(r.id!==correcao?.id)for(const a of r.alocacoes)restantes.set(a.loteId,restantes.get(a.loteId)-Math.round(a.principal*100));
    $('cdb-lotes-resgate').innerHTML=lotes.filter(l=>restantes.get(l.id)>0&&(!correcao||(l.id!==correcao.id&&l.data<=correcao.data))).map(l=>{
      const restante=restantes.get(l.id)/100;
      return '<label>Lote de '+escapeHTML(dataBR(l.data))+' (principal '+escapeHTML(valor(restante))+')<input type="number" name="lote:'+escapeHTML(l.id)+'" min="0" max="'+restante+'" step="0.01" placeholder="Principal retirado"></label>';
    }).join('');
    if(correcao?.alocacoes)for(const aloc of correcao.alocacoes){const input=c.namedItem('lote:'+aloc.loteId);if(input)input.value=aloc.principal;}
    formCdbMov.querySelector('button[type="submit"]').textContent=correcao?'Salvar correção':'Salvar movimento';
    $('cdb-movimento').showModal();
    (correcao?c.tipoCorrecao:c.data).focus();
  }
  formCdbMov.elements.tipoCorrecao.addEventListener('change',()=>{
    if(!cdbMovimento?.corrigir)return;
    cdbMovimento.tipo=formCdbMov.elements.tipoCorrecao.value;
    for(const f of formCdbMov.querySelectorAll('[data-cdb-tipo]')){f.hidden=f.dataset.cdbTipo!==cdbMovimento.tipo;f.disabled=f.hidden;}
  });
  function abrirCorrecaoCdb(operacao,id){
    const m=operacao&&LicinRendaFixa.movimentosCdb(operacao).find(x=>x.id===id);
    if(m&&operacao.historicoCdb)abrirMovimentoCdb(operacao,m.tipo,m);
  }
  $('cdb-resgatar-tudo').addEventListener('click',()=>{
    for(const input of $('cdb-lotes-resgate').querySelectorAll('input'))input.value=input.max;
  });
  formCdbMov.addEventListener('submit',async evento=>{
    evento.preventDefault();const botao=formCdbMov.querySelector('button[type="submit"]');
    if(!cdbMovimento||botao.disabled)return;
    const {operacao,tipo,id:movimentoId,corrigir}=cdbMovimento;
    botao.disabled=true;
    try{
      const {id,...novo}=criarMovimentoCdb(operacao,tipo,new FormData(formCdbMov),movimentoId,corrigir);
      const {id:_,...esperado}=operacao;
      if(corrigir)await nuvem.corrigirMovimentoCdb(id,movimentoId,esperado,novo);
      else await nuvem.editar(novo,id,esperado);
      $('cdb-movimento').close();cdbMovimento=null;
      $('confirmacao').hidden=false;$('confirmacao').textContent='Movimento do CDB salvo no Supabase.';
      clearTimeout(tempoMensagem);tempoMensagem=setTimeout(()=>{$('confirmacao').hidden=true;},4500);
      atualizarCotacoes();
    }catch(erro){$('erro-cdb-movimento').textContent=erro.message;$('erro-cdb-movimento').hidden=false;}
    finally{botao.disabled=false;}
  });
  $('cdb-movimento').addEventListener('cancel',evento=>{if(formCdbMov.querySelector('button[type="submit"]').disabled)evento.preventDefault();});

  const formCdbVinculo=$('form-cdb-vinculo');
  function previaVinculoCdb(){
    const c=formCdbVinculo.elements, previa=$('cdb-vinculo-previa');
    const origem=cdbVinculo?.opcoes.find(x=>x.id===c.origem.value);
    if(!origem){previa.textContent='Selecione um aporte posterior e confira os valores.';return;}
    const novo=LicinRendaFixa.vincularCdbs(cdbVinculo.destino,origem);
    previa.textContent='Principal total: '+valor(novo.principal)+' · Saldo bruto atualizado: '+valor(novo.valorBruto)+' · Rendimento: '+valor(LicinRendaFixa.calcular(novo).rendimento)+'. Saldo anterior mantido apenas no histórico.';
  }
  function abrirVinculoCdb(destino){
    if(!destino||!nuvem.conectado)return;
    const opcoes=dados.rendaFixa.filter(op=>{try{LicinRendaFixa.vincularCdbs(destino,op);return true;}catch{return false;}});
    cdbVinculo={destino,opcoes};
    formCdbVinculo.reset();
    const select=formCdbVinculo.elements.origem;
    select.replaceChildren(new Option(opcoes.length?'Selecione o segundo aporte':'Nenhum aporte posterior compatível',''),...opcoes.map(op=>new Option(dataBR(op.data)+' · Aplicação '+valor(op.principal)+' · Saldo '+valor(op.valorBruto),op.id)));
    $('cdb-vinculo-destino').textContent=destino.emissor+' · Principal atual '+valor(destino.principal)+' · Saldo '+valor(destino.valorBruto)+' em '+dataBR(destino.dataValor)+'.';
    $('erro-cdb-vinculo').hidden=true;formCdbVinculo.querySelector('button[type="submit"]').disabled=!opcoes.length;
    previaVinculoCdb();$('cdb-vinculo').showModal();
  }
  formCdbVinculo.elements.origem.addEventListener('change',()=>{formCdbVinculo.elements.confirmarVinculo.checked=false;previaVinculoCdb();});
  formCdbVinculo.addEventListener('submit',async e=>{
    e.preventDefault();const botao=formCdbVinculo.querySelector('button[type="submit"]'),c=formCdbVinculo.elements;
    if(!cdbVinculo||botao.disabled||!c.confirmarVinculo.checked)return;
    const origem=cdbVinculo.opcoes.find(x=>x.id===c.origem.value);if(!origem)return;
    const destino=cdbVinculo.destino;botao.disabled=true;
    try{
      const {id,...novo}=LicinRendaFixa.vincularCdbs(destino,origem);
      const {id:_,...a}=destino,{id:bId,...b}=origem;
      await nuvem.vincularCdb(id,bId,a,b,novo);
      $('cdb-vinculo').close();cdbVinculo=null;$('confirmacao').hidden=false;$('confirmacao').textContent='Aportes vinculados. Saldo consolidado, originais preservados.';
      clearTimeout(tempoMensagem);tempoMensagem=setTimeout(()=>{$('confirmacao').hidden=true;},4500);
      atualizarCotacoes();
    }catch(erro){$('erro-cdb-vinculo').textContent=erro.message;$('erro-cdb-vinculo').hidden=false;}
    finally{botao.disabled=false;}
  });
  $('cdb-vinculo').addEventListener('cancel',e=>{if(formCdbVinculo.querySelector('button[type="submit"]').disabled&&cdbVinculo?.opcoes.length)e.preventDefault();});

  let cdbPeriodo = 'dia';
  function abrirRendimentosCdb(operacao){
    if(!operacao||!nuvem.conectado)return;
    cdbGrafico=operacao;cdbPeriodo='dia';
    $('titulo-cdb-rendimentos').textContent='Rendimentos — '+operacao.emissor;
    mostrarRendimentosCdb();$('cdb-rendimentos').showModal();
  }
  function mostrarEstimativaGraficoCdb(){
    const alvo=$('cdb-grafico-estimativa');
    const operacao=cdbGrafico;
    if(!operacao||!Number.isFinite(operacao.percentualCdi)){
      alvo.textContent='Estimativa CDI indisponível sem um percentual comum conhecido para os lotes.';return;
    }
    if(!taxaCdi){
      alvo.textContent=taxaCdi===false?'Estimativa CDI indisponível: sem taxa publicada.':'Consultando CDI de referência…';
      if(taxaCdi!==false)void carregarTaxaCdi().then(()=>{if(cdbGrafico===operacao&&$('cdb-rendimentos').open)mostrarEstimativaGraficoCdb();});
      return;
    }
    const base={saldoBruto:operacao.valorBruto,percentualCdi:operacao.percentualCdi,...taxaCdi};
    const dia=LicinRendaFixa.estimarCdi({...base,diasUteis:1}),mes=LicinRendaFixa.estimarCdi({...base,diasUteis:21});
    alvo.textContent=dia&&mes?'Estimativa bruta (não confirmada): '+valor(dia.rendimentoEstimado)+' em 1 dia útil; '+valor(mes.rendimentoEstimado)+' em 21 dias úteis, usando CDI de '+dataBR(taxaCdi.dataTaxa)+' e saldo de '+dataBR(operacao.dataValor)+'.':'Estimativa indisponível.';

  }
  function mostrarRendimentosCdb(){
    mostrarEstimativaGraficoCdb();
    const alvo=$('grafico-cdb-rendimentos');
    for(const b of $('cdb-rendimentos').querySelectorAll('[data-cdb-periodo]'))b.setAttribute('aria-pressed',String(b.dataset.cdbPeriodo===cdbPeriodo));
    const h=cdbGrafico?.historicoCdb;
    if(!h||h.saldos.length<2){alvo.textContent='Registre pelo menos dois saldos do mesmo CDB para acompanhar o rendimento confirmado.';return;}
    const movimentos=[...h.lotes.map(l=>({id:l.id,data:l.data,tipo:'aporte',valorBruto:l.principal})),...h.resgates.map(r=>({id:r.id,data:r.data,tipo:'resgate',valorBruto:r.valorBruto}))];
    const serie=LicinRendaFixa.serieRendimentoConfirmado(h.saldos,movimentos,true);
    const itens=cdbPeriodo==='mes'?serie.meses.map(m=>({rotulo:m.mes.split('-').reverse().join('/')+(m.parcial?' · parcial':''),rendimento:m.rendimento})):
      serie.intervalos.map(p=>({rotulo:p.diario?dataBR(p.ate):dataBR(p.de)+' a '+dataBR(p.ate),rendimento:p.rendimento}));
    if(!itens.length){alvo.textContent='Ainda não há cobertura suficiente neste período.';return;}
    const max=Math.max(0.01,...itens.map(x=>Math.abs(x.rendimento)));
    alvo.innerHTML=itens.slice(-31).map(x=>'<div class="cdb-barra-linha"><span>'+escapeHTML(x.rotulo)+'</span><strong class="'+classeSinal(x.rendimento)+'">'+escapeHTML(valor(x.rendimento,moedaSinal))+'</strong><div class="cdb-barra-trilho"><span class="cdb-barra '+(x.rendimento<0?'negativa':'')+'" style="width:'+Math.min(100,Math.abs(x.rendimento)/max*100).toFixed(2)+'%"></span></div></div>').join('');
  }
  for(const botao of $('cdb-rendimentos').querySelectorAll('[data-cdb-periodo]'))botao.addEventListener('click',()=>{cdbPeriodo=botao.dataset.cdbPeriodo;mostrarRendimentosCdb();});

  $('historico').addEventListener('click', abrirEdicao);
  $('renda-fixa').addEventListener('click', abrirEdicao);
  const menuCdb=$('cdb-opcoes');
  menuCdb.addEventListener('click',evento=>{
    const botao=evento.target.closest('[data-acao-cdb]');
    if(!botao)return;
    const original=dados.rendaFixa.find(op=>op.id===menuCdb.dataset.id);
    menuCdb.close();
    if(!original)return;
    const acao=botao.dataset.acaoCdb;
    if(acao==='editar')abrirOperacao({...original});
    else if(acao==='vincular')abrirVinculoCdb(original);
    else if(acao==='grafico')abrirRendimentosCdb(original);
    else if(['aporte','saldo','resgate'].includes(acao))abrirMovimentoCdb(original,acao);
  });
  function abrirEdicao(evento) {
    const opcoes=evento.target.closest('[data-cdb-opcoes]');
    if(opcoes){
      const original=dados.rendaFixa.find(op=>op.id===opcoes.dataset.cdbOpcoes);
      if(original){
        menuCdb.dataset.id=original.id;
        $('cdb-opcoes-detalhe').textContent=original.emissor+' · Saldo bruto '+valor(original.valorBruto);
        menuCdb.showModal();
      }
      return;
    }
    const vinculo=evento.target.closest('[data-cdb-vincular]');
    if(vinculo){abrirVinculoCdb(dados.rendaFixa.find(op=>op.id===vinculo.dataset.cdbVincular));return;}
    const correcao=evento.target.closest('[data-cdb-corrigir]');
    if(correcao){abrirCorrecaoCdb(dados.rendaFixa.find(op=>op.id===correcao.dataset.cdbId),correcao.dataset.cdbCorrigir);return;}
    const grafico = evento.target.closest('[data-cdb-grafico]');
    if(grafico){abrirRendimentosCdb(dados.rendaFixa.find(op=>op.id===grafico.dataset.cdbGrafico));return;}
    const movimento = evento.target.closest('[data-cdb-mov]');
    if (movimento) {const original=dados.rendaFixa.find(op=>op.id===movimento.dataset.cdbId);abrirMovimentoCdb(original,movimento.dataset.cdbMov);return;}
    const botao = evento.target.closest('[data-editar]');
    if (!botao) return;
    const original = dados.acoes.find(op => op.classe === 'acao' && op.id === botao.dataset.editar) ?? dados.rendaFixa.find(op => op.id === botao.dataset.editar);
    if (original) abrirOperacao({ ...original });
  }
  $('operacao').addEventListener('cancel', evento => {
    if (registrar.disabled) evento.preventDefault();
  });

  function criarOperacao(dadosForm) {
    const classe = edicao ? (edicao.classe === 'renda_fixa' ? 'renda_fixa' : edicao.segmento ?? 'acao') : dadosForm.get('classe');
    if (classe === 'renda_fixa') {
      if(!edicao&&dadosForm.get('tipoCdb')==='resgate')throw new Error('Selecione um CDB existente para registrar o resgate.');
      if(edicao?.historicoCdb){
        const {id,finalidade,...original}=edicao;
        const cdb={...original,emissor:String(dadosForm.get('emissor')).trim(),...(dadosForm.get('finalidadeCdb')==='caixa_tatico'?{finalidade:'caixa_tatico'}:{})};
        LicinRendaFixa.calcular(cdb);return cdb;
      }
      const cdb = criarCdb(dadosForm);
      LicinRendaFixa.calcular(cdb);
      return cdb;
    }
    if (classe === 'provento') {
      const pagamento = dadosForm.get('pagamento');
      const dataCom = dadosForm.get('dataCom');
      if (pagamento < dataCom) throw new Error('O pagamento deve ocorrer a partir da data-com.');
      return { classe, ticker: String(dadosForm.get('tickerProvento')).toUpperCase(),
        tipo: dadosForm.get('tipoProvento'), dataCom, pagamento, valorPorAcao: Number(dadosForm.get('valorPorAcao')) };
    }
    if(!Object.hasOwn(LicinCarteira.categorias,classe))throw new Error('Escolha uma categoria de ativo válida.');
    const acao = {
      classe:'acao', ...(classe!=='acao'?{segmento:classe}:{}), ticker: String(dadosForm.get(!edicao&&dadosForm.get('tipo')==='venda'?'tickerVenda':'ticker')??'').toUpperCase(), tipo: dadosForm.get('tipo'), data: dadosForm.get('data'),
      quantidade: Number(dadosForm.get('quantidade')), preco: Number(dadosForm.get('preco')), taxas: edicao?.taxas === null && dadosForm.get('taxas') === '' ? null : Number(dadosForm.get('taxas')),
    };
    const historico = edicao ? dados.acoes.map(op => op.id === edicao.id ? acao : op) : [...dados.acoes, acao];
    calcular(historico, {}, { permitirSemCotacao: true });
    return acao;
  }

  formulario.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (registrar.disabled) return;
    if(!edicao&&campos.classe.value==='renda_fixa'&&campos.tipoCdb.value==='resgate'){
      const original=LicinVendaAtivos.cdbs(dados.rendaFixa).find(op=>op.id===campos.cdbResgate.value);
      if(!original){$('erro-operacao').textContent='Escolha um CDB que ainda tenha saldo.';$('erro-operacao').hidden=false;return;}
      $('operacao').close();abrirMovimentoCdb(original,'resgate');return;
    }
    registrar.disabled = true;
    try {
      const op = criarOperacao(new FormData(formulario));
      if (edicao) {
        const { id, ...esperado } = edicao;
        await nuvem.editar(op, id, esperado);
      } else {
        const conteudo = JSON.stringify(op);
        if (pendente?.conteudo !== conteudo) pendente = { conteudo, id: crypto.randomUUID() };
        await nuvem.inserir(op, pendente.id);
      }
      pendente = undefined;
      irMensal.apontarVenda(op);
      $('operacao').close();
      $('confirmacao').hidden = false;
      $('confirmacao').textContent = edicao ? 'Edição salva no Supabase.' : 'Lançamento salvo no Supabase.';
      edicao = null;
      clearTimeout(tempoMensagem);
      tempoMensagem = setTimeout(() => { $('confirmacao').hidden = true; }, 4500);
      atualizarCotacoes();
      atualizarProventosPublicos();
    } catch (erro) {
      $('erro-operacao').textContent = erro.message;
      $('erro-operacao').hidden = false;
    } finally {
      registrar.disabled = false;
    }
  });

  sincronizarTela();
  atualizarEstadoConexao();
  navegar(false);
  void atualizarConectado();
})();
