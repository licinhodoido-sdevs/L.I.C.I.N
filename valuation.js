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

  const api = Object.freeze({ graham, bazin, resultado, pagamentos12m });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.LicinValuation = api;
})();
