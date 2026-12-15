#!/usr/bin/env python3
"""Gera lucro, caixa operacional e proventos pagos a partir dos dados da CVM."""
import argparse
import json
import re
import runpy
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

RAIZ = Path(__file__).resolve().parents[1]
FUN = runpy.run_path(str(Path(__file__).with_name("atualizar-empresas.py")))
normalizar = FUN["normalizar"]

def pagamentos(mapa):
    reconhecidos = {}
    for conta, (titulo, valor) in mapa.items():
        texto = normalizar(titulo)
        if not conta.startswith("6.03.") or valor is None or valor > 0:
            continue
        if re.search(r"\b(dividendos?|jcp|capital proprio)\b", texto) is None:
            continue
        if re.search(r"recebid|recebimento|nao controlador|minoritari|contrat|atualiza|instrument|restitui", texto):
            continue
        # O grupo 6.03 é financiamento. Exige pagamento explícito ou uma linha de proventos autônoma.
        if not (re.search(r"\b(pagos?|pagamento|pagamentos|pagas?)\b", texto) or
                re.fullmatch(r"(?:juros sobre (?:o )?capital proprio|jcp|dividendos)(?:(?: e | ou )(?:juros sobre (?:o )?capital proprio|jcp|dividendos))*", texto)):
            continue
        reconhecidos[conta] = valor
    if not reconhecidos:
        return None
    return -sum(v for k,v in reconhecidos.items() if not any(k.startswith(pai+".") for pai in reconhecidos if pai != k))

def montar_registros(fontes, catalogo, referencia):
    esperados = {}
    for cid, empresa in catalogo["empresas"].items():
        for p in empresa.get("periodos", []):
            escopo = {"consolidado": "con", "individual": "ind"}.get(p.get("escopo"))
            if escopo and p["fim"] <= referencia:
                esperados[cid, p["fim"], p["tipo"].lower(), escopo] = p
    saida = defaultdict(dict)
    for tipo, ano, arquivo in fontes:
        base = f"{tipo}_cia_aberta"
        with ZipFile(arquivo) as z:
            versoes = {}
            for r in FUN["csv_zip"](z, f"{base}_{ano}.csv"):
                cid = FUN["cnpj"](r["CNPJ_CIA"])
                fim = r["DT_REFER"]
                entregue = r["DT_RECEB"]
                # Prende à mesma apresentação usada na ficha; não mistura reapresentações.
                if any(esperados.get((cid, fim, tipo, esc), {}).get("entregueEm") == entregue for esc in ("con","ind")):
                    versoes[cid, fim] = max(versoes.get((cid, fim),0),int(r["VERSAO"]))
            for escopo in ("con","ind"):
                contas = defaultdict(dict)
                for demonstracao in ("DRE","DFC_MI","DFC_MD"):
                    nome = f"{base}_{demonstracao}_{escopo}_{ano}.csv"
                    if nome not in z.namelist():
                        continue
                    for r in FUN["csv_zip"](z,nome):
                        cid = FUN["cnpj"](r["CNPJ_CIA"])
                        fim = r["DT_REFER"]
                        cod = r["CD_CONTA"]
                        if (cid, fim, tipo, escopo) not in esperados or (cid,fim) not in versoes or int(r["VERSAO"]) != versoes[cid,fim] or r["DT_FIM_EXERC"] != fim:
                            continue
                        if demonstracao == "DRE" and not re.fullmatch(r"3\.\d{2}",cod):
                            continue
                        if demonstracao != "DRE" and cod != "6.01" and not cod.startswith("6.03."):
                            continue
                        inicio=r.get("DT_INI_EXERC","")
                        valor=FUN["celula"](r)
                        if inicio and valor is not None:
                            FUN["moeda_guardar"](contas, (cid,fim,inicio,demonstracao), cod, r["DS_CONTA"], valor)
                for (cid,fim,inicio,dem), fluxo in contas.items():
                    if dem=="DRE":
                        continue
                    chave=cid,fim,tipo,escopo
                    dre=contas.get((cid,fim,inicio,"DRE"),{})
                    final=FUN["resultado_final"](dre)
                    if not final or "6.01" not in fluxo or fluxo["6.01"][1] is None:
                        continue
                    esc=esperados[chave]["escopo"]
                    subchave=fim+"|"+tipo.upper()+"|"+esc
                    anterior=saida[cid].get(subchave)
                    if anterior and (anterior["inicio"]<inicio or (anterior["inicio"]==inicio and anterior["_tipo"]=="DFC_MI")):
                        continue
                    saida[cid][subchave]={"inicio":inicio,"fim":fim,"lucro":final[1][1],"caixaOperacional":fluxo["6.01"][1],
                        "proventosPagos":pagamentos(fluxo),"_tipo":dem}
    for empresa in saida.values():
        for dado in empresa.values():
            dado.pop("_tipo",None)
    return saida

