"""Coleta apenas tabelas dos emissores, sem adivinhar data-ex, valor ou data de crédito."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import urlopen, Request
from zoneinfo import ZoneInfo

RAIZ = Path(__file__).resolve().parents[1]

class Tabelas(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.resultado = []
        self.tabela = None
        self.linha = None
        self.celula = None

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.tabela = []
        elif tag == "tr" and self.tabela is not None:
            self.linha = []
        elif tag in ("td", "th") and self.linha is not None:
            self.celula = []
        elif tag == "br" and self.celula is not None:
            self.celula.append(" ")

    def handle_data(self, data):
        if self.celula is not None:
            self.celula.append(data)

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self.celula is not None:
            self.linha.append(" ".join("".join(self.celula).split()))
            self.celula = None
        elif tag == "tr" and self.linha is not None:
            self.tabela.append(self.linha)
            self.linha = None
        elif tag == "table" and self.tabela is not None:
            self.resultado.append(self.tabela)
            self.tabela = None
            self.linha = None
            self.celula = None

def tabelas(html):
    parser = Tabelas()
    parser.feed(html)
    return parser.resultado

def dia(valor):
    if not isinstance(valor, str) or not re.fullmatch(r"\d\d/\d\d/\d{4}",valor.strip()):
        return None
    try:
        return datetime.strptime(valor.strip(),"%d/%m/%Y").date().isoformat()
    except ValueError:
        return None

def evento(ticker,tipo,com,ex,pag,valor,fonte,hoje):
    base, data_ex, pagamento = dia(com),dia(ex),dia(pag)
    if tipo not in ("Dividendo","JCP") or not base or not pagamento or pagamento < max(hoje,base):
        return None
    if ex and (not data_ex or not base < data_ex <= pagamento):
        return None
    v = valor.removeprefix("R$").strip()
    if not re.fullmatch(r"\d{1,5},\d{1,14}",v):
        return None
    n = float(v.replace(",","."))
    if n <= 0:
        return None
    return dict(ticker=ticker,tipo=tipo,dataCom=base,dataExRi=data_ex,pagamento=pagamento,valorPorAcao=n,fonteRi=fonte)

def coletar(fontes,anterior,hoje,baixar):
    resultado={"fontes":{},"eventos":[]}
    def obter(item):
        ticker,(url,adaptador) = item
        try:
            itens=adaptador(tabelas(baixar(url)),url,hoje)
            if itens is None:
                raise ValueError("tabela não reconhecida")
            status={"estado":"ok","consultadoEm":hoje,"url":url}
        except Exception as erro:
            print(f"{ticker}: {erro}")
            antigo=anterior.get("fontes",{}).get(ticker,{})
            status={"estado":"indisponivel","consultadoEm":antigo.get("consultadoEm"),"url":url}
            itens=[e for e in anterior.get("eventos",[]) if e.get("ticker")==ticker]
        itens=[e for e in itens if e.get("ticker")==ticker and e.get("pagamento","")>=hoje]
        return ticker,status,itens
    with ThreadPoolExecutor(max_workers=5) as executor:
        for ticker,status,itens in executor.map(obter,fontes.items()):
            resultado["fontes"][ticker]=status
            resultado["eventos"].extend(itens)
    return resultado

def baixar(url):
    permitidos = {urlsplit(u).hostname for u,_ in FONTES.values()}
    with urlopen(Request(url,headers={"User-Agent":"Mozilla/5.0 (LICIN public investor-relations reader)"}),timeout=14) as r:
        fim=urlsplit(r.geturl())
        if fim.scheme!="https" or fim.hostname not in permitidos | {"isaenergia.aatb.com.br","www.itau.com.br"}:
            raise ValueError("origem final não reconhecida")
        dados=r.read(2500001)
        if len(dados)>2500000:
            raise ValueError("página maior que o limite")
        return dados.decode(r.headers.get_content_charset() or "utf-8",errors="replace")

def parse_caixa(ts,fonte,hoje):
    for tabela in ts:
        if not tabela or tabela[0][-5:] != ["Data Base","Data Ex-Dividendos","Data de Pagamento","Valor (milhões)","Valor por Ação"]:
            continue
        return [e for r in tabela[1:] if len(r) in (5,9) and
                (e:=evento("CXSE3","Dividendo",*r[-5:-2],r[-1],fonte,hoje))]
    return None

from proventos_ri_bb import parse_bbse
from proventos_ri_itau_isa import parse_isa, parse_itau, FONTE_ITAU, FONTE_ISA

FONTES = {
    "CXSE3":("https://www.ri.caixaseguridade.com.br/informacoes-aos-investidores/historico-de-dividendos-2/",parse_caixa),
    "BBSE3":("https://www.bbseguridaderi.com.br/servicos-aos-acionistas/dividendos-e-recompras",parse_bbse),
    "ISAE4":(FONTE_ISA,parse_isa),
    "ITUB4":(FONTE_ITAU,parse_itau),
}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--saida",type=Path,default=RAIZ/"dados"/"proventos-oficiais.json")
    p.add_argument("--data",default=datetime.now(ZoneInfo("America/Sao_Paulo")).date().isoformat())
    args=p.parse_args()
    date.fromisoformat(args.data)
    anterior=json.loads(args.saida.read_text()) if args.saida.exists() else {}
    resultado=coletar(FONTES,anterior,args.data,baixar)
    tmp=args.saida.with_suffix(".tmp")
    tmp.write_text(json.dumps(resultado,ensure_ascii=False,sort_keys=True,indent=2)+"\n")
    tmp.replace(args.saida)

if __name__=="__main__":
    main()
