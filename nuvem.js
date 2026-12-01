(() => {
  'use strict';

  const url = LicinProjeto.supabase;
  const limitePagina = 200;

  function montar({ elemento, onDados, onEstado }) {
    elemento.innerHTML = `
      <p class="subtexto">Projeto ${new URL(url).hostname}. Use o usuário do app cadastrado em Authentication no Supabase.</p>
      <form data-login class="form-grade">
        <label>Chave publicável do projeto<input name="chave" type="text" required placeholder="sb_publishable_…" autocomplete="off" spellcheck="false"></label>
        <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
        <label>Senha do app<input name="senha" type="password" autocomplete="current-password" required></label>
        <div class="form-rodape"><button type="submit" class="btn principal">Entrar</button></div>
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
    let sessao = null;
    let emAndamento = false;
    let revisao = 0;

    async function requisitar(path, { chave, accessToken }, corpo) {
      const headers = { apikey: chave };
      if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
      if (corpo) headers['Content-Type'] = 'application/json';
      const resposta = await fetch(url + path, {
        method: corpo ? 'POST' : 'GET', headers,
        body: corpo ? JSON.stringify(corpo) : undefined,
        credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
      });
      const texto = await resposta.text();
      if (!resposta.ok) {
        if (resposta.status === 401 || resposta.status === 403) throw new Error('Acesso recusado pelo projeto do Licin. Confira a chave publicável e o usuário do app.');
        const erro = texto ? JSON.parse(texto) : {};
        if (erro.code === 'PT409') throw new Error('O lançamento mudou em outra sessão. Feche e reabra a edição.');
        if (erro.code === 'PT404') throw new Error('O lançamento não está disponível na sua carteira.');
        if (erro.message?.startsWith('Saldo insuficiente')) throw new Error(erro.message);
        if (erro.code === 'PGRST202') throw new Error('A estrutura do Licin ainda precisa ser instalada no Supabase.');
        if (path.startsWith('/auth')) throw new Error('Não foi possível entrar. Confira o e-mail e a senha do usuário do app.');
        throw new Error('Não foi possível confirmar o lançamento ou carregar a carteira do Licin.');
      }
      return texto ? JSON.parse(texto) : null;
    }

    async function carregar(contexto) {
      const dados = { acoes: [], rendaFixa: [], proventos: [] };
      const classes = { acao: dados.acoes, renda_fixa: dados.rendaFixa, provento: dados.proventos };
      let cursor = '0';
      let pagina;
      do {
        pagina = await requisitar('/rest/v1/rpc/licin_listar', contexto, { p_depois: cursor });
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

    form.addEventListener('submit', async evento => {
      evento.preventDefault();
      if (emAndamento || sessao) return;
      const campos = new FormData(form);
      const chave = String(campos.get('chave')).trim();
      if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(chave)) {
        feedback.textContent = 'Use a chave sb_publishable_ do projeto do Licin.';
        return;
      }
      emAndamento = true;
      form.querySelector('button').disabled = true;
      feedback.textContent = 'Abrindo a carteira do Licin…';
      try {
        const resposta = await requisitar('/auth/v1/token?grant_type=password', { chave }, {
          email: campos.get('email'), password: campos.get('senha'),
        });
        const contexto = { url, chave, accessToken: resposta.access_token };
        if (!contexto.accessToken || !resposta.user?.id) throw new Error('O projeto não retornou uma sessão válida.');
        const dados = await carregar(contexto);
        onDados(dados);
        sessao = contexto;
        onEstado({ conectado: true });
        elemento.querySelector('[data-email]').textContent = resposta.user.email || 'Sessão autenticada';
        secao.hidden = false;
        form.hidden = true;
        feedback.textContent = 'Carteira carregada.';
      } catch (erro) {
        feedback.textContent = erro.message;
      } finally {
        form.elements.senha.value = '';
        emAndamento = false;
        form.querySelector('button').disabled = false;
      }
    });

    sair.addEventListener('click', () => {
      if (emAndamento) return;
      const anterior = sessao;
      sessao = null;
      revisao++;
      onEstado({ conectado: false });
      secao.hidden = true;
      form.hidden = false;
      feedback.textContent = 'Sessão encerrada.';
      if (anterior) requisitar('/auth/v1/logout?scope=local', anterior, {}).catch(() => {});
    });

    async function gravar(path, corpo) {
      const contexto = sessao;
      if (!contexto || emAndamento) throw new Error('Abra a carteira do Supabase antes de salvar.');
      if (!navigator.onLine) throw new Error('Você está sem internet. Reconecte para salvar no Supabase.');
      revisao++;
      emAndamento = true;
      sair.disabled = true;
      try {
        await requisitar(path, contexto, corpo);
        onDados(await carregar(contexto));
      } finally {
        emAndamento = false;
        sair.disabled = false;
      }
    }

    async function recarregar() {
      const contexto = sessao;
      if (!contexto || emAndamento || !navigator.onLine) return false;
      const leitura = ++revisao;
      const dados = await carregar(contexto);
      if (sessao !== contexto || leitura !== revisao || emAndamento) return false;
      onDados(dados);
      return true;
    }

    return {
      inserir: (dados, id) => gravar('/rest/v1/rpc/licin_registrar', { p_id: id, p_dados: dados }),
      editar: (dados, id, esperado) => gravar('/rest/v1/rpc/licin_editar', { p_id: id, p_dados: dados, p_esperado: esperado }),
      recarregar,
      get conectado() { return Boolean(sessao); },
      credenciaisMercado() { return sessao ? { ...sessao } : {}; },
    };
  }

  globalThis.LicinNuvem = Object.freeze({ montar });
})();
