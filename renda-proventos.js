(function(raiz){
  'use strict';
  const carteira=raiz.LicinCarteira ?? (typeof require==='function'?require('./carteira.js'):null);
  const recebidos=raiz.LicinRecebidos ?? (typeof require==='function'?require('./recebidos.js'):null);
  const dia=86_400_000, ms=data=>Date.parse(data+'T00:00:00Z');
  function anual(operacoes,creditos,ano,hoje) {
    if(!/^\d{4}$/.test(String(ano))||!/^\d{4}-\d{2}-\d{2}$/.test(hoje))throw new Error('Informe o ano e a data de referência.');
    const de=ano+'-01-01',fim=ano+'-12-31';
    const ate=fim<hoje?fim:hoje;
    const inclui=operacoes.filter(op=>op.data<=ate);
    const datas=[...new Set(inclui.filter(op=>op.data>de).map(op=>op.data))].sort();
    const fronteiras=[de,...datas];
    const dias=Math.round((ms(ate)-ms(de))/dia)+1;
    const creditado=recebidos.resumo(creditos.filter(c=>c.data<=ate),ano).totais;
    const valor=(creditado.Dividendo+creditado.JCP+(creditado.Reembolso??0))/100;
    if(dias<=0)return {custoMedio:null,creditado:valor,taxa:null,acumulado:false,ate:null};
    const capitalDias=fronteiras.reduce((total,data,i)=>{
      const custo=carteira.calcular(inclui.filter(op=>op.data<=data),{}, {permitirSemCotacao:true}).custo;
      const proximo=fronteiras[i+1]?ms(fronteiras[i+1]):ms(ate)+dia;
      return total+custo*(proximo-ms(data))/dia;
    },0);
    const custoMedio=capitalDias/dias;
    return {custoMedio,creditado:valor,taxa:custoMedio>0?valor/custoMedio:null,acumulado:ate<fim,ate,
      taxaEstimada:inclui.some(op=>(['compra','venda'].includes(op.tipo)&&op.taxas==null)||(op.tipo==='bonificacao'&&op.custoFiscal==null))};
  }
  const api=Object.freeze({anual});
  if(typeof module==='object'&&module.exports)module.exports=api;else raiz.LicinRendaProventos=api;
})(globalThis);
