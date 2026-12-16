import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from proventos_ri_cemig import aviso, coletar_cemig, documento_permitido, localizar, texto_pdf

URL = 'https://ri.cemig.com.br/docs/Aviso-aos-Acionistas-Cemig-2026-12-10-Wcwk7QGf.pdf'
ORIG = 'https://media.sumaq.report/cemig-39dnnuek/docs/'
ORIGINAL = """COMPANHIA ENERGÉTICA DE MINAS GERAIS - CEMIG
CNPJ 17.155.730/0001-64
B3 (CMIG3, CMIG4)
AVISO AOS ACIONISTAS
Declaração de JCP
Valor bruto por ação R$ 0,22719373442
Data “com-direitos” (1) 22.12.2026
Data “ex-direitos” 23.12.2026
Data de pagamento 2 (duas) parcelas iguais:
• primeira até 30.06.2027 e
• segunda até 30.12.2027
(1) Farão jus os acionistas detentores de ações ordinárias (ON) e preferenciais (PN).
Belo Horizonte, 10 de dezembro de 2026."""
CORRECAO = ORIGINAL.replace('Declaração de JCP','Retificação de JCP').replace(
    '2 (duas) parcelas iguais:\n• primeira até 30.06.2027 e\n• segunda até 30.12.2027','em 30.12.2027')
def index(*itens):
    docs=[dict(postType='file', fileMimeType='application/pdf', referenceDate=d+'T03:00:00Z',
               postTitle=t,postUrl=ORIG+n) for d,t,n in itens]
    return ('<script id="__NEXT_DATA__" type="application/json">'+json.dumps({'docs':docs})+'</script>').encode()
N1 = URL.rsplit('/',1)[-1]
N2 = 'Aviso-aos-Acionistas-Cemig-2026-12-27-fixture.pdf'
DOCS = [('2026-12-10','Aviso - Declaração JCP',N1),('2026-12-27','Retificação de JCP',N2)]

PAGAMENTO_URL = 'https://ri.cemig.com.br/docs/Aviso-aos-Acionistas-Cemig-2026-12-14-zFn6kzBP.pdf'
PAGAMENTO = """COMPANHIA ENERGÉTICA DE MINAS GERAIS - CEMIG
CNPJ 17.155.730/0001-64
AVISO AOS ACIONISTAS
Pagamento da 2ª parcela dos proventos
Comunicamos aos nossos acionistas que a CEMIG efetuará, no dia 30/12/2026, o
pagamento da segunda parcela dos proventos referentes ao exercício 2025,
conforme detalhado a seguir:
Provento Data de Aprovação Data “com-direitos” Data “ex-direitos” Por ação Montante
Provento Aprovação direitos” direitos” ON/PN (R$) Total
(R$ mil)
Dividendos 30/04/2026 30/04/2026 04/05/2026 0,118177943 338.069
JSCP 18/12/2025 23/12/2025 26/12/2025 0,118401316 338.709
JSCP 23/09/2025 29/09/2025 30/09/2025 0,105698051 302.368
JSCP 17/06/2025 23/06/2025 24/06/2025 0,104303454 298.379
JSCP 20/03/2025 25/03/2025 26/03/2025 0,094558924 270.503
TOTAL 0,541139687 1.548.028
Belo Horizonte, 14 de dezembro de 2026."""
PAGAMENTO_DOC = ('2026-12-14','Pagamento da 2ª parcela dos proventos',PAGAMENTO_URL.rsplit('/',1)[-1])
DECLARACAO_ANTIGA = ORIGINAL.replace('Valor bruto por ação R$ 0,22719373442','Valor bruto por ação R$ 0,236802632').replace(
    '22.12.2026','23.12.2025').replace('23.12.2026','26.12.2025').replace('30.06.2027','30.06.2026').replace('30.12.2027','30.12.2026')
ANUAL_D1 = ('2025-12-18','Declaração de JCP','Aviso-aos-Acionistas-Cemig-2025-12-18-fixture.pdf')


