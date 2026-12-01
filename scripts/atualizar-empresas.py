"""Gera dados públicos da CVM para o painel de empresas do Licin."""

import argparse
import csv
import io
import json
import re
import time
import unicodedata
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse, urlunparse
from urllib.request import urlopen
from zipfile import ZipFile


BASE = "https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC"
FONTES = {
    "cadastro": "https://dados.cvm.gov.br/dataset/cia_aberta-doc-fca",
    "capital": "https://dados.cvm.gov.br/dataset/cia_aberta-doc-fre",
    "itr": "https://dados.cvm.gov.br/dataset/cia_aberta-doc-itr",
    "dfp": "https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp",
}
TICKER = re.compile(r"[A-Z]{4}[0-9]{1,2}")
MULTIPLICADORES = {"unidade": 1, "mil": 1000, "milhao": 1_000_000}
FIM = date.max.isoformat()
AJUSTES_FCA = {
    # O último FCA do BTG deixa a unit como "000000"; o fato relevante
    # identifica o mesmo CNPJ e BPAC11 explicitamente.
    "30306294000145": (
        "BPAC11",
        "https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&Tela=99&descTipo=IPE&numProtocolo=1469759&numSequencia=994465&numVersao=1",
    ),
}


def normalizar(texto):
    ascii_sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", ascii_sem_acento.lower()).strip()


def cnpj(texto):
    return re.sub(r"\D", "", texto)


def numero(texto):
    try:
        valor = Decimal(texto)
    except (InvalidOperation, TypeError):
        return None
    return valor if valor.is_finite() else None


def celula(linha, por_acao=False):
    valor = numero(linha["VL_CONTA"])
    if valor is None or normalizar(linha["MOEDA"]) != "real":
        return None
    if por_acao:
        return float(valor)
    escala = MULTIPLICADORES.get(normalizar(linha["ESCALA_MOEDA"]))
    return None if escala is None else round(float(valor * escala), 2)


def csv_zip(zip_file, nome):
    if nome not in zip_file.namelist():
        raise KeyError(f"Coluna de origem indisponível: {nome}")
    with io.TextIOWrapper(zip_file.open(nome), encoding="latin-1", newline="") as arquivo:
        yield from csv.DictReader(arquivo, delimiter=";")


def baixar(entrada, pasta):
    tipo, ano, opcional = entrada
    arquivo = pasta / f"{tipo}{ano}.zip"
    if not arquivo.exists():
        url = f"{BASE}/{tipo.upper()}/DADOS/{tipo}_cia_aberta_{ano}.zip"
        destino = arquivo.with_suffix(".parcial")
        for tentativa in range(3):
            try:
                with urlopen(url, timeout=75) as resposta, destino.open("wb") as saida:
                    while bloco := resposta.read(1_048_576):
                        saida.write(bloco)
                with ZipFile(destino) as zip_file:
                    if not zip_file.namelist():
                        raise ValueError(f"Arquivo vazio: {url}")
                destino.replace(arquivo)
                break
            except HTTPError as erro:
                if erro.code == 404 and opcional:
                    return None
                if erro.code < 500 or tentativa == 2:
                    raise
            except (URLError, TimeoutError):
                if tentativa == 2:
                    raise
            time.sleep(tentativa + 1)
    return tipo, ano, arquivo


def vigencia(linha):
    return linha["Data_Referencia"], int(linha["Versao"])


def endereco_web(texto):
    texto = texto.strip()
    if not texto:
        return None
    if "://" not in texto:
        texto = "https://" + texto
    parsed = urlparse(texto)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or "." not in parsed.hostname:
        return None
    if parsed.username or parsed.password or any(c.isspace() for c in texto):
        return None
    return texto


def documento_cvm(texto):
    url = urlparse(texto)
    if url.hostname in {"rad.cvm.gov.br", "www.rad.cvm.gov.br"} and url.scheme in {"http", "https"}:
        return urlunparse(url._replace(scheme="https"))
    return None


