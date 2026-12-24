(function(raiz){
  'use strict';
  const refe = new Map(), fech = new Map();
  // Troca de código efetiva em 18/11/2024, sem mudança do tipo de ação.
  const isa = {TRPL3:'ISAE3',TRPL4:'ISAE4'};
  function tickerFechamento(ticker,data){
    return data>='2024-11-18'&&Object.hasOwn(isa,ticker)?isa[ticker]:ticker;
  }
  // O aviso aos acionistas da Automob fixa 29/05/2025 como o primeiro
  // pregão do grupamento 50:1. Uma baixa do dia seguinte pode ser a data
  // operacional do extrato; alinhar apenas a quantidade usada no gráfico.
  function alinharEventosCotacao(operacoes){
    return operacoes.map(op=>{
      if(op.classe==='evento_acao'&&op.tipo==='grupamento'&&op.ticker==='AMOB3'&&
        op.data==='2025-05-30'&&Number.isFinite(op.quantidadeAnterior)&&op.quantidadeAnterior>0&&
        Number.isFinite(op.quantidadePosterior)&&Math.abs(op.quantidadeAnterior/50-op.quantidadePosterior)<1e-8)
        return {...op,data:'2025-05-29'};
      return op;
    });
  }
  function indiceCarteira(serie){
    const inicio=serie.findIndex(p=>p.valor>0&&!p.situacao);
    const base=serie.map((p,i)=>i<inicio||inicio<0?{...p,valor:null}:p.situacao?{...p,valor:null}:p);
    return raiz.LicinRentabilidade.carteira(base).map((p,i)=>({...p,situacao:serie[i].situacao??(p.indice==null?'sem-base':null)}));
  }
  function carregar(cache,caminho) {
    if (!cache.has(caminho)) {
      const promise=fetch(caminho,{credentials:'omit',signal:AbortSignal.timeout(10000)})
        .then(r=>{if(!r.ok)throw new Error('Histórico indisponível');return r.json();})
        .catch(e=>{cache.delete(caminho);throw e;});
      cache.set(caminho,promise);
    }
    return cache.get(caminho);
  }
  const classes = [['todas','Carteira inteira'],['acao','Ações'],['renda_fixa','Renda fixa'],
    ['fii','FIIs'],['cripto','Criptomoedas'],['etf','ETFs de renda variável'],['bdr','BDRs']];
  function classeOp(op){return op.segmento==='etf_rf'?'renda_fixa':op.segmento??'acao';}
  function categorias({acoes=[]}={}){
    return classes.filter(([id],i)=>i<5||acoes.some(o=>o.classe==='acao'&&classeOp(o)===id));
  }
  const soma=(rs,chave)=>rs.reduce((s,r)=>s+(r[chave]??0),0);
  function pontosB3(datas,acoes,proventos,precos){
    const alinhadas=alinharEventosCotacao(acoes);
    const operacoes=acoes.filter(op=>op.classe==='acao');
    let anterior='';
    return datas.map(data=>{
      const saldos=raiz.LicinCarteira.calcular(alinhadas.filter(o=>o.data<=data),{}, {permitirSemCotacao:true}).posicoes.filter(p=>p.quantidade>0);
      const precificar=p=>precos.get(tickerFechamento(p.ticker,data)+data);
      const valor=saldos.some(p=>precificar(p)==null)?null:saldos.reduce((s,p)=>s+p.quantidade*precificar(p),0);
      const fluxo=operacoes.filter(o=>o.data>anterior&&o.data<=data).reduce((s,o)=>s+(o.tipo==='compra'?1:-1)*o.quantidade*o.preco,0);
      const creditos=soma(proventos.filter(o=>o.data>anterior&&o.data<=data),'valorRecebido');
      anterior=data;
      return {data,valor,fluxo,proventos:creditos};
    });
  }
  function pontosCripto(datas,ops,precos){
    let anterior='';
    return datas.map(data=>{
      const saldos=raiz.LicinCripto.saldosHistorico(ops.filter(o=>o.data<=data));
      let valor=0;
      for(const [moeda,q] of Object.entries(saldos)){
        if(Number(q)===0)continue;
        const cot=precos.get(moeda+data);
        if(Number(q)<0||!Number.isFinite(cot)||cot<=0){valor=null;break;}
        valor+=Number(q)*cot;
      }
      const fluxo=ops.filter(o=>o.data>anterior&&o.data<=data).reduce((s,o)=>s+(o.tipo==='compra'?1:-1)*Number(o.total),0);
      anterior=data;
      return {data,valor,fluxo};
    });
  }
  function pontosCdb(datas,ops){
    let anterior='';
    return datas.map(data=>{
      const abertas=ops.filter(o=>o.data<=data);
      const valores=abertas.map(o=>o.historicoCdb?raiz.LicinRendaFixa.saldoCdbNaData(o,data):o.dataValor===data?o.valorBruto:o.data===data?o.principal:null);
      const valor=valores.some(v=>!Number.isFinite(v))?null:valores.reduce((s,v)=>s+v,0);
      const fluxo=ops.reduce((s,o)=>{if(o.historicoCdb){const f=raiz.LicinRendaFixa.fluxosCdb(o,anterior,data); return s+f.aportes-f.resgates;}return s+(o.data>anterior&&o.data<=data?o.principal:0);},0);
      anterior=data;
      return {data,valor,fluxo};
    });
  }
  function curvasCategorias({datas,acoes,proventos,criptos,rendaFixa,precos,precosCripto,categoria,comProventos,historicoCriptoOk=true}){
    const selecionada=categoria==='todas';
    const negociacoes=acoes.filter(o=>o.classe==='acao');
    const creditos=comProventos?proventos.filter(raiz.LicinRecebidos.valido):[];
    const componentes=[];
    const faliu=new Set();
    for(const [id,nome] of classes){
      if(!selecionada&&id!==categoria)continue;
      if(!['todas','cripto'].includes(id)){
        const compras=negociacoes.filter(o=>classeOp(o)===id);
        if(compras.length){
          const tickers=new Set(compras.flatMap(o=>[o.ticker,tickerFechamento(o.ticker,'9999')]));
          const operacoes=acoes.filter(o=>o.classe==='acao'?classeOp(o)===id:o.classe==='evento_acao'&&(tickers.has(o.ticker)||tickers.has(o.destino)));
          componentes.push({nome,pontos:pontosB3(datas,operacoes,creditos.filter(o=>tickers.has(o.ticker)),precos)});
        }
        if(id==='renda_fixa'&&rendaFixa.length)componentes.push({nome:'Renda fixa (CDB)',pontos:pontosCdb(datas,rendaFixa),cdb:true});
      }
      if(id==='cripto'){
        if(!historicoCriptoOk)faliu.add(nome);
        for(const moeda of new Set(criptos.map(o=>o.moeda))){
          componentes.push({nome,pontos:pontosCripto(datas,criptos.filter(o=>o.moeda===moeda),precosCripto)});
        }
      }
    }
    if(selecionada&&creditos.some(c=>!negociacoes.some(o=>o.ticker===c.ticker||tickerFechamento(o.ticker,c.data)===c.ticker))){
      faliu.add('Proventos sem ativo no histórico');
    }
    // CDB sem preço diário: no filtro isolado, compara apenas os pontos observados.
    if(componentes.length===1&&componentes[0].cdb){
      const ps=componentes[0].pontos;
      let fluxo=0;const validos=[];
      for(const p of ps){fluxo+=p.fluxo;if(p.valor!=null){validos.push({...p,fluxo,situacao:p.valor>0?null:'sem-posicao'});fluxo=0;}}
      if(ps.some(p=>p.valor==null))faliu.add(componentes[0].nome);
      const indice=new Map(indiceCarteira(validos).map(p=>[p.data,p]));
      return {carteira:datas.map(data=>indice.get(data)??{data,indice:null,situacao:'sem-cotacao'}),parciais:[...faliu],soDatasObservadas:true};
    }
    const coberturaGlobal = faliu.size === 0;
    // Para cada intervalo, só usa componentes observados nas duas pontas.
    // Nunca compara o saldo parcial de um dia com o saldo completo do outro.
    let capital=1,resultadoAcumulado=0,antesAtivo=false;
    const carteira=datas.map((data,i)=>{
      const hoje=componentes.map(c=>c.pontos[i]);
      const ontem=i?componentes.map(c=>c.pontos[i-1]):[];
      const validos=componentes.map((c,j)=>{
        const h=hoje[j],a=ontem[j];
        const tem=h.valor!==null&&(!i||a.valor!==null);
        if(!tem)faliu.add(c.nome);
        return tem?{h,a}:null;
      }).filter(Boolean);
      const atual=validos.reduce((s,c)=>s+c.h.valor,0), anterior=validos.reduce((s,c)=>s+(c.a?.valor??0),0);
      const ativo=atual>0||anterior>0;
      let indice=null,situacao=ativo?null:hoje.some(p=>p.valor===null)?'sem-cotacao':'sem-posicao';
      if(ativo){
        if(anterior>0){
          const liquido=validos.reduce((s,c)=>s+c.h.valor-c.h.fluxo+(c.h.proventos??0),0);
          if(liquido>0){capital*=liquido/anterior;resultadoAcumulado+=liquido-anterior;indice=capital;}
        }else{
          if(!antesAtivo)capital=1;
          indice=capital;
        }
      }
      antesAtivo=ativo;
      return {data,indice,situacao,resultadoAcumulado,
        coberturaCompleta:coberturaGlobal&&componentes.length>0&&validos.length===componentes.length};
    });
    return {carteira,parciais:[...faliu]};
  }
  const velas = new Map();
  async function cotacoesCripto(moedas,de,ate){
    const precos=new Map(), dia=86400000, inicio=Date.parse(de), fim=Date.parse(ate);
    // Só pede dados públicos de mercado, nunca operações, valores ou identidade.
    await Promise.all(moedas.map(async moeda=>{
      if(!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(moeda))return;
      for(let t=inicio;t<=fim;t+=365*dia){
        const fimLote=Math.min(fim+dia,t+365*dia);
        const url=new URL('https://data-api.binance.vision/api/v3/klines');
        url.search=new URLSearchParams({symbol:moeda+'BRL',interval:'1d',startTime:String(t),endTime:String(fimLote-1),limit:'365'}).toString();
        try{
          const linhas=await carregar(velas,url.href);
          if(!Array.isArray(linhas))throw new Error('Velas inválidas');
          linhas.forEach(linha=>{
            if(!Array.isArray(linha))return;
            const ms=Number(linha[0]), v=Number(linha[4]), fechou=Number(linha[6]);
            if(Number.isFinite(ms)&&ms>=t&&ms<fimLote&&Number.isFinite(fechou)&&fechou<Date.now()&&Number.isFinite(v)&&v>0){
              precos.set(moeda+new Date(ms).toISOString().slice(0,10),v);
            }
          });
        }catch{/* Mostrar lacuna se o mercado não tiver preços para o par. */}
      }
    }));
    return precos;
  }
  async function montar({acoes,proventos,de,ate,criptos=[],rendaFixa=[],categoria='acao',comProventos=true,historicoCriptoOk=true}) {
    const anos=Array.from({length:Number(ate.slice(0,4))-Number(de.slice(0,4))+1},(_,i)=>String(Number(de.slice(0,4))+i));
    const rel=await Promise.all(anos.map(a=>carregar(refe,'dados/referencias/'+a+'.json')));
    const fatia=(nome)=>rel.flatMap(a=>a[nome]??[]).filter(([data])=>data>=de&&data<=ate);
    const cdiDias=fatia('cdi'), ifixDias=fatia('ifix');
    const ateComum=[cdiDias.at(-1)?.[0],ifixDias.at(-1)?.[0],ate].filter(Boolean).sort()[0];
    const ibovDias=fatia('ibov');
    const ibov=ibovDias.filter(([data])=>data<=ateComum).map(([data,indice])=>({data,indice}));
    const extras=categoria==='renda_fixa'?rendaFixa.flatMap(o=>o.historicoCdb?[...o.historicoCdb.lotes,...o.historicoCdb.saldos,...o.historicoCdb.resgates].map(x=>x.data):[o.data,o.dataValor]).filter(d=>d>=de&&d<=ateComum):[];
    const datas=[...new Set([...ibov.map(p=>p.data),...extras])].sort();
    const juntar=pts=>{
      const m=new Map(pts.map(p=>[p.data,p.indice]));
      return datas.map(data=>({data,indice:m.get(data)??null}));
    };
    const referencias=[
      {nome:'CDI',pontos:juntar(raiz.LicinRentabilidade.cdi(fatia('cdi').map(([data,taxa])=>({data,taxa}))))},
      {nome:'Ibovespa',pontos:juntar(ibov)},
      {nome:'IFIX',pontos:juntar(fatia('ifix').map(([data,indice])=>({data,indice})))},
    ];
    const padrao=/^[A-Z][A-Z0-9]{3}[0-9]{1,2}$/;
    const originais=(categoria==='todas'?acoes:acoes.filter(o=>o.classe==='evento_acao'&&categoria==='acao'||classeOp(o)===categoria)).flatMap(op=>[op.ticker,op.destino]).filter(t=>padrao.test(t));
    const tickers=[...new Set(originais.flatMap(t=>[t,tickerFechamento(t,ate)]))];
    const precos = new Map();
    const prefixos=[...new Set(tickers.map(t=>t[0]))];
    const moedas=categoria==='todas'||categoria==='cripto'?[...new Set(criptos.filter(o=>o.data<=ateComum).map(o=>o.moeda))]:[];
    const leituraCripto=cotacoesCripto(moedas,de,ateComum);
    await Promise.all(anos.flatMap(a=>prefixos.map(pref=>{
      const caminho='dados/fechamentos/'+a+'/'+pref+'.gz.b64';
      if(!fech.has(caminho)){
        const pacote=fetch(caminho,{credentials:'omit',signal:AbortSignal.timeout(10000)})
          .then(r=>{if(!r.ok)throw new Error('Fechamento indisponível');return r.text();})
          .then(b64=>new Response(new Blob([Uint8Array.from(atob(b64),l=>l.charCodeAt(0))]).stream()
            .pipeThrough(new DecompressionStream('gzip'))).json())
          .catch(e=>{fech.delete(caminho);throw e;});
        fech.set(caminho,pacote);
      }
      return fech.get(caminho).then(pacote=>{
        for(const ticker of tickers.filter(t=>t[0]===pref))for(const [data,centavos] of pacote[ticker]??[])
          precos.set(ticker+data,centavos/100);
      }).catch(()=>{});
    })));
    const precosCripto=await leituraCripto;
    const {carteira,parciais,soDatasObservadas}=curvasCategorias({datas,acoes,proventos,criptos,rendaFixa,precos,precosCripto,categoria,comProventos,historicoCriptoOk});
    const chamada=classes.find(([id])=>id===categoria)?.[1]??'Carteira';
    const nome=parciais.length?chamada+' (parcial)':chamada;
    const series=[{nome,pontos:carteira},...referencias];
    const observadas=new Set(carteira.filter(p=>p.indice!=null).map(p=>p.data));
    if(soDatasObservadas&&observadas.size>=2)for(const s of series)s.pontos=s.pontos.filter(p=>observadas.has(p.data));
    return {series,parciais,soDatasObservadas,ateReferencia:ibovDias.at(-1)?.[0]??null};
  }
  raiz.LicinCompararCarteira=Object.freeze({montar,tickerFechamento,indiceCarteira,alinharEventosCotacao,categorias,curvasCategorias});
})(globalThis);
