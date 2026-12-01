'use strict';

const { readFileSync, readdirSync, renameSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const normalizar = texto => texto.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();

const categorias = [
  ['Recuperação ou falência', /\b(recuperacao (judicial|extrajudicial)|falencia|liquidacao extrajudicial)\b/],
  ['Regulação ou negociação', /\b(suspensao (da |de |do )?(negociacao|registro de companhia aberta)|cancelamento (de|do) registro|intervencao (do banco central|da cvm))\b/],
  ['Crédito ou dívida', /\b(vencimento antecipado (da|do|das|dos|de)|inadimplemento (de|do|da)|default de)\b/],
  ['Oferta pública de aquisição', /\b(oferta publica de aquisicao de acoes|opa)\b/],
  ['Fusão ou incorporação', /\b(incorporacao|fusao|cisao)\b/],
  ['Operação afetada', /\b(interdicao|paralisacao|suspensao)\b.{0,45}\b(operacao|operacoes|producao|usina|mina|plataforma|unidade industrial)\b/],
];

function classificar(titulo) {
  if (typeof titulo !== 'string' || !titulo.trim()) return null;
  const termo = normalizar(titulo);
  // A descrição padrão do formulário não indica qual evento foi anunciado.
  if (termo === 'reorganizacao societaria incorporacao cisao ou fusao da companhia') return null;
  for (const [categoria, criterio] of categorias) {
    if (!criterio.test(termo)) continue;
    if (categoria === 'Oferta pública de aquisição' && !/\b(edital|leilao|resultado|homologacao|registro|protocolo|aditamento|laudo|lancamento|conclusao)\b/.test(termo)) continue;
    if (categoria === 'Fusão ou incorporação' && /\bsubsidiaria integral\b/.test(termo)) continue;
    return categoria;
  }
  return null;
}

function dataISO(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const data = new Date(texto + 'T00:00:00Z');
  return Number.isFinite(+data) && data.toISOString().slice(0, 10) === texto;
}

function linkCvm(texto) {
  try {
    const url = new URL(texto);
    return url.protocol === 'https:' && !url.username && !url.password &&
      (url.hostname === 'rad.cvm.gov.br' || url.hostname === 'www.rad.cvm.gov.br') &&
      /^\/ENET(?:CONSULTA)?\/frmDownloadDocumento\.aspx$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function montar(empresaBase, arquivos) {
  const empresasListado = new Set(Object.values(empresaBase.tickers));
  const nomes = new Map(Object.entries(empresaBase.empresas)
    .filter(([cnpj, empresa]) => empresasListado.has(cnpj) && empresa.nome)
    .map(([, empresa]) => [String(empresa.codigoCvm), empresa.nome]));
  const cobertura = arquivos.map(([, dados]) => dados.dadosAte).filter(dataISO).sort().at(-1);
  const geradoEm = arquivos.map(([, dados]) => dados.geradoEm).filter(dataISO).sort().at(-1);
  if (!cobertura || !geradoEm) throw new Error('Os comunicados não informam a última data coberta pela CVM.');
  const inicio = new Date(new Date(cobertura + 'T00:00:00Z').getTime() - 29 * 86400000).toISOString().slice(0, 10);
  const alertas = [];
  const vistos = new Set();

  for (const [codigo, arquivo] of arquivos) {
    const empresa = nomes.get(codigo);
    if (!empresa || !Array.isArray(arquivo.fatos)) continue;
    for (const item of arquivo.fatos) {
      if (!item || item.tipo !== 'Fato Relevante' || !dataISO(item.data) || item.data < inicio ||
          item.data > cobertura || !linkCvm(item.url)) continue;
      const categoria = classificar(item.titulo);
      if (!categoria) continue;
      const chave = codigo + '|' + item.data + '|' + normalizar(item.titulo).replace(/\bversao (?:em )?ingles$/, '').trim();
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      alertas.push({ empresa, categoria, titulo: item.titulo.trim(), data: item.data, url: item.url });
    }
  }
  alertas.sort((a, b) => b.data.localeCompare(a.data) || a.empresa.localeCompare(b.empresa, 'pt-BR') || a.titulo.localeCompare(b.titulo, 'pt-BR'));
  return { geradoEm, dadosAte: cobertura, desde: inicio, alertas: alertas.slice(0, 24) };
}

function executar(raiz = join(__dirname, '..')) {
  const ler = arquivo => JSON.parse(readFileSync(arquivo, 'utf8'));
  const dados = join(raiz, 'dados');
  const comunicados = join(dados, 'comunicados');
  const arquivos = readdirSync(comunicados).filter(n => /^\d+\.json$/.test(n))
    .map(n => [n.slice(0, -5), ler(join(comunicados, n))]);
  const resultado = montar(ler(join(dados, 'empresas.json')), arquivos);
  const destino = join(dados, 'alertas-mercado.json');
  const temporario = destino + '.tmp';
  writeFileSync(temporario, JSON.stringify(resultado) + '\n', 'utf8');
  renameSync(temporario, destino);
  console.log(resultado.alertas.length + ' alertas do mercado; cobertura até ' + resultado.dadosAte + '.');
}

if (require.main === module) executar();
module.exports = { classificar, montar, linkCvm };