def codigo_cvm(numero_cvm):
    numero_cvm = numero_cvm.strip()
    return str(int(numero_cvm)) if numero_cvm.isdecimal() else None


def classe_acao(linha):
    tipo = normalizar(linha["Valor_Mobiliario"])
    if tipo == "acoes ordinarias":
        return "ON"
    if tipo == "acoes preferenciais":
        sigla = linha["Sigla_Classe_Acao_Preferencial"].strip().upper()
        return sigla if re.fullmatch(r"(?:ON|PN)[A-Z]?", sigla) else "PN"
    return "UNIT" if tipo == "units" else None


def composicao_unit(texto, classes_emissor):
    componentes = {}
    texto = normalizar(texto)
    texto = re.sub(r"acoes? ordinarias?", "on", texto)
    texto = re.sub(r"acoes? preferenciais?", "pn", texto)
    texto = re.sub(r"pns\b", "pn", texto)
    for qtd, classe in re.findall(r"([1-9][0-9]?)\s*(on[a-z]?|pn[a-z]?|[a-z]{4}[0-9]{1,2})\b", texto):
        chave = classe.upper()
        if TICKER.fullmatch(chave):
            chave = classes_emissor.get(chave)
        if chave is None or chave == "UNIT" or chave in componentes:
            return None
        componentes[chave] = int(qtd)
    resto = re.sub(r"[1-9][0-9]?\s*(?:on[a-z]?|pn[a-z]?|[a-z]{4}[0-9]{1,2})\b", "", texto)
    if set(resto.split()) - {"e"}:
        return None
    return componentes if len(componentes) >= 2 else None


def cadastro(fontes, referencia):
    empresas, ativos = {}, {}
    # Só considera os valores mobiliários presentes na última ficha do emissor.
    for tipo, ano, arquivo in sorted(fontes, reverse=True):
        if tipo != "fca":
            continue
        with ZipFile(arquivo) as zip_file:
            recentes = {}
            for linha in csv_zip(zip_file, f"fca_cia_aberta_geral_{ano}.csv"):
                companhia = cnpj(linha["CNPJ_Companhia"])
                se_mais_recente = companhia not in recentes or vigencia(linha) > vigencia(recentes[companhia])
                if companhia not in empresas and se_mais_recente and linha["Data_Referencia"] <= referencia:
                    recentes[companhia] = linha
            empresas.update(recentes)
            for linha in csv_zip(zip_file, f"fca_cia_aberta_valor_mobiliario_{ano}.csv"):
                companhia = cnpj(linha["CNPJ_Companhia"])
                if companhia not in recentes or vigencia(linha) != vigencia(recentes[companhia]):
                    continue
                classe = classe_acao(linha)
                simbolo = linha["Codigo_Negociacao"].strip().upper()
                if classe == "UNIT" and simbolo == "000000" and companhia in AJUSTES_FCA and referencia >= "2026-01-26":
                    simbolo = AJUSTES_FCA[companhia][0]
                if not classe or not TICKER.fullmatch(simbolo):
                    continue
                if linha["Sigla_Entidade_Administradora"] != "B3" or linha["Mercado"].strip().lower() != "bolsa":
                    continue
                if linha["Data_Inicio_Negociacao"] and linha["Data_Inicio_Negociacao"] > referencia:
                    continue
                if (linha["Data_Fim_Negociacao"] or FIM) <= referencia:
                    continue
                if (linha["Data_Fim_Listagem"] or FIM) <= referencia:
                    continue
                if normalizar(recentes[companhia]["Situacao_Registro_CVM"]) != "ativo":
                    continue
                ativos.setdefault(simbolo, []).append((companhia, classe, linha))

    tickers, classes, units = {}, {}, {}
    por_emissor = defaultdict(dict)
    for ticker, candidatos in ativos.items():
        unicos = {(cid, classe) for cid, classe, _ in candidatos}
        if len(unicos) == 1:
            cid, classe = unicos.pop()
            tickers[ticker] = cid
            classes[ticker] = classe
            por_emissor[cid][ticker] = classe
    for ticker, classe in classes.items():
        if classe == "UNIT":
            composicao = composicao_unit(ativos[ticker][0][2]["Composicao_BDR_Unit"], por_emissor[tickers[ticker]])
            if composicao:
                units[ticker] = composicao

    catalogo = {}
    for cid in set(tickers.values()):
        linha = empresas[cid]
        catalogo[cid] = {
            "nome": linha["Nome_Empresarial"],
            "codigoCvm": codigo_cvm(linha["Codigo_CVM"]),
            "setor": linha["Setor_Atividade"] or None,
            "ri": endereco_web(linha["Pagina_Web"]),
            "periodos": [],
            "valoracao": None,
        }
    return catalogo, tickers, classes, units


