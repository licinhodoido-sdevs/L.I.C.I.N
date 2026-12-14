(() => {
  'use strict';
  const tokenValido = t => typeof t === 'string' && t.length <= 8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(t);
  function lerRetorno(href) {
    const u = new URL(href);
    const h = new URLSearchParams(u.hash.slice(1));
    if (!h.has('access_token') && !h.has('refresh_token') && !h.has('error_code') && h.get('type') !== 'recovery') return null;
    u.hash = '';
    const limpa = u.toString();
    if (h.get('type') === 'recovery' && tokenValido(h.get('access_token')) && h.getAll('access_token').length === 1)
      return {tipo:'recovery',token:h.get('access_token'),limpa};
    return { tipo:h.has('error_code') || h.get('type') === 'recovery' ? 'expirado' : 'ignorar', limpa };
  }

  function criarApi({projeto, chave, pagina, fetcher=fetch}) {
    const base = new URL(projeto);
    const destino = new URL(pagina);
    if (base.protocol !== 'https:' || destino.protocol !== 'https:') throw new Error('Use o endereço oficial em HTTPS.');
    async function chamar(path, method, token, corpo, fase) {
      const headers = {apikey:chave};
      if (token) headers.Authorization = 'Bearer '+token;
      if (corpo) headers['Content-Type']='application/json';
      let r;
      try {
        r = await fetcher(new URL(path,base).toString(), {method,headers,body:corpo ? JSON.stringify(corpo) : undefined,
          cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});
      } catch { throw new Error('Sem conexão com o serviço de recuperação. Tente de novo.'); }
      if (!r.ok) {
        const d=await r.json().catch(()=>({}));
        if (r.status===429) throw Error('Foram feitas muitas tentativas. Aguarde um pouco antes de tentar de novo.');
        if (fase!=='pedir' && (r.status===401 || r.status===403 || d?.error_code==='otp_expired'))
          throw Object.assign(Error('Esse link está inválido ou expirou. Peça outro.'),{expirou:true});
        if (fase==='atualizar' && ['weak_password','same_password'].includes(d?.error_code))
          throw Error('Escolha uma senha mais forte e diferente da anterior.');
        if (fase==='pedir' && d?.error_code==='email_address_not_authorized')
          throw Error('O envio de recuperação ainda não está habilitado para este e-mail no Supabase.');
        throw Error(fase==='pedir'?'Não consegui solicitar o e-mail agora. Tente de novo.':'Não consegui redefinir a senha agora. Tente de novo.');
      }
      return r;
    }
    return Object.freeze({
      async pedir(valor) {
        const email=String(valor).trim();
        if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Informe um e-mail válido.');
        const path='/auth/v1/recover?'+new URLSearchParams({redirect_to:destino.toString()});
        await chamar(path,'POST',null,{email},'pedir');
      },
      async confirmar(token) {
        if (!tokenValido(token)) throw Error('Link inválido. Peça outro.');
        const r=await chamar('/auth/v1/user','GET',token,null,'verificar');
        const d=await r.json();
        if (!d?.id || typeof d.email !== 'string' || !d.email) throw Error('Link inválido. Peça outro.');
        return d.email;
      },
      async atualizar(token,senha) {
        if (!tokenValido(token)) throw Error('Link inválido. Peça outro.');
        if (typeof senha!=='string' || senha.length<8 || new TextEncoder().encode(senha).length>72) throw Error('Use pelo menos 8 caracteres, sem ultrapassar 72 bytes.');
        await chamar('/auth/v1/user','PUT',token,{password:senha},'atualizar');
      },
    });
  }

  function montar() {
    const painel=document.querySelector('#recuperar-senha');
    const login=document.querySelector('#conta-dialog');
    const abrir=document.querySelector('#conta-conteudo [data-recuperar]');
    if (!painel || !login || !abrir) return;
    const req=painel.querySelector('[data-pedir]');
    const redef=painel.querySelector('[data-redefinir]');
    const estado=painel.querySelector('[role=status]');
    const emailConta=painel.querySelector('[data-email-recuperacao]');
    const retorno=lerRetorno(location.href);
    // Remover a credencial da URL antes de abrir o painel e antes de usar o app.
    if (retorno) history.replaceState(history.state,'',retorno.limpa);
    const projeto=LicinProjeto.supabase;
    const api=criarApi({projeto,chave:LicinProjeto.supabasePublicavel,pagina:new URL('./',location.href).toString()});
    let token=null, versao=0;
    function mostrar(modo,mensagem='') {
      req.hidden=modo!=='pedir';
      redef.hidden=modo!=='redefinir';
      estado.textContent=mensagem;
      if (!painel.open) painel.showModal();
    }
    painel.addEventListener('close',()=>{versao++;token=null;req.reset();redef.reset();emailConta.textContent='';});
    abrir.addEventListener('click',()=>{
      const atual=login.querySelector('input[name=email]')?.value??'';
      login.close();
      req.elements.email.value=atual;
      mostrar('pedir');
    });
    painel.querySelector('[data-fechar-recuperacao]').addEventListener('click',()=>painel.close());
    req.addEventListener('submit',async e=>{
      e.preventDefault();
      const v=++versao, b=req.querySelector('button[type=submit]');
      b.disabled=true;
      try {
        await api.pedir(req.elements.email.value);
        if (v===versao && painel.open) estado.textContent='Se a conta estiver cadastrada, você vai receber um link. Confira também o spam.';
      } catch(err) {if(v===versao && painel.open) estado.textContent=err.message;}
      finally { b.disabled=false; }
    });
    redef.addEventListener('submit',async e=>{
      e.preventDefault();
      if (!token) return;
      const senha=redef.elements.nova.value;
      if (senha!==redef.elements.confirma.value) { estado.textContent='As duas senhas precisam ser iguais.'; return; }
      const b=redef.querySelector('button[type=submit]');
      const v=++versao;
      b.disabled=true;
      try {
        await api.atualizar(token,senha);
        if (v!==versao) return;
        token=null;
        redef.reset();
        try { sessionStorage.removeItem('licin:sessao:'+new URL(projeto).hostname); } catch {}
        mostrar('fim','Senha redefinida. Abra Conta e entre com a senha nova.');
        painel.addEventListener('close',()=>location.replace(new URL('./',location.href)),{once:true});
      } catch(err) {
        if (v===versao && painel.open) {
          if (err.expirou) { token=null;redef.reset();mostrar('pedir',err.message); }
          else estado.textContent=err.message;
        }
      } finally {b.disabled=false;}
    });
    if (retorno?.tipo==='expirado') mostrar('pedir','Esse link está inválido ou expirou. Peça outro.');
    if (retorno?.tipo==='recovery') {
      const v=++versao;
      mostrar('validar','Validando o link de recuperação…');
      api.confirmar(retorno.token).then(email=>{
        if (v!==versao) return;
        token=retorno.token;
        emailConta.textContent=email;
        mostrar('redefinir');
      }).catch(err=>{if(v===versao) mostrar('pedir',err.message);}).finally(()=>{delete retorno.token;});
    }
  }

  globalThis.LicinRecuperar=Object.freeze({lerRetorno,criarApi,montar});
  if(typeof module!=='undefined' && module.exports)module.exports=globalThis.LicinRecuperar;
})();
