import runpy, unittest
from pathlib import Path
P=Path(__file__).resolve().parents[1]/'scripts'/'proventos_ri_bbas.py'
m=runpy.run_path(str(P)) if P.exists() else {}
parse=m.get('parse_bbas_pdf',lambda *_:None)
collect=m.get('coletar_bbas',lambda *_,**kw:{"eventos":[],"revisao":[]})
U="https://www.rad.cvm.gov.br/ENET/frmDownloadDocumento.aspx?Tela=ext&descTipo=IPE&numProtocolo=1559643"
HEAD="Banco do Brasil S.A. CNPJ 00.000.000/0001-91. Fato Relevante. Remuneração aos Acionistas. "
T=HEAD+"""O BB comunica que aprovou em 14/08/2026 a distribuição de R$ 196.992.000,00 sob a forma de Juros sobre o Capital Próprio (JCP).
Ações JCP (R$) por ação
Ações BB – ON R$ 0,03450628312
Os valores serão pagos em 11/09/2026, tendo como base a posição acionária de 01/09/2026, sendo as ações negociadas “ex” a partir de 02/09/2026.
Brasília (DF), 19 de agosto de 2026.
MATERIAL FACT PAYMENT September 19, 2026"""
S=HEAD+"""O Banco do Brasil aprovou, em 10/08/2026, a distribuição de R$ 584.910.838,17 sob a forma de Juros sobre Capital Próprio (JCP).
Ações BB – ON Valor por ação Valor atualizado até 12/08/2026
JCP complementar R$ 0,10245643978 R$ 0,10413811686
Os valores pagos serão atualizados, pela taxa Selic, da data do balanço (30/06/2026) até a data do pagamento (11/09/2026) e terão como base a posição acionária de 01/09/2026. As ações serão nego\x02ciadas a “ex” a partir de 02/09/2026.
Brasília (DF), 12 de agosto de 2026."""
class Test(unittest.TestCase):
 def test_confirmado_e_pt(self):
  e=parse(T,U,'2026-08-19')
  self.assertEqual((e['dataCom'],e['dataExRi'],e['pagamento'],e['valorPorAcao'],e['aprovadoEm']),('2026-09-01','2026-09-02','2026-09-11',0.03450628312,'2026-08-14'))
 def test_complementar_nominal(self):
  e=parse(S,U,'2026-08-12')
  self.assertEqual(e['valorPorAcao'],0.10245643978)
  self.assertIn('avisoValor',e)
 def test_incertezas_e_outro_emissor_e_prazo(self):
  for t in [HEAD+'Reduzir payout de 30% para 25%. Não haverá anúncios intermediários. Será anunciado em 17/02/2027, com pagamento em 10/03/2027.',
    T.replace('serão pagos em','serão pagos até'), 'CANCELADO. '+T, 'Proposta submetida à aprovação. '+T, T.replace('00.000.000/0001-91','23.000.000/0001-91'),T.replace('01/09/2026','01/08/2026')]:
   self.assertIsNone(parse(t,U,'2026-08-19'))
 def test_revisao_nao_aparece_confirmada(self):
  eventos=[{'titulo':'JCP antecipação 3T26','tipo':'Fato Relevante','data':'2026-08-19','url':U},
           {'titulo':'Cancelamento do JCP','tipo':'Fato Relevante','data':'2026-08-20','url':U.replace('1559643','1559644')}]
  r=collect(eventos,lambda u:T if u==U else 'cancelado','2026-08-21')
  self.assertEqual(r['eventos'],[])
  self.assertEqual(len(r['revisao']),1)
 def test_republicacao_nao_duplica(self):
  eventos=[{'titulo':'JCP antecipação 3T26','tipo':'Fato Relevante','data':'2026-08-19','url':U},
           {'titulo':'JCP antecipação 3T26','tipo':'Fato Relevante','data':'2026-08-20','url':U.replace('1559643','1559644')}]
  r=collect(eventos,lambda u:T if u==U else T.replace('11/09/2026','12/09/2026'),'2026-08-21')
  self.assertEqual([x['pagamento'] for x in r['eventos']],['2026-09-12'])
 def test_url_externa_ou_outro_tipo_nao_sao_fonte(self):
  self.assertIsNone(parse(T,U.replace('www.rad.cvm.gov.br','foo.invalid'),'2026-08-19'))
  self.assertIsNone(parse(T,U.replace('descTipo=IPE','descTipo=ITR'),'2026-08-19'))
unittest.main()
