(() => {
  "use strict";

  // Limites percentuais do rendimento no anexo do Decreto 6.306/2007, dias 1 a 30.
  const limitesIof = [96, 93, 90, 86, 83, 80, 76, 73, 70, 66,
    63, 60, 56, 53, 50, 46, 43, 40, 36, 33, 30, 26, 23, 20,
    16, 13, 10, 6, 3, 0];

  function instante(data, campo) {
    if (typeof data !== "string" || !/^\d{4}-\d\d-\d\d$/.test(data)) {
      throw new Error("Informe a data de " + campo + ".");
    }
    const valor = new Date(data + "T00:00:00Z");
    if (!Number.isFinite(valor.getTime()) || valor.toISOString().slice(0, 10) !== data) {
      throw new Error("Data de " + campo + " inválida.");
    }
    return valor.getTime();
  }

  function centavos(valor, campo) {
    const inteiro = Math.round(valor * 100);
    if (typeof valor !== "number" || !Number.isSafeInteger(inteiro) ||
        inteiro / 100 !== valor || valor < 0) {
      throw new Error(campo + " deve ser um valor em reais com até duas casas decimais.");
    }
    return BigInt(inteiro);
  }

  function aliquotaIrEmMilesimos(dias) {
    if (dias <= 180) return 225n;
    if (dias <= 360) return 200n;
    if (dias <= 720) return 175n;
    return 150n;
  }

  function impostoIof(bruto, ganho, dias) {
    if (ganho === 0n || dias >= 30) return 0n;
    if (dias === 0) throw new Error("A simulação com rendimento começa no primeiro dia após a aplicação.");
    // Ambos os limites estão em centésimos de centavo até o arredondamento final.
    const sobreResgate = bruto * BigInt(dias);
    const sobreGanho = ganho * BigInt(limitesIof[dias - 1]);
    return ((sobreResgate < sobreGanho ? sobreResgate : sobreGanho) + 50n) / 100n;
  }

  function calcular(aplicacao) {
    if (aplicacao?.classe !== "renda_fixa" || aplicacao.produto !== "CDB") {
      throw new Error("A simulação aceita CDB em reais de pessoa física residente no Brasil.");
    }
    if (typeof aplicacao.emissor !== "string" || !aplicacao.emissor.trim()) {
      throw new Error("Informe o emissor do CDB.");
    }
    const inicio = instante(aplicacao.data, "aplicação");
    const referencia = instante(aplicacao.dataValor, "referência");
    const fim = instante(aplicacao.vencimento, "vencimento");
    if (referencia < inicio || referencia > fim || fim <= inicio) {
      throw new Error("A referência deve ficar entre a aplicação e o vencimento.");
    }
    const dias = (referencia - inicio) / 86400000;
    const principal = centavos(aplicacao.principal, "O valor aplicado");
    const bruto = centavos(aplicacao.valorBruto, "O saldo bruto");
    if (principal === 0n) throw new Error("Informe um valor aplicado maior que zero.");
    const rendimento = bruto - principal;
    const ganho = rendimento > 0n ? rendimento : 0n;
    // Guardar o saldo não depende de existir regra fiscal verificada para o caso.
    if(aplicacao.dataValor<'2026-01-01'||(ganho>0n&&dias===0)){
      return {principal:Number(principal)/100,bruto:Number(bruto)/100,rendimento:Number(rendimento)/100,
        iof:null,ir:null,liquido:null,dias};
    }
    const iof = impostoIof(bruto, ganho, dias);
    const ir = ((ganho - iof) * aliquotaIrEmMilesimos(dias) + 500n) / 1000n;
    const reais = centavos => Number(centavos) / 100;
    return { principal: reais(principal), bruto: reais(bruto), liquido: reais(bruto - iof - ir),
      rendimento: reais(rendimento), iof: reais(iof), ir: reais(ir), dias };
  }

  const caixaTatico = aplicacao => aplicacao?.finalidade === 'caixa_tatico';
  const rotulo = aplicacao => caixaTatico(aplicacao) ? 'Caixa tático' : 'CDB';
  function separarSaldos(linhas) {
    let normal=0,tatico=0,temTatico=false;
    for(const {operacao,calculo} of linhas){
      const centavos=Math.round(calculo.bruto*100);
      if(caixaTatico(operacao)){tatico+=centavos;temTatico=true;}
      else normal+=centavos;
    }
    return {total:(normal+tatico)/100,renda_fixa:normal/100,caixa_aplicado:temTatico?tatico/100:null};
  }
  const api = Object.freeze({ calcular, caixaTatico, rotulo, separarSaldos });
  globalThis.LicinRendaFixa = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