class Teste(unittest.TestCase):
    def test_pagamento_confirmado_agrega_cinco_linhas_sem_repetir_prazo(self):
        def baixar(url,m):
            if '/docs/' not in url:
                return index(DOCS[0], PAGAMENTO_DOC, ANUAL_D1)
            if url.endswith(PAGAMENTO_DOC[2]):
                return PAGAMENTO.encode()
            if url.endswith(ANUAL_D1[2]):
                return DECLARACAO_ANTIGA.encode()
            return ORIGINAL.encode()
        a=coletar_cemig('2026-12-15',baixar=baixar,extrair=lambda b:b.decode())
        eventos=a['eventos']
        self.assertEqual(len(eventos),5)
        self.assertEqual({e['dataCom']:e['valorPorAcao'] for e in eventos},
                         {'2026-04-30':.118177943,'2025-12-23':.118401316,
                          '2025-09-29':.105698051,'2025-06-23':.104303454,
                          '2025-03-25':.094558924})
        self.assertTrue(all(e['pagamento']=='2026-12-30' and e['fonteRi']==PAGAMENTO_URL for e in eventos))
        self.assertEqual([p['limite'] for p in a['prazos']],['2027-06-30','2027-12-30'])
        self.assertEqual(next(e for e in eventos if e['dataCom']=='2025-12-23')['aprovadoEm'],'2025-12-18')

    def test_pagamento_incompleto_nao_inventa_evento(self):
        def baixar(url,m):
            if '/docs/' not in url:
                return index(PAGAMENTO_DOC)
            return PAGAMENTO.replace('0,094558924 270.503','270.503').encode()
        a=coletar_cemig('2026-12-15',baixar=baixar,extrair=lambda b:b.decode())
        self.assertEqual(a['eventos'],[])
        self.assertEqual(a['fonte']['estado'],'parcial')

    def test_limites_distintos_e_valores_sem_arredondar(self):
        a=aviso(ORIGINAL,'2026-12-10',URL)
        self.assertEqual(a['eventos'],[])
        self.assertEqual([(p['limite'],p['valorPorAcao']) for p in a['prazos']],
                         [('2027-06-30',0.11359686721),('2027-12-30',0.11359686721)])
        self.assertTrue(all('pagamento' not in p and p['dataCom']=='2026-12-22' and
                           p['dataExRi']=='2026-12-23' for p in a['prazos']))

    def test_data_so_se_tipo_inequivoco(self):
        self.assertIsNone(aviso(ORIGINAL.replace('segunda até','segunda em'),'2026-12-10',URL))
        self.assertIsNone(aviso(ORIGINAL.replace('preferenciais (PN)','OUTRAS'),'2026-12-10',URL))
        self.assertIsNone(aviso(ORIGINAL.replace('30.06.2027','31.06.2027'),'2026-12-10',URL))

    def test_url_estrita(self):
        self.assertIsNone(documento_permitido('https://media.sumaq.report/outro/docs/'+N1))
        self.assertIsNone(documento_permitido('https://ri.cemig.com.br.invalido/docs/'+N1))
        self.assertEqual(localizar(index(*DOCS).decode(),'2026-12-14')[0]['url'],URL)

    def test_retificacao_posterior_troca_prazo_por_exato(self):
        def baixar(url,m):
            if '/docs/' not in url:
                return index(*DOCS)
            return (CORRECAO if url.endswith(N2) else ORIGINAL).encode()
        a=coletar_cemig('2026-12-29',baixar=baixar,extrair=lambda b:b.decode())
        self.assertEqual(a['prazos'],[])
        self.assertEqual(len(a['eventos']),1)
        self.assertEqual(a['eventos'][0]['pagamento'],'2027-12-30')

    def test_retificacao_nao_interpretavel_nao_conserva_previsao_corrigida(self):
        def baixar(url,m):
            if '/docs/' not in url:
                return index(*DOCS)
            return (b'incompleto' if url.endswith(N2) else ORIGINAL.encode())
        a=coletar_cemig('2026-12-29',baixar=baixar,extrair=lambda b:b.decode())
        self.assertEqual(a['prazos'],[])
        self.assertEqual(a['fonte']['estado'],'parcial')


if __name__=='__main__':
    unittest.main()
