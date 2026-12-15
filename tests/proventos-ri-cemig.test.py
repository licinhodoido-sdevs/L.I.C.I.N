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


class Teste(unittest.TestCase):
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
