(function(raiz){
'use strict';
const ativos=['btc','eth'];
const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const quant=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:8});
const fonte='https://api.coinbase.com/v2/prices/';
function simbolo(x){return /^[a-z0-9][a-z0-9.-]{0,14}$/.test(x)&&/[a-z]/.test(x);}
function moedasEmTela(quantidades){
  return [...new Set([...ativos,...Object.keys(quantidades).filter(m=>simbolo(m)&&Number(quantidades[m])>0)])];
}
function cotacoes(lista) {
  if(!Array.isArray(lista))return {};
  return Object.fromEntries(lista.flatMap(item=>{
    if(typeof item?.pair!=='string'||!item.pair.endsWith('-BRL'))return [];
    const moeda=item.pair.slice(0,-4).toLowerCase(),valor=Number(item.last);
    return simbolo(moeda)&&Number.isFinite(valor)&&valor>0?[[moeda,valor]]:[];
  }));
}
function posicoes(quantidades,precos){
  return moedasEmTela(quantidades).map(moeda=>{
    const r=quantidades[moeda], n=r==null||r===''? null:Number(r);
    const quantidade=Number.isFinite(n)&&n>=0?n:null;
    const preco=Object.hasOwn(precos,moeda)?precos[moeda]:null;
    return {moeda,quantidade,preco,valor:quantidade===0?0:quantidade==null||preco==null?null:Math.round(quantidade*preco*100)/100};
  });
}
function validarOperacao(d) {
  const moeda=String(d.moeda??'').trim().toUpperCase(), tipo=d.tipo, data=d.data;
  if(!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(moeda)||!/[A-Z]/.test(moeda)||!['compra','venda'].includes(tipo))throw new Error('Confira o código da moeda e o tipo de operação.');
  if(typeof data!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(Date.parse(data))||new Date(data).toISOString().slice(0,10)!==data||data<'1900-01-01')throw new Error('Informe uma data válida.');
  function decimal(chave,zero=false){
    const v=String(d[chave]??'').trim().replace(',','.');
    if(zero&&v==='')return null;
    if(!/^\d{1,12}(?:\.\d{1,8})?$/.test(v)||(!zero&&Number(v)<=0))throw new Error('Confira a quantidade, o preço, o total e a taxa. Use até oito casas decimais.');
    return v;
  }
  return {moeda,tipo,data,quantidade:decimal('quantidade'),preco:decimal('preco'),total:decimal('total'),taxas:decimal('taxas',true)};
}
const escala=100000000n;
const decimas=v=>{const [a,b='']=String(v).split('.');return BigInt(a)*escala+BigInt(b.padEnd(8,'0'));};
function saldosHistorico(ops){
  const saldos=new Map();
  for(const {moeda,tipo,quantidade} of ops)saldos.set(moeda,(saldos.get(moeda)??0n)+(tipo==='compra'?1n:-1n)*decimas(quantidade));
  return Object.fromEntries([...saldos].map(([m,v])=>{
    const n=v<0n?-v:v;
    return [m,(v<0n?'-':'')+(n/escala)+'.'+String(n%escala).padStart(8,'0')];
  }));
}
// Custo médio da posição aberta: compras aumentam a base; vendas retiram a parte proporcional.
function custoEmCarteira(ops, linhas) {
  if(!Array.isArray(ops)||!Array.isArray(linhas))return null;
  const incertos=new Set(), mapa=new Map();
  const parse=v=>/^[0-9]{1,12}(?:[.][0-9]{1,8})?$/.test(String(v))?decimas(v):null;
  for(const o of [...ops].sort((a,b)=>String(a.data).localeCompare(String(b.data)))) {
    const m=String(o.moeda??'').toLowerCase(), q=parse(o.quantidade);
    if(!simbolo(m))return null;
    const p=mapa.get(m)??{q:0n,c:0n};
    if(q===null||q<=0n){incertos.add(m);continue;}
    if(o.tipo==='compra'){
      const v=parse(o.total), f=o.taxas==null?0n:parse(o.taxas);
      if(v==null||v<=0n||f==null){incertos.add(m);continue;}
      p.q+=q;p.c+=v+f;
    } else if(o.tipo==='venda'&&q<=p.q) {
      const saldo=p.q-q;
      p.c=saldo===0n?0n:(p.c*saldo+p.q/2n)/p.q;
      p.q=saldo;
    } else {incertos.add(m);continue;}
    mapa.set(m,p);
  }
  let custo=0n;
  for(const pos of linhas){
    if(!(pos.quantidade>0))continue;
    const p=mapa.get(pos.moeda);
    if(!p||incertos.has(pos.moeda)||Math.abs(Number(p.q)/1e8-pos.quantidade)>=0.5e-8)return null;
    custo+=p.c;
  }
  return Number((custo+500000n)/1000000n)/100;
}
function resumoTotal({saldoB3,saldoRendaFixa,saldoCripto,custoB3,custoRendaFixa,custoCripto}){
  const somar=itens=>itens.every(x=>Number.isFinite(x)&&x>=0)?Math.round(itens.reduce((a,b)=>a+b,0)*100)/100:null;
  const patrimonio=somar([saldoB3,saldoRendaFixa,saldoCripto]);
  const investido=somar([custoB3,custoRendaFixa,custoCripto]);
  return {patrimonio,investido,emAberto:patrimonio===null||investido===null?null:Math.round((patrimonio-investido)*100)/100};
}
function combinarSaldos(manuais,saldos){
  return Object.fromEntries([
    ...ativos.map(m=>[m,manuais[m]]),
    ...Object.entries(saldos).map(([m,q])=>[m.toLowerCase(),q]).filter(([m,q])=>simbolo(m)&&(ativos.includes(m)||Number(q)>0)),
  ]);
}
function montarHistorico({painel,ler,salvar,aoMudar}){
  const form=painel.querySelector('form'),btn=form.querySelector('button'), tabela=painel.querySelector('tbody');
  const status=painel.querySelector('[data-status]'), resumo=painel.querySelector('[data-resumo]');
  const valor=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:8});
  let sessao=0,ativa=false,ocupado=false,pendente=null,carregado=false;
  let operacoes=[];
  function selecionarVenda(){
    const venda=form.elements.tipo.value==='venda';
    const seletor=form.elements.moedaVenda;
    form.querySelector('[data-moeda-compra]').hidden=venda;form.elements.moeda.disabled=venda;
    form.querySelector('[data-moeda-venda]').hidden=!venda;seletor.disabled=!venda;
    if(!venda)return;
    const anterior=seletor.value;
    const data=form.elements.data.value||new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const opcoes=raiz.LicinVendaAtivos.cripto(carregado?operacoes:null,data);
    seletor.replaceChildren(new Option(opcoes.length?'Selecione uma moeda':'Nenhuma moeda com saldo registrado','',true,true),...opcoes.map(o=>new Option(o.moeda+' · '+quant.format(Number(o.quantidade))+' disponíveis',o.moeda)));
    if(opcoes.some(o=>o.moeda===anterior))seletor.value=anterior;
  }
  form.elements.tipo.addEventListener('change',selecionarVenda);
  form.elements.data.addEventListener('change',selecionarVenda);
  function mostrar(ops){
    operacoes=ops;
    tabela.replaceChildren();
    const saldos=saldosHistorico(ops);
    resumo.textContent=ops.length?ops.length+' operações · '+Object.entries(saldos).sort().map(([m,v])=>m+' '+quant.format(Number(v))).join(' · '):'Nenhuma operação de cripto registrada.';
    for(const o of [...ops].reverse()){
      const t=tabela.insertRow();
      for(const v of [o.data.split('-').reverse().join('/'),o.moeda,o.tipo==='venda'?'Venda':'Compra',quant.format(Number(o.quantidade)),valor.format(Number(o.preco)),valor.format(Number(o.total)),o.taxas==null?'Não informadas':valor.format(Number(o.taxas))])t.insertCell().textContent=v;
    }
    selecionarVenda();
    aoMudar(saldos,carregado?operacoes.slice():null);
  }
  async function atualizar(atual){
    const ops=await ler();
    if(atual!==sessao)return false;
    carregado=true;
    mostrar(ops);
    return true;
  }
  async function conectar(conectada){
    if(ativa===conectada)return;
    ativa=conectada;
    const atual=++sessao; carregado=false;ocupado=false;pendente=null;
    painel.hidden=!ativa;btn.disabled=true;form.reset();mostrar([]);
    if(!ativa){status.textContent='';return;}
    status.textContent='Carregando seu histórico…';
    try{if(await atualizar(atual)){status.textContent='';btn.disabled=false;}}
    catch{if(atual===sessao)status.textContent='Não foi possível carregar o histórico de cripto. Recarregue para tentar de novo.';}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!ativa||ocupado||!carregado)return;
    let d;
    try{const campos=Object.fromEntries(new FormData(form));if(campos.tipo==='venda')campos.moeda=campos.moedaVenda;d=validarOperacao(campos);}
    catch(e){status.textContent=e.message;return;}
    const chave=JSON.stringify(d);if(pendente?.chave!==chave)pendente={chave,id:crypto.randomUUID()};
    ocupado=true;btn.disabled=true;const atual=sessao;
    try{
      await salvar(d,pendente.id);
      if(await atualizar(atual)){pendente=null;form.reset();selecionarVenda();status.textContent='Operação salva.';}
    }catch(e){if(atual===sessao)status.textContent=e.message?.includes('Saldo insuficiente')?'Saldo insuficiente no histórico para essa venda. Confira se as compras anteriores já estão registradas.':'Não foi possível confirmar a gravação. Tente novamente sem mudar os dados para evitar duplicação.';}
    finally{if(atual===sessao){ocupado=false;btn.disabled=false;}}
  });
  return {conectar,operacoes:()=>carregado?operacoes.slice():null};
}
function montar({painel,form,corpo,status,ler,salvar,emBitcoin}){
  let quantidadesLidas=false,conta=false,config={},precos={},precosDia={},sessao=0,consulta=0,quando=0,carregando=false;
  const enviar=form.querySelector('button');
  let saldos={};
  const indica=document.getElementById('origem-saldo-cripto');
  function definirSaldos(novos){
    saldos=novos;
    for(const m of ativos)form.elements[m].readOnly=Object.hasOwn(saldos,m.toUpperCase());
    const calculadas=ativos.filter(m=>form.elements[m].readOnly);
    if(indica)indica.textContent=calculadas.length?'Calculado pelo histórico em Lançamentos: '+calculadas.map(m=>m.toUpperCase()).join(', ')+'.':'Sem histórico, você pode informar o saldo manualmente.';
    tabela();
  }
  function tabela(){
    const efetivos=combinarSaldos(config,saldos);
    for(const m of ativos)if(form.elements[m].readOnly)form.elements[m].value=efetivos[m];
    const linhas=posicoes(efetivos,{...precos,...precosDia});
    const codigos=new Set(linhas.map(p=>p.moeda));
    for(const linha of corpo.querySelectorAll('tr[data-moeda]'))if(!codigos.has(linha.dataset.moeda))linha.remove();
    for(const p of linhas){
      let row=corpo.querySelector('tr[data-moeda="'+p.moeda+'"]');
      if(!row){
        row=corpo.insertRow();row.dataset.moeda=p.moeda;
        const cab=corpo.ownerDocument.createElement('th');cab.scope='row';cab.textContent=p.moeda.toUpperCase();row.append(cab);
        row.insertCell();row.insertCell().className='cotacao-destaque';row.insertCell();
      }
      row.cells[1].textContent=p.quantidade==null?'Não informado':quant.format(p.quantidade);
      const valores=[p.preco==null?'—':brl.format(p.preco),p.valor==null?'—':brl.format(p.valor)];
      for(let n=0;n<valores.length;n++){
        if(raiz.LicinNumerosVivos)raiz.LicinNumerosVivos.mostrar(row.cells[n+2],valores[n]);
        else row.cells[n+2].textContent=valores[n];
      }
    }
    emBitcoin(linhas[0].valor,linhas.some(p=>p.quantidade>0&&p.valor==null)?null:linhas.reduce((t,p)=>t+(p.valor??0),0),linhas,quantidadesLidas);
  }
  async function consultar(){
    if(!conta||!navigator.onLine||document.hidden||carregando||Date.now()-quando<55000)return;
    const atual=sessao, pedido=++consulta;carregando=true;quando=Date.now();
    try{
      const moedas=moedasEmTela(combinarSaldos(config,saldos));
      const leituras=await Promise.all(moedas.map(async moeda=>{
        const base=moeda.toUpperCase(), pair=base+'-BRL';
        try{
          const r=await fetch(fonte+pair+'/spot',{credentials:'omit',signal:AbortSignal.timeout(8000),referrerPolicy:'no-referrer'});
          if(!r.ok)return null;
          const {data}=await r.json();
          return data?.base===base&&data?.currency==='BRL' ? {pair,last:data.amount} : null;
        }catch{return null;}
      }));
      const nova=cotacoes(leituras);
      if(atual!==sessao||pedido!==consulta)return;
      if(!Object.keys(nova).length)throw new Error();
      precos=nova;tabela();
      status.textContent=moedas.every(m=>Object.hasOwn(precos,m)||Object.hasOwn(precosDia,m))?'Cotações em reais.':'Cotação parcial: ativos sem preço ficam em branco.';
    }catch{
      if(atual!==sessao||pedido!==consulta)return;
      precos={};tabela();status.textContent='Não foi possível consultar as cotações.';
    }finally{if(atual===sessao&&pedido===consulta)carregando=false;}
  }
  async function conectar(ativa){
    if(ativa===conta)return;
    quantidadesLidas=false;conta=ativa;painel.hidden=!ativa;enviar.disabled=true;
    const atual=++sessao;
    if(!ativa){config={};precos={};precosDia={};quando=0;carregando=false;tabela();return;}
    status.textContent='Carregando suas quantidades…';
    try{
      const r=await ler();
      if(atual!==sessao)return;
      quantidadesLidas=true;config=r??{};for(const m of ativos)form.elements[m].value=config[m]??'';
      enviar.disabled=false;tabela();
      consultar();
    }catch{if(atual===sessao)status.textContent='Não foi possível carregar suas quantidades.';}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!conta||enviar.disabled)return;
    const atual=sessao;
    const nova=Object.fromEntries(ativos.map(m=>[m,form.elements[m].readOnly?(config[m]??null):(form.elements[m].value||null)]));
    if(ativos.some(m=>nova[m]!=null&&!/^\d{1,9}(?:\.\d{1,8})?$/.test(nova[m]))){status.textContent='Use até oito casas decimais.';return;}
    enviar.disabled=true;
    try{await salvar(nova);if(atual!==sessao)return;config=nova;tabela();status.textContent='Quantidades salvas.';consultar();}
    catch{if(atual===sessao)status.textContent='Não foi possível salvar suas quantidades.';}
    finally{if(atual===sessao)enviar.disabled=false;}
  });
  function saldosManuaisSemHistorico(){
    return ativos.some(m=>!Object.hasOwn(saldos,m.toUpperCase())&&Number(config[m])>0);
  }
  function definirCotacoesDia(novas){
    precosDia=Object.fromEntries(Object.entries(novas).map(([m,q])=>[m.toLowerCase(),q.preco])
      .filter(([m,p])=>simbolo(m)&&Number.isFinite(p)&&p>0));
    tabela();
  }
  return {conectar,consultar,definirSaldos,definirCotacoesDia,saldosManuaisSemHistorico};
}
const api=Object.freeze({cotacoes,posicoes,montar,validarOperacao,saldosHistorico,combinarSaldos,montarHistorico,custoEmCarteira,resumoTotal});
if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinCripto=api;
})(globalThis);
