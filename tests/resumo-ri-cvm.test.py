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
    def test_ausente_diferente_de_zero(self):
        self.assertIsNone(M["pagamentos"]({"6.02.06": ("Dividendos recebidos", 10)}))
        self.assertEqual(M["pagamentos"]({"6.03.06": ("Dividendos pagos", 0)}),0)

if __name__=="__main__":
    unittest.main()
