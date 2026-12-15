(function(raiz){
  'use strict';
  const nomes={ '07859971000130':'Taesa', '02998611000104':'ISA Energia', '17155730000164':'Cemig',
    '00000000000191':'Banco do Brasil', '60872504000123':'Itaú Unibanco',
    '22543331000100':'Caixa Seguridade', '17344597000194':'BB Seguridade' };
  const classes={fii:'FIIs',bdr:'BDRs',etf:'ETF de renda variável',etf_rf:'ETF de renda fixa'};
  function setorLegivel(valor){
    const limpo=typeof valor==='string'?valor.trim().replace(/^Emp\. Adm\. Part\.\s*-\s*/i,''):'';
    if (!limpo||limpo==='-') return 'Sem setor cadastrado';
    if (/^energia elétrica$/i.test(limpo)) return 'Energia elétrica';
    if (/^seguradoras e corretoras$/i.test(limpo)) return 'Seguradoras e corretoras';
    return limpo;
  }
  function agrupar(posicoes,base,modo){
    const abertas=posicoes.filter(p=>p.quantidade>0);
    if(abertas.some(p=>!Number.isFinite(p.valor)||p.valor<=0))return {total:null,grupos:[],incompleto:true};
    const mapa=new Map();
    let total=0;
    for(const p of abertas){
      const centro=Math.round(p.valor*100);
      const classe=p.segmento??'acao';
      const cnpj=classe==='acao'&&Object.hasOwn(base?.tickers??{},p.ticker)?base.tickers[p.ticker]:null;
      const empresa=cnpj&&Object.hasOwn(base?.empresas??{},cnpj)?base.empresas[cnpj]:null;
      const porSetor=modo==='setor';
      const nome=porSetor?(classes[classe]??setorLegivel(empresa?.setor)):(nomes[cnpj]??empresa?.nome??p.ticker);
      const chave=porSetor?nome.toLocaleLowerCase('pt-BR'):(cnpj?'cnpj:'+cnpj:'ticker:'+p.ticker);
      if(!mapa.has(chave))mapa.set(chave,{nome,centavos:0,tickers:new Set()});
      const g=mapa.get(chave);
      g.centavos+=centro;g.tickers.add(p.ticker);total+=centro;
    }
    const grupos=[...mapa.values()].map(g=>({nome:g.nome,valor:g.centavos/100,tickers:[...g.tickers].sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true}))}))
      .sort((a,b)=>b.valor-a.valor||a.nome.localeCompare(b.nome,'pt-BR'));
    return {total:total/100,grupos,incompleto:false};
  }
  const api=Object.freeze({agrupar});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else raiz.LicinConcentracao=api;
})(globalThis);
