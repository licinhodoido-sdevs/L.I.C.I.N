const LicinI5=(()=>{
 let epoca=-1,conta='',seq=0,timer,expira=0;
 const ativo=()=>false; // laboratório somente
 function estado(texto){if(!globalThis.document)return;if(texto)globalThis.LicinRFRealizado?.([]);
  let aviso=document.getElementById('i5-aviso');
  if(!aviso){
   aviso=document.createElement('aside');aviso.id='i5-aviso';aviso.setAttribute('role','status');
   aviso.style.cssText='position:sticky;top:0;z-index:50;background:#52172c;color:white;padding:12px;font-size:14px';
   document.body.prepend(aviso);
   const estilo=document.createElement('style');
   estilo.textContent='html[data-i5-falha] :is(#pat-valor,#res-custo,#res-aberto,#pat-dia,#pat-dia-reais,#posicoes,#pat-ativos,#res-vendas){visibility:hidden!important}';
   document.head.append(estilo);
  }
  aviso.textContent=texto;aviso.hidden=!texto;
  document.documentElement.toggleAttribute('data-i5-falha',Boolean(texto));
 }
 function invalidar(msg){globalThis.limparPainel63?.();globalThis.LicinRFRealizado?.([]);seq++;globalThis.clearTimeout?.(timer);expira=0;estado(msg)}
 function sair(){if(conta){conta='';epoca=-1;globalThis.document?.documentElement.removeAttribute('data-consulta64');invalidar('')}}
 function moeda(x){if(typeof x!=='number'||!Number.isSafeInteger(Math.round(x*100))||Math.round(x*100)/100!==x)throw Error('centavos');return Math.round(x*100)}
 function montar(b,id,nonce){
  if(!b||b.titular!==id||b.nonce!==nonce||b.leitor!==5||!Number.isSafeInteger(b.emitido)||Math.abs(Date.now()-b.emitido)>60000)throw Error('leitura antiga');
  if(b.modo==='legado'&&epoca<0)return null;
  if(!['p06','unificado'].includes(b.modo)||b.epoca<0||!Number.isSafeInteger(b.epoca)||b.epoca<epoca)throw Error('revisão antiga');
  epoca=b.epoca;
  if(b.pendentesCentavos.length)throw Error('pendente');
  const p=b.posicao;
  if(p.parcial!==false||!Array.isArray(p.acoes)||!Array.isArray(p.rendaFixa)||!Array.isArray(b.creditos)||moeda(p.caixa)<0||moeda(p.reserva)<0||p.reserva>p.caixa)throw Error('dados parciais');
  if(p.extrato){
   const x=p.extrato;
   if(!Number.isSafeInteger(x.baseCentavos)||!Array.isArray(x.retornos)||!Array.isArray(x.usos)||x.retornos.some(r=>!Number.isSafeInteger(r.livre)||r.livre<0||r.livre>r.valor)||x.retornos.reduce((s,r)=>s+r.livre,x.baseCentavos)!==moeda(p.reserva))throw Error('reserva divergente');
  }
  const vistos=new Set();
  for(const x of p.rendaFixa){
   if(!x.id||vistos.has(x.id))throw Error('duplicado');
   vistos.add(x.id);LicinRendaFixa.calcular(x);
  }
  return {acoes:p.acoes,rendaFixa:p.rendaFixa,proventos:b.creditos,i5:{lotes:p.rendaFixa,fluxos:p.fluxos,agenda:b.agenda,epoca:b.epoca,titular:b.titular,extrato:p.extrato,caixa:p.caixa,reserva:p.reserva,juros:p.jurosRealizados,pausado:b.pausado===true,modo:b.modo,realizados:b.realizadosCentavos}};
 }
 async function ler(id,obter,legado){

  if(conta!==id){sair();conta=id}

  const ticket=++seq;
  let timeout;
  try{
   if(!navigator.onLine)throw Error('offline');
   const resultado=await Promise.race([(async()=>{
    if(!ativo()){
    if(epoca>=0)throw Error('protocolo alterado');
    return legado()
   }
   const nonce=crypto.randomUUID();const resposta=await obter(nonce);
    if(ticket!==seq)throw Error('cancelado');
    return montar(resposta,id,nonce)??await legado();
   })(),new Promise((_,reject)=>{timeout=globalThis.setTimeout?.(()=>reject(Error('timeout')),15000)})]);
   if(ticket!==seq||!navigator.onLine)throw Error('cancelado');
   globalThis.clearTimeout?.(timer);expira=Date.now()+300000;
   timer=globalThis.setTimeout?.(()=>invalidar('Consulta desatualizada. Atualize a carteira.'),300000);
   return resultado;
  }catch(e){
   if(ticket!==seq)throw e;
   const msg=e.message==='pendente'?'Resgate a conferir. Saldo indisponível.':!navigator.onLine?'Sem conexão. Saldo indisponível.':'Consulta indisponível ou desatualizada. Atualize a carteira.';
   invalidar(msg);if(!ativo()&&epoca<0)throw e;throw Error(msg)
  }finally{globalThis.clearTimeout?.(timeout)}
 }
 globalThis.addEventListener?.('offline',()=>{if(conta)invalidar('Sem conexão. Saldo indisponível.')});
 globalThis.addEventListener?.('pageshow',e=>{if(conta&&(e.persisted||(expira>0&&Date.now()>=expira)))invalidar('Consulta desatualizada. Atualize a carteira.')});
 globalThis.document?.addEventListener?.('visibilitychange',()=>{if(conta&&!document.hidden&&expira&&Date.now()>=expira)invalidar('Consulta desatualizada. Atualize a carteira.')});
 return {ler,sair,precisaRevalidar:()=>epoca<0&&Date.now()>=expira,confirmar(dados){
   if(!conta||Date.now()>=expira||!navigator.onLine)throw Error('Consulta vencida.');
   globalThis.document?.documentElement.toggleAttribute('data-consulta64',!!dados.i5);
   estado('');
   const aviso=globalThis.document?.getElementById('i5-aviso');
   if(dados.i5&&aviso){aviso.hidden=false;aviso.textContent='Somente leitura. Alterações indisponíveis nesta versão.'}
 },validar(path){
   if(epoca>=0)throw Error('Carteira em modo somente leitura.');
   if(!conta||!navigator.onLine||Date.now()>=expira)throw Error('Atualize a carteira antes de gravar.');
 },falhou(){if(conta)invalidar('Saldo indisponível. Confira a atualização.')}};
})();
(() => {
  'use strict';

  const { supabase: url, supabasePublicavel: chave } = LicinProjeto;
  const chaveSessao = 'licin:sessao:' + new URL(url).hostname;
  const limitePagina = 200;
  const renovarAntes = 45_000;
  const sessaoInvalida = new Set([
    'refresh_token_not_found', 'refresh_token_already_used', 'session_not_found',
    'session_expired', 'user_not_found', 'user_banned', 'invalid_grant',
  ]);

  function atualizarArmazenamento(sessao) {
    try {
      if (sessao) sessionStorage.setItem(chaveSessao, JSON.stringify(sessao));
      else sessionStorage.removeItem(chaveSessao);
    } catch { /* O app também funciona quando o navegador bloqueia o armazenamento da aba. */ }
  }

  function lerSessao() {
    try {
      const salva = JSON.parse(sessionStorage.getItem(chaveSessao));
      if (salva && typeof salva.accessToken === 'string' && salva.accessToken &&
          typeof salva.refreshToken === 'string' && salva.refreshToken &&
          typeof salva.usuario === 'string' && salva.usuario && Number.isFinite(salva.expiraEm)) {
        return salva;
      }
    } catch { /* Uma sessão inválida pode ser substituída pelo próximo login. */ }
    return null;
  }

  function nomeDaCarteira(email, perfil = {}) {
    const limpar = texto => typeof texto === 'string' ? texto.trim().replace(/\s+/g, ' ').slice(0, 72) : '';
    const nomePersonalizado = limpar(perfil?.nome_carteira);
    if (nomePersonalizado) return nomePersonalizado;
    const nome = limpar(perfil?.full_name) || limpar(perfil?.name) || limpar(perfil?.nome);
    const apelido = typeof email === 'string' ? email.match(/^([^@+]+)(?:\+[^@]*)?@/)?.[1] : '';
    const titular = nome || limpar(apelido?.replace(/[._-]+/g, ' '));
    return titular ? 'Carteira de ' + titular : 'Minha carteira';
  }

  function sessaoDaResposta(resposta) {
    const duracao = Number(resposta?.expires_in);
    const expiraEm = Number(resposta?.expires_at) * 1000 || Date.now() + duracao * 1000;
    if (!resposta?.access_token || !resposta.refresh_token || !resposta.user?.id || !Number.isFinite(expiraEm)) {
      throw new Error('O projeto não retornou uma sessão válida.');
    }
    return {
      accessToken: resposta.access_token, refreshToken: resposta.refresh_token, expiraEm,
      usuario: resposta.user.id, email: resposta.user.email || 'Sessão autenticada',
      nomeCarteira: nomeDaCarteira(resposta.user.email, resposta.user.user_metadata),
    };
  }

  async function requisitar(path, accessToken, corpo) {
    if(path.startsWith('/rest/')&&!['licin_listar','licin_leitor_i5','licin_ler_cripto','licin_listar_cripto','licin_ler_balanceamento','licin_ler_metas_cripto'].includes(path.split('/').pop())) LicinI5.validar(path);
    const headers = { apikey: chave };
    if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
    if (corpo) headers['Content-Type'] = 'application/json';
    const resposta = await fetch(url + path, {
      method: corpo ? 'POST' : 'GET', headers,
      body: corpo ? JSON.stringify(corpo) : undefined,
      credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    const texto = await resposta.text();
    let dados = null;
    try { dados = texto ? JSON.parse(texto) : null; }
    catch { if (resposta.ok) throw new Error('O Supabase retornou uma resposta inválida.'); }
    if (resposta.ok) return dados;

    const codigo = dados?.error_code || dados?.code || dados?.error;
    let mensagem = 'Não foi possível confirmar o lançamento ou carregar a carteira do Licin.';
    if (path.endsWith('grant_type=password')) mensagem = 'Não foi possível entrar. Confira o e-mail e a senha do usuário do app.';
    else if (path.endsWith('grant_type=refresh_token')) mensagem = 'Não foi possível renovar a sessão agora.';
    else if (codigo === 'PT409') mensagem = 'O lançamento mudou em outra sessão. Feche e reabra a edição.';
    else if (codigo === 'PT400' && typeof dados?.message==='string') mensagem = dados.message;
    else if (codigo === 'PT404') mensagem = 'O lançamento não está disponível na sua carteira.';
    else if (dados?.message?.startsWith('Saldo insuficiente')) mensagem = dados.message;
    else if (codigo === 'PGRST202') mensagem = 'A estrutura do Licin ainda precisa ser instalada no Supabase.';
    else if (resposta.status === 401 || resposta.status === 403) mensagem = 'Acesso recusado pelo Supabase do Licin.';
    throw Object.assign(new Error(mensagem), { status: resposta.status, codigo });
  }

  async function carregar(comSessao) {
    const dados = { acoes: [], rendaFixa: [], proventos: [] };
    const classes = { acao: dados.acoes, evento_acao: dados.acoes, renda_fixa: dados.rendaFixa, provento: dados.proventos, provento_creditado: dados.proventos };
    let cursor = '0';
    let pagina;
    do {
      pagina = await comSessao(({ accessToken }) => requisitar('/rest/v1/rpc/licin_listar', accessToken, { p_depois: cursor }));
      if (!Array.isArray(pagina)) throw new Error('O projeto não retornou uma lista de lançamentos.');
      for (const linha of pagina) {
        if (!Object.hasOwn(classes, linha.dados.classe)) continue;
        classes[linha.dados.classe].push({ ...linha.dados, id: linha.id });
      }
      if (pagina.length) {
        const proximo = pagina.at(-1).ordem;
        if (BigInt(proximo) <= BigInt(cursor)) throw new Error('O projeto retornou uma ordem inválida.');
        cursor = proximo;
      }
    } while (pagina.length >= limitePagina);
    return dados;
  }

  function montar({ elemento, onDados, onEstado }) {
    elemento.innerHTML = `
      <form data-login class="form-grade">
        <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
        <label>Senha do app<input name="senha" type="password" autocomplete="current-password" required></label>
        <div class="form-rodape"><button type="submit" class="btn principal">Entrar</button><button type="button" class="btn" data-recuperar>Esqueci minha senha</button></div>
      </form>
      <div data-conectado hidden>
        <p class="subtexto" data-email></p>
        <div class="form-rodape"><button class="btn" type="button" data-sair>Sair</button></div>
      </div>
      <p class="subtexto" data-sessao-status role="status"></p>`;

    const form = elemento.querySelector('[data-login]');
    const secao = elemento.querySelector('[data-conectado]');
    const sair = elemento.querySelector('[data-sair]');
    const feedback = elemento.querySelector('[data-sessao-status]');
    let sessao = lerSessao();
    let pronta = false;
    let emAndamento = false;
    let revisao = 0;
    let renovacao;
    let leitura;

    function mostrarConta(mensagem) {
      secao.hidden = !sessao;
      form.hidden = Boolean(sessao);
      elemento.querySelector('[data-email]').textContent = sessao?.email || '';
      feedback.textContent = mensagem;
    }

    function encerrar(mensagem) {
      LicinI5.sair();
      sessao = null;
      pronta = false;
      revisao++;
      atualizarArmazenamento(null);
      mostrarConta(mensagem);
      onEstado({ conectado: false });
    }

    function verificarConta(contexto) {
      if (sessao !== contexto) throw new Error('A sessão do Licin foi encerrada.');
    }

    async function renovar(contexto) {
      verificarConta(contexto);
      if (renovacao?.contexto === contexto) return renovacao.promessa;
      const pedido = { contexto, promessa: undefined };
      renovacao = pedido;
      pedido.promessa = (async () => {
        try {
          const resposta = await requisitar('/auth/v1/token?grant_type=refresh_token', null, { refresh_token: contexto.refreshToken });
          verificarConta(contexto);
          const nova = sessaoDaResposta(resposta);
          if (nova.usuario !== contexto.usuario) {
            encerrar('Entre novamente para confirmar sua conta.');
            throw new Error('A sessão pertence a outra conta.');
          }
          Object.assign(contexto, nova);
          atualizarArmazenamento(contexto);
        } catch (erro) {
          if (sessao === contexto && sessaoInvalida.has(erro.codigo)) encerrar('Sua sessão terminou. Entre novamente.');
          throw erro;
        } finally {
          if (renovacao === pedido) renovacao = undefined;
        }
      })();
      return pedido.promessa;
    }

    async function comSessao(executar, contexto = sessao) {
      if (!contexto) throw new Error('Entre na sua conta para continuar.');
      verificarConta(contexto);
      if (contexto.expiraEm - Date.now() < renovarAntes) await renovar(contexto);
      verificarConta(contexto);
      const credenciais = () => ({ url, chave, accessToken: contexto.accessToken });
      const tokenUsado = contexto.accessToken;
      try {
        return await executar(credenciais());
      } catch (erro) {
        if (erro.status !== 401) throw erro;
        verificarConta(contexto);
        if (contexto.accessToken === tokenUsado) await renovar(contexto);
        verificarConta(contexto);
        return executar(credenciais());
      }
    }

    async function lerCarteira(contexto) {
      return LicinI5.ler(contexto.usuario,nonce=>comSessao(({accessToken})=>requisitar('/rest/v1/rpc/licin_leitor_i5',accessToken,{nonce}),contexto),()=>carregar(executar => comSessao(executar, contexto)));
    }

    let ultimaLeitura;
    function confirmarCarteira(dados) {
      const primeiraLeitura = !pronta;
      pronta = true;
      try {
        try{const copia=JSON.stringify(dados);LicinI5.confirmar(dados);onDados(dados);ultimaLeitura=copia}catch(erro){LicinI5.falhou();throw erro}
      } catch (erro) {
        if (primeiraLeitura) pronta = false;
        throw erro;
      }
      if (primeiraLeitura) {
        mostrarConta('Carteira carregada.');
        onEstado({ conectado: true, nomeCarteira: sessao.nomeCarteira || nomeDaCarteira(sessao.email) });
      }
    }

    form.addEventListener('submit', async evento => {
      evento.preventDefault();
      if (emAndamento || sessao) return;
      const campos = new FormData(form);
      emAndamento = true;
      form.querySelector('button').disabled = true;
      mostrarConta('Abrindo a carteira do Licin…');
      let contexto;
      try {
        const resposta = await requisitar('/auth/v1/token?grant_type=password', null, {
          email: String(campos.get('email')).trim(), password: campos.get('senha'),
        });
        contexto = sessaoDaResposta(resposta);
        sessao = contexto;
        atualizarArmazenamento(contexto);
        const dados = await lerCarteira(contexto);
        verificarConta(contexto);
        confirmarCarteira(dados);
      } catch (erro) {
        if (!contexto || sessao === contexto) mostrarConta(erro.message);
      } finally {
        form.elements.senha.value = '';
        emAndamento = false;
        form.querySelector('button').disabled = false;
      }
    });

    sair.addEventListener('click', () => {
      if (emAndamento || !sessao) return;
      const anterior = sessao;
      encerrar('Sessão encerrada.');
      requisitar('/auth/v1/logout?scope=local', anterior.accessToken, {}).catch(() => {});
    });

    async function gravar(path, corpo) {
      const contexto = sessao;
      if (!contexto || !pronta || emAndamento) throw new Error('Abra a carteira do Supabase antes de salvar.');
      if (!navigator.onLine) throw new Error('Você está sem internet. Reconecte para salvar no Supabase.');
      revisao++;
      emAndamento = true;
      sair.disabled = true;
      try {
        if (LicinI5.precisaRevalidar()) {
          const atual = await lerCarteira(contexto);
          verificarConta(contexto);
          const mudou = JSON.stringify(atual) !== ultimaLeitura;
          confirmarCarteira(atual);
          if (mudou) throw new Error('A carteira mudou. Confira os dados antes de salvar.');
        }
        await comSessao(({ accessToken }) => requisitar(path, accessToken, corpo), contexto);
        try {
          const dados = await lerCarteira(contexto);
          if (sessao === contexto) confirmarCarteira(dados);
        } catch {
          if (sessao === contexto) feedback.textContent = 'Lançamento salvo. A carteira será recarregada quando a conexão voltar.';
        }
      } finally {
        emAndamento = false;
        sair.disabled = false;
      }
    }

    async function recarregar() {
      const contexto = sessao;
      if (!contexto || emAndamento || !navigator.onLine) return false;
      if (leitura?.contexto === contexto) return leitura.promessa;
      const versao = revisao;
      const pedido = { contexto, promessa: undefined };
      leitura = pedido;
      pedido.promessa = (async () => {
        try {
          const dados = await lerCarteira(contexto);
          if (sessao !== contexto || versao !== revisao || emAndamento) return false;
          confirmarCarteira(dados);
          return true;
        } catch (erro) {
          if (sessao !== contexto && erro.message === 'cancelado') return false;
          if (sessao === contexto && !pronta) mostrarConta('Não foi possível carregar a carteira agora. A sessão foi mantida.');
          throw erro;
        } finally {
          if (leitura === pedido) leitura = undefined;
        }
      })();
      return pedido.promessa;
    }

    async function cripto(pedido = null) {
      const contexto = sessao;
      if (!pronta || !contexto) throw new Error('Entre na conta para acessar suas criptos.');
      const path = pedido ? '/rest/v1/rpc/licin_salvar_cripto' : '/rest/v1/rpc/licin_ler_cripto';
      const corpo = pedido ? {p_btc:pedido.btc,p_eth:pedido.eth} : {};
      const resposta = await comSessao(({accessToken})=>requisitar(path,accessToken,corpo),contexto);
      verificarConta(contexto);
      if (!pedido && (!Array.isArray(resposta) || resposta.length>1)) throw new Error('Quantidades inválidas.');
      return pedido ? undefined : resposta[0]??null;
    }

    async function historicoCripto(pedido=null) {
      const contexto=sessao;
      if(!pronta||!contexto)throw new Error('Entre na conta para acessar seu histórico.');
      const rpc=pedido?'licin_registrar_cripto':'licin_listar_cripto';
      const resposta=await comSessao(({accessToken})=>requisitar('/rest/v1/rpc/'+rpc,accessToken,pedido??{}),contexto);
      verificarConta(contexto);
      if(!pedido&&!Array.isArray(resposta))throw new Error('Histórico inválido.');
      return resposta;
    }

    async function metasMoedas(pedido=null) {
      const contexto=sessao;
      if(!pronta||!contexto||!navigator.onLine)throw Error('Reconecte para consultar as metas.');
      const path=pedido?'/rest/v1/rpc/licin_salvar_metas_cripto':'/rest/v1/rpc/licin_ler_metas_cripto';
      const r=await comSessao(({accessToken})=>requisitar(path,accessToken,pedido??{}),contexto);
      verificarConta(contexto);
      return r;
    }

    async function balanceamento(pedido = null) {
      const contexto = sessao;
      if (!pronta || !contexto) throw new Error('Entre na sua conta para acessar o balanceamento.');
      if (!navigator.onLine) throw new Error('Reconecte para acessar o balanceamento da sua carteira.');
      const path = pedido ? '/rest/v1/rpc/licin_salvar_balanceamento' : '/rest/v1/rpc/licin_ler_balanceamento';
      const corpo = pedido ? Object.fromEntries(Object.entries(pedido).map(([chave, valor]) => ['p_' + chave, valor])) : {};
      const resposta = await comSessao(({ accessToken }) => requisitar(path, accessToken, corpo), contexto);
      verificarConta(contexto);
      if (pedido) return;
      if (!Array.isArray(resposta) || resposta.length > 1) throw new Error('O Supabase retornou metas inválidas.');
      return resposta[0] ?? null;
    }

    mostrarConta(sessao ? 'Restaurando sua carteira…' : '');
    return {
      inserir: (dados, id) => gravar('/rest/v1/rpc/licin_registrar', { p_id: id, p_dados: dados }),
      editar: (dados, id, esperado) => gravar('/rest/v1/rpc/licin_editar', { p_id: id, p_dados: dados, p_esperado: esperado }),
      vincularCdb: (destino, origem, esperadoDestino, esperadoOrigem, novo) => gravar('/rest/v1/rpc/licin_vincular_cdb', {p_destino:destino,p_origem:origem,p_esperado_destino:esperadoDestino,p_esperado_origem:esperadoOrigem,p_novo:novo}),
      corrigirMovimentoCdb: (id, movimento, esperado, novo) => gravar('/rest/v1/rpc/licin_corrigir_movimento_cdb', {p_id:id,p_movimento:movimento,p_esperado:esperado,p_novo:novo}),
      lerCripto: () => cripto(),
      salvarCripto: dados => cripto(dados),
      lerHistoricoCripto: () => historicoCripto(),
      salvarOperacaoCripto: (dados,id) => historicoCripto({p_id:id,p_dados:dados}),
      metasMoedas,
      lerBalanceamento: () => balanceamento(),
      salvarBalanceamento: metas => balanceamento(metas),
      recarregar, comSessao,
      get conectado() { return pronta && Boolean(sessao); },
      get restaurando() { return !pronta && Boolean(sessao); },
    };
  }

  globalThis.LicinNuvem = Object.freeze({ montar });
})();