def moeda_guardar(mapa, chave, codigo, nome, valor):
    contas = mapa.setdefault(chave, {})
    # Linhas contraditórias com a mesma conta/período não viram valores presumidos.
    atual = contas.get(codigo)
    if atual is None:
        contas[codigo] = nome, valor
    elif atual != (nome, valor):
        contas[codigo] = "", None


def selecao(mapa, funcao):
    achados = [(codigo, linha) for codigo, linha in mapa.items() if linha[1] is not None and funcao(codigo, normalizar(linha[0]))]
    return achados[0] if len(achados) == 1 else None


def valor_conta(mapa, codigo):
    return mapa.get(codigo, (None, None))[1]


def deslocar_ano(iso):
    dia = date.fromisoformat(iso)
    try:
        return dia.replace(year=dia.year - 1).isoformat()
    except ValueError:
        return dia.replace(year=dia.year - 1, day=28).isoformat()


def resultado_final(mapa):
    return selecao(mapa, lambda c, n: c.count(".") == 1 and "do periodo" in n and "lucro" in n and "prejuizo" in n)


def patrimonio_final(mapa):
    return selecao(mapa, lambda c, n: c.count(".") == 1 and n in {"patrimonio liquido", "patrimonio liquido consolidado"})


def credito_contabil(mapa, anterior, referencia_ant):
    for tipo, regra in (
        ("carteiraCredito", lambda n: n in {"operacoes de credito", "carteira de credito"} or n.startswith("operacoes de credito e arrendamento")),
        ("depositos", lambda n: n == "depositos"),
    ):
        encontrados = [(conta, n, v) for conta, (n, v) in mapa.items() if v is not None and regra(normalizar(n))]
        if len(encontrados) == 1:
            codigo, nome, valor = encontrados[0]
            yield metrica(tipo, nome, valor, contas_equivalentes(anterior, mapa, codigo), referencia_ant)


def metrica(chave, rotulo, valor, anterior, fim_anterior):
    return {
        "chave": chave, "rotulo": rotulo, "valor": valor, "anterior": anterior,
        "referenciaAnterior": fim_anterior if anterior is not None else None,
    }


def contas_equivalentes(mapa, posterior, codigo):
    if codigo not in posterior or codigo not in mapa:
        return None
    rotulo, valor = mapa[codigo]
    return valor if normalizar(rotulo) == normalizar(posterior[codigo][0]) else None


def somar_contas(mapa, funcao):
    contas = [(codigo, valor) for codigo, (rotulo, valor) in mapa.items() if valor is not None and funcao(codigo, normalizar(rotulo))]
    if not contas:
        return None
    # Não soma um total reportado aos seus próprios componentes.
    return sum(valor for codigo, valor in contas if not any(codigo.startswith(pai + ".") for pai, _ in contas))


