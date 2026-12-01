#!/usr/bin/env python3
"""Atualiza fatos, calendários e releases das companhias a partir dos dados abertos da CVM."""

import argparse
import csv
import io
import json
import logging
import re
import sys
import unicodedata
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZipFile


FONTE = "https://dados.cvm.gov.br/dataset/cia_aberta-doc-ipe"
ARQUIVOS = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/IPE/DADOS"
PASTA = Path(__file__).resolve().parents[1] / "dados" / "comunicados"
CATALOGO = PASTA.parent / "empresas.json"
CALENDARIO = "Calendário de Eventos Corporativos"
RELEASES = ("Press-release", "Relatório de Análise Gerencial")
FATOS = {
    "Fato Relevante", "Comunicado ao Mercado", "Aviso aos Acionistas",
    "Ato Homologatório emitido pelo Banco Central",
    "Informações de Companhias em Recuperação Judicial ou Extrajudicial",
}
MAX_PDF = 18 * 1024 * 1024
MAX_ZIP = 10 * 1024 * 1024
MAX_CSV = 45 * 1024 * 1024
RESUMO_VERSAO = 2
CODIGO = re.compile(r"[0-9]{1,6}", re.ASCII)
DATA_BR = re.compile(r"([0-3][0-9]/[01][0-9]/20[0-9]{2})\s*$")
TIMES = timezone(timedelta(hours=-3))
COLUNAS = {
    "Codigo_CVM", "Data_Entrega", "Data_Referencia", "Categoria", "Tipo",
    "Assunto", "Link_Download", "Versao",
}


