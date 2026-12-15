const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs');
function lum(rgb){
 const v=rgb.match(/../g).map(s=>parseInt(s,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return .2126*v[0]+.7152*v[1]+.0722*v[2];
}
const css=fs.readFileSync('estilos.css','utf8');
test('escrita vinho contrasta com as superfícies claras sem alterar o fundo escuro',()=>{
 const light=css.match(/:root\[data-tema="claro"\]\s*\{([^}]+)\}/)[1];
 const get=k=>light.match(new RegExp('--'+k+': #(\\w{6})'))?.[1];
 for(const fg of ['texto-vinho','texto-secundario'])for(const bg of ['bg','panel','sidebar','subtle']){
   assert.ok(get(fg),fg+' não definido');
   assert.ok((lum(get(bg))+.05)/(lum(get(fg))+.05)>7,fg+' em '+bg);
 }
 const dark=css.match(/^:root\s*\{([^}]+)\}/)[1];
 assert.doesNotMatch(dark,/--texto-vinho:|--texto-secundario:/);
 assert.match(css,/\.text-link \{[^}]+color:\s*var\(--texto-vinho,var\(--destaque-vinho\)\)/);
});