def dados_setoriais(setor, balanco, balanco_ant, dre, dre_ant, referencia_bpa, fim_anterior):
    grupo = normalizar(setor or "")
    rendimento = normalizar(dre.get("3.01", ("", None))[0])
    if "banco" in grupo or "intermediacao financeira" in rendimento:
        yield from credito_contabil(balanco, balanco_ant, referencia_bpa)
        for chave, regra in (
            ("intermediacao", lambda n: n == "resultado bruto de intermediacao financeira"),
            ("perdasCredito", lambda n: ("perda esperada para risco de credito" in n or
                                         "credito esperada com operacoes de credito" in n)),
        ):
            conta = selecao(dre, lambda _, n: regra(n))
            if conta:
                codigo, (rotulo, valor) = conta
                yield metrica(chave, rotulo, valor, contas_equivalentes(dre_ant, dre, codigo), fim_anterior)
        return

    for chave, rotulo, codigos in (
        ("caixa", "Caixa e equivalentes de caixa", {"1.01.01"}),
        ("financiamentos", "Empréstimos e financiamentos", {"2.01.04", "2.02.01"}),
    ):
        esperado = "caixa e equivalentes de caixa" if chave == "caixa" else "emprestimos e financiamentos"
        atuais = {c for c in codigos if normalizar(balanco.get(c, ("", None))[0]) == esperado and valor_conta(balanco, c) is not None}
        if atuais:
            anterior = [contas_equivalentes(balanco_ant, balanco, c) for c in atuais]
            yield metrica(chave, rotulo, sum(valor_conta(balanco, c) for c in atuais),
                          sum(anterior) if None not in anterior else None, referencia_bpa)

    if "energia" in grupo:
        regra = lambda c, n: c.startswith("1.") and n in {"ativo de contrato de concessao", "ativo de contrato da concessao", "ativos de contrato de concessao"}
        concessoes = somar_contas(balanco, regra)
        if concessoes is not None:
            yield metrica("contratosConcessao", "Ativos de contratos de concessão", concessoes,
                          somar_contas(balanco_ant, regra), referencia_bpa)
        conta = selecao(dre, lambda _, n: n in {"remuneracao do ativo de contrato da concessao", "receita de transmissao", "receita de fornecimento de energia eletrica"})
        if conta:
            codigo, (rotulo, valor) = conta
            yield metrica("receitaEnergia", rotulo, valor, contas_equivalentes(dre_ant, dre, codigo), fim_anterior)


def indicadores_capital(linha, campos):
    if linha is None:
        return None
    quantidades = [numero(linha[campo]) for campo in campos]
    if any(n is None or n < 0 or n != int(n) for n in quantidades):
        return None
    on, pn, total = map(int, quantidades)
    return (on, pn, total) if on + pn == total else None


CAPITAL = ("QT_ACAO_ORDIN_CAP_INTEGR", "QT_ACAO_PREF_CAP_INTEGR", "QT_ACAO_TOTAL_CAP_INTEGR")
TESOURARIA = ("QT_ACAO_ORDIN_TESOURO", "QT_ACAO_PREF_TESOURO", "QT_ACAO_TOTAL_TESOURO")
CAPITAL_FRE = ("Quantidade_Acoes_Ordinarias", "Quantidade_Acoes_Preferenciais", "Quantidade_Total_Acoes")


def capital_fre(fontes, empresas, referencia):
    capitais = defaultdict(list)
    for tipo, ano, arquivo in fontes:
        if tipo != "fre":
            continue
        with ZipFile(arquivo) as zip_file:
            ids = {row["ID_DOC"]: row["DT_RECEB"] for row in csv_zip(zip_file, f"fre_cia_aberta_{ano}.csv") if row["DT_RECEB"] <= referencia}
            for row in csv_zip(zip_file, f"fre_cia_aberta_capital_social_{ano}.csv"):
                cid = cnpj(row["CNPJ_Companhia"])
                enviado = ids.get(row["ID_Documento"])
                if cid not in empresas or not enviado or normalizar(row["Tipo_Capital"]) != "capital integralizado":
                    continue
                data = row["Data_Autorizacao_Aprovacao"]
                capital = indicadores_capital(row, CAPITAL_FRE)
                if re.fullmatch(r"\d{4}-\d{2}-\d{2}", data) and capital and capital[2] > 0:
                    capitais[cid].append((data, capital))
    return capitais


