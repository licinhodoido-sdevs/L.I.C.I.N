const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const code=fs.readFileSync(require.resolve('../app.js'),'utf8'),html=fs.readFileSync(require.resolve('../index.html'),'utf8'),nuvem=fs.readFileSync(require.resolve('../nuvem.js'),'utf8');
const R=require('../renda-fixa.js');
const a={id:'a',classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',data:'2026-12-22',dataValor:'2026-12-22',principal:2800,valorBruto:2800.96,vencimento:'2028-12-12'};
const b={...a,id:'b',data:'2026-12-23',dataValor:'2026-12-23',principal:4000,valorBruto:6800.96};
test('a tabela abre conciliação explícita, não vincula ao clicar Editar',()=>{
 const handlers={},chamadas=[];
 const $=nome=>({addEventListener:(tipo,fn)=>handlers[nome]=fn});
 const dados={acoes:[],rendaFixa:[a,b]};
 const inicio=code.indexOf("  $('historico').addEventListener('click'"),fim=code.indexOf("  $('operacao').addEventListener('cancel'",inicio);
 const registrar=new Function('$','dados','abrirOperacao','abrirMovimentoCdb','abrirVinculoCdb','abrirCorrecaoCdb',code.slice(inicio,fim));
 registrar($,dados,()=>{},()=>{},op=>chamadas.push(op),()=>{});
 handlers['renda-fixa']({target:{closest:s=>s==='[data-cdb-vincular]'?{dataset:{cdbVincular:'a'}}:null}});
 assert.deepEqual(chamadas,[a]);assert.match(html,/id="form-cdb-vinculo"/);assert.match(html,/name="confirmarVinculo"/);
});
test('Editar em movimento agrupado abre a correção individual',()=>{
 const handlers={},chamadas=[],c=R.vincularCdbs(a,b);
 const $=nome=>({addEventListener:(tipo,fn)=>handlers[nome]=fn});
 const inicio=code.indexOf("  $('historico').addEventListener('click'"),fim=code.indexOf("  $('operacao').addEventListener('cancel'",inicio);
 new Function('$','dados','abrirOperacao','abrirMovimentoCdb','abrirVinculoCdb','abrirCorrecaoCdb',code.slice(inicio,fim))($,{acoes:[],rendaFixa:[c]},()=>{},()=>{},()=>{},(op,id)=>chamadas.push([op,id]));
 handlers.historico({target:{closest:s=>s==='[data-cdb-corrigir]'?{dataset:{cdbCorrigir:'b',cdbId:'a'}}:null}});
 assert.deepEqual(chamadas,[[c,'b']]);assert.match(html,/name="tipoCorrecao"/);
 assert.match(nuvem,/licin_vincular_cdb/);assert.match(nuvem,/licin_corrigir_movimento_cdb/);
});
