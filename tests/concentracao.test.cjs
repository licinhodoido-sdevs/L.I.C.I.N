const test=require('node:test'),assert=require('node:assert/strict');
const {agrupar}=require('../concentracao.js');
const base=require('../dados/empresas.json');
const p=(ticker,valor,segmento)=>({ticker,valor,segmento,quantidade:10,custo:1});
test('TAEE3, TAEE4 e TAEE11 somam pelo CNPJ, sem misturar companhias diferentes',()=>{
 const r=agrupar([p('TAEE3',100),p('TAEE4',200),p('TAEE11',300),p('ISAE4',400)],base,'empresa');
 assert.equal(r.total,1000);
 assert.deepEqual(r.grupos.map(g=>[g.nome,g.valor,g.tickers]),[
  ['Taesa',600,['TAEE3','TAEE4','TAEE11']],['ISA Energia',400,['ISAE4']]
 ]);
});
test('normaliza participações no mesmo setor usando só classificações conhecidas',()=>{
 const r=agrupar([p('TAEE11',50),p('CMIG4',150),p('ITUB4',25),p('BBAS3',25),p('CXSE3',80),p('BBSE3',20),
  p('NOVA3',25),p('B5P211',100,'etf_rf'),{...p('WEGE3',200),quantidade:0}],base,'setor');
 assert.deepEqual(r.grupos.map(g=>[g.nome,g.valor]),[
 ['Energia elétrica',200],['ETF de renda fixa',100],['Seguradoras e corretoras',100],['Bancos',50],['Sem setor cadastrado',25]]);
 assert.equal(r.total,475);
});
test('uma posição sem preço não pode produzir porcentagens da carteira inteira',()=>{
 const r=agrupar([p('TAEE11',null),p('ISAE4',200)],base,'empresa');
 assert.equal(r.incompleto,true);
 assert.equal(r.total,null);
 assert.deepEqual(r.grupos,[]);
});