def quantidade_acao(linha, fre, fim, lpa, lucro_controladores):
    capital = indicadores_capital(linha, CAPITAL)
    tesouraria = indicadores_capital(linha, TESOURARIA)
    if capital is None or tesouraria is None or capital[2] <= tesouraria[2]:
        return None
    candidatos = {qtd for data, qtd in fre if data <= fim}
    exatos = candidatos.intersection({capital})
    multiplicados = {qtd for qtd in candidatos if all(abs(real - bruto * 1000) < 1000 for bruto, real in zip(capital, qtd))}
    if exatos:
        return capital, capital[2] - tesouraria[2]
    if len(multiplicados) == 1:
        corrigido, = multiplicados
        saldo = corrigido[2] - tesouraria[2] * 1000
        return (corrigido, saldo) if saldo > 0 else None
    # Algumas fichas já excluem as próprias ações do capital informado em mil.
    # Exige que a soma reconciliada bata tanto com o FRE quanto com o LPA.
    corrigiveis = {
        qtd for qtd in candidatos if all(abs(real - (bruto + ts) * 1000) < 2000 for bruto, ts, real in zip(capital, tesouraria, qtd))
    }
    if tesouraria[2] > 0 and len(corrigiveis) == 1:
        corrigido, = corrigiveis
        saldo_por_classe = tuple((qtd - ts * 1000) for qtd, ts in zip(corrigido, tesouraria))
        if escala_corroborada(saldo_por_classe, lpa, lucro_controladores):
            return corrigido, saldo_por_classe[2]
    # Quando o FRE não confirma, o próprio lucro básico e o resultado dos
    # controladores podem corroborar a escala unitária. Não infira escala em mil.
    saldo_por_classe = tuple(qtd - ts for qtd, ts in zip(capital, tesouraria))
    if escala_corroborada(saldo_por_classe, lpa, lucro_controladores):
        return capital, saldo_por_classe[2]
    return None


def escala_corroborada(qtd, lpa, lucro_controladores):
    classes = ("ON", "PN")
    if not lucro_controladores or any(n < 0 or n and lpa.get(classe) is None for classe, n in zip(classes, qtd)):
        return False
    reconstruido = sum(n * (lpa.get(classe) or 0) for classe, n in zip(classes, qtd))
    margem = max(abs(lucro_controladores) * 0.08, qtd[2] * 0.005)
    return abs(reconstruido - lucro_controladores) <= margem and reconstruido * lucro_controladores > 0


def lucro_dos_controladores(mapa, individual, nci_zero):
    resultado = resultado_final(mapa)
    if resultado is None:
        return None
    controlado = selecao(mapa, lambda c, n: c.startswith(resultado[0] + ".") and n.startswith("atribuido") and "controladora" in n)
    valor = controlado[1][1] if controlado else None
    return resultado[1][1] if individual or nci_zero and not valor else valor


def lucro_por_acao(mapa, lucro_controladores, capital):
    lpa = {}
    for codigo, (nome, valor) in mapa.items():
        classe = nome.strip().upper()
        if codigo.startswith("3.99.01.") and re.fullmatch(r"(?:ON|PN)[A-Z]?", classe) and valor is not None:
            lpa[classe] = valor
    # Alguns emissores com apenas ON informam o LPA na linha pai, e o detalhe
    # ON zerado. Só usa esse LPA quando refaz a ordem de grandeza do lucro.
    generico = valor_conta(mapa, "3.99")
    if not lpa.get("ON") and generico and capital and capital[0] > 0 and capital[1] == 0 and lucro_controladores:
        escala = generico * capital[0]
        if abs(escala - lucro_controladores) <= max(abs(lucro_controladores) * 0.08, capital[0] * 0.005):
            lpa["ON"] = generico
    if lucro_controladores:
        lpa = {classe: valor for classe, valor in lpa.items() if valor != 0}
    return lpa


