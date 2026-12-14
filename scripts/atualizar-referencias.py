#!/usr/bin/env python3
"""Gera séries públicas de CDI, Ibovespa e IFIX, sem acessar carteiras."""
import argparse
import base64
import calendar
import concurrent.futures
import datetime as dt
import json
from pathlib import Path
from urllib.request import urlopen

PASTA = Path(__file__).resolve().parents[1] / "dados" / "referencias"
B3 = "https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetPortfolioDay/"
CDI = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json"

def ler(url):
    with urlopen(url, timeout=30) as resposta:
        return json.load(resposta)

def indice(codigo, ano):
    q = base64.b64encode(json.dumps({"index":codigo,"year":str(ano),"language":"pt-br"}, separators=(",",":")).encode()).decode()
    reg = ler(B3+q)["results"]
    return sorted([f"{ano:04d}-{mes:02d}-{int(r['day']):02d}",float(v.replace(".","").replace(",","."))]
        for r in reg for mes in range(1,13) if 1<=int(r["day"])<=calendar.monthrange(ano,mes)[1]
        if (v:=r.get(f"rateValue{mes}")) not in (None, "", "-"))

def por_ano(ano):
    hoje=dt.date.today()
    fim=min(hoje,dt.date(ano,12,31))
    s=ler(CDI+f"&dataInicial=01/01/{ano}&dataFinal={fim:%d/%m/%Y}")
    cdi=[[dt.datetime.strptime(r["data"],"%d/%m/%Y").date().isoformat(),float(r["valor"])] for r in s]
    ibov,ifix=indice("IBOVESPA",ano),indice("IFIX",ano)
    if not (cdi and ibov and ifix):
        raise ValueError("A fonte não retornou todos os índices.")
    PASTA.mkdir(exist_ok=True)
    destino=PASTA / f"{ano}.json"
    temporario=destino.with_suffix(".tmp")
    temporario.write_text(json.dumps({"cdi":cdi,"ibov":ibov,"ifix":ifix},separators=(",",":"))+"\n")
    temporario.replace(destino)

if __name__ == "__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--ano",type=int,action="append")
    args=p.parse_args()
    anos=args.ano or [dt.date.today().year]
    with concurrent.futures.ThreadPoolExecutor(4) as exe:
        list(exe.map(por_ano,sorted(set(anos))))
