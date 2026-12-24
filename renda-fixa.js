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
    if (aplicacao.percentualCdi != null && (!Number.isFinite(aplicacao.percentualCdi) || aplicacao.percentualCdi <= 0 || aplicacao.percentualCdi > 1000 || Math.round(aplicacao.percentualCdi*100)/100 !== aplicacao.percentualCdi)) {
      throw new Error("Informe um percentual CDI válido, com até duas casas decimais.");
    }
    if (aplicacao.historicoCdb) {
      const r=consolidarHistoricoCdb(aplicacao.historicoCdb,aplicacao.dataValor);
      const maisRecente=aplicacao.historicoCdb.saldos.map(s=>s.data).sort().at(-1);
      if(r.principal!==aplicacao.principal||r.bruto!==aplicacao.valorBruto||r.dataValor!==aplicacao.dataValor||maisRecente!==aplicacao.dataValor) {
        throw new Error("Totais do CDB inconsistentes com o histórico.");
      }
      return {...r,dias:null};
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
  // Resumo de lotes explicitamente vinculados ao mesmo Porquinho.
  // Uma observação consolidada nunca deve virar o saldo de cada lote.
  function resumirPorquinho(lotes, saldo) {
    if (!Array.isArray(lotes) || !lotes.length) throw new Error("Informe os lotes do Porquinho.");
    const referencia = instante(saldo?.dataValor, "referência do saldo");
    const bruto = centavos(saldo?.valorBruto, "O saldo bruto");
    let principal = 0n, brutoLotes = 0n, iof = 0n, ir = 0n;
    let tributacaoCompleta = true;
    const ids = new Set();
    for (const lote of lotes) {
      if (typeof lote?.id !== "string" || !lote.id.trim()) throw new Error("Informe o identificador do lote.");
      if (ids.has(lote.id)) throw new Error("Lote duplicado no Porquinho.");
      ids.add(lote.id);
      const inicio = instante(lote.data, "aplicação do lote");
      const vencimento = instante(lote.vencimento, "vencimento do lote");
      if (inicio > referencia || vencimento <= inicio || referencia > vencimento) {
        throw new Error("Data de referência incompatível com a aplicação do lote.");
      }
      const aplicado = centavos(lote.principal, "O principal do lote");
      if (aplicado === 0n) throw new Error("O principal do lote deve ser maior que zero.");
      principal += aplicado;
      if (lote.dataValor !== saldo.dataValor || lote.valorBruto == null) {
        tributacaoCompleta = false;
        continue;
      }
      const calculo = calcular(lote);
      brutoLotes += centavos(calculo.bruto, "O saldo do lote");
      if (calculo.iof == null || calculo.ir == null) {
        tributacaoCompleta = false;
        continue;
      }
      iof += centavos(calculo.iof, "O IOF do lote");
      ir += centavos(calculo.ir, "O IR do lote");
    }
    tributacaoCompleta = tributacaoCompleta && brutoLotes === bruto;
    const reais = c => Number(c) / 100;
    return {
      principal: reais(principal), bruto: reais(bruto), rendimento: reais(bruto - principal),
      iof: tributacaoCompleta ? reais(iof) : null, ir: tributacaoCompleta ? reais(ir) : null,
      liquido: tributacaoCompleta ? reais(bruto - iof - ir) : null
    };
  }

  // Cenário futuro com a taxa diária de referência mantida constante.
  // Nunca usar esta estimativa para substituir um saldo confirmado do extrato.
  function estimarCdi({saldoBruto, percentualCdi, taxaCdiDiaria, diasUteis, dataTaxa} = {}) {
    if (![saldoBruto, percentualCdi, taxaCdiDiaria].every(Number.isFinite) ||
        saldoBruto < 0 || percentualCdi <= 0 || percentualCdi > 1000 ||
        taxaCdiDiaria < 0 || taxaCdiDiaria > 10 ||
        !Number.isInteger(diasUteis) || diasUteis < 0 || diasUteis > 25200) return null;
    try { instante(dataTaxa, "taxa de referência"); centavos(saldoBruto, "O saldo confirmado"); }
    catch { return null; }
    const fator = Math.pow(1 + taxaCdiDiaria * percentualCdi / 10000, diasUteis);
    const cents = Math.round(saldoBruto * fator * 100);
    if (!Number.isSafeInteger(cents)) return null;
    const saldoEstimado = cents / 100;
    return {saldoConfirmado: saldoBruto, saldoEstimado,
      rendimentoEstimado: (cents - Math.round(saldoBruto * 100)) / 100, dataTaxa, diasUteis};
  }

  function taxaCdiRecente(taxas, limite) {
    try { instante(limite, "data limite"); } catch { return null; }
    if (!Array.isArray(taxas)) return null;
    let ultima = null;
    for (const linha of taxas) {
      if (!Array.isArray(linha) || linha.length < 2) continue;
      const [dataTaxa, taxaCdiDiaria] = linha;
      if (!Number.isFinite(taxaCdiDiaria) || taxaCdiDiaria < 0 || taxaCdiDiaria > 10) continue;
      try { instante(dataTaxa, "data da taxa"); } catch { continue; }
      if(dataTaxa <= limite && (!ultima || dataTaxa > ultima.dataTaxa)) ultima={dataTaxa,taxaCdiDiaria};
    }
    return ultima;
  }

  // Saldos de fechamento confirmados e movimentos brutos completos no mesmo investimento.
  // Um intervalo com mais de um dia nunca é distribuído entre os dias sem confirmação.
  function serieRendimentoConfirmado(saldos, movimentos, movimentosCompletos) {
    if (movimentosCompletos !== true) return {intervalos:[],meses:[]};
    if (!Array.isArray(saldos) || !Array.isArray(movimentos)) throw new Error("Informe os saldos e movimentos.");
    const datas = new Set(), ids = new Set();
    const observacoes = saldos.map(s => {
      instante(s.data, "saldo");
      if (datas.has(s.data)) throw new Error("Data de saldo duplicada.");
      datas.add(s.data);
      return {data:s.data, bruto:centavos(s.valorBruto, "O saldo bruto")};
    }).sort((a,b)=>a.data.localeCompare(b.data));
    const fluxos = movimentos.map(m => {
      instante(m.data, "movimento");
      if (typeof m.id !== "string" || !m.id.trim() || ids.has(m.id)) throw new Error("Movimento sem identificador único.");
      ids.add(m.id);
      if (!["aporte","resgate"].includes(m.tipo)) throw new Error("Tipo de movimento inválido.");
      const valor = centavos(m.valorBruto, "O movimento bruto");
      if (valor === 0n) throw new Error("Movimento deve ser maior que zero.");
      return {data:m.data, valor:m.tipo==="aporte"?valor:-valor};
    });
    const intervalos=[], meses=new Map();
    for(let i=1;i<observacoes.length;i++) {
      const a=observacoes[i-1], b=observacoes[i];
      const fluxo=fluxos.filter(m=>m.data>a.data&&m.data<=b.data).reduce((s,m)=>s+m.valor,0n);
      const ganho=b.bruto-a.bruto-fluxo;
      intervalos.push({de:a.data,ate:b.data,rendimento:Number(ganho)/100,
        diario:instante(b.data,"fim")-instante(a.data,"início")===86400000});
      const mes=b.data.slice(0,7);
      const [ano,num]=mes.split("-").map(Number);
      const anterior=new Date(Date.UTC(ano,num-1,0)).toISOString().slice(0,10);
      const fim=new Date(Date.UTC(ano,num,0)).toISOString().slice(0,10);
      // Um intervalo que atravessa meses sem saldo de fechamento não é imputado ao mês final.
      if(a.data<anterior) continue;
      const item=meses.get(mes)??{ganho:0n,de:a.data,ate:b.data,anterior,fim};
      item.ganho+=ganho;item.ate=b.data;meses.set(mes,item);
    }
    return {intervalos,meses:[...meses].map(([mes,m])=>({mes,rendimento:Number(m.ganho)/100,parcial:m.de!==m.anterior||m.ate!==m.fim}))};
  }

  // Histórico de um CDB: lotes, observações de saldo e resgates com principal efetivamente retirado.
  function consolidarHistoricoCdb(historico, data) {
    instante(data,"referência");
    if (!historico || ![historico.lotes,historico.saldos,historico.resgates].every(Array.isArray)) {
      throw new Error("Histórico de CDB inválido.");
    }
    const ids=new Set(), lotes=new Map(), datas=new Set();
    const idValido=id=>{if(typeof id!=="string"||!id.trim()||ids.has(id))throw new Error("Identificador de movimento duplicado ou inválido.");ids.add(id);};
    const reais=c=>Number(c)/100;
    let principal=0n, realizado=0n, ultimoMovimento="";
    for(const l of historico.lotes) {
      idValido(l.id);
      const ini=instante(l.data,"aplicação"), fim=instante(l.vencimento,"vencimento");
      if(fim<=ini) throw new Error("Vencimento inválido.");
      const aplicado=centavos(l.principal,"O principal do lote");
      if(aplicado===0n)throw new Error("O principal do lote deve ser positivo.");
      if(l.percentualCdi!=null&&(!Number.isFinite(l.percentualCdi)||l.percentualCdi<=0||l.percentualCdi>1000||Math.round(l.percentualCdi*100)/100!==l.percentualCdi))throw new Error("Percentual CDI inválido.");
      lotes.set(l.id,{data:l.data,restante:aplicado});
      if(l.data<=data){principal+=aplicado;ultimoMovimento=l.data>ultimoMovimento?l.data:ultimoMovimento;}
    }
    for(const r of [...historico.resgates].sort((a,b)=>a.data.localeCompare(b.data))) {
      idValido(r.id); instante(r.data,"resgate");
      const bruto=centavos(r.valorBruto,"O resgate bruto"), liquido=centavos(r.valorLiquido,"O resgate líquido");
      if(bruto===0n||liquido>bruto||!Array.isArray(r.alocacoes)||!r.alocacoes.length)throw new Error("Resgate inválido.");
      let retirado=0n; const alocados=new Set();
      for(const a of r.alocacoes) {
        const l=lotes.get(a.loteId), p=centavos(a.principal,"O principal retirado");
        if(!l||alocados.has(a.loteId)||p===0n||p>l.restante||r.data<l.data)throw new Error("Principal retirado inválido ou superior ao saldo do lote.");
        alocados.add(a.loteId);l.restante-=p;retirado+=p;
      }
      if(r.data<=data){principal-=retirado;realizado+=liquido-retirado;ultimoMovimento=r.data>ultimoMovimento?r.data:ultimoMovimento;}
    }
    let saldo=null;
    for(const s of historico.saldos) {
      instante(s.data,"saldo"); const bruto=centavos(s.valorBruto,"O saldo bruto");
      if(datas.has(s.data))throw new Error("Saldo duplicado na data.");
      datas.add(s.data);
      if(s.data<=data&&(!saldo||s.data>saldo.data))saldo={data:s.data,bruto};
    }
    const bruto=saldo&&saldo.data>=ultimoMovimento?saldo.bruto:null;
    return {principal:reais(principal),bruto:bruto===null?null:reais(bruto),
      rendimento:bruto===null?null:reais(bruto-principal),realizadoLiquido:reais(realizado),
      dataValor:bruto===null?null:saldo.data,iof:null,ir:null,liquido:null};
  }
  function registrarMovimentoCdb(historico,movimento,saldo) {
    if(!saldo||saldo.data!==movimento?.data)throw new Error("Informe o saldo bruto do CDB após o movimento, na mesma data.");
    instante(saldo.data,"saldo");centavos(saldo.valorBruto,"O saldo bruto");
    consolidarHistoricoCdb(historico,"9999-12-31");
    const ultima=[...historico.lotes,...historico.resgates,...historico.saldos].map(x=>x.data).sort().at(-1);
    if(ultima&&saldo.data<ultima)throw new Error("Registre os movimentos em ordem de data.");
    const proximo={lotes:[...historico.lotes],resgates:[...historico.resgates],
      saldos:[...historico.saldos.filter(s=>s.data!==saldo.data),{data:saldo.data,valorBruto:saldo.valorBruto}]};
    const {tipo,...item}=movimento;
    if(tipo==="aporte")proximo.lotes.push(item);
    else if(tipo==="resgate")proximo.resgates.push(item);
    else if(tipo!=="saldo")throw new Error("Tipo de movimento inválido.");
    consolidarHistoricoCdb(proximo,saldo.data);
    return proximo;
  }

  function reaplicarCdb(operacao,movimento,saldo) {
    if(!operacao?.id)throw new Error("CDB precisa ter um identificador existente.");
    calcular(operacao);
    const historico=operacao.historicoCdb??{
      lotes:[{id:operacao.id,data:operacao.data,principal:operacao.principal,vencimento:operacao.vencimento,
        ...(operacao.percentualCdi!=null?{percentualCdi:operacao.percentualCdi}:{})}],
      saldos:[{data:operacao.dataValor,valorBruto:operacao.valorBruto}],resgates:[]
    };
    const proximo=registrarMovimentoCdb(historico,movimento,saldo);
    const resumo=consolidarHistoricoCdb(proximo,saldo.data);
    const resultado={...operacao,historicoCdb:proximo,principal:resumo.principal,valorBruto:resumo.bruto,dataValor:resumo.dataValor,
      vencimento:proximo.lotes.map(l=>l.vencimento).sort().at(-1)};
    const taxas=new Set(proximo.lotes.map(l=>l.percentualCdi));
    if(taxas.size===1&&taxas.has(undefined)===false)resultado.percentualCdi=proximo.lotes[0].percentualCdi;
    else delete resultado.percentualCdi;
    calcular(resultado);
    return resultado;
  }

  function historicoInicialCdb(op) {
    return op.historicoCdb ?? {
      lotes:[{id:op.id,data:op.data,principal:op.principal,vencimento:op.vencimento,
        ...(op.percentualCdi!=null?{percentualCdi:op.percentualCdi}:{})}],
      saldos:[{data:op.dataValor,valorBruto:op.valorBruto}],resgates:[]};
  }
  function comHistoricoCdb(op,historico) {
    if(!historico.lotes.length)throw new Error("O CDB deve ter principal de uma aplicação anterior.");
    const dataValor=historico.saldos.map(x=>x.data).sort().at(-1);
    const resumo=consolidarHistoricoCdb(historico,dataValor);
    if(resumo.bruto===null)throw new Error("Informe o saldo bruto atualizado.");
    const resultado={...op,historicoCdb:historico,principal:resumo.principal,valorBruto:resumo.bruto,dataValor,
      data:historico.lotes.map(l=>l.data).sort()[0],vencimento:historico.lotes.map(l=>l.vencimento).sort().at(-1)};
    const taxas=new Set(historico.lotes.map(l=>l.percentualCdi));
    if(taxas.size===1&&!taxas.has(undefined))resultado.percentualCdi=historico.lotes[0].percentualCdi;
    else delete resultado.percentualCdi;
    calcular(resultado);
    return resultado;
  }
  function vincularCdbs(destino,origem) {
    calcular(destino);calcular(origem);
    if(!destino.id||!origem.id||destino.id===origem.id||destino.emissor!==origem.emissor||caixaTatico(destino)!==caixaTatico(origem))
      throw new Error("Selecione dois registros distintos do mesmo CDB.");
    if(origem.historicoCdb)throw new Error("Selecione como novo aporte um lançamento ainda sem histórico.");
    if(origem.data<destino.dataValor||origem.dataValor<destino.dataValor)throw new Error("Selecione o aporte mais novo em ordem de data.");
    const a=historicoInicialCdb(destino),b=historicoInicialCdb(origem);
    const saldo=b.saldos[0];
    return comHistoricoCdb(destino,{lotes:[...a.lotes,...b.lotes],resgates:[...a.resgates],
      saldos:[...a.saldos.filter(x=>x.data!==saldo.data),saldo]});
  }
  function corrigirMovimentoCdb(op,id,movimento,saldo) {
    calcular(op);
    const h=op.historicoCdb;
    if(!h)throw new Error("Vincule o aporte ao CDB antes de corrigir seu tipo.");
    const anterior=[...h.lotes,...h.resgates].find(x=>x.id===id);
    if(!anterior||movimento?.id!==id||movimento.data!==anterior.data||saldo?.data!==anterior.data)
      throw new Error("Mantenha a data e o identificador do movimento que está corrigindo.");
    centavos(saldo.valorBruto,"O saldo bruto confirmado");
    const {tipo,...item}=movimento;
    const novo={lotes:h.lotes.filter(x=>x.id!==id),resgates:h.resgates.filter(x=>x.id!==id),
      saldos:[...h.saldos.filter(x=>x.data!==saldo.data),{data:saldo.data,valorBruto:saldo.valorBruto}]};
    if(tipo==="aporte")novo.lotes.push(item);
    else if(tipo==="resgate")novo.resgates.push(item);
    else throw new Error("Tipo de movimento inválido.");
    return comHistoricoCdb(op,novo);
  }

  function movimentosCdb(operacao) {
    const h=operacao.historicoCdb;
    if(!h)return [{id:operacao.id,data:operacao.data,tipo:'aporte',principal:operacao.principal,valorBruto:operacao.principal,vencimento:operacao.vencimento}];
    return [...h.lotes.map(l=>({...l,tipo:'aporte',valorBruto:l.principal})),
      ...h.resgates.map(r=>({...r,tipo:'resgate',principal:r.alocacoes.reduce((s,a)=>s+a.principal,0)}))];
  }
  function principalCdbNaData(operacao,data) {
    if(operacao.data>data)return 0;
    return operacao.historicoCdb?consolidarHistoricoCdb(operacao.historicoCdb,data).principal:operacao.principal;
  }
  function saldoCdbNaData(operacao,data) {
    if(operacao.data>data)return 0;
    if(!operacao.historicoCdb)return operacao.dataValor===data?operacao.valorBruto:operacao.data===data?operacao.principal:null;
    const r=consolidarHistoricoCdb(operacao.historicoCdb,data);
    if(r.dataValor===data||(r.principal===0&&r.bruto===0))return r.bruto;
    return null;
  }
  function fluxosCdb(operacao,de,ate) {
    const movimentos=movimentosCdb(operacao).filter(m=>m.data>de&&m.data<=ate);
    const aportes=movimentos.filter(m=>m.tipo==='aporte').reduce((s,m)=>s+Math.round(m.valorBruto*100),0)/100;
    const resgates=movimentos.filter(m=>m.tipo==='resgate').reduce((s,m)=>s+Math.round(m.valorBruto*100),0)/100;
    return {aportes,resgates};
  }

  const api = Object.freeze({ calcular, caixaTatico, rotulo, separarSaldos, resumirPorquinho, estimarCdi, taxaCdiRecente, serieRendimentoConfirmado, consolidarHistoricoCdb, registrarMovimentoCdb, reaplicarCdb, movimentosCdb, principalCdbNaData, saldoCdbNaData, fluxosCdb, vincularCdbs, corrigirMovimentoCdb });
  globalThis.LicinRendaFixa = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