def documentar(fontes, empresas, capitais, referencia):
    registros = defaultdict(list)
    for tipo, ano, arquivo in fontes:
        if tipo not in {"itr", "dfp"}:
            continue
        base = f"{tipo}_cia_aberta"
        with ZipFile(arquivo) as zip_file:
            formularios = {}
            for row in csv_zip(zip_file, f"{base}_{ano}.csv"):
                cid, fim = cnpj(row["CNPJ_CIA"]), row["DT_REFER"]
                if cid not in empresas or fim > referencia or not row["DT_RECEB"] or row["DT_RECEB"] > referencia:
                    continue
                chave = cid, fim
                if chave not in formularios or int(row["VERSAO"]) > int(formularios[chave]["VERSAO"]):
                    formularios[chave] = row
            capital_arquivo = {}
            for row in csv_zip(zip_file, f"{base}_composicao_capital_{ano}.csv"):
                chave = cnpj(row["CNPJ_CIA"]), row["DT_REFER"]
                if chave in formularios and row["VERSAO"] == formularios[chave]["VERSAO"]:
                    capital_arquivo[chave] = row
            coletados = {}
            for escopo in ("con", "ind"):
                for demonstracao in ("BPA", "BPP", "DRE"):
                    contas = {}
                    for row in csv_zip(zip_file, f"{base}_{demonstracao}_{escopo}_{ano}.csv"):
                        chave = cnpj(row["CNPJ_CIA"]), row["DT_REFER"]
                        if chave not in formularios or row["VERSAO"] != formularios[chave]["VERSAO"]:
                            continue
                        inicio = row.get("DT_INI_EXERC", "")
                        fim = row["DT_FIM_EXERC"]
                        codigo = row["CD_CONTA"]
                        if not fim or (demonstracao == "DRE" and not inicio):
                            continue
                        if demonstracao == "DRE" and codigo.count(".") > 1 and not (
                            codigo.startswith("3.99") or codigo.endswith(".01") or
                            any(s in normalizar(row["DS_CONTA"]) for s in ("credito", "energia", "concessao", "controladora", "transmissao"))
                        ):
                            continue
                        valor = celula(row, codigo.startswith("3.99"))
                        if valor is not None:
                            moeda_guardar(contas, (chave, inicio, fim), codigo, row["DS_CONTA"], valor)
                    agrupado = defaultdict(dict)
                    for (chave, inicio, fim), mapeado in contas.items():
                        agrupado[chave][inicio, fim] = mapeado
                    coletados[escopo, demonstracao] = agrupado

            for (cid, fim), doc in formularios.items():
                chave = cid, fim
                for escopo in ("con", "ind"):
                    saldos_ativo = coletados[escopo, "BPA"].get(chave, {})
                    saldos_passivo = coletados[escopo, "BPP"].get(chave, {})
                    dre_periodos = coletados[escopo, "DRE"].get(chave, {})
                    if saldos_ativo and saldos_passivo and dre_periodos:
                        break
                else:
                    continue
                atuais = sorted((ini, contas) for (ini, f), contas in dre_periodos.items() if f == fim and resultado_final(contas))
                if not atuais:
                    continue
                inicio, dre = atuais[-1]
                inicio_ytd, dre_ytd = atuais[0]
                fim_anterior = deslocar_ano(fim)
                dre_ant = dre_periodos.get((deslocar_ano(inicio), fim_anterior), {})
                dre_ytd_ant = dre_periodos.get((deslocar_ano(inicio_ytd), fim_anterior), {})
                bpa = saldos_ativo.get(("", fim), {})
                bpp = saldos_passivo.get(("", fim), {})
                ref_bpa = max((f for i, f in saldos_ativo if f < fim), default=None)
                ref_bpp = max((f for i, f in saldos_passivo if f < fim), default=None)
                pl = patrimonio_final(bpp)
                nci = None
                if pl and escopo == "con":
                    nci = selecao(bpp, lambda c, n: c.startswith(pl[0] + ".") and "nao controladores" in n)
                patrimonio = pl[1][1] if pl else None
                pl_controlador = patrimonio - nci[1][1] if pl and nci else (patrimonio if escopo == "ind" else None)
                passivo_total = valor_conta(bpp, "2")
                receita = valor_conta(dre, "3.01")
                codigo_lucro, (nome_lucro, lucro) = resultado_final(dre)
                lucro_ant = contas_equivalentes(dre_ant, dre, codigo_lucro)
                lucro_controlado = lucro_dos_controladores(dre_ytd, escopo == "ind", bool(nci and nci[1][1] == 0))
                # Só usa a linha genérica de LPA se a DRE comparativa confirma
                # o lucro dos controladores correspondente ao período.
                lucro_controlado_ant = lucro_dos_controladores(dre_ytd_ant, escopo == "ind", False)
                capital = capital_arquivo.get(chave)
                lpa = lucro_por_acao(dre_ytd, lucro_controlado, indicadores_capital(capital, CAPITAL))
                lpa_anterior = lucro_por_acao(dre_ytd_ant, lucro_controlado_ant, indicadores_capital(capital, CAPITAL))
                confirmadas = quantidade_acao(capital, capitais[cid], fim, lpa, lucro_controlado)
                combinadas = {**bpa, **bpp}
                balanco_ant = {**saldos_ativo.get(("", ref_bpa), {}), **saldos_passivo.get(("", ref_bpp), {})}
                referencia_balanco = ref_bpa if ref_bpa == ref_bpp else None
                registros[cid].append({
                    "tipo": tipo.upper(), "inicio": inicio, "fim": fim, "entregueEm": doc["DT_RECEB"],
                    "documento": documento_cvm(doc["LINK_DOC"]), "escopo": "consolidado" if escopo == "con" else "individual",
                    "ativo": valor_conta(bpa, "1"), "passivo": passivo_total - patrimonio if passivo_total is not None and patrimonio is not None else None,
                    "patrimonio": patrimonio, "receita": receita, "rotuloReceita": dre["3.01"][0] if receita is not None else None,
                    "lucro": lucro, "rotuloLucro": nome_lucro,
                    "receitaAnterior": contas_equivalentes(dre_ant, dre, "3.01"), "lucroAnterior": lucro_ant,
                    "referenciaAnterior": fim_anterior if dre_ant else None,
                    "metricas": list(dados_setoriais(empresas[cid]["setor"], combinadas, balanco_ant if referencia_balanco else {},
                                                   dre, dre_ant, referencia_balanco, fim_anterior)),
                    "_lpa": lpa, "_lpaAnt": lpa_anterior, "_composicao": confirmadas,
                    "_lucroCtrlAnt": lucro_controlado_ant,
                    "_vpa": round(pl_controlador / confirmadas[1], 5) if pl_controlador is not None and confirmadas else None,
                    "_inicioYtd": inicio_ytd, "_discriminacaoCapital": indicadores_capital(capital, CAPITAL),
                })
    return registros


