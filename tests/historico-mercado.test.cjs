const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const fonte = readFileSync(require.resolve('../historico-mercado.js'), 'utf8');

function modulo(fetch, iso = '2026-12-02T12:00:00Z') {
  const contexto = {
    fetch, AbortSignal, URL, Date: class extends Date { static now() { return Date.parse(iso); } },
  };
  runInNewContext(fonte, contexto);
  return contexto.LicinHistoricoMercado;
}

test('período Hoje começa à meia-noite de Brasília', () => {
  const api = modulo(() => {}, '2026-12-02T02:00:00Z');
  assert.equal(api.limites('hoje').inicio, Date.parse('2026-12-01T03:00:00Z'));
  assert.equal(api.limites('7d').inicio, Date.parse('2026-11-25T03:00:00Z'));
});

test('dólar no dia usa boletins de venda da PTAX e mantém a precisão da fonte', async () => {
  const api = modulo(async url => {
    assert.equal(new URL(url).searchParams.get('@dataCotacao'), "'12-02-2026'");
    return Response.json({ value: [
      { dataHoraCotacao: '2026-12-02 08:24:03.00000', cotacaoVenda: 5.5912 },
      { dataHoraCotacao: '2026-12-02 13:07:00', cotacaoVenda: 5.63 },
      { dataHoraCotacao: '2026-12-01 13:07:00', cotacaoVenda: 5.67 },
    ] });
  });
  const { pontos } = await api.consultarDolar('hoje');
  assert.equal(pontos.length, 1);
  assert.equal(pontos[0].tempo, Date.parse('2026-12-02T11:24:03Z'));
  assert.equal(pontos[0].preco, 5.5912);
});

test('dólar de 1 ano consulta a série oficial de fechamentos dentro do período', async () => {
  const api = modulo(async url => {
    assert.match(String(url), /bcdata\.sgs\.1\/dados/);
    const parametros = new URL(url).searchParams;
    assert.equal(parametros.get('dataInicial'), '02/12/2025');
    assert.equal(parametros.get('dataFinal'), '02/12/2026');
    return Response.json([{ data: '02/12/2026', valor: '5.42' }, { data: '31/11/2026', valor: '5.1' }]);
  });
  const resultado = await api.consultarDolar('1a');
  assert.equal(resultado.pontos.length, 1);
  assert.equal(resultado.granularidade, 'diario');
});

test('BTC histórico conserva data UTC da vela diária ao exibir em Brasília', async () => {
  const api = modulo(async url => {
    const fonte = new URL(url);
    assert.equal(fonte.searchParams.get('symbol'), 'BTC-BRL');
    assert.equal(fonte.searchParams.get('resolution'), '1d');
    return Response.json({ t: [Date.parse('2026-12-02T00:00:00Z') / 1000], c: ['332854.22'] });
  });
  const { pontos } = await api.consultarBitcoin('30d');
  assert.equal(pontos[0].tempo, Date.parse('2026-12-02T03:00:00Z'));
  assert.equal(pontos[0].preco, 332854.22);
});
