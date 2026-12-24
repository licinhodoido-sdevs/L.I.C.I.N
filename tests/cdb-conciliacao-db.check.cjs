const {PGlite}=require(process.env.PGLITE_PATH);
const fs=require('node:fs'), assert=require('node:assert/strict'), R=require('../renda-fixa.js');
(async()=>{
 const db=new PGlite(), dono='11111111-1111-4111-8111-111111111111', outro='22222222-2222-4222-8222-222222222222';
 const id1='11111111-1111-4111-8111-000000000001',id2='11111111-1111-4111-8111-000000000002';
 function dados(x){const {id,...d}=x;return d;}
 const a={id:id1,classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',data:'2026-12-22',principal:2800,valorBruto:2800.96,dataValor:'2026-12-22',vencimento:'2028-12-12',percentualCdi:100};
 const b={...a,id:id2,data:'2026-12-23',dataValor:'2026-12-23',principal:4000,valorBruto:6800.96,percentualCdi:105};
 const novo=R.vincularCdbs(a,b);
 try {
 await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('${dono}'),('${outro}');create function auth.uid() returns uuid language sql stable as 'select nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';grant usage on schema auth to authenticated,anon;`);
 for(const f of ['carteira','edicao','importacao-b3','proventos-recebidos','segmentos-b3','segmentos-b3-ticker','caixa-tatico-cdb','proventos-reembolso','cdb-historico','cdb-conciliacao'])if(fs.existsSync('supabase/'+f+'.sql'))await db.exec(fs.readFileSync('supabase/'+f+'.sql','utf8'));
 const who=x=>db.exec(`reset role;set role authenticated;set "request.jwt.claim.sub"='${x}';`);
 const inserir=x=>db.query('select public.licin_registrar($1,$2)',[x.id,dados(x)]);
 const vincular=(n=novo,origem=b)=>db.query('select public.licin_vincular_cdb($1,$2,$3,$4,$5)',[a.id,origem.id,dados(a),dados(origem),dados(n)]);
 const listar=async()=>(await db.query('select id,dados from public.licin_listar()')).rows;
 await who(dono);await inserir(a);await inserir(b);
 assert.equal((await listar()).length,2);
 await who(outro);await assert.rejects(vincular());assert.equal((await listar()).length,0);
 await who(dono);await assert.rejects(vincular({...novo,valorBruto:9000}));assert.equal((await listar()).length,2);
 await vincular();await vincular();
 assert.deepEqual(await listar(),[{id:id1,dados:dados(novo)}]);
 assert.deepEqual((await db.query('select dados from licin_privado.registros where id=$1',[id2])).rows,[{dados:dados(b)}]);
 await assert.rejects(db.query('select public.licin_editar($1,$2,$3)',[id2,dados({...b,valorBruto:1}),dados(b)]));
 const corrigido=R.corrigirMovimentoCdb(novo,id2,{tipo:'resgate',id:id2,data:b.data,valorBruto:1000,valorLiquido:999.90,alocacoes:[{loteId:id1,principal:1000}]},{data:b.data,valorBruto:1800.96});
 const corrigir=(x=corrigido,esperado=novo)=>db.query('select public.licin_corrigir_movimento_cdb($1,$2,$3,$4)',[id1,id2,dados(esperado),dados(x)]);
 await who(outro);await assert.rejects(corrigir());
 await who(dono);await assert.rejects(corrigir({...corrigido,emissor:'Banco alterado'}));
 await corrigir();await corrigir();
 assert.deepEqual(await listar(),[{id:id1,dados:dados(corrigido)}]);
 const audit=(await db.query('select anterior,novo from public.licin_listar_edicoes($1)',[id1])).rows;
 assert.equal(audit.length,2);assert(audit.some(x=>JSON.stringify(x.anterior)===JSON.stringify(dados(novo))||x.anterior.principal===6800));
 await assert.rejects(corrigir({...corrigido,valorBruto:0}));
 console.log('CDB conciliação: saldo único, fonte preservada, propriedade, idempotência, correção auditada.');
 }finally{await db.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
