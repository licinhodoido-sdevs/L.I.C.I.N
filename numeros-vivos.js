(function(raiz){
  'use strict';
  const digito=/^[0-9]$/;
  const estado=new WeakMap();
  function planejar(de,para){
    const anterior=String(de).match(/\d[\d.,]*/g)??[];
    let n=0;
    const fim=[];
    for(const trecho of String(para).split(/(\d[\d.,]*)/)){
      if(!trecho)continue;
      if(!/^\d/.test(trecho)){fim.push({valor:trecho});continue;}
      const original=anterior[n++]?.replace(/\D/g,'')??'';
      const novos=trecho.replace(/\D/g,'');
      let i=0;
      for(const letra of trecho){
        if(!digito.test(letra)){fim.push({valor:letra});continue;}
        const a=original[original.length-novos.length+i++]??' ';
        fim.push({valor:letra,anterior:a});
      }
    }
    if(anterior.length!==n||!n)return fim;
    const mudou=fim.filter(x=>'anterior' in x&&x.valor!==x.anterior).reverse();
    const duracao=Math.min(700,Math.floor(4200/Math.max(1,mudou.length)));
    mudou.forEach((x,i)=>Object.assign(x,{espera:i*duracao,duracao}));
    return fim;
  }
  function mostrar(el,texto){
    if(!el)return;
    texto=String(texto);
    const antes=estado.get(el);
    if(antes?.texto===texto)return;
    const de=antes?.texto??el.textContent;
    if(antes){
      clearTimeout(antes.timer);
      antes.rolos.forEach(a=>a.cancel());
    }
    const item={texto,rolos:[],timer:null};
    estado.set(el,item);
    const doc=el.ownerDocument;
    if(de===texto&& !antes)return;
    const plano=planejar(de,texto);
    if(!plano.some(p=>p.duracao)||doc.hidden||!el.getClientRects().length||
       raiz.matchMedia?.('(prefers-reduced-motion: reduce)').matches||
       typeof el.animate!=='function'){
      el.textContent=texto;return;
    }
    const novo=doc.createElement('span'); novo.className='nv-acessivel';novo.textContent=texto;
    const visual=doc.createElement('span');visual.className='nv-visual';visual.setAttribute('aria-hidden','true');
    el.replaceChildren(novo,visual);
    let total=0;
    for(const p of plano){
      if(!p.duracao){visual.append(p.valor);continue;}
      const janela=doc.createElement('span');janela.className='nv-janela';
      const faixa=doc.createElement('span');faixa.className='nv-faixa';
      for(const valor of [p.anterior,p.valor]){
        const dig=doc.createElement('span');dig.textContent=valor===' '?'\u00a0':valor;faixa.append(dig);
      }
      janela.append(faixa);visual.append(janela);
      item.rolos.push(faixa.animate([{transform:'translateY(0)'},{transform:'translateY(-50%)'}],
        {duration:p.duracao,delay:p.espera,easing:'cubic-bezier(.45,0,.55,1)',fill:'both'}));
      total=Math.max(total,p.espera+p.duracao);
    }
    item.timer=setTimeout(()=>{
      if(estado.get(el)!==item)return;
      el.textContent=texto;
      item.rolos.forEach(a=>a.cancel());item.rolos=[];
    },total+30);
  }
  const api=Object.freeze({planejar,mostrar});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.LicinNumerosVivos=api;
})(globalThis);
