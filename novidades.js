(function(raiz){
  'use strict';
  const doc = e => typeof e?.titulo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.data) && /^https:\/\/(?:[\w-]+\.)*cvm\.gov\.br\//i.test(e.url);
  function destaqueProvento(titulo) {
    const termos = String.raw`\b(?:dividendos?|proventos?|jscp|jcp|juros sobre (?:o )?capital proprio)\b`;
    const provento = new RegExp(termos);
    const interrupcao = new RegExp(String.raw`\b(cancelamento|suspensao) d(?:e|a|o|os|as) (?:pagamento (?:d(?:e|o|a|os|as) )?)?`+termos);
    for (const parte of titulo.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split('||')) {
      if (!provento.test(parte)) continue;
      if (/\b(?:proposta|proposicao|intencao|sem cancelamento|sem suspensao|nao (?:houve|havera))\b/.test(parte)) continue;
      const houveInterrupcao = interrupcao.exec(parte);
      if (houveInterrupcao) return houveInterrupcao[1] === 'cancelamento' ? 'Cancelamento de pagamento' : 'Suspensão de pagamento';
      if (/\breducao (?:d[eo]s? )?(?:dividendos?|proventos?|jscp|jcp)\b/.test(parte)) return 'Redução de provento';
      if (/\b(?:alteracao|antecipacao|adiamento|retificacao|atualizacao)\b.{0,28}\b(?:data|cronograma) d(?:e|o|a|os|as) (?:pagamento(?:s)?|distribuicao)\b/.test(parte)) return 'Alteração de pagamento';
      if (/\b(?:alteracao|retificacao|correcao|mudanca)\b.{0,24}\bdata[ -](?:com|base)\b/.test(parte)) return 'Mudança na data de direito';
      if (/\b(?:retificacao|correcao)\b.{0,30}\bvalor por acao\b/.test(parte)) return 'Correção de valor por ação';
      if (/\b(?:dividendos? extraordinarios?|distribuicao extraordinaria de dividendos?|pagamento de dividendos? de forma extraordinaria)\b/.test(parte)) return 'Dividendo extraordinário';
    }
  }
  function listar(emitentes, hoje) {
    const piso = new Date(Date.parse(hoje+'T12:00:00Z') - 30*86400000).toISOString().slice(0,10);
    const encontrados = new Map();
    for (const {ticker,docs} of emitentes) {
      for (const e of [...(docs?.divulgacoes ?? []), ...(docs?.releases ?? []), ...(docs?.fatos ?? [])]) {
        if (!doc(e) || e.data < piso || e.data > hoje || encontrados.has(e.url)) continue;
        const destaque = destaqueProvento(e.titulo);
        encontrados.set(e.url,{...e,ticker,id:e.url,...(destaque ? {destaqueProvento:destaque} : {})});
      }
    }
    return [...encontrados.values()].sort((a,b)=>b.data.localeCompare(a.data) || a.titulo.localeCompare(b.titulo));
  }
  async function carregar(ativos, hoje) {
    const obter = async caminho => {
      const r = await fetch(caminho, { credentials:'omit', signal:AbortSignal.timeout(8000) });
      if(!r.ok) throw new Error('Base pública indisponível');
      return r.json();
    };
    const base = await obter('dados/empresas.json');
    const codigos = new Map();
    for (const ticker of ativos) {
      const codigo = String(base.empresas?.[base.tickers?.[ticker]]?.codigoCvm ?? '');
      if (/^\d{1,8}$/.test(codigo) && !codigos.has(codigo)) codigos.set(codigo,ticker);
    }
    const r = await Promise.allSettled([...codigos].map(async ([codigo,ticker]) =>
      ({ticker,docs:await obter('dados/comunicados/'+codigo+'.json')})));
    return { itens:listar(r.filter(p=>p.status==='fulfilled').map(p=>p.value),hoje),
      parcial:r.some(p=>p.status==='rejected') || !codigos.size };
  }
  const api = Object.freeze({listar,carregar});
  if(typeof module==='object' && module.exports) module.exports=api;
  else raiz.LicinNovidades=api;
})(globalThis);
