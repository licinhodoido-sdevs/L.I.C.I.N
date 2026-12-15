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
function cent(n){
 const v=Math.round(n*100);
 if(!Number.isSafeInteger(v)||v/100!==n||n<0)throw new Error('Use valores em reais com até duas casas decimais.');
 return v;
}
function sugerir(operacoes,periodo,grupo){
 const recusar=motivo=>({motivo});
 if(!Array.isArray(operacoes)||!/^\d{4}-\d{2}$/.test(periodo??'')||!['fii','geral_tributavel'].includes(grupo))return recusar('Escolha FIIs ou BDRs/ETFs e entre na carteira para usar o histórico.');
 const cate=op=>op.segmento??'acao', mes=op=>op.data.startsWith(periodo+'-');
 const inclui=op=>grupo==='fii'?cate(op)==='fii':['bdr','etf'].includes(cate(op));
 if(grupo==='geral_tributavel'&&operacoes.some(op=>mes(op)&&op.tipo==='venda'&&cate(op)==='acao'))
   return recusar('Há vendas de ações no mesmo mês. Confira o grupo geral completo no ReVar, sem repetir abatimentos.');
 const vendidos=new Set(operacoes.filter(op=>mes(op)&&op.tipo==='venda'&&inclui(op)).map(op=>op.ticker));
 if(!vendidos.size)return recusar('Nenhuma venda registrada neste grupo e mês.');
 if(operacoes.some(op=>op.classe==='evento_acao'&&op.data<periodo+'-32'&&(vendidos.has(op.ticker)||vendidos.has(op.destino))))
   return recusar('Há evento no histórico de um ativo vendido. Confira o custo na corretora.');
 const saldos=new Map(), dias=new Map();
 let vendas=0,custo=0,taxas=0;
 try{
  for(const o of operacoes.filter(op=>vendidos.has(op.ticker)&&inclui(op)&&op.data<periodo+'-32').slice().sort((a,b)=>a.data.localeCompare(b.data))){
    if(o.taxas==null||!Number.isSafeInteger(o.quantidade)||o.quantidade<=0)return recusar('Há taxa ou quantidade sem conferência no histórico deste grupo.');
    const bruto=cent(o.preco)*o.quantidade,tarifa=cent(o.taxas);
    const d=o.ticker+'|'+o.data,t=o.tipo==='compra'?1:o.tipo==='venda'?2:0;
    const dia=(dias.get(d)??0)|t;
    if(!t||dia===3)return recusar('Há compra e venda no mesmo dia ou outra operação não coberta. Confira as notas.');
    dias.set(d,dia);
    const saldo=saldos.get(o.ticker)??{q:0,c:0};
    if(t===1){saldo.q+=o.quantidade;saldo.c+=bruto+tarifa;}
    else{
      if(saldo.q<o.quantidade)return recusar('Faltam compras anteriores para calcular o custo.');
      const baixa=saldo.c*o.quantidade/saldo.q;
      saldo.q-=o.quantidade;saldo.c=saldo.q?saldo.c-baixa:0;
      if(mes(o)){vendas+=bruto;taxas+=tarifa;custo+=baixa;}
    }
    if(![bruto,saldo.q,saldo.c,vendas,custo,taxas].every(v=>Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER))return recusar('Valor acima da precisão suportada.');
    saldos.set(o.ticker,saldo);
  }
 }catch{return recusar('Confira os preços e as taxas no histórico.');}
 return {vendas:vendas/100,custo:Math.round(custo)/100,taxas:taxas/100};
}
function calcular({periodo,escopo,vendas,custo,taxas,grupo='acoes',...extras}){
  const bloquear=motivo=>({total:null,motivo});
  if(!['acoes','fii','geral_tributavel'].includes(grupo))return bloquear('Grupo não coberto pela simulação.');
  if(!/^2026-(?:0[1-9]|1[0-2])$/.test(periodo??''))return bloquear('Regras verificadas para 2026. Para outro ano, confira a apuração no ReVar até a revisão das regras.');
  if(!escopo)return bloquear(grupo==='acoes'?'Confirme que o cenário é de operações comuns à vista com ações.':'Confirme os valores e o grupo tributário antes de simular.');
  const ns=[vendas,custo,taxas];
  if(ns.some(n=>!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100))||Math.round(n*100)/100!==n) || vendas<=0)
    return bloquear('Informe as vendas brutas, o custo de aquisição e as taxas de venda. Digite zero só se confirmou que não houve taxa.');
  const resultado=(Math.round(vendas*100)-Math.round(custo*100)-Math.round(taxas*100))/100;
  if(grupo!=='acoes'){
    try{
      const retido=cent(extras.irrf), perda=cent(extras.prejuizo), acumulado=cent(extras.acumulado);
      if(acumulado>=1000)return bloquear('Informe apenas o saldo inferior a R$ 10 de meses anteriores.');
      const base=Math.max(0,Math.round(resultado*100)-perda);
      const aliquota=grupo==='fii'?0.20:0.15;
      const imposto=Math.round(base*aliquota);
      const total=Math.max(0,imposto-retido)+acumulado;
      if(!Number.isSafeInteger(total))return bloquear('O valor excede a precisão suportada.');
      return {isento:false,base:base/100,imposto:imposto/100,total:total/100,recolher:total>=1000?total/100:0,resultado,vencimento:vencimento(periodo),aliquota};
    }catch(e){return bloquear(e.message);}
  }
  const r=fiscal.estimar({ano:2026,encerrado:true,resultado,vendasBrutas:vendas},
    {...extras,completa:true,somenteAcoes:true});
  return r.total==null?r:{...r,resultado,vencimento:vencimento(periodo)};
}
function montar(painel,hoje,obterOperacoes=()=>null){
  const form=painel.querySelector('[data-ir-simulador]');
  const saida=painel.querySelector('[data-ir-saida]');
  const data=painel.querySelector('[data-ir-vencimento]');
  const selecionar=form.elements.periodo;
  selecionar.value=hoje.slice(0,7);
  selecionar.max=hoje.slice(0,7);
  const exibirPrazo=()=>{
    const v=vencimento(selecionar.value);const fonte=painel.querySelector('[data-ir-fonte-prazo]');
    data.textContent=v.data?'Vencimento regular: '+isoBr(v.data):v.mes?'Prazo regular: último dia útil de '+v.mes+'. Confirme a data na agenda oficial.':'Escolha um mês da venda.';
    fonte.href=v.fonte;
  };
  const botao=painel.querySelector('[data-usar-historico]'), estado=painel.querySelector('[data-ir-historico]');
  const ajustar=()=>{if(botao)botao.disabled=!form.elements.grupo?.value||form.elements.grupo.value==='acoes';};
  form.addEventListener('input',()=>{saida.replaceChildren();exibirPrazo();ajustar();});
  for(const k of ['periodo','grupo'])form.elements[k]?.addEventListener('change',()=>{
    if(!estado)return;
    estado.textContent='';
    for(const campo of ['vendas','custo','taxas','irrf','prejuizo','acumulado'])form.elements[campo].value='';
    form.elements.escopo.checked=false;
  });
  botao?.addEventListener('click',()=>{
    const f=form.elements, p=sugerir(obterOperacoes(),f.periodo.value,f.grupo.value);
    saida.replaceChildren();f.escopo.checked=false;
    if(p.motivo){estado.textContent=p.motivo;return;}
    for(const k of ['vendas','custo','taxas'])f[k].value=p[k].toFixed(2);
    estado.textContent='Preenchi a partir do seu histórico. Confira com as notas e informe IRRF, prejuízos e imposto anterior separadamente.';
  });
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const f=form.elements;
    const resultado=calcular({periodo:f.periodo.value,escopo:f.escopo.checked,grupo:f.grupo?.value,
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
  exibirPrazo();ajustar();
}
const api=Object.freeze({calcular,vencimento,montar,sugerir});
if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinImpostoVendas=api;
})(globalThis);