def valoracao(periodos):
    atual = periodos[0]
    lpa = {}
    inicio = date.fromisoformat(atual["_inicioYtd"])
    fim = date.fromisoformat(atual["fim"])
    if atual["tipo"] == "DFP" and 350 <= (fim - inicio).days <= 380:
        lpa = atual["_lpa"]
    elif atual["tipo"] == "ITR":
        anual = next((p for p in periodos if p["tipo"] == "DFP" and p["fim"] < atual["fim"]), None)
        anterior = next((p for p in periodos if p["tipo"] == "ITR" and p["fim"] == deslocar_ano(atual["fim"])), None)
        if anual and anterior and anual["escopo"] == atual["escopo"] == anterior["escopo"]:
            inicio_anual = date.fromisoformat(anual["_inicioYtd"])
            fim_anual = date.fromisoformat(anual["fim"])
            composicao = atual["_discriminacaoCapital"]
            mesma_base = composicao and composicao[2] > 0 and composicao == anual["_discriminacaoCapital"]
            anterior_coincide = composicao == anterior["_discriminacaoCapital"]
            contagens = atual["_composicao"]
            # No caso de reapresentação, o comparativo do ITR precisa ser
            # coerente com a base de ações comum ao ITR atual e DFP.
            comparativo_ajustado = contagens and escala_corroborada(contagens[0], atual["_lpaAnt"], atual["_lucroCtrlAnt"])
            continuos = 350 <= (fim_anual - inicio_anual).days <= 380 and (inicio - fim_anual).days == 1
            mesma_janela = anterior["_inicioYtd"] == deslocar_ano(atual["_inicioYtd"])
            if mesma_base and (anterior_coincide or comparativo_ajustado) and continuos and mesma_janela:
                for classe, acumulado in atual["_lpa"].items():
                    ano_anterior = anual["_lpa"].get(classe)
                    mesmo_periodo = atual["_lpaAnt"].get(classe)
                    if ano_anterior is not None and mesmo_periodo is not None:
                        lpa[classe] = round(ano_anterior + acumulado - mesmo_periodo, 7)
    return {"fim": atual["fim"], "vpa": atual["_vpa"], "lpa12m": lpa}


