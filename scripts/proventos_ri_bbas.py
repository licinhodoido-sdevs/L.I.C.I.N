"""Extrai eventos BBAS3 somente de avisos oficiais completos da CVM IPE."""
from datetime import date, datetime, timedelta
from decimal import Decimal
import re
import unicodedata
from urllib.parse import parse_qs, urlsplit

D = r"(\d{2}[/.-]\d{2}[/.-]\d{4})"
VALOR = r"r\$\s*(\d{1,4},\d{2,14})(?![\d,.])"
TITULO = r"\b(?:jcp|jscp|dividendos?|juros sobre(?: o)? capital proprio|remuneracao(?: complementar)? (?:aos?|dos?) acionistas)\b"
REVISAR = r"\b(?:cancel\w*|suspens\w*|retific\w*|revog\w*|adiamento|alteracao da data)\b"


def simplificar(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", s).split())


def cvm_ipe(url):
    u = urlsplit(url if isinstance(url, str) else "")
    params = {k.casefold(): v for k, v in parse_qs(u.query).items()}
    return (u.scheme == "https" and u.netloc in {"www.rad.cvm.gov.br", "rad.cvm.gov.br"}
            and u.path.casefold() in {"/enet/frmdownloaddocumento.aspx", "/enetconsulta/frmdownloaddocumento.aspx"}
            and [x.casefold() for x in params.get("desctipo", [])] == ["ipe"]
            and bool(re.fullmatch(r"\d{1,12}", (params.get("numprotocolo") or [""])[0])))


def data(valor, iso=False):
    try:
        return date.fromisoformat(valor) if iso else datetime.strptime(re.sub(r"[.-]", "/", valor), "%d/%m/%Y").date()
    except (ValueError, TypeError):
        return None


def valor_grosso(s):
    return float(Decimal(s.replace(",", ".")))


def parse_bbas_pdf(texto, fonte, entregue_em):
    if not cvm_ipe(fonte):
        return None
    if isinstance(texto, (list, tuple)):
        texto = "\n".join(texto)
    texto = simplificar(texto)
    texto = re.split(r"\b(?:brasilia\s*\(df\)|material fact)\b", texto, maxsplit=1)[0]
    if ("00.000.000/0001-91" not in texto or not re.search(r"\bbanco do brasil\s+s\.?a\.?\b", texto)
        or not re.search(r"\bfato relevante\b|\baviso aos acionistas\b", texto)
        or re.search(REVISAR + r"|\b(?:proposta|a ser (?:apurad\w*|deliberad\w*)|sera anunciado|nao havera|nao serao (?:declarad\w*|pag\w*))\b", texto)):
        return None
    aprovacao = re.search(r"\b(?:aprovou|deliberou)\s*,?\s*em\s+" + D + r"\s*,?\s+(?:a\s+)?(?:distribuicao|declaracao)\b", texto)
    corte = re.search(r"\bposicao acionaria\s+(?:de|do dia|em)\s+" + D, texto)
    ex = re.search(r"\bex[ -]*(?:direitos\s*)?(?:[”\s]*)a partir de\s+" + D, texto)
    pagamento = re.search(r"\b(?:serao pagos|sera pago|sera realizado|sera efetuado) em\s+" + D +
                          r"|\b(?:data do pagamento\s*\(\s*)" + D + r"\s*\)", texto)
    valores = re.findall(r"\bacoes bb\s*-?\s*on\s+" + VALOR, texto)
    complementares = re.findall(r"\b(jcp|dividendos?) complementa(?:r|res)\s+" + VALOR + r"(?:\s+" + VALOR + r")?", texto)
    if not (aprovacao and corte and ex and pagamento) or len(valores) + len(complementares) != 1:
        return None
    aprovado, base, data_ex, pag = map(data,(aprovacao[1],corte[1],ex[1],pagamento[1] or pagamento[2]))
    entrega = data(entregue_em, iso=True)
    if not all((aprovado,base,data_ex,pag,entrega)) or not aprovado <= entrega <= pag or not aprovado <= base < data_ex <= pag:
        return None
    jcp = bool(re.search(r"\bjuros sobre (?:o )?capital proprio\b|\bjcp\b", texto))
    div = bool(re.search(r"\bdividendos?\b", texto))
    atualizado = None
    if complementares:
        especie, nominal, atualizado = complementares[0]
        tipo = "JCP" if especie == "jcp" and jcp else "Dividendo" if especie.startswith("dividendo") and not jcp else None
    else:
        nominal = valores[0]
        tipo = "JCP" if jcp and not div else "Dividendo" if div and not jcp else None
    if not tipo or valor_grosso(nominal) <= 0:
        return None
    evento = dict(ticker="BBAS3",tipo=tipo,dataCom=base.isoformat(),dataExRi=data_ex.isoformat(),
                  pagamento=pag.isoformat(),valorPorAcao=valor_grosso(nominal),fonteRi=fonte,aprovadoEm=aprovado.isoformat())
    if atualizado and atualizado != nominal:
        evento["avisoValor"] = "Valor nominal; a companhia informa atualização pela Selic."
    return evento


def coletar_bbas(fatos, ler_paginas, referencia, limite=16):
    """fatos do comunicado CVM 1023, callback URL -> texto/páginas PDF. Não faz rede diretamente.

    Retorna eventos confirmados, candidatos que requerem revisão e erros.
    Sem ler um documento novo potencialmente corretivo, não confirma pagamentos futuros anteriores.
    """
    hoje = data(referencia, iso=True)
    registros = []
    if not hoje:
        return {"eventos":[],"revisao":[],"erros":[]}
    for r in fatos:
        entrega = data(r.get("data"), iso=True)
        if (entrega and hoje-timedelta(days=320) <= entrega <= hoje and cvm_ipe(r.get("url"))
                and re.search(TITULO,simplificar(r.get("titulo","")))
                and simplificar(r.get("tipo","")) in {"fato relevante","aviso aos acionistas","comunicado ao mercado"}):
            registros.append(r)
    eventos, revisao, erros = {}, [], []
    for r in sorted(registros, key=lambda item:item["data"], reverse=True)[:limite]:
        url = r["url"]
        try:
            corpo = ler_paginas(url)
        except Exception as e:
            erros.append({"data":r["data"],"url":url,"motivo":type(e).__name__})
            continue
        if not corpo:
            erros.append({"data":r["data"],"url":url,"motivo":"Texto ausente"})
            continue
        evento = parse_bbas_pdf(corpo,url,r["data"])
        if not evento:
            if re.search(REVISAR,simplificar(r["titulo"])) or re.search(REVISAR,simplificar(corpo)):
                revisao.append({"data":r["data"],"url":url,"motivo":"Possível revisão do calendário"})
            continue
        e = evento
        chave = (e["tipo"],e["dataCom"],e["aprovadoEm"],e["valorPorAcao"])
        eventos.setdefault(chave,(e,r["data"]))
    bloqueios = revisao + erros
    return {"eventos":[e for e,entrega in eventos.values() if e["pagamento"] < referencia or
                       not any(b["data"] >= entrega for b in bloqueios)],"revisao":revisao,"erros":erros}