class SomenteCvm(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        parsed = urlsplit(newurl)
        if parsed.scheme != "https" or parsed.hostname != urlsplit(req.full_url).hostname:
            raise ValueError("Redirecionamento fora da CVM")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def baixar(url, limite, timeout):
    req = Request(url, headers={"User-Agent": "Licin/1.0 (dados publicos CVM)"})
    with build_opener(SomenteCvm()).open(req, timeout=timeout) as response:
        data = response.read(limite + 1)
    if len(data) > limite:
        raise ValueError("Arquivo acima do limite")
    return data


def limpa(texto):
    return " ".join((texto or "").split())


def normal(texto):
    return "".join(c for c in unicodedata.normalize("NFKD", texto.casefold())
                   if not unicodedata.combining(c))


def data_iso(valor):
    try:
        return date.fromisoformat(valor)
    except (ValueError, TypeError):
        return None


def link_permitido(url):
    parsed = urlsplit(url)
    return (parsed.scheme == "https" and parsed.netloc in {"www.rad.cvm.gov.br", "rad.cvm.gov.br"}
            and parsed.path.casefold() == "/enet/frmdownloaddocumento.aspx")


def carregar_ano(ano):
    arquivo = f"ipe_cia_aberta_{ano}.csv"
    blob = baixar(f"{ARQUIVOS}/{arquivo[:-4]}.zip", MAX_ZIP, 28)
    with ZipFile(io.BytesIO(blob)) as zip_:
        if zip_.getinfo(arquivo).file_size > MAX_CSV:
            raise ValueError("CSV CVM acima do limite")
        with io.TextIOWrapper(zip_.open(arquivo), encoding="latin-1", newline="") as stream:
            rows = csv.DictReader(stream, delimiter=";")
            if not COLUNAS.issubset(rows.fieldnames or []):
                raise ValueError("Colunas esperadas ausentes no IPE")
            return list(rows)


def classificar(row):
    categoria, tipo = row["Categoria"], row["Tipo"]
    if categoria == CALENDARIO:
        return "agenda", CALENDARIO
    if categoria == "Dados Econômico-Financeiros" and tipo in RELEASES:
        return "releases", tipo
    if categoria in FATOS:
        return "fatos", categoria
    return None, None


def montar_dados(rows, hoje):
    agrupados = defaultdict(dict)
    dados_ate = None
    for row in rows:
        data = data_iso(row["Data_Entrega"])
        if data is None or data > hoje:
            continue
        dados_ate = max(dados_ate or data, data)
        cvm, url = row["Codigo_CVM"].strip(), row["Link_Download"].strip()
        grupo, tipo = classificar(row)
        if not grupo or not CODIGO.fullmatch(cvm) or int(cvm) == 0 or not link_permitido(url):
            continue
        referencia = data_iso(row["Data_Referencia"])
        assunto = limpa(row["Assunto"])
        if grupo == "agenda":
            if referencia is None or referencia.year not in (hoje.year, hoje.year + 1):
                continue
            titulo = f"Calendário corporativo {referencia.year}"
            chave = (grupo, referencia.year)
        else:
            if data < hoje - timedelta(days=365):
                continue
            titulo = assunto or limpa(row["Tipo"]) or tipo
            chave = (grupo, tipo, referencia or data, normal(titulo))
        versao = int(row["Versao"]) if row["Versao"].isdigit() else 0
        registro = {"titulo": titulo[:280], "data": data.isoformat(), "url": url, "tipo": tipo,
                    "referencia": referencia.isoformat() if referencia else None}
        empresa = agrupados[str(int(cvm))]
        anterior = empresa.get(chave)
        if anterior is None or (data, versao, url) > anterior[0]:
            empresa[chave] = ((data, versao, url), grupo, registro)

    if not dados_ate or len(agrupados) < 100:
        raise ValueError("O IPE não retornou cobertura suficiente para atualizar os arquivos")
    empresas = {}
    for cvm, registros in agrupados.items():
        empresa = {"geradoEm": hoje.isoformat(), "dadosAte": dados_ate.isoformat(), "fonte": FONTE, "fatos": [], "releases": [],
                   "agenda": [], "divulgacoes": [], "proximaDivulgacao": None}
        for _, grupo, item in sorted(registros.values(), reverse=True, key=lambda item: item[0]):
            empresa[grupo].append(item)
        empresas[cvm] = empresa
    return empresas


def eventos_calendario(paginas, ano):
    """Lê somente linhas de DFP e da seção ITR, nunca a data-limite regulatória."""
    eventos = set()
    itr = False
    for pagina in paginas:
        for linha in pagina.splitlines():
            texto = normal(limpa(linha))
            if not texto:
                continue
            if re.fullmatch(r"informacoes trimestrais\s*[-–—]?\s*itr\s*:?", texto):
                itr = True
                continue
            trimestre = re.match(r"referentes?\s+ao\s+([1-3])(?:o|°|º)?\s+trimestre\b", texto)
            anual = texto.startswith("demonstracoes financeiras anuais completas")
            if not trimestre:
                itr = False
            if not (anual or (itr and trimestre)):
                continue
            # A data deve estar na própria coluna do evento, com um único candidato na linha.
            separador = re.search(r"\s{2,}" + DATA_BR.pattern, linha)
            datas = re.findall(r"\d{2}/\d{2}/\d{4}", linha)
            if not separador or len(datas) != 1:
                continue
            try:
                data = datetime.strptime(datas[0], "%d/%m/%Y").date()
            except ValueError:
                continue
            if data.year != ano:
                continue
            titulo = "Resultado anual (DFP)" if anual else f"Resultado do {trimestre[1]}º trimestre (ITR)"
            eventos.add((data.isoformat(), titulo))
    return sorted(eventos)


MONTANTE = (r"(?:R\$|US\$)\s*\d{1,3}(?:\.\d{3})*(?:,\d+)?"
            r"\s+(?:mil(?:hares)?|milh(?:ão|ões)|bilh(?:ão|ões)|trilh(?:ão|ões))\b")
METRICAS = [
    ("Carteira de crédito expandida", r"carteira de crédito expandida"),
    ("Carteira de crédito", r"carteira de crédito(?: total| consolidada)?(?!\s+expandida)"),
    ("Lucro líquido ajustado", r"lucro líquido ajustado"),
    ("Lucro líquido recorrente", r"lucro líquido recorrente(?: gerencial)?"),
    ("Lucro líquido", r"lucro líquido(?!\s+(?:ajustado|recorrente|proforma))"),
    ("Receita líquida", r"receita líquida(?: operacional| de vendas)?"),
    ("EBITDA sem eventos exclusivos", r"ebitda ajustado sem eventos exclusivos"),
    ("EBITDA ajustado", r"ebitda ajustado(?!\s+sem eventos exclusivos)"),
    ("EBITDA proforma", r"ebitda\s+proforma"),
    ("Fluxo de caixa livre", r"fluxo de caixa livre(?: total)?"),
    ("Dívida líquida", r"(?:dívida|endividamento) líquid[oa]"),
    ("Investimentos", r"investimentos(?: totais)?"),
    ("Receitas de prestação de serviços", r"receitas de prestação de serviços"),
]
VERBO = r"(?:de|foi de|foram de|atingiu|atingiram|alcançou|alcançaram|somou|somaram|totalizou|totalizaram|encerrou[^.;:]{0,42}com saldo de)"
EXPRESSOES = [(rotulo, re.compile(r"\b" + nome + r"\s+" + VERBO + r"\s+(?P<valor>" + MONTANTE + r")", re.I))
              for rotulo, nome in METRICAS]
EXPRESSOES.extend([
    ("Inadimplência acima de 90 dias", re.compile(r"\b(?:índice de )?inadimplência (?:acima de|superior a) 90 dias[^%;:]{0,45}?\s(?:de|em)\s+(?P<valor>\d{1,2}(?:,\d+)?\s*%)", re.I)),
    ("Índice de eficiência", re.compile(r"\bíndice de eficiência(?P<contexto> acumulado em 12 meses)?\s+(?:foi de|ficou em|atingiu)\s+(?P<valor>\d{1,2}(?:,\d+)?\s*%)", re.I)),
    ("Energia gerada", re.compile(r"\b(?:energia gerada|geração (?:líquida |total )?de energia)\s+" + VERBO + r"\s+(?P<valor>\d{1,3}(?:[.]\d{3})*(?:,\d+)?\s*(?:GWh|MWh|TWh))\b", re.I)),
    ("Receita Anual Permitida (RAP)", re.compile(r"\b(?:receita anual permitida(?: \(rap\))?|rap (?:total|autorizada))\s+(?:foi de|atingiu|alcançou|totalizou)\s+(?P<valor>" + MONTANTE + r")", re.I)),
])


INDICADORES_BANCARIOS = (
    ("Carteira de crédito com garantias e títulos privados", r"total de operacoes de credito com garantias financeiras prestadas e titulos privados", False),
    ("Inadimplência acima de 90 dias", r"indice de inadimplencia \(90 dias\) - total(?: \(\d+\))?", True),
    ("Índice de Basileia consolidado prudencial", r"indice de basileia consolidado prudencial", True),
    ("Índice de eficiência", r"indice de eficiencia \(ie\)(?: \(\d+\))?", True),
    ("Resultado recorrente gerencial", r"resultado recorrente gerencial", False),
)
INDICADORES_REGULATORIOS = (
    ("Receita líquida regulatória", r"receita liquida reg\. (?P<periodo>[1-9][tm]\d{2})"),
    ("EBITDA regulatório", r"ebitda reg\. (?P<periodo>[1-9][tm]\d{2})"),
    ("Margem EBITDA regulatória", r"margem ebitda reg\. (?P<periodo>[1-9][tm]\d{2})"),
    ("Lucro líquido regulatório", r"lucro liquido reg\. (?P<periodo>[1-9][tm]\d{2})"),
)


def indicadores_banco(pagina, referencia):
    """Usa colunas atuais e comparáveis somente em tabela com período e unidade explícitos."""
    fechamento = data_iso(referencia)
    if fechamento is None or (fechamento.month, fechamento.day) not in {(3, 31), (6, 30), (9, 30), (12, 31)}:
        return {}
    trimestre = fechamento.month // 3
    atual = f"{trimestre}t{fechamento.year % 100:02d}"
    anterior = f"{trimestre}t{(fechamento.year - 1) % 100:02d}"
    linhas = [normal(limpa(l)) for l in pagina.splitlines()]
    cabecalho = re.compile(r"^em r\$ milhoes \(exceto onde indicado\) " + atual + r" [1-4]t\d{2} " + anterior + r"(?: |$)")
    inicio = next((i for i, linha in enumerate(linhas) if cabecalho.match(linha)), None)
    if inicio is None:
        return {}
    resultado = {}
    for rotulo, nome, percentual in INDICADORES_BANCARIOS:
        unidade = r"\d{1,2}(?:,\d+)?%" if percentual else r"\d{1,3}(?:\.\d{3})*"
        criterio = re.compile(r"^" + nome + f" ({unidade}) {unidade} ({unidade})(?: |$)")
        achado = next((m for linha in linhas[inicio + 1:inicio + 32] if (m := criterio.match(linha))), None)
        if achado:
            valores = achado.groups() if percentual else tuple(f"R$ {v} milhões" for v in achado.groups())
            resultado[rotulo] = f"{valores[0]} no {atual.upper()}; {valores[1]} no {anterior.upper()}"
    return resultado


def indicadores_energia(pagina):
    """Vincula cartões de destaque com o valor na mesma coluna da linha seguinte."""
    if "destaques do resultado" not in normal(pagina):
        return {}
    linhas = pagina.splitlines()
    resultado = {}
    for i, linha in enumerate(linhas[:-1]):
        for coluna in re.finditer(r"\S(?:.*?\S)?(?=\s{3,}|$)", linha.rstrip()):
            titulo = normal(limpa(coluna[0]))
            for rotulo, criterio in INDICADORES_REGULATORIOS:
                periodo = re.fullmatch(criterio, titulo)
                if not periodo:
                    continue
                proxima = linhas[i + 1][coluna.start():]
                valor = re.match(r"(\d{1,2}(?:,\d+)?%|" + MONTANTE + r")", proxima, re.I)
                if valor and rotulo not in resultado:
                    resultado[rotulo] = f"{limpa(valor[0])} no {periodo['periodo'].upper()}"
            perda = re.fullmatch(r"pv de (\d{1,2}(?:,\d+)?%) da receita de", titulo)
            complemento = re.match(r"transmissao ([1-9][tm]\d{2})(?: |$)", normal(limpa(linhas[i + 1][coluna.start():])))
            if perda and complemento:
                resultado["Parcela Variável (PV) sobre receita de transmissão"] = f"{perda[1]} no {complemento[1].upper()}"
    return resultado


def resumo_release(paginas, layout, referencia):
    """Extrai só o rótulo e o valor explicitamente unidos em uma frase no release."""
    achados = {}
    for pagina, bruto in enumerate(paginas, 1):
        indicadores = indicadores_banco(bruto, referencia)
        if pagina <= len(layout):
            indicadores.update(indicadores_energia(layout[pagina - 1]))
        for rotulo, valor in indicadores.items():
            achados.setdefault(rotulo, f"{rotulo}: {valor} (p. {pagina}).")
        texto = limpa(unicodedata.normalize("NFKC", bruto))
        for rotulo, criterio in EXPRESSOES:
            if rotulo in achados:
                continue
            correspondencia = criterio.search(texto)
            if not correspondencia:
                continue
            valor = limpa(correspondencia["valor"])
            contexto = correspondencia.groupdict().get("contexto") or ""
            depois = texto[correspondencia.end():correspondencia.end() + 36]
            periodo = re.match(r"\s+(nos nove meses|no trimestre|no semestre|no ano|em \d{4})(?!\w)", depois, re.I)
            if periodo and not contexto:
                contexto = " " + periodo[1]
            achados[rotulo] = f"{rotulo}: {valor}{contexto} (p. {pagina})."
    return list(achados.values())[:7]


def ler_pdf(url, grupo):
    from pypdf import PdfReader

    if not link_permitido(url):
        raise ValueError("Documento fora da CVM")
    blob = baixar(url, MAX_PDF, 8)
    if not blob.startswith(b"%PDF-") or b"%%EOF" not in blob[-2048:]:
        raise ValueError("Documento não é um PDF completo")
    pdf = PdfReader(io.BytesIO(blob))
    if pdf.is_encrypted:
        raise ValueError("Documento protegido")
    if grupo == "agenda":
        return [pagina.extract_text(extraction_mode="layout") or "" for pagina in pdf.pages[:4]], []
    texto = [pagina.extract_text() or "" for pagina in pdf.pages[:6]]
    layout = []
    if any("ebitda reg." in normal(pagina) for pagina in texto[:3]):
        layout = [pagina.extract_text(extraction_mode="layout") or "" for pagina in pdf.pages[:3]]
    return texto, layout


def processar_pdf(tarefa):
    cvm, grupo, item = tarefa
    try:
        paginas, layout = ler_pdf(item["url"], grupo)
        if grupo == "agenda":
            resultado = eventos_calendario(paginas, int(item["referencia"][:4]))
        else:
            resultado = resumo_release(paginas, layout, item["referencia"])
        return cvm, grupo, item, resultado, True
    except Exception as erro:
        print(f"CVM {cvm} ({grupo}): {type(erro).__name__}", file=sys.stderr)
        return cvm, grupo, item, [], False


def importar_cache(empresas, pasta):
    for cvm, empresa in empresas.items():
        try:
            antigo = json.loads((pasta / f"{cvm}.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for grupo, campo in (("agenda", "extraido"), ("releases", "resumo")):
            dados = {r["url"]: r for r in antigo.get(grupo, []) if campo in r
                     and (grupo == "agenda" or r.get("resumoVersao") == RESUMO_VERSAO)}
            for novo in empresa[grupo]:
                if novo["url"] in dados:
                    novo[campo] = dados[novo["url"]][campo]
                    if grupo == "releases":
                        novo["resumoVersao"] = RESUMO_VERSAO


def listar_codigos(catalogo):
    """Prioriza emissores de ativos listados, sem ler a carteira de qualquer usuário."""
    try:
        dados = json.loads(catalogo.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return set()
    cnpjs = set(dados["tickers"].values())
    return {str(int(e["codigoCvm"])) for cnpj, e in dados["empresas"].items()
            if cnpj in cnpjs and CODIGO.fullmatch(str(e.get("codigoCvm", "")))}


def preparar_pdfs(empresas, codigos, limite, sem_pdfs, max_workers, catalogo, ano):
    if sem_pdfs:
        return
    try:
        import pypdf  # noqa: F401
    except ImportError as erro:
        raise SystemExit("Instale pypdf==7.2.0 ou use --sem-pdfs.") from erro
    logging.getLogger("pypdf").setLevel(logging.ERROR)
    selecionados = list(dict.fromkeys(codigos or empresas))
    tarefas = []
    for cvm in selecionados:
        if cvm not in empresas:
            continue
        empresa = empresas[cvm]
        tarefas.extend((cvm, "agenda", x) for x in empresa["agenda"] if "extraido" not in x)
        # No máximo o release e o relatório de gestão mais novos por companhia.
        for tipo in RELEASES:
            release = next((r for r in empresa["releases"] if r["tipo"] == tipo), None)
            if release and "resumo" not in release:
                tarefas.append((cvm, "releases", release))
    if not codigos:
        listados = listar_codigos(catalogo)
        tarefas.sort(key=lambda t: (t[0] in listados, t[1] == "agenda" and int(t[2]["referencia"][:4]) > ano,
                                   t[2]["data"]), reverse=True)
    tarefas = tarefas[:limite] if limite else tarefas
    print(f"PDFs oficiais para leitura em memória: {len(tarefas)}", flush=True)
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        for _, grupo, item, resultado, sucesso in pool.map(processar_pdf, tarefas):
            if sucesso:
                item["extraido" if grupo == "agenda" else "resumo"] = resultado
                if grupo == "releases":
                    item["resumoVersao"] = RESUMO_VERSAO


def salvar(empresas, pasta, hoje):
    pasta.mkdir(exist_ok=True, parents=True)
    for cvm, empresa in empresas.items():
        futuras = {}
        for calendario in empresa["agenda"]:
            for data, titulo in calendario.get("extraido", []):
                if data < hoje.isoformat():
                    continue
                evento = {"titulo": titulo, "data": data, "url": calendario["url"],
                          "tipo": CALENDARIO, "referencia": calendario["referencia"]}
                futuras[(data, titulo)] = evento
        empresa["divulgacoes"] = [futuras[chave] for chave in sorted(futuras)]
        empresa["proximaDivulgacao"] = next(iter(empresa["divulgacoes"]), None)
        path = pasta / f"{cvm}.json"
        conteudo = json.dumps(empresa, ensure_ascii=False, separators=(",", ":")) + "\n"
        if not path.exists() or path.read_text(encoding="utf-8") != conteudo:
            path.write_text(conteudo, encoding="utf-8", newline="\n")
    print(f"{len(empresas)} códigos CVM; {sum(bool(e['proximaDivulgacao']) for e in empresas.values())} com data futura; "
          f"{sum(bool(r.get('resumo')) for e in empresas.values() for r in e['releases'])} resumos.")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--ate", type=date.fromisoformat, default=datetime.now(TIMES).date())
    cli.add_argument("--pasta", type=Path, default=PASTA)
    cli.add_argument("--catalogo", type=Path, default=CATALOGO)
    cli.add_argument("--sem-pdfs", action="store_true", help="Atualiza metadados e conserva extrações de documentos existentes")
    cli.add_argument("--empresas", help="Códigos CVM separados por vírgula para limitar leitura de PDFs")
    cli.add_argument("--limite-pdfs", type=int, default=0, help="Teto de PDFs por execução (0 = sem teto)")
    cli.add_argument("--workers", type=int, default=4, choices=range(1, 9))
    args = cli.parse_args()
    codigos = (args.empresas or "").split(",") if args.empresas else []
    if any(not CODIGO.fullmatch(c.strip()) for c in codigos) or args.limite_pdfs < 0:
        cli.error("Códigos CVM e limite inválidos")
    with ThreadPoolExecutor(max_workers=2) as pool:
        anteriores, atuais = pool.map(carregar_ano, (args.ate.year - 1, args.ate.year))
    empresas = montar_dados(atuais + anteriores, args.ate)
    importar_cache(empresas, args.pasta)
    preparar_pdfs(empresas, [str(int(c)) for c in codigos], args.limite_pdfs,
                  args.sem_pdfs, args.workers, args.catalogo, args.ate.year)
    salvar(empresas, args.pasta, args.ate)


if __name__ == "__main__":
    main()