def publicar(pasta, destino, referencia):
    ano = date.fromisoformat(referencia).year
    entradas = [(familia, ano + delta, delta == 0) for familia in ("fca", "fre", "itr", "dfp") for delta in (0, -1)]
    with ThreadPoolExecutor(max_workers=5) as executor:
        fontes = [x for x in executor.map(lambda e: baixar(e, pasta), entradas) if x is not None]
    empresas, tickers, classes, units = cadastro(fontes, referencia)
    if len(tickers) < 50:
        raise ValueError("Cadastro CVM incompleto; arquivo anterior preservado.")
    capitais = capital_fre(fontes, empresas, referencia)
    dados = documentar(fontes, empresas, capitais, referencia)
    for cid, periodos in dados.items():
        periodos.sort(key=lambda p: (p["fim"], p["tipo"] == "DFP"), reverse=True)
        empresas[cid]["valoracao"] = valoracao(periodos)
        empresas[cid]["periodos"] = [
            {campo: valor for campo, valor in p.items() if not campo.startswith("_")}
            for p in periodos[:6]
        ]
    if sum(bool(e["periodos"]) for e in empresas.values()) < 40:
        raise ValueError("Atualização financeira incompleta; arquivo anterior preservado.")

    destino.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "atualizadoEm": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "referenciaArquivo": referencia,
        "fontes": FONTES,
        "tickers": tickers,
        "classes": classes,
        "composicoes": units,
        "empresas": empresas,
        "fontesTicker": {ticker: fonte for cid, (ticker, fonte) in AJUSTES_FCA.items() if tickers.get(ticker) == cid},
    }
    temporario = destino.with_suffix(".tmp")
    temporario.write_text(json.dumps(payload, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    temporario.replace(destino)
    print(f"{len(tickers)} tickers, {len(empresas)} empresas, {len(dados)} com demonstrações; {destino}")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--data", default=date.today().isoformat(), type=date.fromisoformat, help="Corte para documentos enviados à CVM (AAAA-MM-DD).")
    cli.add_argument("--cache", type=Path, help="Pasta externa com os ZIP de fonte para reproduzir uma coleta.")
    cli.add_argument("--saida", type=Path, default=Path(__file__).resolve().parents[1] / "dados" / "empresas.json")
    args = cli.parse_args()
    if args.cache:
        args.cache.mkdir(parents=True, exist_ok=True)
        publicar(args.cache, args.saida, args.data.isoformat())
    else:
        with TemporaryDirectory(prefix="licin-cvm-") as pasta:
            publicar(Path(pasta), args.saida, args.data.isoformat())


if __name__ == "__main__":
    main()
