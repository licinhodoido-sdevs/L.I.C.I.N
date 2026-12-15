import runpy
import unittest
from pathlib import Path
M=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts"/"atualizar-resumo-ri.py"))

class ResumoRi(unittest.TestCase):
    def test_deduplicacao_e_exclusao(self):
        linhas={
            "6.03.01": ("Dividendos e JCP pagos", -1200),
            "6.03.01.01": ("Dividendos pagos", -1000),
            "6.03.01.02": ("JCP pagos", -200),
            "6.02.01": ("Dividendos recebidos", 300),
            "6.03.04": ("Dividendos pagos a acionistas não controladores", -400),
            "6.03.06": ("Juros de instrumento de capital próprio pagos", -300),
            "6.03.07": ("Pagamento de financiamento", -500),
        }
        # A linha de instrumento de dívida/híbrido não é provento.
        self.assertEqual(M["pagamentos"](linhas), 1200)
    def test_historico_prefere_consolidado_e_nao_confunde_trimestre_com_ano(self):
        montar = M.get("linhas_anuais", lambda *_: [])
        docs = {("2025-12-31", "consolidado"): "https://www.rad.cvm.gov.br/Relatorio",
                ("2025-12-31", "individual"): "https://www.rad.cvm.gov.br/Individual"}
        resumos = {
            "2025-12-31|DFP|consolidado": {"inicio": "2025-01-01", "fim": "2025-12-31", "lucro": -300, "proventosPagos": 500},
            "2025-12-31|DFP|individual": {"inicio": "2025-01-01", "fim": "2025-12-31", "lucro": 6, "proventosPagos": 2},
            "2024-12-31|DFP|individual": {"inicio": "2024-10-01", "fim": "2024-12-31", "lucro": 5, "proventosPagos": 1},
            "2023-12-31|DFP|individual": {"inicio": "2023-01-01", "fim": "2023-12-31", "lucro": 8, "proventosPagos": None}
        }
        self.assertEqual([(2025, "consolidado", -300, 500), (2023, "individual", 8, None)],
                         [(r["ano"], r["escopo"], r["lucro"], r["proventosPagos"]) for r in montar(resumos, docs)])
        self.assertEqual(montar(resumos, docs)[0]["documento"], docs["2025-12-31","consolidado"])

    def test_ausente_diferente_de_zero(self):
        self.assertIsNone(M["pagamentos"]({"6.02.06": ("Dividendos recebidos", 10)}))
        self.assertEqual(M["pagamentos"]({"6.03.06": ("Dividendos pagos", 0)}),0)

if __name__=="__main__":
    unittest.main()
