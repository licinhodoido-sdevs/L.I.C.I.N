"""Tabelas dos emissores. Não infere data-ex nem data de deliberação."""
from datetime import date
import re
import unicodedata

FONTE_ITAU='https://migr-itau.mz-customers.com/relacoes-com-investidores/informacoes-ao-mercado/dividendos-e-jcp/'
FONTE_ISA='https://ri.isaenergiabrasil.com.br/pt/informacoes-financeiras/remuneracao-aos-acionistas'
MESES='jan fev mar abr mai jun jul ago set out nov dez'.split()
MESES_EXT='janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split()

def normal(s):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFD',s) if not unicodedata.combining(c)).lower().split())

def data(s):
    m=re.fullmatch(r'(\d{1,2})[./](\d{1,2})[./](\d{4})', s.strip())
    if m:
        d,mes,a=m.groups()
    else:
        m=re.fullmatch(r'(\d{1,2})-([a-z]{3})-(\d{2}|\d{4})',normal(s))
        if not m or m[2] not in MESES:
            return None
        d,mes,a=m.groups()
        mes=MESES.index(mes)+1
        if len(a)==2:
            a='20'+a
    try:
        return date(int(a),int(mes),int(d)).isoformat()
    except ValueError:
        return None

def valor(s):
    s=s.strip().removeprefix('R$').strip()
    if re.fullmatch(r'\d{1,5},\d{2,12}',s):
        return float(s.replace(',','.')) or None

def tipo_provento(s):
    s=normal(s)
    if s in ('jcp','jscp') or re.fullmatch(r'juros sobre (?:o )?capital proprio(?:\s*\([“" ]*jcp[”" ]*\))?',s):
        return 'JCP'
    if s in ('dividendo','dividendos'):
        return 'Dividendo'

def sem_duplicatas(eventos):
    return list({(e['ticker'],e['tipo'],e['dataCom'],e['pagamento'],e['valorPorAcao']):e for e in eventos}.values())

def parse_itau(tabelas, fonte, hoje):
    eventos=[]
    reconhecida=False
    for t in tabelas:
        if not any(len(r)>=8 and list(map(normal,r[:6]))==['competencia do exercicio','posicao acionaria brasil','posicao acionaria eua','data do pagamento brasil','data do pagamento eua','tipo de evento'] for r in t):
            continue
        reconhecida=True
        for r in t:
            if len(r) not in (8,9) or normal(r[0]) not in MESES_EXT:
                continue
            base,pagamento,tipo,n=data(r[1]),data(r[3]),tipo_provento(r[5]),valor(r[6])
            if tipo and n and base and pagamento and pagamento>=max(hoje,base):
                eventos.append(dict(ticker='ITUB4',tipo=tipo,dataCom=base,pagamento=pagamento,valorPorAcao=n,fonteRi=fonte))
    return sem_duplicatas(eventos) if reconhecida else None

def parse_isa(tabelas,fonte,hoje):
    eventos=[]
    reconhecida=False
    for t in tabelas:
        if not any(len(r)==8 and list(map(normal,r[:6]))==['tipo de provento','data de deliberacao','base de distribuicao','base','ex-direito','pagamento'] and 'bruto' in normal(r[7]) for r in t):
            continue
        reconhecida=True
        tipo=None
        for r in t:
            if len(r)==8 and r[0].strip():
                tipo=tipo_provento(r[0])
            elif len(r) not in (5,8) or (len(r)==8 and any(x.strip() for x in r[:3])):
                tipo=None
                continue
            if not tipo:
                continue
            base,ex,pagamento=map(data,r[-5:-2])
            n=valor(r[-1])
            if base and ex and pagamento and base<ex<=pagamento and pagamento>=hoje and n:
                eventos.append(dict(ticker='ISAE4',tipo=tipo,dataCom=base,dataExRi=ex,pagamento=pagamento,valorPorAcao=n,fonteRi=fonte))
    return sem_duplicatas(eventos) if reconhecida else None
