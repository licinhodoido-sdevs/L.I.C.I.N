"""Cemig: leem-se avisos do RI, nunca a coluna arredondada de histórico."""
from datetime import date
from decimal import Decimal
from html.parser import HTMLParser
from io import BytesIO
import json
import re
import unicodedata
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

FONTE_CEMIG = 'https://ri.cemig.com.br/divulgacao-e-resultados/avisos-comunicados-e-fatos-relevantes'
HOST = 'ri.cemig.com.br'
CDN = 'media.sumaq.report'
CDN_PREFIX = '/cemig-39dnnuek'
DATA = r'(\d{2}[./]\d{2}[./]\d{4})'
IDENT = '17.155.730/0001-64'


def normal(texto):
    texto = unicodedata.normalize('NFKD', texto.casefold())
    texto = ''.join(c for c in texto if not unicodedata.combining(c))
    return ' '.join(texto.split())


def dia(valor):
    d, m, a = re.split(r'[./]', valor)
    return date(int(a), int(m), int(d)).isoformat()


class DadosNext(HTMLParser):
    def __init__(self):
        super().__init__()
        self.dentro = False
        self.dados = []

    def handle_starttag(self, tag, attrs):
        if tag == 'script' and dict(attrs).get('id') == '__NEXT_DATA__':
            self.dentro = True

    def handle_endtag(self, tag):
        if tag == 'script':
            self.dentro = False

    def handle_data(self, data):
        if self.dentro:
            self.dados.append(data)


def documento_permitido(url):
    u = urlsplit(url)
    if u.scheme != 'https' or u.username or u.password or u.port is not None:
        return None
    caminho = u.path
    if u.hostname == CDN and caminho.startswith(CDN_PREFIX+'/'):
        caminho = caminho[len(CDN_PREFIX):]
    elif u.hostname != HOST:
        return None
    if not re.fullmatch(r'/docs/Aviso-aos-Acionistas-Cemig-\d{4}-\d{2}-\d{2}-[A-Za-z0-9]+\.pdf', caminho):
        return None
    return 'https://'+HOST+caminho


def localizar(html, hoje):
    """Reconhece link hospedado no RI/tenant da Cemig e respectiva data oficial."""
    p = DadosNext()
    p.feed(html)
    if not p.dados:
        raise ValueError('Diretório de avisos da Cemig não reconhecido.')
    alteracoes = {}
    def percorrer(obj):
        if isinstance(obj, list):
            for filho in obj:
                percorrer(filho)
        elif isinstance(obj, dict):
            if obj.get('postType') == 'file' and obj.get('fileMimeType') == 'application/pdf':
                d = obj.get('referenceDate', '')[:10]
                t = normal(obj.get('postTitle', ''))
                url = documento_permitido(obj.get('postUrl',''))
                provento = re.search(r'\bjcp\b|juros sobre capital|dividend|proventos', t)
                eh_aviso = re.search(r'declara|pagamento|retifica|republica|corrige', t)
                if url and provento and eh_aviso and re.fullmatch(r'\d{4}-\d{2}-\d{2}', d) and d <= hoje:
                    alteracoes[url] = {'data':d, 'url':url, 'origem':obj['postUrl'], 'titulo':t}
            for filho in obj.values():
                percorrer(filho)
    percorrer(json.loads(''.join(p.dados)))
    return sorted(alteracoes.values(), key=lambda n:(n['data'], n['url']))


def aviso(texto, publicado, fonte, corrigido=False):
    """Extrai apenas a estrutura declaratória reconhecida, com evidência ON e PN."""
    s = normal(texto)
    if IDENT not in s or 'aviso aos acionistas' not in s or not re.search(r'\bcmig4\b', s):
        return None
    marcador = re.findall(r'(?:declaracao|retificacao)(?: de| dos| da)? (jcp|dividendo[s]?)\b', s)
    if not marcador or len(set(marcador)) != 1:
        return None
    if not re.search(r'ordinarias\s*\(on\).{0,32}preferenciais\s*\(pn\)', s):
        return None
    v = re.findall(r'valor bruto por acao\s*r\$\s*(\d{1,5},\d{1,14})\b', s)
    com = re.findall(r'data [“"\']?com[- ]direitos[”"\']?\s*(?:\(?\s*1\s*\)\s*)?'+DATA, s)
    ex = re.findall(r'data [“"\']?ex[- ]direitos[”"\']?\s*'+DATA, s)
    pag = re.findall(r'data de pagamento\s+(.+?)(?=\(\s*1\s*\)\s*farao|aos acionistas|belo horizonte|$)', s)
    if any(len(x) != 1 for x in (v,com,ex,pag)):
        return None
    try:
        base, dataex = dia(com[0]), dia(ex[0])
        if not base < dataex or (not corrigido and publicado > base):
            return None
        bruto = Decimal(v[0].replace(',','.'))
        parcial = re.fullmatch(r'2\s*\(duas\)\s*parcelas iguais:?\s*[•·\-]?\s*primeira ate '+DATA+r'\s*e?\s*[•·\-]?\s*segunda ate '+DATA+r'\s*[.]?', pag[0])
        simples = re.fullmatch(r'(em\s+|ate\s+)?'+DATA+r'\s*[.]?', pag[0])
        if bruto <= 0 or not (parcial or simples):
            return None
        base_evento = dict(ticker='CMIG4',tipo='JCP' if marcador[0]=='jcp' else 'Dividendo',
                           dataCom=base,dataExRi=dataex,fonteRi=fonte)
        if parcial:
            d1, d2 = map(dia, parcial.groups())
            if not dataex <= d1 < d2:
                return None
            return {'eventos':[], 'prazos':[dict(base_evento, limite=d, parcela=i, parcelas=2,
                                               valorPorAcao=float(bruto/2)) for i,d in enumerate((d1,d2),1)]}
        pref, escrito = simples.groups()
        data_pg = dia(escrito)
        if data_pg < dataex:
            return None
        e = dict(base_evento,valorPorAcao=float(bruto))
        if pref and pref.strip() == 'ate':
            return {'eventos':[], 'prazos':[dict(e,limite=data_pg,parcela=1,parcelas=1)]}
        return {'eventos':[dict(e,pagamento=data_pg)],'prazos':[]}
    except ValueError:
        return None


