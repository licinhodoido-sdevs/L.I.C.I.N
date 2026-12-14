const test=require('node:test'), assert=require('node:assert/strict');
const {lerRetorno, criarApi}=require('../recuperar.js');
const pagina='https://licin.example/L.I.C.I.N/';
test('aceita só retorno de recuperação e retira tokens e erro da URL',()=>{
 const r=lerRetorno(pagina+'#access_token=abc.def.ghi&refresh_token=segredo&type=recovery');
 assert.deepEqual(r,{tipo:'recovery',token:'abc.def.ghi',limpa:pagina});
 assert.equal(lerRetorno(pagina+'#ativos'),null);
 assert.equal(lerRetorno(pagina+'#access_token=abc.def.ghi&type=signup').token,undefined);
 assert.equal(lerRetorno(pagina+'#error=access_denied&error_code=otp_expired&error_description=texto').tipo,'expirado');
});
test('só envia o e-mail para recover; manda a senha somente no PUT autenticado',async()=>{
 const acoes=[];
 const api=criarApi({projeto:'https://demo.supabase.co',chave:'publishable',pagina,fetcher:async(url,op)=>{
   acoes.push({url:new URL(url),op});return Response.json(op.method==='GET'?{id:'abc',email:'a@example.org'}:{});
 }});
 await api.pedir(' a@example.org ');
 assert.equal(acoes[0].url.pathname,'/auth/v1/recover');
 assert.equal(acoes[0].url.searchParams.get('redirect_to'),pagina);
 assert.deepEqual(JSON.parse(acoes[0].op.body),{email:'a@example.org'});
 assert.equal(await api.confirmar('abc.def.ghi'),'a@example.org');
 await api.atualizar('abc.def.ghi','exemplo-de-senha-123');
 assert.equal(acoes[1].op.body,undefined);
 assert.equal(acoes[2].url.pathname,'/auth/v1/user');
 assert.equal(acoes[2].op.method,'PUT');
 assert.equal(acoes[2].op.headers.Authorization,'Bearer abc.def.ghi');
 assert.equal(acoes[2].op.redirect,'error');
});
test('não envia senha curta e não reutiliza link inválido',async()=>{
 let chamadas=0;
 const api=criarApi({projeto:'https://demo.supabase.co',chave:'publishable',pagina,fetcher:async()=>{
   chamadas++;return Response.json({error_code:'bad_jwt'},{status:401});
 }});
 await assert.rejects(api.confirmar('inválido'),/inválido|expirado/i);
 assert.equal(chamadas,0);
 await assert.rejects(api.confirmar('abc.def.ghi'),/inválido|expirou/i);
 await assert.rejects(api.atualizar('abc.def.ghi','curta'),/8 caracteres/);
 assert.equal(chamadas,1);
});
