const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const codigo = readFileSync(require.resolve('../mercado.js'), 'utf8');
const projeto = {
  url: 'https://licin.example', chave: 'sb_publishable_teste', accessToken: 'jwt-teste',
};
const data = '2026-12-02T14:00:00Z';

function mercado(fetch, agora = () => Date.now()) {
  const contexto = { fetch, URL, AbortSignal, Date: class extends Date { static now() { return agora(); } } };
  vm.runInNewContext(codigo, contexto);
  return contexto.LicinMercado;
}

test('consulta novamente no próximo minuto mesmo se a primeira resposta atrasar', async () => {
  let tempo = 0;
  let chamadas = 0;
  const api = mercado(async (url, options) => {
    assert.match(String(url), /brapi\.dev.*PETR4/);
    assert.equal(options.cache, 'no-store');
    chamadas++;
    if (chamadas === 1) tempo += 12_000;
    return Response.json({ results: [{
      symbol: 'PETR4', currency: 'BRL', regularMarketPrice: chamadas === 1 ? 31 : 32, regularMarketTime: data,
    }] });
  }, () => tempo);
  assert.equal((await api.consultar(['PETR4'])).PETR4.preco, 31);
  tempo = 60_000;
  assert.equal((await api.consultar(['PETR4'])).PETR4.preco, 32);
  assert.equal(chamadas, 2);
});

test('uma cotação pública ausente no Supabase é buscada sem descartar os valores recebidos', async () => {
  const api = mercado(async url => {
    if (String(url).startsWith(projeto.url)) {
      return Response.json({ cotacoes: { BBAS3: { preco: 24, data, fonte: 'brapi' } } });
    }
    assert.match(String(url), /brapi\.dev.*PETR4/);
    return Response.json({ results: [{
      symbol: 'PETR4', currency: 'BRL', regularMarketPrice: 32, regularMarketTime: data,
    }] });
  });
  const resultado = await api.consultar(['PETR4', 'BBAS3'], projeto);
  assert.equal(resultado.PETR4.preco, 32);
  assert.equal(resultado.BBAS3.preco, 24);
});

test('preserva o status da autenticação para permitir renovação da sessão', async () => {
  const api = mercado(async () => Response.json({}, { status: 401 }));
  await assert.rejects(api.consultar(['PETR4'], projeto), erro => erro.status === 401);
});
