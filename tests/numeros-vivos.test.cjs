const {test}=require('node:test');
const assert=require('node:assert/strict');
let A;
try{A=require('../numeros-vivos.js');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;A={};}
test('odômetro muda unidade, dezena e centena; os centavos iguais ficam parados',()=>{
 const p=A.planejar('R$ 129,50','R$ 230,50');
 assert.deepEqual(p.filter(x=>x.duracao).sort((a,b)=>a.espera-b.espera).map(x=>[x.anterior,x.valor,x.espera,x.duracao]),[
   ['9','0',0,700],['2','3',700,700],['1','2',1400,700]
 ]);
});
test('lê da direita para a esquerda e lida com moeda, sinal, agrupamento e casas novas',()=>{
 const p=A.planejar('R$ 999,95','−R$ 1.000,05');
 assert.equal(p.map(x=>x.valor).join(''),'−R$ 1.000,05');
 const rolos=p.filter(x=>x.duracao).sort((a,b)=>a.espera-b.espera);
 assert.deepEqual(rolos.map(x=>x.anterior+x.valor),['90','90','90','90',' 1']);
 assert.ok(rolos.at(-1).espera+rolos.at(-1).duracao<=4200);
 for(const [a,b] of [['—','R$ 10'],['R$ 12,40','R$ 12,40']])assert.equal(A.planejar(a,b).some(x=>x.duracao),false);
});
test('a direção vem do valor inteiro de cada número e não da troca de cada dígito',()=>{
 const direcoes=(a,b)=>[...new Set(A.planejar(a,b).filter(p=>p.duracao).map(p=>p.direcao))];
 assert.deepEqual(direcoes('R$ 19,99','R$ 20,00'),['cima']);
 assert.deepEqual(direcoes('R$ 20,00','R$ 19,99'),['baixo']);
 assert.deepEqual(direcoes('+0,42%','−0,31%'),['baixo']);
 assert.deepEqual(direcoes('−0,42%','−0,31%'),['cima']);
 assert.deepEqual(direcoes('+R$ 10,00 · 2,4%','+R$ 11,00 · 2,3%'),['cima','baixo']);
});
