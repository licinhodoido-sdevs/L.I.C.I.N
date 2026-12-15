const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');
const {runInNewContext}=require('node:vm');

test('quote round queries the reservation sequentially and retains the older cache',async()=>{
  const source=readFileSync(require.resolve('../supabase/functions/licin-sync-cotacoes/index.ts'),'utf8');
  let handler, reservation=0, concurrent=0, maxConcurrent=0;
  const queries=[];
  const env={SUPABASE_URL:'https://app.example',SUPABASE_ANON_KEY:'fake-anon',
    SUPABASE_SERVICE_ROLE_KEY:'fake-service',BRAPI_TOKEN:'example-only'};
  const quoteAt='2026-12-15T21:00:00Z';
  function resposta(x){return Response.json(x);}
  async function fetch(url,op){
    const u=new URL(url);
    if(u.pathname==='/auth/v1/user') return resposta({role:'authenticated'});
    if(u.pathname==='/rest/v1/cotacoes_cache'){
      assert.equal(u.searchParams.has('consultado_em'),false);
      return resposta([{ticker:'BBAS3',preco:15,data_mercado:quoteAt,fechamento_anterior:14}]);
    }
    if(u.pathname.endsWith('licin_reservar_cotacoes')){
      assert.deepEqual(JSON.parse(op.body).codigos_pedidos,['BBAS3','ITUB4','BBSE3']);
      return resposta(reservation++===0?['BBAS3','ITUB4','BBSE3']:[]);
    }
    if(u.pathname.startsWith('/api/quote/')&&u.pathname!=='/api/quote/list'){
      concurrent++;maxConcurrent=Math.max(maxConcurrent,concurrent);
      const ticker=u.pathname.split('/').at(-1);queries.push(ticker);
      await new Promise(r=>setTimeout(r,1));concurrent--;
      if(ticker==='BBSE3')return new Response('',{status:429});
      if(ticker==='ITUB4')assert.equal(op.headers.Authorization,undefined);
      return resposta({results:[{symbol:ticker,currency:'BRL',regularMarketPrice:14,regularMarketPreviousClose:15,
        regularMarketTime:'2026-12-14T21:00:00Z'}]});
    }
    if(u.pathname.endsWith('licin_guardar_cotacoes'))return resposta(null);
    if(u.pathname==='/api/quote/list')return resposta({stocks:[]});
    throw new Error(u.href);
  }
  runInNewContext(stripTypeScriptTypes(source),{Deno:{serve:f=>handler=f,env:{get:k=>env[k]}},URL,fetch,Response,AbortSignal});
  const pedir=()=>handler(new Request('https://app.example/f',{method:'POST',
    headers:{Authorization:'Bearer example'},body:JSON.stringify({tickers:['BBAS3','ITUB4','BBSE3']})})).then(r=>r.json());
  const primeira=await pedir();
  assert.equal(maxConcurrent,1);
  assert.deepEqual(queries,['BBAS3','ITUB4','BBSE3']);
  assert.equal(primeira.cotacoes.BBAS3.data,quoteAt);
  assert.equal(primeira.cotacoes.BBAS3.preco,15);
  await pedir();
  assert.equal(queries.length,3);
});