def linhas_anuais(resumos, documentos):
    """Só exibe demonstrações anuais inteiras, uma por ano de encerramento."""
    por_ano = {}
    for chave, dado in resumos.items():
        fim, tipo, escopo = chave.split("|")
        if tipo != "DFP" or escopo not in {"consolidado", "individual"}:
            continue
        duracao = (date.fromisoformat(fim) - date.fromisoformat(dado["inicio"])).days + 1
        if not 350 <= duracao <= 380:
            continue
        ano = int(fim[:4])
        prioridade = (fim, escopo == "consolidado")
        if ano in por_ano and por_ano[ano][0] >= prioridade:
            continue
        por_ano[ano] = (prioridade, {
            "ano": ano, "escopo": escopo, "inicio": dado["inicio"], "fim": fim,
            "lucro": dado["lucro"], "proventosPagos": dado.get("proventosPagos"),
            "documento": documentos.get((fim, escopo)),
        })
    return [por_ano[a][1] for a in sorted(por_ano, reverse=True)[:4]]


def historico_anual(fontes, empresas, referencia):
    """Usa a última versão publicada até a data, sem misturar DRE e DFC."""
    formularios = defaultdict(dict)
    documentos = defaultdict(dict)
    for tipo, ano, arquivo in fontes:
        with ZipFile(arquivo) as z:
            for r in FUN["csv_zip"](z, f"{tipo}_cia_aberta_{ano}.csv"):
                cid, fim, entrega = FUN["cnpj"](r["CNPJ_CIA"]), r["DT_REFER"], r["DT_RECEB"]
                if cid not in empresas or not fim or fim > referencia or not entrega or entrega > referencia:
                    continue
                anterior = formularios[cid].get(fim)
                if anterior is None or int(r["VERSAO"]) > int(anterior["VERSAO"]):
                    formularios[cid][fim] = r
    catalogo = {"empresas": {}}
    for cid, docs in formularios.items():
        catalogo["empresas"][cid] = {"periodos": []}
        for fim, doc in docs.items():
            for escopo in ("consolidado", "individual"):
                catalogo["empresas"][cid]["periodos"].append(
                    {"tipo":"DFP","escopo":escopo,"fim":fim,"entregueEm":doc["DT_RECEB"]})
                documentos[cid][fim, escopo] = FUN["documento_cvm"](doc["LINK_DOC"])
    dados = montar_registros(fontes, catalogo, referencia)
    return {cid: linhas_anuais(serie, documentos[cid]) for cid, serie in dados.items()}


def gerar_historico(cache, data, catalogo, destino):
    ano = date.fromisoformat(data).year
    entradas = [("dfp", a, a == ano) for a in range(ano-4, ano+1)]
    with ThreadPoolExecutor(max_workers=5) as p:
        fontes = [r for r in p.map(lambda x: FUN["baixar"](x, cache), entradas) if r is not None]
    arquivo = json.loads(catalogo.read_text())
    resultado = {cid: linhas for cid, linhas in historico_anual(fontes, arquivo["empresas"], data).items() if linhas}
    if len(resultado) < 40:
        raise ValueError("Histórico anual da CVM incompleto. Arquivo anterior preservado.")
    tmp = destino.with_suffix(".tmp")
    tmp.write_text(json.dumps(resultado, ensure_ascii=False, sort_keys=True, separators=(",",":"))+"\n")
    tmp.replace(destino)
    print(f"{len(resultado)} empresas com histórico anual de DFPs.")


def gerar(cache, data, catalogo, destino):
    ano = date.fromisoformat(data).year
    entradas=[(tipo,a,True) for tipo in ("itr","dfp") for a in (ano,ano-1)]
    with ThreadPoolExecutor(max_workers=4) as p:
        fontes=[r for r in p.map(lambda x:FUN["baixar"](x,cache),entradas) if r is not None]
    arquivo=json.loads(catalogo.read_text())
    resultado=montar_registros(fontes,arquivo,data)
    if len(resultado)<40:
        raise ValueError("Coleta incompleta da CVM. Arquivo anterior preservado.")
    tmp=destino.with_suffix(".tmp")
    tmp.write_text(json.dumps(resultado,ensure_ascii=False,sort_keys=True,separators=(",",":"))+"\n")
    tmp.replace(destino)
    print(f"{len(resultado)} empresas com lucro e fluxo de caixa compatíveis.")

if __name__ == "__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--data",default=date.today().isoformat())
    p.add_argument("--cache",type=Path)
    p.add_argument("--catalogo",type=Path,default=RAIZ/"dados"/"empresas.json")
    p.add_argument("--saida",type=Path,default=RAIZ/"dados"/"ri-resumos.json")
    p.add_argument("--saida-historico",type=Path,default=RAIZ/"dados"/"ri-historico-anual.json")
    p.add_argument("--somente-historico",action="store_true")
    a=p.parse_args()

    def gerar_arquivos(cache):
        if not a.somente_historico:
            gerar(cache,a.data,a.catalogo,a.saida)
        try:
            gerar_historico(cache,a.data,a.catalogo,a.saida_historico)
        except (OSError, ValueError, KeyError, BadZipFile) as erro:
            if a.somente_historico or not a.saida_historico.is_file():
                raise
            print(f"Histórico anual não atualizado; dados anteriores preservados: {erro}", file=sys.stderr)

    if a.cache:
        a.cache.mkdir(exist_ok=True,parents=True)
        gerar_arquivos(a.cache)
    else:
        with TemporaryDirectory() as pasta:
            gerar_arquivos(Path(pasta))
