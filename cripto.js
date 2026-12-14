(function(raiz){
'use strict';
const ativos=['btc','eth'];
const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const quant=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:8});
const fonte='https://api.coinbase.com/v2/prices/';
function cotacoes(lista) {
  const r={};
  if(!Array.isArray(lista))return r;
  for(const moeda of ativos){
    const item=lista.find(l=>l?.pair===moeda.toUpperCase()+'-BRL');
    const valor=Number(item?.last);
    if(Number.isFinite(valor)&&valor>0)r[moeda]=valor;
  }
  return r;
}
function posicoes(quantidades,precos){
  return ativos.map(moeda=>{
    const r=quantidades[moeda], n=r==null||r===''? null:Number(r);
    const quantidade=Number.isFinite(n)&&n>=0?n:null;
    const preco=precos[moeda]??null;
    return {moeda,quantidade,preco,valor:quantidade===0?0:quantidade==null||preco==null?null:Math.round(quantidade*preco*100)/100};
  });
}
function montar({painel,form,corpo,status,ler,salvar,emBitcoin}){
  let conta=false,config={},precos={},sessao=0,consulta=0,quando=0,carregando=false;
  const enviar=form.querySelector('button');
  function tabela(){
    const linhas=posicoes(config,precos);
    corpo.innerHTML=linhas.map(p=>`<tr><th scope="row">${p.moeda.toUpperCase()}</th><td>${p.quantidade==null?'Não informado':quant.format(p.quantidade)}</td><td class="cotacao-destaque">${p.preco==null?'—':brl.format(p.preco)}</td><td>${p.valor==null?'—':brl.format(p.valor)}</td></tr>`).join('');
    emBitcoin(linhas[0].valor);
  }
  async function consultar(){
    if(!conta||!navigator.onLine||document.hidden||carregando||Date.now()-quando<55000)return;
    const atual=sessao, pedido=++consulta;carregando=true;quando=Date.now();
    try{
      const leituras=await Promise.all(ativos.map(async moeda=>{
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
      status.textContent=Object.keys(precos).length===2?'Cotação em reais via Coinbase.':'Cotação parcial: ativos sem preço ficam em branco.';
    }catch{
      if(atual!==sessao||pedido!==consulta)return;
      precos={};tabela();status.textContent='Não foi possível consultar as cotações.';
    }finally{if(atual===sessao&&pedido===consulta)carregando=false;}
  }
  async function conectar(ativa){
    if(ativa===conta)return;
    conta=ativa;painel.hidden=!ativa;enviar.disabled=true;
    const atual=++sessao;
    if(!ativa){config={};precos={};quando=0;carregando=false;tabela();return;}
    status.textContent='Carregando suas quantidades…';
    try{
      const r=await ler();
      if(atual!==sessao)return;
      config=r??{};for(const m of ativos)form.elements[m].value=config[m]??'';
      enviar.disabled=false;tabela();
      consultar();
    }catch{if(atual===sessao)status.textContent='Não foi possível carregar suas quantidades.';}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!conta||enviar.disabled)return;
    const atual=sessao;
    const nova=Object.fromEntries(ativos.map(m=>[m,form.elements[m].value||null]));
    if(ativos.some(m=>nova[m]!=null&&!/^\d{1,9}(?:\.\d{1,8})?$/.test(nova[m]))){status.textContent='Use até oito casas decimais.';return;}
    enviar.disabled=true;
    try{await salvar(nova);if(atual!==sessao)return;config=nova;tabela();status.textContent='Quantidades salvas.';consultar();}
    catch{if(atual===sessao)status.textContent='Não foi possível salvar suas quantidades.';}
    finally{if(atual===sessao)enviar.disabled=false;}
  });
  return {conectar,consultar};
}
const api=Object.freeze({cotacoes,posicoes,montar});
if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinCripto=api;
})(globalThis);
