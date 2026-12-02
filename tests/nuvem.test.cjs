const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const codigo = readFileSync(require.resolve('../nuvem.js'), 'utf8');
const host = 'licin.example';
const chaveSessao = 'licin:sessao:' + host;
const resposta = (json, status = 200) => Response.json(json, { status });
const sessao = (usuario, rodada) => ({
  access_token: usuario + '-jwt-' + rodada,
  refresh_token: usuario + '-refresh-' + rodada,
  expires_in: 3600,
  user: { id: usuario, email: usuario + '@example.com' },
});
const carteira = ticker => resposta([{ ordem: '1', id: ticker, dados: { classe: 'acao', ticker } }]);

function criarApp({ storage = new Map(), fetch, agora = () => Date.now() }) {
  const controle = () => ({ addEventListener(tipo, fn) { this[tipo] = fn; } });
  const form = { ...controle(), elements: { senha: { value: 'senha-eventual' } }, querySelector: () => ({}) };
  const sair = controle();
  const elementos = {
    '[data-login]': form, '[data-sair]': sair, '[data-conectado]': {}, '[data-email]': {}, '[data-sessao-status]': {},
  };
  const contexto = {
    LicinProjeto: { supabase: 'https://' + host, supabasePublicavel: 'sb_publishable_teste' },
    URL, AbortSignal, fetch, navigator: { onLine: true },
    Date: class extends Date { static now() { return agora(); } },
    sessionStorage: {
      setItem(k, v) { storage.set(k, v); },
      getItem(k) { return storage.get(k) ?? null; },
      removeItem(k) { storage.delete(k); },
    },
    FormData: class { get(nome) { return nome === 'email' ? 'a@example.com' : form.elements.senha.value; } },
  };
  vm.runInNewContext(codigo, contexto);
  const carteiras = [];
  const estados = [];
  const nomes = [];
  const app = contexto.LicinNuvem.montar({
    elemento: { querySelector: seletor => elementos[seletor] },
    onDados: dados => carteiras.push(dados.acoes.map(op => op.ticker).join(',')),
    onEstado: estado => {
      estados.push(estado.conectado);
      nomes.push(estado.nomeCarteira);
    },
  });
  return { app, carteiras, estados, nomes, entrar: () => form.submit({ preventDefault() {} }), sair: () => sair.click() };
}

test('restaura a carteira na mesma aba com a sessão salva, sem enviar a senha de novo', async () => {
  const storage = new Map();
  let logins = 0;
  const fetch = async (url, { headers }) => {
    if (url.includes('grant_type=password')) {
      logins++;
      const autenticada = sessao('a', 1);
      autenticada.user.user_metadata = { nome_carteira: '  Carteira de dividendos  ', full_name: 'Ana' };
      return resposta(autenticada);
    }
    assert.equal(headers.Authorization, 'Bearer a-jwt-1');
    return carteira('PETR4');
  };
  const primeira = criarApp({ storage, fetch });
  await primeira.entrar();
  assert.equal(primeira.app.conectado, true);
  assert.ok(!storage.get(chaveSessao).includes('senha-eventual'));
  assert.ok(!storage.get(chaveSessao).includes('PETR4'));

  const recarregada = criarApp({ storage, fetch });
  assert.equal(recarregada.app.restaurando, true);
  await recarregada.app.recarregar();
  assert.equal(recarregada.app.conectado, true);
  assert.deepEqual(recarregada.carteiras, ['PETR4']);
  assert.deepEqual(recarregada.nomes, ['Carteira de dividendos']);
  assert.equal(logins, 1);
});

test('renova uma vez quando o formulário e a consulta de preços disputam um token vencido', async () => {
  let tempo = 1_000_000;
  let renovacoes = 0;
  let gravacoes = 0;
  const storage = new Map();
  const fetch = async (url, { headers, body }) => {
    if (url.includes('grant_type=password')) return resposta(sessao('a', 1));
    if (url.includes('grant_type=refresh_token')) {
      assert.deepEqual(JSON.parse(body), { refresh_token: 'a-refresh-1' });
      renovacoes++;
      return resposta(sessao('a', 2));
    }
    const rodada = tempo === 1_000_000 ? 1 : 2;
    assert.equal(headers.Authorization, 'Bearer a-jwt-' + rodada);
    if (url.endsWith('licin_registrar')) {
      gravacoes++;
      return resposta(null);
    }
    return carteira('PETR4');
  };
  const teste = criarApp({ storage, fetch, agora: () => tempo });
  await teste.entrar();
  tempo += 3_600_000;
  const [, token] = await Promise.all([
    teste.app.inserir({ classe: 'acao' }, 'id-teste'),
    teste.app.comSessao(({ accessToken }) => accessToken),
  ]);
  assert.equal(token, 'a-jwt-2');
  assert.equal(renovacoes, 1);
  assert.equal(gravacoes, 1);
  assert.match(storage.get(chaveSessao), /a-refresh-2/);
  assert.deepEqual(teste.estados, [true]);
});

test('falha temporária preserva o login e um token revogado encerra a sessão', async () => {
  let tempo = 1_000_000;
  let revogada = false;
  const storage = new Map();
  const fetch = async url => {
    if (url.includes('grant_type=password')) return resposta(sessao('a', 1));
    if (url.includes('grant_type=refresh_token')) {
      return revogada ? resposta({ error_code: 'refresh_token_not_found' }, 400) : resposta({}, 503);
    }
    return carteira('PETR4');
  };
  const teste = criarApp({ storage, fetch, agora: () => tempo });
  await teste.entrar();
  tempo += 3_600_000;
  await assert.rejects(teste.app.recarregar(), /renovar a sessão/);
  assert.equal(teste.app.conectado, true);
  assert.equal(storage.has(chaveSessao), true);
  revogada = true;
  await assert.rejects(teste.app.recarregar(), /renovar a sessão/);
  assert.equal(teste.app.conectado, false);
  assert.equal(storage.has(chaveSessao), false);
  assert.deepEqual(teste.estados, [true, false]);
});

test('uma consulta antiga concluída após sair não substitui a carteira da próxima conta', async () => {
  let usuario = 'a';
  let completar;
  let bloqueada = false;
  const fetch = async (url, { headers }) => {
    if (url.includes('grant_type=password')) return resposta(sessao(usuario, 1));
    if (url.includes('/logout')) return resposta(null);
    if (bloqueada && headers.Authorization === 'Bearer a-jwt-1') {
      return new Promise(resolver => { completar = resolver; });
    }
    return carteira(usuario === 'a' ? 'PETR4' : 'ITUB4');
  };
  const teste = criarApp({ fetch });
  await teste.entrar();
  bloqueada = true;
  const anterior = teste.app.recarregar();
  await Promise.resolve();
  teste.sair();
  usuario = 'b';
  await teste.entrar();
  completar(carteira('VALE3'));
  assert.equal(await anterior, false);
  assert.deepEqual(teste.carteiras, ['PETR4', 'ITUB4']);
  assert.deepEqual(teste.estados, [true, false, true]);
  assert.deepEqual(teste.nomes, ['Carteira de a', undefined, 'Carteira de b']);
});
