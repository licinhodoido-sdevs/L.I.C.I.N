const { PGlite } = require(process.env.PGLITE_PATH);
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
 const db = new PGlite();
 const a='11111111-1111-4111-8111-111111111111', b='22222222-2222-4222-8222-222222222222', id='11111111-1111-4111-8111-000000000001';
 try {
 await db.exec(`create role authenticated; create role anon; create role service_role; create schema auth;
 create table auth.users(id uuid primary key); insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
 grant usage on schema auth to authenticated,anon;`);
 for (const f of ['carteira','edicao','importacao-b3','proventos-recebidos','segmentos-b3','segmentos-b3-ticker','caixa-tatico-cdb','proventos-reembolso']) await db.exec(fs.readFileSync('supabase/'+f+'.sql','utf8'));
 if (fs.existsSync('supabase/edicao-cdb.sql')) await db.exec(fs.readFileSync('supabase/edicao-cdb.sql','utf8'));
 if (fs.existsSync('supabase/cdb-cdi.sql')) await db.exec(fs.readFileSync('supabase/cdb-cdi.sql','utf8'));
 if (fs.existsSync('supabase/cdb-historico.sql')) await db.exec(fs.readFileSync('supabase/cdb-historico.sql','utf8'));
 const who=x=>db.exec(`reset role; set role authenticated; set "request.jwt.claim.sub"='${x}';`);
 const cdb={classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',data:'2026-12-01',principal:100,valorBruto:101,dataValor:'2026-12-20',vencimento:'2028-12-01',finalidade:'caixa_tatico'};
 const edit=(n,o)=>db.query('select public.licin_editar($1,$2,$3)',[id,JSON.stringify(n),JSON.stringify(o)]);
 const list=async()=>(await db.query('select id,dados from public.licin_listar()')).rows;
 const audit=async()=>(await db.query('select anterior,novo from public.licin_listar_edicoes($1)',[id])).rows;
 await who(a);
 await db.query('select public.licin_registrar($1,$2)',[id,JSON.stringify(cdb)]);
 const novo={...cdb,valorBruto:102};
 await edit(novo,cdb);
 assert.deepEqual(await list(),[{id,dados:novo}]);
 assert.deepEqual(await audit(),[{anterior:cdb,novo}]);
 await edit(novo,cdb);
 assert.equal((await audit()).length,1);
 await assert.rejects(edit({...novo,valorBruto:103},cdb));
 await assert.rejects(edit({...novo,principal:-1},novo));
 await assert.rejects(edit({classe:'acao',ticker:'ITUB4',tipo:'compra',data:'2026-12-01',quantidade:1,preco:100,taxas:0},novo));
 await who(b);
 assert.deepEqual(await list(),[]);
 await assert.rejects(edit({...novo,valorBruto:104},novo));
 assert.deepEqual(await audit(),[]);
 await who(a);
 assert.deepEqual(await list(),[{id,dados:novo}]);
 assert.equal((await audit()).length,1);

 // Regressão no mesmo banco após a migração.
 const compra={classe:'acao',ticker:'ITUB4',tipo:'compra',data:'2026-12-01',quantidade:2,preco:100,taxas:0};
 const venda={...compra,tipo:'venda',data:'2026-12-02',quantidade:1};
 const compraId='11111111-1111-4111-8111-000000000002', vendaId='11111111-1111-4111-8111-000000000003';
 await db.query('select public.licin_registrar($1,$2)',[compraId,JSON.stringify(compra)]);
 await db.query('select public.licin_registrar($1,$2)',[vendaId,JSON.stringify(venda)]);
 await db.query('select public.licin_editar($1,$2,$3)',[compraId,JSON.stringify({...compra,preco:101}),JSON.stringify(compra)]);
 await assert.rejects(db.query('select public.licin_editar($1,$2,$3)',[vendaId,JSON.stringify({...venda,quantidade:3}),JSON.stringify(venda)]),/Saldo insuficiente/);
 assert.equal((await list()).find(x=>x.id===compraId).dados.preco,101);
 assert.equal((await list()).find(x=>x.id===vendaId).dados.quantidade,1);

 const cdi={...novo,percentualCdi:100};
 await edit(cdi,novo);
 assert.equal((await list()).find(x=>x.id===id).dados.percentualCdi,100);
 await assert.rejects(edit({...cdi,percentualCdi:-1},cdi));
 await assert.rejects(edit({...cdi,percentualCdi:'100'},cdi));
 await assert.rejects(edit({...cdi,percentualCdi:100.001},cdi));

 const R=require('../renda-fixa.js');
 const agrupado=R.reaplicarCdb({...cdi,id},{tipo:'aporte',id:'lote-2',data:'2026-12-21',principal:50,vencimento:'2028-12-01',percentualCdi:105},{data:'2026-12-21',valorBruto:152});
 const {id:_,...agrupadoDb}=agrupado;
 await edit(agrupadoDb,cdi);
 const registro=(await list()).find(x=>x.id===id).dados;
 assert.equal(registro.historicoCdb.lotes.length,2);
 assert.equal(registro.principal,150);assert.equal(registro.valorBruto,152);
 await assert.rejects(edit({...registro,principal:50},registro));
 await assert.rejects(edit(cdi,registro));
 const semLote={...registro,historicoCdb:{...registro.historicoCdb,lotes:registro.historicoCdb.lotes.slice(1)},principal:50,data:'2026-12-21'};
 await assert.rejects(edit(semLote,registro));
 const parcial=R.reaplicarCdb({...registro,id},{tipo:'resgate',id:'resgate-1',data:'2026-12-22',valorBruto:30.5,valorLiquido:30.3,alocacoes:[{loteId:id,principal:30}]},{data:'2026-12-22',valorBruto:121.5});
 const {id:__,...parcialDb}=parcial;
 await edit(parcialDb,registro);
 assert.equal((await list()).find(x=>x.id===id).dados.principal,120);
 console.log('CDB: edição auditada, idempotente, validação e isolamento comprovados.');
 } finally { await db.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });
