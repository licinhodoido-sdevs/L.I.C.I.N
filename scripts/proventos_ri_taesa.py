"""Selected single-kind, exact-date notices from TAESA's own investor-relations feed."""
from datetime import date
from decimal import Decimal
from html import unescape
from io import BytesIO
import json
import re
import unicodedata
from urllib.parse import urlsplit, urlencode
from pypdf import PdfReader

FONTE_TAESA='https://ri.taesa.com.br/informacoes-financeiras/dividendos/'
TAESA_FEED='https://ri.taesa.com.br/wp-admin/admin-ajax.php?'+urlencode(dict(action='meuspts',pt='aviso-acionistas',slugs='aviso-acionistas',ppp=10,cat='',exccat='nao-dividendo',lang='pt-br'))
MESES='janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split()
DATA=r'(\d{1,2} de (?:'+'|'.join(MESES)+r') de \d{4})'
DINHEIRO=r'r\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2,14})'
DIV=r'dividendos?(?: intercalares?| intermediarios?| adicionais?| extraordinarios?)?'
JCP=r'(?:jcp|juros sobre (?:o )?capital proprio)'
RISCO=r'\b(?:retificac\w+|corrig\w+|correc\w+|cancel\w+|suspens\w+|adiamen\w+|alteracao|parcelas?)\b'

def normalizar(s):
    s=re.sub(r'[\u00ad\u200b]','',s)
    return ' '.join(''.join(c for c in unicodedata.normalize('NFD',s.lower()) if not unicodedata.combining(c)).split())

def url_pdf(url):
    if not isinstance(url,str):
        return False
    try:
        u=urlsplit(url)
        return u.scheme=='https' and u.netloc=='ri.taesa.com.br' and not u.query and not u.fragment and bool(re.fullmatch(r'/wp-content/uploads/(?:[A-Za-z0-9._-]+/)*[A-Za-z0-9._%-]+\.pdf',u.path,re.I)) and not any(s in ('.','..') for s in u.path.split('/'))
    except ValueError:
        return False

def tipo(s):
    d=bool(re.search(r'\b'+DIV+r'\b',s))
    j=bool(re.search(r'\b'+JCP+r'\b',s))
    return None if d==j else 'Dividendo' if d else 'JCP'

def selecionar_avisos(payload):
    try:
        d=json.loads(payload)
        posts=d['data']['post']['posts']
        if d['success'] is not True or not isinstance(posts,list):
            return None
    except (ValueError,TypeError,KeyError):
        return None
    achados=[]
    for post in posts[:10]:
        if not isinstance(post,dict):
            return None
        titulo,url=post.get('titulo'),post.get('link')
        if not isinstance(titulo,str):
            return None
        titulo=normalizar(re.sub(r'<[^>]*>',' ',unescape(titulo)))
        if not re.search(r'\b(?:'+DIV+'|'+JCP+r')\b',titulo):
            continue
        if re.search(RISCO,titulo):
            return None
        if tipo(titulo) and post.get('documento_multi') in (None,False) and url_pdf(url) and url not in achados:
            achados.append(url)
    return achados

def data(s):
    d,m,y=s.split(' de ')
    return date(int(y),MESES.index(m)+1,int(d)).isoformat()

def parse_taesa_texto(texto,fonte,hoje):
    if not url_pdf(fonte):
        return None
    s=normalizar(texto)
    if not all(re.search(p,s) for p in (r'\b07\.859\.971/0001-30\b',r'\baviso aos acionistas\b',r'\btaee3\s*,\s*taee4 e taee11\b',r'\baprovou a distribuicao de proventos\b')) or re.search(RISCO,s):
        return None
    classe=tipo(s)
    if not classe:
        return None
    forma=DIV if classe=='Dividendo' else JCP
    pagamento=list(re.finditer(r'\bo pagamento d(?:o|os|e) '+forma+r' ocorrera no dia '+DATA+r'\s*,?\s*com base na posicao acionaria do dia '+DATA+r'\s*\.\s*a partir do dia '+DATA+r'\s*,?\s*as acoes e units passarao a ser negociadas [“"]?\s*ex[- ]'+forma+r'\b',s))
    aprovado=re.findall(r'\brio de janeiro,\s*'+DATA+r'\.',s)
    if len(pagamento)!=1 or len(aprovado)!=1:
        return None
    p=pagamento[0]
    anterior=s[:p.start()]
    tabela=list(re.finditer(r'\bpor acao taee3\s*/\s*taee4\b.{0,100}\bpor unit\b',anterior))
    if len(tabela)!=1:
        return None
    valores=re.findall(DINHEIRO,anterior[tabela[0].end():])
    if len(valores)!=3:
        return None
    total,acao,unit=map(lambda v:Decimal(v.replace('.','').replace(',','.')),valores)
    if not (total>unit>acao>0) or abs(unit-acao*3)>Decimal('0.000000001'):
        return None
    try:
        pag,base,ex=map(data,p.groups())
        aprov=data(aprovado[0])
        hoje=date.fromisoformat(hoje).isoformat()
    except (ValueError,TypeError):
        return None
    if not aprov<=base<ex<=pag or aprov>hoje:
        return None
    if pag<hoje:
        return []
    return [dict(ticker=t,tipo=classe,aprovadoEm=aprov,dataCom=base,dataExRi=ex,pagamento=pag,valorPorAcao=float(v),fonteRi=fonte) for t,v in [('TAEE3',acao),('TAEE4',acao),('TAEE11',unit)]]

def parse_taesa_pdf(dados,fonte,hoje):
    if not url_pdf(fonte) or not isinstance(dados,bytes) or not dados.startswith(b'%PDF-') or len(dados)>1500000:
        return None
    try:
        pdf=PdfReader(BytesIO(dados))
        if pdf.is_encrypted or len(pdf.pages)!=1:
            return None
        return parse_taesa_texto(pdf.pages[0].extract_text(),fonte,hoje)
    except Exception:
        return None

def coletar_taesa(baixar_bytes,hoje):
    links=selecionar_avisos(baixar_bytes(TAESA_FEED))
    if not links:
        return None
    linhas={}
    reconheceu=False
    for url in links:
        eventos=parse_taesa_pdf(baixar_bytes(url),url,hoje)
        if eventos is None:
            continue
        reconheceu=True
        for e in eventos:
            k=(e['ticker'],e['tipo'],e['dataCom'])
            if k in linhas and any(linhas[k][f]!=e[f] for f in ('dataExRi','pagamento','valorPorAcao')):
                return None
            linhas[k]=e
    return list(linhas.values()) if reconheceu else None
