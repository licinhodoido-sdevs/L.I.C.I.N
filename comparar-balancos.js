(function(raiz){
  'use strict';
  const metricas=['lucro','caixaOperacional','proventosPagos'];
  const ultimo=['03-31','06-30','09-30','12-31'];
  const primeiro=['01-01','04-01','07-01','10-01'];
  function iso(s) {
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d=new Date(s+'T00:00:00Z');
    return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
  }
  const numero=v=>Number.isFinite(v)?v:null;
  const umAno=(inicio,fim)=>{
    if(!iso(inicio)||!iso(fim)||inicio.slice(8)!=='01')return false;
    const d=new Date(inicio+'T00:00:00Z');
    d.setUTCFullYear(d.getUTCFullYear()+1);
    d.setUTCDate(0);
    return d.toISOString().slice(0,10)===fim;
  };
  function opcoes(periodos=[],historico=[]) {
    const relatorios=new Map(),lista=new Map();
    const id=(fim,tipo,escopo)=>[fim,tipo,escopo].join('|');
    const valido=p=>iso(p?.fim)&&['individual','consolidado'].includes(p.escopo);
    for(const p of periodos) if(valido(p)&&['ITR','DFP'].includes(p.tipo)) relatorios.set(id(p.fim,p.tipo,p.escopo),p);
    function incluir(p,modo,inicio,rotulo,valores,calculados=[],documentos=[p.documento]) {
      if(!metricas.some(k=>valores[k]!=null))return;
      const chave=id(p.fim,modo,p.escopo);
      if(!lista.has(chave)) lista.set(chave,{id:chave,modo,escopo:p.escopo,inicio,fim:p.fim,rotulo,valores,calculados,documentos:[...new Set(documentos.filter(Boolean))]});
    }
    const trecho=(r,inicio,fim)=>r?.inicio===inicio&&r?.fim===fim;
    for(const p of relatorios.values()) {
      const ano=p.fim.slice(0,4),base=ano+'-01-01',q=ultimo.indexOf(p.fim.slice(5)),ri=p.ri;
      if(p.tipo==='DFP') {
        const inicio=umAno(ri?.inicio,p.fim)&&ri.fim===p.fim?ri.inicio:umAno(p.inicio,p.fim)?p.inicio:null;
        if(inicio) {
          const alinhado=trecho(ri,inicio,p.fim);
          incluir(p,'anual',inicio,ano,{
            lucro:numero(alinhado&&Number.isFinite(ri.lucro)?ri.lucro:p.inicio===inicio?p.lucro:null),
            caixaOperacional:numero(alinhado?ri.caixaOperacional:null),
            proventosPagos:numero(alinhado?ri.proventosPagos:null)
          });
        }
      }
      if(q<0 || (q===3 ? p.tipo!=='DFP' : p.tipo!=='ITR'))continue;
      const inicio=ano+'-'+primeiro[q];
      const anterior=q>0?relatorios.get(id(ano+'-'+ultimo[q-1],'ITR',p.escopo)):null;
      const comparavel=!!anterior && trecho(ri,base,p.fim) && trecho(anterior.ri,base,anterior.fim);
      const calculados=[];
      const valores={};
      for(const k of metricas) {
        let valor=null;
        if(k==='lucro' && p.tipo==='ITR' && p.inicio===inicio && Number.isFinite(p.lucro)) valor=p.lucro;
        else if(trecho(ri,inicio,p.fim)&&Number.isFinite(ri[k])) valor=ri[k];
        else if(comparavel&&Number.isFinite(ri[k])&&Number.isFinite(anterior.ri[k])) {
          const diferenca=Math.round((ri[k]-anterior.ri[k])*100)/100;
          if(k!=='proventosPagos'||diferenca>=0) {
            valor=diferenca;
            calculados.push(k);
          }
        }
        valores[k]=valor;
      }
      incluir(p,'trimestre',inicio,(q+1)+'T/'+ano,valores,calculados,[p.documento,calculados.length?anterior?.documento:null]);
    }
    for(const p of historico) if(valido(p)&&umAno(p.inicio,p.fim)){
      incluir(p,'anual',p.inicio,p.fim.slice(0,4),{lucro:numero(p.lucro),caixaOperacional:null,proventosPagos:numero(p.proventosPagos)});
    }
    return [...lista.values()].sort((a,b)=>b.fim.localeCompare(a.fim)||a.escopo.localeCompare(b.escopo));
  }
  function comparar(a,b) {
    if(!a||!b||a.id===b.id||a.modo!==b.modo||a.escopo!==b.escopo) return null;
    return Object.fromEntries(metricas.map(k=>[k,Number.isFinite(a.valores[k])&&Number.isFinite(b.valores[k])
      ? Math.round((b.valores[k]-a.valores[k])*100)/100 : null]));
  }
  const api=Object.freeze({opcoes,comparar});
  if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinCompararBalancos=api;
})(globalThis);
