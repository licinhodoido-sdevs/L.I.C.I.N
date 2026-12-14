#!/usr/bin/env python3
"""Gera lucro, caixa operacional e proventos pagos a partir dos dados da CVM."""
import argparse
import json
import re
import runpy
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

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
    a=p.parse_args()
    if a.cache:
        a.cache.mkdir(exist_ok=True,parents=True)
        gerar(a.cache,a.data,a.catalogo,a.saida)
    else:
        with TemporaryDirectory() as pasta:
            gerar(Path(pasta),a.data,a.catalogo,a.saida)
