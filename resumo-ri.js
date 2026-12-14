(function(raiz){
  'use strict';
  const iso=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s));
  const dt=s=>new Date(s+'T12:00:00Z');
  const dias=(a,b)=>(dt(b)-dt(a))/86400000+1;
  const chave=p=>p.fim+'|'+p.tipo+'|'+p.escopo;
  const diferenca=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?Math.round((a-b)*100)/100:null;
  function rotulo(p) {
    if(!iso(p?.fim)) return p?.tipo??'Período não identificado';
    const ano=p.fim.slice(0,4);
    if(p.tipo==='4T') return '4T/'+ano+' · calculado';
    const mes=Number(p.fim.slice(5,7)), dia=Number(p.fim.slice(8,10));
    const trimestre=mes%3===0&&dia>=28 ? mes/3 : null;
    const duracao=iso(p.inicio)?dias(p.inicio,p.fim):NaN;
    if(p.tipo==='DFP'&&duracao>=345&&duracao<=385)return 'Anual '+ano+' · DFP';
    if(trimestre&&(p.tipo==='ITR'||(duracao>=80&&duracao<=105)))return trimestre+'T/'+ano+' · '+p.tipo;
    return p.tipo+' · '+p.fim.split('-').reverse().join('/');
  }
  function periodos(lista,dados={}) {
    return lista.flatMap(p=>{
      const atual={...p,ri:dados[chave(p)]??null};
      const ano=p.fim?.slice(0,4);
      if(p.tipo!=='DFP'||p.fim!==ano+'-12-31'||atual.ri?.inicio!==ano+'-01-01')return [atual];
      const nove=lista.find(x=>x.tipo==='ITR'&&x.fim===ano+'-09-30'&&x.escopo===p.escopo);
      const ref=nove&&dados[chave(nove)];
      if(ref?.inicio!==atual.ri.inicio||!Number.isFinite(ref.lucro)||!Number.isFinite(atual.ri.lucro))return [atual];
      const saldo=diferenca(atual.ri.proventosPagos,ref.proventosPagos);
      const lucro=diferenca(atual.ri.lucro,ref.lucro);
      const ri={inicio:ano+'-10-01',fim:p.fim,lucro,
        caixaOperacional:diferenca(atual.ri.caixaOperacional,ref.caixaOperacional),
        proventosPagos:saldo>=0?saldo:null};
      return [atual,{tipo:'4T',inicio:ri.inicio,fim:ri.fim,escopo:p.escopo,lucro,ri,
        documento:p.documento,documentoNoveMeses:nove.documento,rotuloLucro:'Lucro líquido calculado'}];
    });
  }
  const api=Object.freeze({rotulo,periodos});
  if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinResumoRi=api;
})(globalThis);
