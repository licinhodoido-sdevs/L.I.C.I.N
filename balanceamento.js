(() => {
  'use strict';

  const classes = [
    ['acoes', 'Ações'], ['renda_fixa', 'Renda fixa'], ['btc', 'Cripto'], ['caixa', 'Caixa tático'],
  ];
  const camposSaldo = ['saldo_acoes', 'saldo_btc', 'saldo_caixa'];
  const tetoSaldo = 99_999_999_999_999;
  const padrao = Object.freeze({
    acoes: 7000, renda_fixa: 1000, btc: 500, caixa: 1500, saldo_acoes: null, saldo_btc: null, saldo_caixa: null,
  });
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
  const brl = centavos => centavos == null ? '—' : moeda.format(centavos / 100);

  function validar(metas, saldos) {
    const config = {};
    for (const [chave, nome] of classes) {
      const meta = metas[chave];
      const centesimos = Math.round(meta * 100);
      if (!Number.isFinite(meta) || meta < 0 || meta > 100 || Math.abs(meta * 100 - centesimos) > 1e-7) {
        throw new Error('Informe a meta de ' + nome + ' entre 0% e 100%, com até duas casas.');
      }
      config[chave] = centesimos;
    }
    if (classes.reduce((soma, [chave]) => soma + config[chave], 0) !== 10000) {
      throw new Error('As metas precisam somar 100%.');
    }
    for (const campo of camposSaldo) {
      const saldo = saldos[campo];
      if (saldo == null) {
        config[campo] = null;
        continue;
      }
      const centavos = Math.round(saldo * 100);
      if (!Number.isSafeInteger(centavos) || saldo < 0 || centavos > tetoSaldo ||
          Math.abs(saldo * 100 - centavos) >= .025) throw new Error('Informe saldos em reais com até duas casas decimais.');
      config[campo] = centavos;
    }
    return config;
  }

  function emCentavos(valor) {
    const centavos = Math.round(valor * 100);
    return Number.isFinite(valor) && Number.isSafeInteger(centavos) && centavos >= 0 ? centavos : null;
  }

  function repartir(total, linhas) {
    const cotas = linhas.map(linha => {
      const produto = BigInt(total) * BigInt(linha.meta);
      return { linha, centavos: Number(produto / 10000n), resto: produto % 10000n };
    });
    const faltam = total - cotas.reduce((soma, cota) => soma + cota.centavos, 0);
    const porResto = [...cotas].sort((a, b) => Number(b.resto - a.resto));
    for (const cota of porResto.slice(0, faltam)) cota.centavos++;
    for (const cota of cotas) {
      cota.linha.alvo = cota.centavos;
      cota.linha.diferenca = cota.centavos - cota.linha.valor;
    }
  }

  function resumir(mercado, config) {
    const saldoInformado = campo => config[campo] == null ? null : Number(config[campo]);
    const acoesCotadas = emCentavos(mercado.acoes);
    const caixaAplicado = emCentavos(mercado.caixa_aplicado);
    const valores = {
      acoes: acoesCotadas ?? saldoInformado('saldo_acoes'), renda_fixa: emCentavos(mercado.renda_fixa),
      btc: Object.hasOwn(mercado,'cripto') ? emCentavos(mercado.cripto) : emCentavos(mercado.btc) ?? saldoInformado('saldo_btc'), caixa: caixaAplicado ?? saldoInformado('saldo_caixa'),
    };
    const linhas = classes.map(([chave, nome]) => ({
      chave, nome, valor: valores[chave], meta: config[chave], atual: null, alvo: null, diferenca: null,
    }));
    const soma = linhas.reduce((total, linha) => total + (linha.valor ?? 0), 0);
    const total = linhas.every(linha => Number.isSafeInteger(linha.valor) && linha.valor >= 0) && Number.isSafeInteger(soma) ? soma : null;
    if (total > 0) {
      for (const linha of linhas) linha.atual = linha.valor / total;
      repartir(total, linhas);
    }
    return { total, linhas, acoesInformadas: acoesCotadas === null && valores.acoes !== null, caixaPeloCdb: caixaAplicado!==null };
  }

  function montar({ form, paineis, feedback, ler, salvar, onResumo }) {
    const campos = form.elements;
    const botao = form.querySelector('button[type="submit"]');
    const entradas = form.querySelectorAll('input');
    const saldosMeta = new Map([...form.querySelectorAll('[data-saldo-meta]')].map(e=>[e.dataset.saldoMeta,e]));
    let mercado = {};
    let config = padrao, metaConfirmada=null;
    let conectado = false;
    let pronto = false;
    let carregando = false;
    let versao = 0;

    function editar(ativo) {
      botao.disabled = !ativo;
      for (const entrada of entradas) entrada.disabled = !ativo;
    }

    function preencher() {
      for (const [chave] of classes) campos[chave].value = config[chave] / 100;
      for (const campo of camposSaldo) campos[campo].value = config[campo] == null ? '' : Number(config[campo]) / 100;
    }

    const criarLinha = (tabela, nome) => {
      const linha = document.createElement('tr');
      const rotulo = document.createElement('th');
      rotulo.scope = 'row';
      rotulo.textContent = nome;
      const celulas = Array.from({ length: 5 }, () => document.createElement('td'));
      linha.append(rotulo, ...celulas);
      tabela.append(linha);
      return celulas;
    };
    const elementos = paineis.map(({ tabela, informe }) => ({
      informe, linhas: classes.map(([, nome]) => criarLinha(tabela, nome)),
    }));

    function mostrar() {
      const { total, linhas, acoesInformadas, caixaPeloCdb } = resumir(mercado, config);
      if (onResumo) onResumo(pronto ? { total, linhas, metaConfirmada } : null);
      let mensagem;
      if (!pronto) mensagem = 'Carregando as metas da sua carteira…';
      else if (total === 0) mensagem = 'Inclua os valores da carteira para calcular o balanceamento.';
      else if (total === null) {
        const faltam = linhas.filter(linha => linha.valor === null).map(linha => linha.nome);
        mensagem = 'Faltam valores para calcular o balanceamento: ' + faltam.join(', ') + '.';
      } else {
        mensagem = 'Patrimônio considerado: ' + brl(total) + '. Os ajustes usam esse total como referência.';
        if (acoesInformadas) mensagem += ' Ações pelo saldo informado.';
      }
      if(pronto&&caixaPeloCdb)mensagem += ' Caixa tático pelo CDB cadastrado; o saldo manual não foi somado.';
      const numero=(el,texto)=>globalThis.LicinNumerosVivos?globalThis.LicinNumerosVivos.mostrar(el,texto):el.textContent=texto;
      for (const linha of linhas) {
        const saldo = saldosMeta.get(linha.chave);
        if (saldo) numero(saldo,!pronto ? 'Saldo: —' : linha.valor == null ? 'Saldo não informado' : 'Saldo: ' + brl(linha.valor));
      }
      for (const painel of elementos) {
        numero(painel.informe,mensagem);
        linhas.forEach((linha, i) => {
          const [valor, atual, meta, alvo, ajuste] = painel.linhas[i];
          numero(valor,brl(linha.valor));
          numero(atual,linha.atual == null ? '—' : percentual.format(linha.atual));
          meta.textContent = percentual.format(linha.meta / 10000);
          numero(alvo,brl(linha.alvo));
          numero(ajuste,linha.diferenca == null ? '—' : linha.diferenca > 0
            ? 'Alocar ' + brl(linha.diferenca)
            : linha.diferenca < 0 ? 'Acima em ' + brl(-linha.diferenca) : 'Equilibrado');
          ajuste.className = linha.diferenca > 0 ? 'positivo' : linha.diferenca < 0 ? 'negativo' : '';
        });
      }
    }

    async function recarregar() {
      if (!conectado || pronto || carregando || !navigator.onLine) return;
      const pedido = versao;
      carregando = true;
      try {
        const resposta = await ler();
        if (versao !== pedido) return;
        config = resposta || padrao;
        metaConfirmada=resposta?.btc??null;
        pronto = true;
        editar(true);
        preencher();
        feedback.textContent = '';
        mostrar();
      } catch {
        if (versao === pedido) feedback.textContent = 'Não foi possível carregar suas metas. O app vai tentar novamente.';
      } finally {
        if (versao === pedido) carregando = false;
      }
    }

    form.addEventListener('submit', async evento => {
      evento.preventDefault();
      if (botao.disabled || !pronto) return;
      const pedido = versao;
      try {
        const metas = Object.fromEntries(classes.map(([chave]) => [chave, campos[chave].valueAsNumber]));
        const saldos = Object.fromEntries(camposSaldo.map(chave => [
          chave, campos[chave].value === '' ? null : campos[chave].valueAsNumber,
        ]));
        const novos = validar(metas, saldos);
        editar(false);
        feedback.textContent = 'Salvando metas e saldos…';
        await salvar(novos);
        if (versao !== pedido) return;
        config = novos; metaConfirmada=novos.btc;
        mostrar();
        feedback.textContent = 'Metas e saldos salvos na sua carteira.';
      } catch (erro) {
        if (versao === pedido) feedback.textContent = erro.message;
      } finally {
        if (versao === pedido) editar(pronto);
      }
    });

    return {
      conectar(ativa) {
        versao++;
        conectado = ativa;
        pronto = false;
        carregando = false;
        config = padrao;
        editar(false);
        feedback.textContent = ativa ? 'Carregando metas da sua conta…' : '';
        preencher();
        mostrar();
        void recarregar();
      },
      atualizar(valores) {
        mercado = valores;
        mostrar();
      },
      recarregar,
    };
  }

  function metasInternas(entradas) {
    const pares = Object.entries(entradas).map(([k,v])=>{
      const s=String(v).trim().replace(',','.');
      if(!/^\d{1,3}(\.\d{1,2})?$/.test(s)||Number(s)>100)
        throw Error('Preencha cada meta de 0 a 100%, com até duas casas.');
      return [k,Math.round(Number(s)*100)];
    });
    const soma=pares.reduce((s,[,v])=>s+v,0);
    if(soma!==10000)throw Error('Soma de '+percentual.format(soma/10000)+'. Ajuste para 100%.');
    return Object.fromEntries(pares);
  }

  function dividir(linhas,metas,completo=true) {
    const valores=linhas.map(p=>Number.isFinite(p.quantidade)&&p.quantidade>=0 ? emCentavos(p.valor):null);
    const soma=valores.reduce((s,v)=>s+(v??0),0);
    const total=completo&&linhas.length&&valores.every(v=>v!==null)&&Number.isSafeInteger(soma)?soma/100:null;
    return {total,itens:linhas.map(({moeda},i)=>{
      const atual=total>0?valores[i]*100/soma:null;
      const meta=metas[moeda];
      return {moeda,atual,dif:atual===null||meta==null?null:atual-meta/100};
    })};
  }

  function compararMoeda(p,total,geral,interna,ops){
    const temPreco=Number.isFinite(p?.preco)&&p.preco>0;
    const saldo=temPreco&&Number.isFinite(p.valor)&&p.valor>=0?p.valor:null;
    const valido=n=>Number.isInteger(n)&&n>=0&&n<=10000;
    const ideal=valido(geral)&&valido(interna)?geral*interna/1e8:null;
    const atual=saldo!==null&&Number.isFinite(total)&&total>0&&saldo<=total?saldo/total:null;
    const situacao=atual===null||ideal===null?'—':Math.abs(atual-ideal)<1e-12?'Na meta':atual<ideal?'Abaixo da meta':'Acima da meta';
    const hist=Array.isArray(ops)&&p?ops.filter(o=>o.moeda?.toLowerCase()===p.moeda):[];
    const base=p?.quantidade>0&&hist.length&&hist.every(o=>o.tipo!=='compra'||o.taxas!=null)
      ?globalThis.LicinCripto.custoEmCarteira(hist,[p]):null;
    const medio=base>0?base/p.quantidade:null;
    return {atual,ideal,situacao,saldo,medio,variacao:temPreco&&medio?p.preco/medio-1:null};
  }
  function painelMoedas(form,nuvem){
    let geral=null,total=null,ops=null;
    const qtd=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:8});
    const preco=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:8});
    const exibir=(v,f)=>Number.isFinite(v)?f.format(v):'—';
    const reler=form.querySelector('[data-reler]');
    let ciclo=0,revisao=null,pronto=false,ocupado=false,sujo=false,erro='';
    const lista=form.querySelector('.mc-lista'),status=form.querySelector('[role=status]');
    const botao=form.querySelector('button'),fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2,signDisplay:'exceptZero'});
    let chave='',linhas=[],completo=false,rascunho=new Map(),campos=new Map(),salva=false;
    function pintar(){
      const valores=Object.fromEntries([...campos].map(([m,c])=>[m,c.input.value]));
      let metas;
      try{metas=metasInternas(valores)}catch(e){status.textContent=e.message}
      botao.disabled=!metas||!chave||!pronto||ocupado||!sujo;
      reler.disabled=ocupado;
      for(const {input} of campos.values())input.disabled=ocupado||!pronto;
      if(metas)status.textContent=salva?'100% distribuídos · Salvo na conta.':'100% distribuídos · Pronto para guardar.';
      if(erro||ocupado)status.textContent=erro||'Sincronizando metas…';
      const calc=dividir(linhas,{},completo);
      const aviso=form.querySelector('.mc-aviso');
      aviso.textContent=calc.total===null?'Percentuais indisponíveis. Confira quantidades e cotações.':calc.total===0?'Sem saldo em cripto para calcular percentuais.':'Total em cripto · '+moeda.format(calc.total);
      const atuais=new Map(calc.itens.map(x=>[x.moeda,x.atual]));
      for(const [m,c] of campos){
        const atual=atuais.has(m)?atuais.get(m):calc.total>0?0:null;
        const s=c.input.value.trim().replace(',','.');
        const dif=atual!==null&&/^\d{1,3}(\.\d{1,2})?$/.test(s)&&Number(s)<=100?atual-Number(s):null;
        c.atual.textContent=atual===null?'—':percentual.format(atual/100);
        c.dif.textContent=dif===null?'—':fmt.format(dif)+' p.p.';
        c.barra.style.width=(atual??0)+'%';
        const p=completo?linhas.find(x=>x.moeda===m):null;
        const info=compararMoeda(p,calc.total!==null&&calc.total<=total?total:null,geral,pronto?metas?.[m]:null,ops);
        const dados=[exibir(info.atual,percentual),exibir(info.ideal,percentual),info.situacao,
          exibir(p?.quantidade,qtd),exibir(info.medio,preco),exibir(p?.preco>0?p.preco:null,preco),
          exibir(info.variacao,percentual),exibir(info.saldo,moeda)];
        c.valores.forEach((el,i)=>el.textContent=dados[i]);
      }
    }
    function atualizar(novas,ok){
      linhas=novas;completo=ok;
      if(!chave)return;
      const nomes=[...new Set([...linhas.map(x=>x.moeda),...rascunho.keys()])];
      if(nomes.join()!==[...campos.keys()].join()){
        lista.replaceChildren();campos.clear();
        for(const m of nomes){
          const tr=document.createElement('div');tr.className='mc-grade';
          tr.innerHTML='<strong></strong><span></span><input inputmode="decimal" type="text" maxlength="6" placeholder="—"><output></output><i><b></b></i>';
          const [nome,atual,input,dif]=tr.children;
          nome.textContent=m.toUpperCase();input.setAttribute('aria-label','Meta de '+nome.textContent+' em %');
          input.value=rascunho.get(m)??'';
          input.oninput=()=>{rascunho.set(m,input.value);salva=false;sujo=true;erro='';pintar()};
          const bloco=document.createElement('dl');bloco.className='mc66';
          const valores=['% Carteira','% Ideal','Posição','Quantidade','Preço médio','Preço atual','Variação sobre o médio','Saldo'].map(rotulo=>{
            const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
            dt.textContent=rotulo;div.append(dt,dd);bloco.append(div);return dd;
          });
          tr.append(bloco);
          campos.set(m,{atual,input,dif,valores,barra:tr.querySelector('b')});lista.append(tr);
        }
      }
      pintar();
    }
    function validarResposta(r){
      if(!r||typeof r.revisao!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(r.revisao)||
        !r.metas||Array.isArray(r.metas)||!Object.entries(r.metas).every(([k,v])=>/^[a-z0-9][a-z0-9.-]{0,14}$/.test(k)&&/[a-z]/.test(k)&&k!=='constructor'&&Number.isInteger(v)&&v>=0&&v<=10000)||
        Object.values(r.metas).reduce((n,v)=>n+v,0)!==10000)throw Error('Resposta inválida');
    }
    async function carregar(){
      if(!chave||ocupado)return;
      const ticket=ciclo;
      ocupado=true;pronto=false;erro='';pintar();
      try{
        const r=await nuvem.metasMoedas();
        if(ticket!==ciclo)return;
        if(r!==null)validarResposta(r);
        revisao=r?.revisao??null;salva=!!r;sujo=false;pronto=true;
        rascunho.clear();lista.replaceChildren();campos.clear();
        for(const [m,v] of Object.entries(r?.metas??{}))rascunho.set(m,String(v/100).replace('.',','));
        atualizar(linhas,completo);
      }catch{if(ticket===ciclo)erro='Não foi possível ler as metas. Recarregue antes de editar.'}
      finally{if(ticket===ciclo){ocupado=false;pintar()}}
    }
    reler.onclick=()=>{if(!sujo||confirm('Descartar as edições locais e ler as metas da conta?'))void carregar()};
    form.onsubmit=async e=>{
      e.preventDefault();if(!chave||botao.disabled||ocupado||!pronto||!sujo)return;
      const ticket=ciclo;
      ocupado=true;erro='';pintar();
      try{
        const metas=metasInternas(Object.fromEntries([...campos].map(([m,c])=>[m,c.input.value])));
        const r=await nuvem.metasMoedas({p_metas:metas,p_revisao:revisao});
        if(ticket!==ciclo)return;
        validarResposta(r);
        if(Object.keys(metas).length!==Object.keys(r.metas).length||Object.keys(metas).some(k=>metas[k]!==r.metas[k]))throw Error('Divergência');
        revisao=r.revisao;salva=true;sujo=false;
      }catch(e){
        if(ticket!==ciclo)return;
        if(e.codigo==='PT409'){pronto=false;erro='Metas alteradas em outro aparelho. Recarregue para conferir.'}
        else erro='Salvamento não confirmado. Confira ou tente novamente.';
      }finally{if(ticket===ciclo){ocupado=false;pintar()}}
    };
    return {atualizar,classe(v){geral=v;pintar()},patrimonio(v,h){total=v;ops=h;pintar()},conectar(id){
      total=geral=ops=null;
      ciclo++;chave=!!id;ocupado=pronto=sujo=salva=false;erro='';revisao=null;
      form.hidden=!chave;campos.clear();lista.replaceChildren();rascunho.clear();
      linhas=[];completo=false;
      if(chave)void carregar();
    }};
  }

  const api = Object.freeze({ compararMoeda, dividir, metasInternas, painelMoedas, padrao, validar, resumir, montar });
  globalThis.LicinBalanceamento = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
