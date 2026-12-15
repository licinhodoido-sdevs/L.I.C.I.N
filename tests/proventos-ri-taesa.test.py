import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from proventos_ri_taesa import parse_taesa_texto, selecionar_avisos

URL="https://ri.taesa.com.br/wp-content/uploads/2018/11/aviso.pdf"
TEXTO="""CNPJ/MF 07.859.971/0001-30
AVISO AOS ACIONISTAS
TAEE3, TAEE4 e TAEE11 — aprovou a distribuição de proventos a título de dividendos intercalares.
por ação TAEE3/TAEE4 (R$) pagar por Unit R$ 363.828.105,75 R$ 0,35203605232 R$ 1,05610815696
O pagamento dos dividendos intercalares ocorrerá no dia 27 de janeiro de 2027, com base na posição acionária do dia 16 de novembro de 2026.
A partir do dia 17 de novembro de 2026, as ações e units passarão a ser negociadas “ex-dividendos intercalares”.
Rio de Janeiro, 11 de novembro de 2026."""
class Taesa(unittest.TestCase):
    def test_aviso_com_as_tres_datas_e_valores(self):
        itens=parse_taesa_texto(TEXTO,URL,"2026-12-14")
        self.assertEqual([(e["ticker"],e["valorPorAcao"]) for e in itens],[("TAEE3",.35203605232),("TAEE4",.35203605232),("TAEE11",1.05610815696)])
        self.assertEqual({(e["dataCom"],e["dataExRi"],e["pagamento"]) for e in itens},{("2026-11-16","2026-11-17","2027-01-27")})
    def test_nao_converte_observacao_em_pagamento(self):
        for t in (TEXTO.replace('ocorrerá no dia','ocorrerá até'),TEXTO+' Cancelamento.',TEXTO.replace('17 de novembro','31 de novembro')):
            self.assertIsNone(parse_taesa_texto(t,URL,"2026-12-14"))
    def test_revisao_no_indice_bloqueia_antigo(self):
        registro={'documento_multi':False,'link':URL,'titulo':'Aviso – Pagamento de Dividendos'}
        dados={'success':True,'data':{'post':{'posts':[registro]}}}
        self.assertEqual(selecionar_avisos(json.dumps(dados)),[URL])
        dados['data']['post']['posts'].insert(0,{**registro,'titulo':'Retificação de dividendos'})
        self.assertIsNone(selecionar_avisos(json.dumps(dados)))
if __name__=="__main__":
    unittest.main()
