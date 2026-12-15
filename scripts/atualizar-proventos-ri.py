"""Coleta apenas tabelas dos emissores, sem adivinhar data-ex, valor ou data de crédito."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from html.parser import HTMLParser
import json
import runpy
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import urlopen, Request, HTTPRedirectHandler, build_opener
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

def coletar_banco_do_brasil(hoje):
    from proventos_ri_bbas import coletar_bbas
    fonte = "https://ri.bb.com.br/"
    cvm = json.loads((RAIZ/"dados"/"comunicados"/"1023.json").read_text())
    ler_pdf = runpy.run_path(str(RAIZ/"scripts"/"atualizar-comunicados.py"))["ler_pdf"]
    resultado = coletar_bbas(cvm.get("fatos",[]), lambda url: ler_pdf(url,"fatos")[0], hoje)
    atual = cvm.get("dadosAte")
    leitura_ok = bool(atual and (date.fromisoformat(hoje)-date.fromisoformat(atual)).days<=5)
    estado = "ok" if leitura_ok and not (resultado["revisao"] or resultado["erros"]) else "parcial"
    return {"fontes":{"BBAS3":{"estado":estado,"consultadoEm":hoje if leitura_ok else None,"url":fonte}},
            "eventos":[e for e in resultado["eventos"] if e["pagamento"]>=hoje] if leitura_ok else [],"prazos":[]}

class ApenasHost(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        alvo=urlsplit(newurl)
        if alvo.scheme!="https" or alvo.netloc!=urlsplit(req.full_url).netloc:
            raise ValueError("redirecionamento fora do RI")
        return super().redirect_request(req,fp,code,msg,headers,newurl)

def baixar_bytes(url, host):
    u=urlsplit(url)
    if u.scheme!="https" or u.netloc!=host:
        raise ValueError("origem de RI não permitida")
    req=Request(url,headers={"User-Agent":"Mozilla/5.0 (LICIN public investor-relations reader)"})
    with build_opener(ApenasHost()).open(req,timeout=10) as r:
        dados=r.read(1500001)
    if len(dados)>1500000:
        raise ValueError("comunicado maior que o limite")
    return dados

def coletar_taesa_ri(hoje):
    from proventos_ri_taesa import coletar_taesa, FONTE_TAESA
    eventos=coletar_taesa(lambda url:baixar_bytes(url,"ri.taesa.com.br"),hoje)
    return {"fontes":{t:{"estado":"parcial" if eventos is not None else "indisponivel",
                         "consultadoEm":hoje if eventos is not None else None,"url":FONTE_TAESA}
                      for t in ("TAEE3","TAEE4","TAEE11")},
            "eventos":eventos or []}


def coletar_cemig_ri(hoje):
    from proventos_ri_cemig import coletar_cemig
    resultado=coletar_cemig(hoje)
    fontes={t:resultado["fonte"] for t in ("CMIG3","CMIG4")}
    eventos=[{**e,"ticker":t} for e in resultado["eventos"] for t in fontes]
    prazos=[]
    if resultado["fonte"]["estado"]!="indisponivel":
        agrupados={}
        for e in resultado["prazos"]:
            chave=(e["tipo"],e["dataCom"],e["dataExRi"],e["valorPorAcao"],e["fonteRi"])
            agrupados.setdefault(chave,set()).add(e["limite"])
        for (tipo,base,ex,valor,origem),limites in agrupados.items():
            for t in fontes:
                prazos.append(dict(ticker=t,tipo=tipo,dataCom=base,dataEx=ex,valorPorAcao=valor,url=origem,limites=sorted(limites)))
    return {"fontes":fontes,"eventos":eventos,"prazos":prazos}


def adicionar(resultado, suplementos):
    for fonte in suplementos:
        resultado["fontes"].update(fonte.get("fontes",{}))
        resultado["eventos"].extend(fonte.get("eventos",[]))
        resultado.setdefault("prazos",[]).extend(fonte.get("prazos",[]))


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--saida",type=Path,default=RAIZ/"dados"/"proventos-oficiais.json")
    p.add_argument("--data",default=datetime.now(ZoneInfo("America/Sao_Paulo")).date().isoformat())
    args=p.parse_args()
    date.fromisoformat(args.data)
    anterior=json.loads(args.saida.read_text()) if args.saida.exists() else {}
    resultado=coletar(FONTES,anterior,args.data,baixar)
    def executar(par):
        funcao,origens=par
        try:
            return funcao(args.data)
        except Exception as erro:
            print(f"{', '.join(origens)}: {erro}")
            return {"fontes":{t:{"estado":"indisponivel","consultadoEm":None,"url":u} for t,u in origens.items()}}
    extras=[(coletar_banco_do_brasil,{"BBAS3":"https://ri.bb.com.br/"}),
            (coletar_cemig_ri,{t:"https://ri.cemig.com.br/divulgacao-e-resultados/avisos-comunicados-e-fatos-relevantes" for t in ("CMIG3","CMIG4")}),
            (coletar_taesa_ri,{t:"https://ri.taesa.com.br/informacoes-financeiras/dividendos/" for t in ("TAEE3","TAEE4","TAEE11")})]
    with ThreadPoolExecutor(max_workers=3) as pool:
        adicionar(resultado,pool.map(executar,extras))
    tmp=args.saida.with_suffix(".tmp")
    tmp.write_text(json.dumps(resultado,ensure_ascii=False,sort_keys=True,indent=2)+"\n")
    tmp.replace(args.saida)

if __name__=="__main__":
    main()
