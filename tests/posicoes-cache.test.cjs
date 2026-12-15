const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const codigo = stripTypeScriptTypes(fs.readFileSync(require.resolve('../supabase/functions/licin-sync-cotacoes/index.ts'), 'utf8'));
test('o fechamento acompanha a cotação tanto da fonte quanto do cache', async () => {
  let handler;
  let gravados;
  const data = '2026-12-14T16:00:00.000Z';
  const fetch = async (destino, opcoes) => {
    const url = new URL(destino);
    if (url.pathname.endsWith('/user')) return Response.json({role: 'authenticated'});
    if (url.pathname.endsWith('/cotacoes_cache')) {
      assert.match(url.searchParams.get('select'), /fechamento_anterior/);
      return Response.json([{ticker: 'PETR4', preco: 11, data_mercado: data, fechamento_anterior: 10}]);
    }
    if (url.pathname.endsWith('/licin_reservar_cotacoes')) return Response.json(['VALE3']);
    if (url.pathname.endsWith('/VALE3')) return Response.json({ results: [{symbol:'VALE3', currency:'BRL', regularMarketPrice:7, regularMarketTime:data, regularMarketPreviousClose:8}] });
    if (url.pathname.endsWith('/licin_guardar_cotacoes')) {
      gravados = JSON.parse(opcoes.body).registros;
      return new Response(null, {status: 204});
    }
    throw Error('Rota imprevista '+url);
  };
  const Deno = { env: { get: nome => ({ SUPABASE_URL:'https://test.invalid', SUPABASE_ANON_KEY:'anon-ficticia', SUPABASE_SERVICE_ROLE_KEY:'role-ficticia' })[nome] }, serve: fn => {handler = fn;} };
  vm.runInNewContext(codigo, { Deno, fetch, Response, URL, AbortSignal });
  const res = await handler(new Request('https://test.invalid/', {method:'POST',headers:{Authorization:'Bearer sessao-ficticia'},body:JSON.stringify({tickers:['PETR4','VALE3']})}));
  assert.equal(res.status, 200);
  const { cotacoes } = await res.json();
  assert.equal(cotacoes.PETR4.fechamentoAnterior, 10);
  assert.equal(cotacoes.VALE3.fechamentoAnterior, 8);
  assert.equal(gravados[0].fechamento_anterior, 8);
});
test('preço do fechamento cobre ativos sem token, sem fabricar horário ou sobrescrever a cotação detalhada', async () => {
  let handler;
  const data='2026-12-14T16:00:00.000Z';
  const env={SUPABASE_URL:'https://test.invalid',SUPABASE_ANON_KEY:'anon-ficticia',SUPABASE_SERVICE_ROLE_KEY:'role-ficticia'};
  const fetch=async recurso=>{
    const u=new URL(recurso);
    if(u.pathname.endsWith('/user')) return Response.json({role:'authenticated'});
    if(u.pathname.endsWith('/cotacoes_cache'))return Response.json([{ticker:'ITUB4',preco:12,data_mercado:data}]);
    if(u.pathname==='/api/quote/list')return Response.json({stocks:[
      {stock:'TEST4',close:18.44,change:-.7},
      {stock:'ITUB4',close:1,change:99},
      {stock:'DEMO3',close:'20',change:0}
    ],hasNextPage:false});
    throw Error('Rota não esperada.');
  };
  vm.runInNewContext(codigo,{Deno:{env:{get:k=>env[k]},serve:fn=>{handler=fn;}},fetch,Response,URL,AbortSignal});
  const r=await handler(new Request('https://test.invalid/',{method:'POST',headers:{Authorization:'Bearer sessao-ficticia'}, body:JSON.stringify({tickers:['ITUB4','TEST4','DEMO3']})}));
  const {cotacoes}=await r.json();
  assert.equal(cotacoes.ITUB4.preco,12);
  assert.deepEqual(cotacoes.TEST4,{preco:18.44,data:null,fonte:'brapi',modalidade:'fechamento',variacaoPercentual:-.7});
  assert.equal(cotacoes.DEMO3,undefined);
});
