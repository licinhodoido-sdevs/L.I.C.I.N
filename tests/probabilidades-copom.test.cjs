const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const test = require('node:test');

const arquivo = '../supabase/functions/licin-probabilidades-copom/index.js';
const projeto = 'ypvixkrrtivrgeilzjff';
const url = `https://${projeto}.supabase.co`;
const dia = '2026-12-02';
const chave = 'chave-publicavel-de-teste';

function funcao(consultar) {
  let atender;
  const codigo = readFileSync(require.resolve(arquivo), 'utf8');
  runInNewContext(codigo, {
    AbortSignal, Response, URL,
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [`${dia}T12:00:00Z`])); }
      static now() { return Date.parse(`${dia}T12:00:00Z`); }
    },
    fetch: async endereco => Response.json(await consultar(new URL(endereco).pathname)),
    Deno: {
      env: { get: nome => ({ SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: chave }), SUPABASE_URL: url })[nome] },
      serve: callback => { atender = callback; },
    },
  });
  return (apikey = chave) => atender(new Request(url, { headers: { apikey } }));
}

function cenario(nome, preco, pregao = '2026-12-01', reuniao = '2026-12-09') {
  return { scnroNm: nome, refPric: preco, rptDt: pregao, lastTradeDt: reuniao };
}

test('Copom usa a próxima reunião e mantém os percentuais publicados no pregão mais recente', async () => {
  const consultas = [];
  const atender = funcao(caminho => {
    consultas.push(caminho);
    if (caminho.endsWith(`/meetings/${dia}`)) {
      return [{ dateRef: '2027-01-27' }, { dateRef: '2026-11-04' }, { dateRef: '2026-12-09' }];
    }
    return [cenario('Manutenção', 15, '2026-11-30'), cenario('Manutenção', 95.6), cenario('Queda de 0,25%', 6.4),
      cenario('Aumento de 0,25%', 0), cenario('Manutenção', 20, '2026-12-01', '2027-01-27')];
  });
  const resposta = await atender();
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), {
    decisao: '2026-12-09', pregao: '2026-12-01', cenarios: [
      { movimento: 0, probabilidade: 95.6 }, { movimento: -0.25, probabilidade: 6.4 },
    ],
  });
  assert.equal((await atender()).status, 200);
  assert.deepEqual(consultas, [`/charts/chart/meetings/${dia}`, `/charts/chart/copom/${dia}/2026-12-09`]);
});

test('Copom deixa as probabilidades indisponíveis sem referência recente', async () => {
  const atender = funcao(caminho => caminho.includes('/meetings/') ? [{ dateRef: '2026-12-09' }] : [
    cenario('Manutenção', 40, '2026-11-20'), cenario('Queda de 0,25%', 40, '2026-12-03'),
  ]);
  assert.equal((await atender()).status, 503);
});

test('Copom valida a chave publicável antes de consultar a fonte', async () => {
  let consultou = false;
  const atender = funcao(() => { consultou = true; });
  assert.equal((await atender('chave-incorreta')).status, 401);
  assert.equal(consultou, false);
});
