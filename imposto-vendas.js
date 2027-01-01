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
 '2026-12':['2027-01-29','Janeiro'],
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
 if(!Array.isArray(operacoes)||!/^\d{4}-\d{2}$/.test(periodo??'')||!['acoes','fii','geral_tributavel'].includes(grupo))return recusar('Escolha um grupo e entre na carteira para usar o histórico.');
 const cate=op=>op.segmento??'acao', mes=op=>op.data.startsWith(periodo+'-');
 const inclui=op=>grupo==='acoes'?cate(op)==='acao':grupo==='fii'?cate(op)==='fii':['bdr','etf'].includes(cate(op));
 if(grupo==='acoes'&&operacoes.some(op=>mes(op)&&op.tipo==='venda'&&['bdr','etf'].includes(cate(op))))
   return recusar('Há vendas de BDR ou ETF no mesmo mês. Confira a apuração no ReVar sem duplicar abatimentos.');
 if(grupo==='geral_tributavel'&&operacoes.some(op=>mes(op)&&op.tipo==='venda'&&cate(op)==='acao'))
   return recusar('Há vendas de ações no mesmo mês. Confira o grupo geral completo no ReVar, sem repetir abatimentos.');
 const vendidos=new Set(operacoes.filter(op=>mes(op)&&op.tipo==='venda'&&inclui(op)).map(op=>op.ticker));
 if(!vendidos.size)return recusar('Nenhuma venda registrada neste grupo e mês.');
 if(grupo==='acoes'&&[...vendidos].some(t=>!(/^[A-Z]{4}[3-8]$/.test(t))))
   return recusar('Este código de ação ou unit exige conferência no ReVar.');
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
  if(!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(periodo??'')||periodo<'2026-01')return bloquear('Este período não está coberto. Confira a apuração no ReVar.');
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
  const r=fiscal.estimar({ano:Number(periodo.slice(0,4)),encerrado:true,resultado,vendasBrutas:vendas},
    {...extras,completa:true,somenteAcoes:true});
  return r.total==null?r:{...r,resultado,vencimento:vencimento(periodo)};
}
function grupoDaVenda(op){
 if(op?.tipo!=='venda'||op.classe==='evento_acao')return null;
 const classe=op.segmento??'acao';
 return classe==='acao'?'acoes':classe==='fii'?'fii':['bdr','etf'].includes(classe)?'geral_tributavel':null;
}
function progressoVendas(operacoes, periodo, grupo) {
  if (grupo !== 'acoes' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(periodo ?? '') || periodo < '2026-01') return { estado: 'fora' };
  if (!Array.isArray(operacoes)) return { estado: 'sem_conta' };
  const movimento = op => op?.classe !== 'evento_acao' && (op?.segmento ?? 'acao') === 'acao' &&
    typeof op?.data === 'string' && op.data.startsWith(periodo + '-');
  const compras = new Set(operacoes.filter(op => movimento(op) && op.tipo === 'compra').map(op => op.ticker + '|' + op.data));
  let total = 0;
  for (const op of operacoes) {
    if (!movimento(op) || grupoDaVenda(op) !== 'acoes') continue;
    if (compras.has(op.ticker + '|' + op.data) || (op.modalidade != null && op.modalidade !== 'comum'))
      return { estado: 'conferir', motivo: 'Há operações que podem não ser comuns à vista. Confira as notas antes de comparar com o limite.' };
    if (!/^[A-Z]{4}[3-8]$/.test(op.ticker ?? ''))
      return { estado: 'conferir', motivo: 'Há um código não identificado como ação ON ou PN. Confira a classificação na corretora.' };
    try {
      const preco = cent(op.preco);
      if (preco <= 0 || !Number.isSafeInteger(op.quantidade) || op.quantidade <= 0) throw new Error();
      total += preco * op.quantidade;
      if (!Number.isSafeInteger(total)) throw new Error();
    } catch {
      return { estado: 'conferir', motivo: 'Há preço ou quantidade inválida nas vendas registradas. Confira seu histórico.' };
    }
  }
  const limite = fiscal.limiteVendasAcoes, teto = limite * 100;
  return { estado: 'registrado', vendas: total / 100, limite,
    restante: Math.max(0, teto - total) / 100, excedente: Math.max(0, total - teto) / 100 };
}
function acompanhar(operacoes,periodo,grupo,extras={}){
 if(!Array.isArray(operacoes))return {estado:'sem_conta'};
 if(!operacoes.some(op=>op.data.startsWith(periodo+'-')&&grupoDaVenda(op)===grupo))return {estado:'sem_vendas'};
 const valores=sugerir(operacoes,periodo,grupo);
 if(valores.motivo)return {estado:'conferir',motivo:valores.motivo};
 const previa=calcular({periodo,grupo,...valores,escopo:true,irrf:0,prejuizo:0,acumulado:0});
 if(previa.total==null)return {estado:'conferir',motivo:previa.motivo,valores};
 const resultado=calcular({periodo,grupo,...valores,...extras,escopo:extras.escopo===true});
 if(resultado.total==null)return {estado:'conferir',motivo:resultado.motivo,valores,bruto:previa.imposto};
 return {estado:resultado.recolher>0?'estimativa':resultado.total>0?'acumular':'zero',resultado,valores};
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
  const auto=painel.querySelector('[data-ir-auto]');
  const progresso=painel.querySelector('[data-ir-progresso]');
  function atualizarProgresso(ops, mes, grupo) {
    if (!progresso) return;
    const info = progressoVendas(ops, mes, grupo);
    progresso.hidden = info.estado === 'fora';
    if (progresso.hidden) return;
    const barra = progresso.querySelector('progress');
    const valores = progresso.querySelector('[data-ir-progresso-valores]');
    const mensagem = progresso.querySelector('[data-ir-progresso-mensagem]');
    const registrado = info.estado === 'registrado';
    barra.hidden = valores.hidden = !registrado;
    if (!registrado) {
      mensagem.textContent = info.motivo ?? 'Entre na carteira para consultar os valores do histórico.';
      return;
    }
    barra.max = info.limite;
    barra.value = Math.min(info.vendas, info.limite);
    valores.textContent = moeda.format(info.vendas) + ' de ' + moeda.format(info.limite);
    mensagem.textContent = info.excedente > 0 ? moeda.format(info.excedente) + ' acima do limite no histórico.' :
      info.restante === 0 ? 'As vendas registradas atingiram o limite.' :
        'Faltam ' + moeda.format(info.restante) + ' para atingir o limite, considerando só o histórico.';
  }
  const campos=['vendas','custo','taxas'], abatimentos=['irrf','prejuizo','acumulado'];
  const f=form.elements;
  let ultimaBase=null;
  const operacoes=()=>{const ops=obterOperacoes();return Array.isArray(ops)?ops.filter(o=>o.data<=hoje):null;};
  const extras=()=>({escopo:f.escopo.checked,...Object.fromEntries(abatimentos.map(k=>[k,f[k].valueAsNumber]))});
  function atualizarAviso(){
    const mes=f.periodo.value;
    const ops=operacoes(),base=acompanhar(ops,mes,f.grupo.value);
    atualizarProgresso(ops,mes,f.grupo.value);
    const confereHistorico=base.valores&&campos.every(k=>f[k].valueAsNumber===base.valores[k]);
    const m=confereHistorico?acompanhar(ops,mes,f.grupo.value,extras()):base;
    auto.hidden=['sem_conta','sem_vendas','zero'].includes(m.estado);
    if(auto.hidden){auto.textContent='';return;}
    const contexto=mes===hoje.slice(0,7)?' Mês em andamento.':'';
    if(m.estado==='estimativa')auto.textContent='Estimativa a recolher: '+moeda.format(m.resultado.recolher)+'.'+contexto+' Confira no ReVar antes de pagar.';
    else if(m.estado==='acumular')auto.textContent='Estimativa abaixo do mínimo da guia: '+moeda.format(m.resultado.total)+'. Confira o acúmulo no ReVar.';
    else auto.textContent='Falta conferir. '+(m.bruto>0?'Imposto estimado antes de abatimentos: '+moeda.format(m.bruto)+'. ':'')+
      (m.bruto!==undefined?'Confira as notas, o IRRF, o prejuízo anterior e o imposto acumulado.':m.motivo)+contexto;
  }
  function atualizar({forcar=false}={}){
    const ops=operacoes();
    const m=acompanhar(ops,f.periodo.value,f.grupo.value);
    const chave=JSON.stringify([f.periodo.value,f.grupo.value,ops]);
    if(forcar||chave!==ultimaBase){
      ultimaBase=chave;
      f.escopo.checked=false;
      for(const k of campos)f[k].value=m.valores?m.valores[k].toFixed(2):'';
      estado.textContent=m.valores?'Valores preenchidos pelo histórico. Confira com as notas da corretora.':
        m.motivo??(m.estado==='sem_vendas'?'Nenhuma venda registrada neste grupo e mês.':'');
      saida.replaceChildren();
    }
    botao.disabled=!ops;
    exibirPrazo();
    atualizarAviso();
  }
  function trocarFiltro(){
    for(const k of abatimentos)f[k].value='';
    atualizar({forcar:true});
  }
  form.addEventListener('input',e=>{
    saida.replaceChildren();
    if(campos.includes(e.target.name))f.escopo.checked=false;
    if(!['periodo','grupo'].includes(e.target.name))atualizarAviso();
    else atualizarProgresso(operacoes(),f.periodo.value,f.grupo.value);
    exibirPrazo();
  });
  for(const k of ['periodo','grupo'])f[k].addEventListener('change',trocarFiltro);
  botao?.addEventListener('click',()=>atualizar({forcar:true}));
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
  atualizar();
  return {atualizar,apontarVenda(op){
    const grupo=grupoDaVenda(op);
    if(!grupo)return;
    const mes=op.data.slice(0,7);
    if(mes!==f.periodo.value||grupo!==f.grupo.value){
      f.periodo.value=mes;f.grupo.value=grupo;trocarFiltro();
    }else atualizar();
  }};
}
const api=Object.freeze({calcular,vencimento,montar,sugerir,acompanhar,progressoVendas});
if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinImpostoVendas=api;
})(globalThis);
