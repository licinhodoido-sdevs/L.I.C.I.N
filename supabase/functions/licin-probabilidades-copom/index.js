const projetoUrl = 'https://ypvixkrrtivrgeilzjff.supabase.co';
const fonte = 'https://arquivos.b3.com.br/charts/chart/';
const diaEmMs = 86_400_000;
const duracaoCache = 15 * 60_000;
const calendario = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store',
};
const chaves = Object.values(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}'));
let leitura;
let pendente;

function dataValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(valor);
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === valor;
}

function movimento(nome) {
  if (nome === 'Manutenção') return 0;
  const partes = /^(Queda|Aumento) de (\d+(?:[,.]\d+)?)%$/.exec(nome);
  if (!partes) throw new Error('Cenário desconhecido.');
  return Number(partes[2].replace(',', '.')) * (partes[1] === 'Queda' ? -1 : 1);
}

async function consultarB3(caminho) {
  const resposta = await fetch(fonte + caminho, {
    headers: { Accept: 'application/json', 'Accept-Encoding': 'identity' },
    redirect: 'error', signal: AbortSignal.timeout(4_000),
  });
  if (!resposta.ok) throw new Error(`Consulta à B3 indisponível (HTTP ${resposta.status}).`);
  let dados;
  try {
    dados = await resposta.json();
  } catch (erro) {
    throw new Error(`Resposta da B3 incompleta (${caminho}): ${erro.message}`);
  }
  if (!Array.isArray(dados)) throw new Error('Resposta da B3 inválida.');
  return dados;
}

async function buscar(hoje) {
  const reunioes = await consultarB3(`meetings/${hoje}`);
  const [decisao] = reunioes.map(item => item?.dateRef).filter(data => dataValida(data) && data >= hoje).sort();
  if (!decisao) throw new Error('Próxima reunião indisponível.');

  const contratos = await consultarB3(`copom/${hoje}/${decisao}`);
  const primeiraData = new Date(Date.parse(hoje) - 7 * diaEmMs).toISOString().slice(0, 10);
  const recentes = contratos.filter(item => item?.lastTradeDt === decisao && dataValida(item?.rptDt) &&
    item.rptDt >= primeiraData && item.rptDt <= hoje && item.rptDt < decisao);
  const pregao = recentes.map(item => item.rptDt).sort().at(-1);
  const cenarios = new Map();
  for (const item of recentes.filter(item => item.rptDt === pregao)) {
    const probabilidade = item.refPric;
    if (!Number.isFinite(probabilidade) || probabilidade < 0 || probabilidade > 100) {
      throw new Error('Probabilidade inválida.');
    }
    if (probabilidade === 0) continue;
    const variacao = movimento(item.scnroNm);
    if (cenarios.has(variacao) && cenarios.get(variacao) !== probabilidade) throw new Error('Cenário duplicado.');
    cenarios.set(variacao, probabilidade);
  }
  if (!cenarios.size) throw new Error('Probabilidades da reunião indisponíveis.');
  return { decisao, pregao, cenarios: [...cenarios].map(([movimento, probabilidade]) => ({ movimento, probabilidade }))
    .sort((a, b) => b.probabilidade - a.probabilidade || a.movimento - b.movimento) };
}

Deno.serve(async requisicao => {
  if (requisicao.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const responder = (dados, status = 200) => Response.json(dados, { status, headers: cors });
  if (requisicao.method !== 'GET') return responder({ erro: 'Use GET.' }, 405);
  if (Deno.env.get('SUPABASE_URL') !== projetoUrl || !chaves.length) {
    return responder({ erro: 'Função indisponível neste projeto.' }, 503);
  }
  if (!chaves.includes(requisicao.headers.get('apikey'))) return responder({ erro: 'Chave inválida.' }, 401);
  const hoje = calendario.format(new Date());
  if (leitura?.hoje === hoje && Date.now() - leitura.em < duracaoCache) return responder(leitura.dados);
  try {
    pendente ??= buscar(hoje).then(dados => {
      leitura = { hoje, em: Date.now(), dados };
      return dados;
    }).finally(() => { pendente = undefined; });
    return responder(await pendente);
  } catch (erro) {
    console.warn('Consulta das probabilidades do Copom', erro instanceof Error ? erro.message : 'Falha desconhecida.');
    return responder({ erro: 'Probabilidades da próxima decisão indisponíveis.' }, 503);
  }
});
