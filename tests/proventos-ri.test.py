import importlib.util
import pathlib
import unittest
import sys

p = pathlib.Path(__file__).resolve().parents[1]/"scripts"/"atualizar-proventos-ri.py"
sys.path.insert(0, str(p.parent))
spec = importlib.util.spec_from_file_location("proventos_ri", p)
ri = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ri)

class Coleta(unittest.TestCase):
    def test_tabela_conserva_separacao_das_celulas(self):
        entrada = '<table><tr><th>Data <b>ex</b></th><td>30/06/2027<br>30/12/2027</td></tr></table>'
        self.assertEqual(ri.tabelas(entrada), [[['Data ex','30/06/2027 30/12/2027']]])

    def test_valor_e_datas_explicitos(self):
        e = ri.evento("CXSE3", "Dividendo", "04/01/2027", "05/01/2027", "13/01/2027", "0,36", "https://ri.example.com/", "2026-12-14")
        self.assertEqual((e["dataCom"],e["dataExRi"],e["pagamento"],e["valorPorAcao"]),("2027-01-04","2027-01-05","2027-01-13",.36))
        for invalido in ["até 30/06/2027","30/06/2027 30/12/2027","30/02/2027"]:
            self.assertIsNone(ri.evento("CMIG4", "JCP", "22/12/2026", "23/12/2026", invalido, "0,11360", "https://ri.example.com/", "2026-12-14"))
        
    def test_adaptadores_separam_parcelas_e_nao_inventam_data_ex(self):
        data="2026-12-14"
        isa=[["Tipo de Provento","Data de Deliberação","Base de Distribuição","Base","Ex-Direito","Pagamento","Volume","R$ / Ação Bruto"],["JCP","12-dez-26","Resultado","10-dez-26","11-dez-26","22-dez-26","212,8","0,302575"],["28-jan-27","29-jan-27","30-abr-27","70,9","0,100858"],["25-fev-27","26-fev-27","30-abr-27","70,9","0,100858"]]
        es=ri.parse_isa([isa],ri.FONTE_ISA,data)
        self.assertEqual([e["dataCom"] for e in es],["2026-12-10","2027-01-28","2027-02-25"])
        self.assertTrue(all("aprovadoEm" not in e for e in es))
        itau=[["Competência do Exercício","Posição Acionária Brasil","Posição Acionária EUA","Data do Pagamento Brasil","Data do Pagamento EUA","Tipo de Evento","Bruto","Líquido"],["Janeiro","30.12.2026","31.12.2026","01.02.2027","08.02.2027","JCP","0,018182","0,015"]]
        ev=ri.parse_itau([itau],ri.FONTE_ITAU,data)
        self.assertEqual(ev[0]["pagamento"],"2027-02-01")
        self.assertNotIn("dataExRi",ev[0])
        self.assertIsNone(ri.parse_itau([[["Layout mudou"]]],ri.FONTE_ITAU,data))

    def test_falha_retem_dado_com_marca_de_desatualizado(self):
        e={"ticker":"TAEE3","pagamento":"2027-01-01"}
        anterior={"fontes":{"TAEE3":{"estado":"ok","consultadoEm":"2026-12-13"}},"eventos":[e]}
        def falha(_):
            raise RuntimeError("timeout")
        r=ri.coletar({"TAEE3":("https://ri.example.com/",lambda *_:[])},anterior,"2026-12-14",falha)
        self.assertEqual(r["eventos"],[e])
        self.assertEqual(r["fontes"]["TAEE3"]["estado"],"indisponivel")
        self.assertEqual(r["fontes"]["TAEE3"]["consultadoEm"],"2026-12-13")

if __name__=="__main__":
    unittest.main()
