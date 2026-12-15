(function(raiz){
'use strict';
const fiscal=raiz.LicinFiscalAcoes??(typeof require==='function'?require('./fiscal-acoes.js'):null);
const moeda=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const mesBr=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'});
const agenda='https://www.gov.br/receitafederal/pt-br/assuntos/agenda-tributaria';
const vencimentos={
 '2026-01':['2026-02-27','fevereiro'],'2026-02':['2026-03-31','marco'],'2026-03':['2026-04-30','abril'],
 '2026-04':['2026-05-29','maio'],'2026-05':['2026-06-30','junho'],'2026-06':['2026-07-31','julho'],
 '2026-07':['2026-08-31','Agosto'],'2026-08':['2026-09-30','Setembro'],'2026-09':['2026-10-30','Outubro'],
 '2026-10':['2026-11-30','Novembro'],'2026-11':['2026-12-30','Dezembro'],
};
const isoBr=s=>s.split('-').reverse().join('/');
function vencimento(periodo){
  if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(periodo??''))return {data:null,mes:null,fonte:agenda};
  const [ano,mes]=periodo.split('-').map(Number);
  const referencia=mesBr.format(new Date(Date.UTC(ano,mes,1)));
  const item=vencimentos[periodo];
  if(!item)return {data:null,mes:referencia,fonte:agenda};
  const [data,pasta]=item;
  return {data,mes:referencia,fonte:agenda+'/'+data.slice(0,4)+'/'+pasta+'/dia-'+data.split('-').reverse().join('-')};
}
function calcular({periodo,escopo,vendas,custo,taxas,...extras}){
  const bloquear=motivo=>({total:null,motivo});
  if(!/^2026-(?:0[1-9]|1[0-2])$/.test(periodo??''))return bloquear('Simulação disponível apenas para meses de 2026.');
  if(!escopo)return bloquear('Confirme que o cenário é de operações comuns à vista com ações.');
  const ns=[vendas,custo,taxas];
  if(ns.some(n=>!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100))||Math.round(n*100)/100!==n) || vendas<=0)
    return bloquear('Informe as vendas brutas, o custo de aquisição e as taxas de venda. Digite zero só se confirmou que não houve taxa.');
  const resultado=(Math.round(vendas*100)-Math.round(custo*100)-Math.round(taxas*100))/100;
  const r=fiscal.estimar({ano:2026,encerrado:true,resultado,vendasBrutas:vendas},
    {...extras,completa:true,somenteAcoes:true});
  return r.total==null?r:{...r,resultado,vencimento:vencimento(periodo)};
}
function montar(painel,hoje){
  const form=painel.querySelector('[data-ir-simulador]');
  const saida=painel.querySelector('[data-ir-saida]');
  const data=painel.querySelector('[data-ir-vencimento]');
  const selecionar=form.elements.periodo;
  selecionar.value=hoje.startsWith('2026-')?hoje.slice(0,7):'2026-12';
  const exibirPrazo=()=>{
    const v=vencimento(selecionar.value);const fonte=painel.querySelector('[data-ir-fonte-prazo]');
    data.textContent=v.data?'Vencimento regular: '+isoBr(v.data):v.mes?'Prazo regular: último dia útil de '+v.mes+'. Confirme a data na agenda oficial.':'Escolha um mês da venda.';
    fonte.href=v.fonte;
  };
  form.addEventListener('input',()=>{saida.replaceChildren();exibirPrazo();});
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const f=form.elements;
    const resultado=calcular({periodo:f.periodo.value,escopo:f.escopo.checked,
      ...Object.fromEntries(['vendas','custo','taxas','irrf','prejuizo','acumulado'].map(k=>[k,f[k].valueAsNumber]))});
    if(resultado.total==null){saida.textContent=resultado.motivo;return;}
    const lista=document.createElement('dl');
    for(const [titulo,valor] of [['Ganho líquido no mês',resultado.resultado],['Base tributável após compensação',resultado.base],
      ['Imposto calculado antes dos abatimentos',resultado.imposto],['Estimativa a recolher',resultado.recolher]]) {
      const d=document.createElement('dt'),v=document.createElement('dd');d.textContent=titulo;v.textContent=moeda.format(valor);lista.append(d,v);
    }
    const aviso=document.createElement('p');
    aviso.textContent=(resultado.isento?'Ganho isento neste cenário. ':resultado.total>0&&!resultado.recolher?
      'Saldo de '+moeda.format(resultado.total)+' abaixo de R$ 10; confira o acúmulo no ReVar. ':'')+
      (!resultado.recolher?'Sem emissão de DARF por este cenário. ':'')+
      'Simulação com os valores informados. Confira no ReVar; não inclui multa ou juros.';
    saida.replaceChildren(lista,aviso);
  });
  exibirPrazo();
}
const api=Object.freeze({calcular,vencimento,montar});
if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinImpostoVendas=api;
})(globalThis);
