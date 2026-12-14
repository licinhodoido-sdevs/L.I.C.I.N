#!/usr/bin/env python3
"""Publica fechamentos históricos do mercado à vista (COTAHIST/B3)."""
import argparse
import base64
import gzip
import collections
import concurrent.futures
import datetime as dt
import json
import re
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path

BASE = 'https://bvmf.bmfbovespa.com.br/InstDados/SerHist/'
PASTA = Path(__file__).resolve().parents[1] / 'dados' / 'fechamentos'
CODIGO = re.compile(rb'[A-Z]{4}[0-9]{1,2}')

def linhas(arq):
    for r in arq:
        if not r.startswith(b'01') or r[24:27] != b'010' or r[10:12] not in (b'02', b'96'): continue
        ticker = r[12:24].strip()
        if not CODIGO.fullmatch(ticker): continue
        d = r[2:10].decode('ascii')
        preco = int(r[108:121])
        if not preco or r[210:217] != b'0000001': continue
        yield ticker.decode('ascii'), f'{d[:4]}-{d[4:6]}-{d[6:]}', preco

def atualizar(ano, dia=None):
    with tempfile.TemporaryFile() as tmp:
        nome = f'COTAHIST_D{dia:%d%m%Y}.ZIP' if dia is not None else f'COTAHIST_A{ano}.ZIP'
        pedido=urllib.request.Request(BASE+nome,headers={'User-Agent':'Licin/1.0'})
        with urllib.request.urlopen(pedido,timeout=90) as r: shutil.copyfileobj(r,tmp)
        with zipfile.ZipFile(tmp) as z:
            arq, = z.namelist()
            dados=collections.defaultdict(dict)
            with z.open(arq) as f:
                for ticker,data,preco in linhas(f): dados[ticker][data]=preco
    if len(dados)<50: raise ValueError('Arquivo sem cobertura suficiente para '+str(ano))
    pasta=PASTA/str(ano);pasta.mkdir(parents=True,exist_ok=True)
    grupos=collections.defaultdict(dict)
    for ticker, serie in dados.items(): grupos[ticker[0]][ticker]=serie
    for letra, grupo in grupos.items():
        destino=pasta/(letra+'.gz.b64')
        base=json.loads(gzip.decompress(base64.b64decode(destino.read_bytes()))) if dia is not None and destino.exists() else {}
        for ticker, serie in grupo.items():
            base[ticker]=sorted({**dict(base.get(ticker,[])), **serie}.items())
        destino.write_bytes(base64.b64encode(gzip.compress(json.dumps(base,separators=(',',':')).encode(),mtime=0)))
    print(ano,len(dados),sum(map(len,dados.values())),flush=True)

if __name__ == '__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--ano',type=int,action='append')
    p.add_argument('--incremental',action='store_true')
    a=p.parse_args()
    if a.incremental:
        import urllib.error
        hoje=dt.date.today()
        for deslocamento in range(4,0,-1):
            dia=hoje-dt.timedelta(days=deslocamento)
            if dia.weekday() > 4: continue
            try: atualizar(dia.year,dia)
            except urllib.error.HTTPError as erro:
                if erro.code != 404: raise
        raise SystemExit(0)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as exe:
        list(exe.map(atualizar,a.ano or [dt.date.today().year]))
