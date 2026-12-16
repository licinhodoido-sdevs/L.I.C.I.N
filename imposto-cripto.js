(function (raiz) {
  'use strict';
  const centavos = (valor) => {
    const texto = String(valor ?? '').trim().replace(',', '.');
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(texto)) return null;
    const [inteiro, decimal = ''] = texto.split('.');
    return Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
  };
  const mesValido = (mes) => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes ?? '');
  function simular({ periodo, vendas, ganhos, escopo }) {
    if (!mesValido(periodo) || periodo < '2026-01') throw new Error('Informe um mês válido a partir de 2026.');
    if (escopo !== true) throw new Error('Confira se a regra brasileira se aplica e se informou todas as alienações do mês.');
    const bruto = centavos(vendas), lucro = centavos(ganhos);
    if (bruto === null || bruto <= 0 || lucro === null || lucro > bruto) {
      throw new Error('Confira as vendas brutas e a soma dos ganhos positivos em reais.');
    }
    if (bruto <= 3500000) return { estado: 'isento', imposto: 0 };
    if (lucro === 0) return { estado: 'sem-ganho', imposto: 0 };
    if (lucro > 500000000) throw new Error('Esta simulação não cobre faixas superiores de ganho. Use o GCAP.');
    return { estado: 'tributavel', imposto: Math.round(lucro * 15 / 100) };
  }
  function historico(operacoes, periodo) {
    if (!Array.isArray(operacoes) || !mesValido(periodo)) return null;
    let total = 0n, quantidade = 0;
    for (const op of operacoes) {
      if (op?.tipo !== 'venda' || op.data?.slice(0, 7) !== periodo) continue;
      const texto = String(op.total ?? '');
      if (!/^\d{1,12}(?:\.\d{1,8})?$/.test(texto) || Number(texto) <= 0) return null;
      const [a, b = ''] = texto.split('.');
      total += BigInt(a) * 100000000n + BigInt(b.padEnd(8, '0'));
      quantidade++;
    }
    return { quantidade, valor: Number(total) / 100000000 };
  }
  function montar({ painel, atalho, hoje, operacoes }) {
    const form = painel.querySelector('form'), campos = form.elements;
    const resultado = painel.querySelector('[data-cripto-ir-resultado]');
    const referencia = painel.querySelector('[data-cripto-ir-historico]');
    const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    campos.periodo.value = hoje.slice(0, 7);
    atalho.addEventListener('click', () => {
      painel.open = true;
      painel.querySelector('summary').focus();
      painel.scrollIntoView({ block: 'start' });
    });
    form.addEventListener('input', () => { resultado.textContent = ''; });
    campos.periodo.addEventListener('change', () => { referencia.textContent = ''; });
    painel.querySelector('[data-cripto-ir-conferir]').addEventListener('click', () => {
      const r = historico(operacoes(), campos.periodo.value);
      referencia.textContent = r === null ? 'Histórico indisponível. Confira o extrato da corretora.' :
        r.quantidade === 0 ? 'Não há vendas registradas nesse mês. Confira se o extrato está completo.' :
          `Seu histórico tem ${r.quantidade} venda(s), cerca de ${moeda.format(r.valor)}. Confira valores e operações de todas as plataformas antes de preencher.`;
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      try {
        const r = simular({ periodo: campos.periodo.value, vendas: campos.vendas.value,
          ganhos: campos.ganhos.value, escopo: campos.escopo.checked });
        resultado.textContent = r.estado === 'isento' ? 'IR estimado: R$ 0,00. As alienações informadas não passaram de R$ 35 mil no mês.' :
          r.estado === 'sem-ganho' ? 'IR estimado: R$ 0,00. Não houve ganho positivo informado.' :
            `IR estimado: ${moeda.format(r.imposto / 100)}. Foram aplicados 15% sobre todo o ganho informado, não só sobre o que passou do teto de vendas.`;
      } catch (erro) { resultado.textContent = erro.message; }
    });
    return { limpar() { form.reset(); campos.periodo.value = hoje.slice(0, 7); resultado.textContent = ''; referencia.textContent = ''; } };
  }
  const api = { simular, historico, montar };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.LicinImpostoCripto = api;
})(globalThis);
