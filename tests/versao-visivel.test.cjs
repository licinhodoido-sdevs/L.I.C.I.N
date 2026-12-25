const fs=require('node:fs'),assert=require('node:assert/strict'),{test}=require('node:test');
test('versão exibida e versão do script principal correspondem ao VERSION',()=>{
 const versao=fs.readFileSync('VERSION','utf8').trim();
 assert.match(versao,/^\d+\.\d+\.\d+$/);
 const html=fs.readFileSync('index.html','utf8');
 const label=html.match(/<span class="versao" aria-label="Versão ([\d.]+)">v([\d.]+)<\/span>/);
 assert.ok(label,'rótulo de versão ausente');
 assert.equal(label[1],versao);
 assert.equal(label[2],versao);
 assert.equal(html.match(/src="app\.js\?v=([\d.]+)"/)?.[1],versao);
});
