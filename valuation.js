(() => {
  'use strict';

  const positivo = n => typeof n === 'number' && Number.isFinite(n) && n > 0;

  function graham(lpa, vpa) {
    const valor = positivo(lpa) && positivo(vpa) ? Math.sqrt(22.5 * lpa * vpa) : null;
    return positivo(valor) ? valor : null;
  }

  function bazin(proventos, taxa) {
    const valor = positivo(proventos) && positivo(taxa) ? proventos / (taxa / 100) : null;
    return positivo(valor) ? valor : null;
  }

  function resultado(lucro, anterior) {
    if (!Number.isFinite(lucro) || !Number.isFinite(anterior)) return null;
    const diferenca = lucro - anterior;
    let rotulo = diferenca > 0 ? 'Resultado maior' : diferenca < 0 ? 'Resultado menor' : 'Resultado estável';
    if (lucro > 0 && anterior < 0) rotulo = 'Passou de prejuízo a lucro';
    if (lucro < 0 && anterior > 0) rotulo = 'Passou de lucro a prejuízo';
    if (lucro < 0 && anterior < 0) rotulo = diferenca > 0 ? 'Prejuízo menor' : diferenca < 0 ? 'Prejuízo maior' : 'Prejuízo estável';
    return { rotulo, diferenca, variacao: anterior > 0 ? diferenca / anterior : null };
  }

  function inicio12m(data) {
    const [ano, mes, dia] = data.split('-').map(Number);
    const ultimoDia = new Date(Date.UTC(ano - 1, mes, 0)).getUTCDate();
    return `${ano - 1}-${String(mes).padStart(2, '0')}-${String(Math.min(dia, ultimoDia)).padStart(2, '0')}`;
  }

  function pagamentos12m(serie, hoje) {
    if (!Array.isArray(serie?.cashDividends) || !Array.isArray(serie?.stockDividends)) return null;
    const limite = inicio12m(hoje);
    const emPeriodo = data => typeof data === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(data) &&
      Number.isFinite(Date.parse(data)) && data.slice(0, 10) > limite && data.slice(0, 10) <= hoje;
    // Eventos sobre o número de ações podem tornar os valores por ação antigos incomparáveis.
    if (serie.stockDividends.some(item => emPeriodo(item?.exDate) ||
        (!item?.exDate && emPeriodo(item?.lastDatePrior)))) return null;
    const vistos = new Set();
    let soma = 0;
    for (const item of serie.cashDividends) {
      if (!item || !['DIVIDENDO', 'JCP'].includes(item.label)) continue;
      if (emPeriodo(item.paymentDate) && item.verified === true && item.paymentDateIsDeadline === false && positivo(item.rate)) {
        const chave = JSON.stringify([item.isinCode, item.label, item.paymentDate, item.lastDatePrior, item.approvedOn, item.rate]);
        if (!vistos.has(chave)) {
          vistos.add(chave);
          soma += item.rate;
        }
      } else if (emPeriodo(item.paymentDate) || (!item.paymentDate && emPeriodo(item.lastDatePrior))) {
        // Uma parcela possivelmente recebida, sem confirmação, impede o total automático.
        return null;
      }
    }
    return positivo(soma) ? { soma, pagamentos: vistos.size, limite, fim: hoje } : null;
  }

  function dadosGraham(base,ticker,empresa,complementos) {
    let classe=base?.classes?.[ticker];
    const cnpj=base?.tickers?.[ticker], valoracao=empresa?.valoracao;
    const composicao=base?.composicoes?.[ticker];
    // O RI lista CMIG4 como a ação preferencial da Cemig. A exceção não se estende a PNA/PNB de outros emissores.
    const cemigPN=ticker==='CMIG4'&&cnpj==='17155730000164'&&classe==='PNA';
    const isaPN=ticker==='ISAE4'&&cnpj==='02998611000104'&&classe==='PNA';
    if(cemigPN||isaPN)classe='PN';
    const extra=complementos?.[ticker];
    if(extra?.cnpj===cnpj&&typeof cnpj==='string'&&extra.fim===valoracao?.fim&&positivo(extra.lpa)&&extra.fonte&&
       !Number.isFinite(valoracao?.lpa12m?.[classe])&&extra.classe===classe){
      return {lpa:extra.lpa,vpa:valoracao?.vpa,fim:extra.fim,fonte:extra.fonte,fonteAnterior:extra.fonteAnterior,criterio:extra.criterio};
    }
    if (classe==='ON'||classe==='PN')return {lpa:valoracao?.lpa12m?.[classe],vpa:valoracao?.vpa,fim:valoracao?.fim,
      ...(cemigPN?{fonte:'https://ri.cemig.com.br/governanca-corporativa/descricao-das-acoes-e-adrs',criterio:'CMIG4: lucro por ação preferencial reportado pela Cemig.'}:{})};
    if(classe!=='UNIT'||!composicao)return {};
    const partes=Object.entries(composicao).filter(([tipo,qtd])=>['ON','PN'].includes(tipo)&&Number.isInteger(qtd)&&qtd>0);
    if(!partes.length||partes.length!==Object.keys(composicao).length||
        !partes.every(([tipo])=>Number.isFinite(valoracao?.lpa12m?.[tipo])))return {};
    const acoes=partes.reduce((soma,[,qtd])=>soma+qtd,0);
    return {fim:valoracao?.fim,vpa:Number.isFinite(valoracao?.vpa)?valoracao.vpa*acoes:null,
      lpa:partes.reduce((soma,[tipo,qtd])=>soma+qtd*valoracao.lpa12m[tipo],0)};
  }

  function pagamentosOficiais12m(catalogo,ticker,hoje){
    if(typeof ticker!=='string'||!/^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/.test(ticker))return null;
    const base=catalogo?.[ticker],fim=base?.verificadoAte;
    if(typeof fim!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(fim)||fim>hoje||!Array.isArray(base.itens)||typeof base.fonte!=='string')return null;
    const limite=inicio12m(fim),unicos=new Map();
    for(const e of base.itens){
      if(typeof e?.data!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.data)||e.data<=limite||e.data>fim||!positivo(e.valorPorAcao))continue;
      unicos.set(JSON.stringify([e.data,e.valorPorAcao,e.url??null,e.id??null]),e);
    }
    const itens=[...unicos.values()];
    const soma=itens.reduce((s,e)=>s+e.valorPorAcao,0);
    return positivo(soma)?{soma,pagamentos:itens.length,limite,fim,fonte:base.fonte,
      grupos:base.grupos??false,tipoTotal:base.tipoTotal??null,links:[...new Set(itens.map(e=>e.url).filter(Boolean))]}:null;
  }

  function pagamentosCemig12m(base,ticker,hoje){
    return ['CMIG3','CMIG4'].includes(ticker)?pagamentosOficiais12m({[ticker]:base},ticker,hoje):null;
  }

  const api = Object.freeze({ graham, bazin, resultado, pagamentos12m,dadosGraham,pagamentosOficiais12m,pagamentosCemig12m });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.LicinValuation = api;
})();