class OrigemCemig(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, novo):
        u = urlsplit(novo)
        if u.scheme != 'https' or u.username or u.password or u.port is not None or (
            u.hostname != HOST and not (u.hostname == CDN and u.path.startswith(CDN_PREFIX+'/docs/'))
        ):
            raise ValueError('Redirecionamento externo recusado no RI Cemig.')
        return super().redirect_request(req, fp, code, msg, headers, novo)


def baixar_cemig(url, maximo):
    req = Request(url, headers={'User-Agent':'Mozilla/5.0 (LICIN leitor de RI público)'})
    with build_opener(OrigemCemig()).open(req, timeout=12) as r:
        b = r.read(maximo+1)
        if len(b) > maximo:
            raise ValueError('Resposta da Cemig excedeu o limite.')
        return b


def texto_pdf(bytes_pdf):
    from pypdf import PdfReader
    if not bytes_pdf.startswith(b'%PDF-'):
        raise ValueError('Anexo do RI não é PDF.')
    paginas = PdfReader(BytesIO(bytes_pdf)).pages
    if not 1 <= len(paginas) <= 3:
        raise ValueError('Somente avisos curtos são interpretados.')
    return '\n'.join(p.extract_text(extraction_mode='layout') or '' for p in paginas)


def coletar_cemig(hoje, baixar=baixar_cemig, extrair=texto_pdf):
    date.fromisoformat(hoje)
    fontes = {}
    estado = 'ok'
    for ano in (int(hoje[:4])-1, int(hoje[:4])):
        try:
            h = baixar(FONTE_CEMIG+'/'+str(ano),2_500_000).decode('utf-8')
            for n in localizar(h,hoje):
                fontes[n['url']] = n
        except Exception:
            estado = 'indisponivel'
    por_chave = {}
    bloqueados = set()
    for n in sorted(fontes.values(),key=lambda x:(x['data'],x['url'])):
        t = n['titulo']
        if not re.search(r'declara|retifica|republica|corrige',t):
            continue
        corrigido = bool(re.search(r'retifica|republica|corrige',t))
        try:
            try:
                txt = extrair(baixar(n['url'],3_000_000))
            except Exception:
                txt = extrair(baixar(n['origem'],3_000_000))
            a = aviso(txt,n['data'],n['url'],corrigido)
            if not a:
                raise ValueError('Aviso fora do modelo conhecido.')
        except Exception:
            if estado == 'ok':
                estado = 'parcial'
            if corrigido:
                # Sem vínculo explícito com um evento anterior, não publique valores que
                # a própria companhia pode ter substituído.
                bloqueados.update(por_chave)
            continue
        e = (a['eventos'] or a['prazos'])[0]
        chave = e['tipo'],e['dataCom']
        if chave in por_chave and por_chave[chave] != a and not corrigido:
            bloqueados.add(chave)
        else:
            por_chave[chave] = a
            if corrigido:
                bloqueados.discard(chave)
    return {'fonte':{'estado':estado,'url':FONTE_CEMIG,'consultadoEm':hoje if fontes else None,'cobertura':'declaracoes-em-layout-reconhecido'},
            'eventos':[e for k,a in por_chave.items() if k not in bloqueados
                       for e in a['eventos'] if e['pagamento'] >= hoje],
            'prazos':[e for k,a in por_chave.items() if k not in bloqueados
                      for e in a['prazos'] if e['limite'] >= hoje]}
