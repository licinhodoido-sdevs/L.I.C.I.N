const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const code=readFileSync(require.resolve('../app.js'),'utf8');
const R=require('../renda-fixa.js');
const bloco=(inicio,fim)=>code.slice(code.indexOf(inicio),code.indexOf(fim,code.indexOf(inicio)));
const cdb={id:'cdb-teste',classe:'renda_fixa',produto:'CDB',emissor:'Banco teste',data:'2026-12-01',principal:100,valorBruto:102,dataValor:'2026-12-20',vencimento:'2028-12-01',finalidade:'caixa_tatico',percentualCdi:100};
test('edição preenche os dados do CDB existente e mantém a categoria',()=>{
 let edicao=null, focado=null;
 const campos={};
 for(const n of ['classe','ticker','tipo','data','quantidade','preco','taxas','emissor','aplicacaoData','principal','valorBruto','dataValor','vencimento','finalidadeCdb','percentualCdi'])campos[n]={value:'',focus(){focado=n}};
 const elementos={};
 const $=n=>elementos[n]??=(n==='operacao'?{showModal(){}}:{});
 const formulario={reset(){}};
 const registrar={};
 const nuvem={conectado:true};
 const diaLocal={format:()=> '2026-12-24'};
 const selecionarClasse=()=>{};
 const LicinRendaFixa=R;
 const fn=new Function('campos','formulario','registrar','nuvem','diaLocal','$','selecionarClasse','LicinRendaFixa','original',`
 let edicao=null;
 ${bloco('  function criarCdb(', '  function previaCdb(')}
 ${bloco('  function abrirOperacao(', "  document.querySelector('[data-novo]')")}
 ${bloco('  function criarOperacao(', "  formulario.addEventListener('submit'")}
 abrirOperacao(original);
 if(campos.classe.value !== 'renda_fixa') return null;
 const dados = {get:n=>campos[n].value};
 return criarOperacao(dados);
 `);
 const novo=fn(campos,formulario,registrar,nuvem,diaLocal,$,selecionarClasse,LicinRendaFixa,cdb);
 assert.equal(campos.classe.value,'renda_fixa');
 assert.equal(campos.classe.disabled,true);
 assert.equal(focado,'emissor');
 assert.equal(Number(campos.percentualCdi.value),100);
 assert.deepEqual(novo,Object.fromEntries(Object.entries(cdb).filter(([k])=>k!=='id')));
});

test('botão de editar localiza CDB no histórico e na lista de renda fixa',()=>{
 const handlers={}; const abertas=[];
 const $=nome=>({addEventListener:(tipo,fn)=>handlers[nome]=fn});
 const dados={acoes:[{id:'acao-teste',classe:'acao'}],rendaFixa:[cdb]};
 const abrirOperacao=op=>abertas.push(op);
 const inicio=code.indexOf("  $('historico').addEventListener('click'");
 const fim=code.indexOf("  $('operacao').addEventListener('cancel'",inicio);
 const movimentos=[]; const registrar=new Function('$','dados','abrirOperacao','abrirMovimentoCdb',code.slice(inicio,fim));
 registrar($,dados,abrirOperacao,(op,tipo)=>movimentos.push({op,tipo}));
 const clicar=id=>({target:{closest:sel=>sel==='[data-editar]'?({dataset:{editar:id}}):null}});
 handlers.historico(clicar(cdb.id));
 assert.deepEqual(abertas,[cdb]);
 assert.equal(typeof handlers['renda-fixa'],'function');
 handlers['renda-fixa'](clicar(cdb.id));
 assert.deepEqual(abertas,[cdb,cdb]);
 handlers.historico(clicar('acao-teste'));
 assert.deepEqual(abertas.at(-1),dados.acoes[0]);
 handlers['renda-fixa']({target:{closest:sel=>sel==='[data-cdb-mov]'?({dataset:{cdbId:cdb.id,cdbMov:'aporte'}}):null}});
 assert.deepEqual(movimentos,[{op:cdb,tipo:'aporte'}]);
});

test('formulário de novo aporte atualiza o mesmo registro e guarda taxa do lote',()=>{
 const original={...cdb,principal:2800,valorBruto:2800.96,data:'2026-12-22',dataValor:'2026-12-22'};
 const dados=new Map(Object.entries({data:'2026-12-23',saldoBruto:'6800.96',principal:'4000',vencimento:'2028-12-01',percentualCdi:'105'}));
 const inicio=code.indexOf('  function criarMovimentoCdb(');
 const fim=code.indexOf('  function abrirMovimentoCdb(',inicio);
 assert.ok(inicio>=0&&fim>inicio,'função de movimento precisa existir');
 const fn=new Function('LicinRendaFixa','original','tipo','dados','id',code.slice(inicio,fim)+';return criarMovimentoCdb(original,tipo,dados,id);');
 const novo=fn(R,original,'aporte',dados,'novo-lote');
 assert.equal(novo.id,original.id);
 assert.equal(novo.principal,6800);assert.equal(novo.valorBruto,6800.96);
 assert.equal(novo.historicoCdb.lotes[1].percentualCdi,105);
});
