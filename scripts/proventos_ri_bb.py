"""Leitura da tabela oficial de dividendos da BB Seguridade.

As três datas e o valor nominal vêm da própria tabela; o valor atualizado,
quando diferente, é apenas sinalizado. Não preenche data de aprovação por
inferência nem usa texto de projeção como data de pagamento.
"""
import re
import unicodedata
from datetime import datetime
from decimal import Decimal
from urllib.parse import urlparse


def _chave(texto):
    ascii_sem_acento = unicodedata.normalize("NFKD", str(texto)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", ascii_sem_acento.casefold()).strip()


def _data(celula):
    celula = str(celula).strip()
    if not re.fullmatch(r"\d{2}/\d{2}/\d{4}", celula):
        return None
    try:
        return datetime.strptime(celula, "%d/%m/%Y").date().isoformat()
    except ValueError:
        return None


def _reais(celula):
    texto = re.sub(r"^R\$\s*", "", str(celula).strip())
    if not re.fullmatch(r"\d+(?:\.\d{3})*,\d{1,12}", texto):
        return None
    decimal = Decimal(texto.replace(".", "").replace(",", "."))
    return decimal if decimal > 0 else None


def parse_bbse(tables, fonte, referencia):
    """Retorna eventos oficiais, incluindo os históricos; o chamador escolhe a janela."""
    del referencia
    url = urlparse(fonte)
    if (url.scheme != "https" or url.hostname not in {"www.bbseguridaderi.com.br", "bbseguridaderi.com.br"}
            or url.username or url.password
            or url.path.rstrip("/") != "/servicos-aos-acionistas/dividendos-e-recompras"):
        return []
    campos = ("ano base", "periodo", "data do pagamento", "data base", "data ex",
              "valor nominal por acao r", "valor atualizado por acao r")
    eventos = {}
    reconhecida = False
    conflitos = set()
    for tabela in tables:
        indices = None
        for linha in tabela:
            normal = [_chave(c) for c in linha]
            if all(normal.count(c) == 1 for c in campos):
                reconhecida = True
                indices = {c: normal.index(c) for c in campos}
                continue
            if not indices or len(linha) <= max(indices.values()):
                continue
            def obter(campo):
                return str(linha[indices[campo]]).strip()
            if not re.fullmatch(r"20\d{2}", obter("ano base")) or not obter("periodo"):
                continue
            corte = _data(obter("data base"))
            ex = _data(obter("data ex"))
            pagamento = _data(obter("data do pagamento"))
            nominal = _reais(obter("valor nominal por acao r"))
            atualizado = _reais(obter("valor atualizado por acao r"))
            if not corte or not pagamento or pagamento < corte or nominal is None:
                continue
            if ex and not corte < ex <= pagamento:
                continue
            if not ex and _chave(obter("data ex")):
                continue
            evento = dict(ticker="BBSE3",tipo="Dividendo",dataCom=corte,pagamento=pagamento,
                          valorPorAcao=float(nominal),fonteRi=fonte)
            if ex:
                evento["dataExRi"] = ex
            if atualizado is not None and atualizado != nominal:
                evento["avisoValor"] = "A fonte também informa valor atualizado por ação."
            chave = (corte, pagamento)
            if chave in eventos and eventos[chave] != evento:
                conflitos.add(chave)
            eventos[chave] = evento
    return [evento for chave, evento in eventos.items() if chave not in conflitos] if reconhecida else None
