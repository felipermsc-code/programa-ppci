"""Casos conferidos manualmente com as tabelas da IN 1 - Parte 2."""
import pytest
from app.motor import Imovel, avaliar


def st(r, nome):
    return next(i for i in r.itens if i["smsci"].lower().startswith(nome.lower()))


def test_loja_pequena_terrea_tabela2():
    r = avaliar(Imovel(divisao="C-1", area=300, altura=0, pavimentos=1, lotacao=40))
    assert r.tabela["id"] == "T2" and r.coluna["rotulo"] == "C"
    assert st(r, "Brigada")["status"] == "exigido"
    assert st(r, "Extintores")["status"] == "exigido" and st(r, "Extintores")["vital"]
    assert st(r, "Hidráulico")["status"] == "nao_exigido"          # nota 6: < 4 pavimentos
    assert st(r, "Instalações elétricas")["status"] == "exigido"    # nota 2: área ≥ 200
    assert st(r, "Plano")["status"] == "nao_exigido"
    assert st(r, "Detecção")["status"] == "nao_exigido"


def test_loja_150m2_dispensa_instalacao_eletrica():
    r = avaliar(Imovel(divisao="C-1", area=150, altura=0, pavimentos=1, lotacao=20))
    assert st(r, "Instalações elétricas")["status"] == "nao_exigido"


def test_restaurante_dois_pavimentos():
    r = avaliar(Imovel(divisao="F-8", area=500, altura=3.5, pavimentos=2, lotacao=120))
    assert r.tabela["id"] == "T2" and r.coluna["rotulo"].startswith("F-1")
    assert st(r, "Brigada")["status"] == "exigido"                  # nota 1 não isenta F-8
    assert st(r, "Controle de Materiais")["status"] == "exigido"    # nota 3: lotação ≥ 100
    assert st(r, "Iluminação")["status"] == "exigido"               # nota 7: > 1 pavimento
    assert st(r, "Instalações elétricas")["status"] == "nao_exigido"  # nota 10: < 250 pessoas
    assert st(r, "Proteção estrutural")["status"] == "nao_exigido"  # nota 8: só F-6
    assert st(r, "Saídas")["vital"] is True                         # nota 9: vital p/ F-8


def test_sem_lotacao_fica_pendente():
    r = avaliar(Imovel(divisao="F-8", area=500, altura=0, pavimentos=1))
    assert st(r, "Controle de Materiais")["status"] == "verificar"
    assert any("lotação" in a for a in r.alertas)


def test_apartamentos_tabela3_por_altura():
    r = avaliar(Imovel(divisao="A-2", area=2000, altura=20, pavimentos=7))
    assert r.tabela["id"] == "T3-A2A3" and r.coluna["rotulo"] == "15 < H ≤ 30"
    assert st(r, "Compartimentação vertical")["status"] == "verificar"  # nota 4
    assert st(r, "Chuveiros")["status"] == "nao_exigido"


def test_comercio_grande_terreo_tabela5():
    r = avaliar(Imovel(divisao="C-2", area=1000, altura=0, pavimentos=1))
    assert r.tabela["id"] == "T5" and r.coluna["rotulo"] == "Térreo"


def test_altura_acima_de_12_com_area_pequena_usa_tabela_do_grupo():
    r = avaliar(Imovel(divisao="D-1", area=600, altura=15, pavimentos=6))
    assert r.tabela["id"] == "T6" and r.coluna["rotulo"] == "12 < H ≤ 23"


def test_limite_750_gera_alerta():
    r = avaliar(Imovel(divisao="D-1", area=750, altura=0, pavimentos=1))
    assert r.tabela["id"] == "T2" and r.alertas


def test_a1_pede_coluna_e_depois_avalia():
    r = avaliar(Imovel(divisao="A-1", area=120, altura=0))
    assert r.tabela["id"] == "T3-A1" and r.precisa_coluna
    r = avaliar(Imovel(divisao="A-1", area=120, altura=0, coluna=0))
    assert st(r, "Isolamento")["status"] == "exigido"   # nota 11: geminada


def test_divisao_sem_tabela():
    r = avaliar(Imovel(divisao="F-7", area=100, altura=0))
    assert r.tabela is None and "IN 24" in r.mensagem


def test_terrea_zera_altura():
    r = avaliar(Imovel(divisao="C-1", area=1000, altura=5, pavimentos=1))
    assert r.coluna["rotulo"] == "Térreo"


# Memorial real (escola E-1, 5.107,16 m² conforme comprovante do CBMSC, H 15,40 m, 5 pavimentos, 997 pessoas):
# os 15 sistemas do memorial saem exigidos e os 4 ausentes saem não exigidos.
MEMORIAL_E1_EXIGIDOS = ["Acesso de viaturas", "Alarme", "Brigada", "Compartimentação vertical",
                        "Controle de materiais", "Detecção", "Extintores", "Gás", "Hidráulico",
                        "Iluminação", "Instalação elétrica", "Plano", "Proteção estrutural",
                        "Saídas", "Sinalização"]
MEMORIAL_E1_NAO = ["Chuveiros", "Compartimentação horizontal", "Controle de fumaça", "Elevador"]


def test_memorial_escola_e1():
    r = avaliar(Imovel(divisao="E-1", area=5107.16, altura=15.4, pavimentos=5, lotacao=997))
    assert r.tabela["id"] == "T7" and r.coluna["rotulo"] == "12 < H ≤ 23"
    for s in MEMORIAL_E1_EXIGIDOS:
        assert st(r, s)["status"] == "exigido", s
    for s in MEMORIAL_E1_NAO:
        assert st(r, s)["status"] == "nao_exigido", s


def test_escola_menor_dispensa_deteccao():
    r = avaliar(Imovel(divisao="E-1", area=4000, altura=15.4, pavimentos=5, lotacao=600))
    assert st(r, "Detecção")["status"] == "nao_exigido"      # T7 nota 7: E-1 só > 5.000 m²
    r = avaliar(Imovel(divisao="E-5", area=4000, altura=15.4, pavimentos=5, lotacao=600))
    assert st(r, "Detecção")["status"] == "exigido"          # E-5: > 750 m²


def test_residencial_a2_isento_brigada():
    r = avaliar(Imovel(divisao="A-2", area=2000, altura=20, pavimentos=7))
    assert st(r, "Brigada")["status"] == "nao_exigido"       # T3 nota 1
    r = avaliar(Imovel(divisao="A-3", area=2000, altura=20, pavimentos=7))
    assert st(r, "Brigada")["status"] == "exigido"


def test_nota_que_depende_de_fato_desconhecido():
    r = avaliar(Imovel(divisao="C-2", area=4000, altura=0, pavimentos=1, lotacao=300))
    ch = st(r, "Chuveiros")
    if ch["status"] != "nao_exigido":                           # célula marcada nesta coluna
        assert ch["status"] == "verificar" and "carga de incêndio" in ch["notas"][0]["complemento"]


def test_notas_alternativas_na_mesma_celula():
    # T24 (M-2): notas 3 (área ≥ 750) e 4 (altura > 12) na mesma célula valem como "ou"
    r = avaliar(Imovel(divisao="M-2", area=500, altura=15, pavimentos=5, coluna=0))
    assert st(r, "Iluminação")["status"] == "exigido"
    r = avaliar(Imovel(divisao="M-2", area=500, altura=6, pavimentos=2, coluna=0))
    assert st(r, "Iluminação")["status"] == "nao_exigido"


# ---------------------------------------------------------------- várias ocupações
from app.motor import Conjunto, Ocupacao, avaliar_conjunto  # noqa: E402


def item(o, nome):
    return next(i for i in o["itens"] if i["smsci"].lower().startswith(nome.lower()))


def test_exemplo2_ginasio_piscina_com_salas_e1_secundaria():
    # Complexo aquático: F-3 3.632,42 m² + E-1 341,69 m² (8,6%), térreo com mezanino, sem gás, com piscina.
    # Comprovante do CBMSC lista: AVtr, AI, BI, CMAR, DAI, IEL, IE, PPE, SE, SHP, SAL, TRRF, MSP, SAP.
    o = avaliar_conjunto(Conjunto(ocupacoes=[Ocupacao("F-3", 3632.42, 433), Ocupacao("E-1", 341.69, 98)],
                                  altura=0, pavimentos=1, area_total=3974.11, gas=False, riscos=["piscina"]))
    assert o["classificacao"] == "secundaria"
    exig = {i["smsci"] for i in o["itens"] if i["status"] == "exigido"}
    esperado = ["Acesso de viaturas", "Alarme", "Brigada", "Controle de materiais", "Detecção", "Instalação elétrica",
                "Iluminação", "Extintores", "Saídas", "Hidráulico", "Sinalização", "Proteção estrutural",
                "Medidas de segurança para piscinas", "Sistema antissucção"]
    for e in esperado:
        assert any(s.startswith(e) for s in exig), e
    assert len(exig) == len(esperado)
    assert item(o, "Gás")["status"] == "nao_exigido"


def test_mista_soma_area_e_usa_altura_total():
    # Art. 11, nota 5a: J-1 + F-8 sem compartimentação, 13 m -> coluna 12 < H ≤ 23 nas duas tabelas
    o = avaliar_conjunto(Conjunto(ocupacoes=[Ocupacao("J-1", 600), Ocupacao("F-8", 400, lotacao=300)],
                                  altura=13, pavimentos=5))
    assert o["classificacao"] == "mista"
    assert [p["resultado"].coluna["rotulo"] for p in o["partes"]] == ["12 < H ≤ 23", "12 < H ≤ 23"]
    assert all(p["area"] == 1000 for p in o["partes"])


def test_secundaria_aplica_so_na_area():
    # escritório (D-1) com pequena loja C-2 (< 10%): o que só a C-2 exige vale só na área dela
    o = avaliar_conjunto(Conjunto(ocupacoes=[Ocupacao("D-1", 950), Ocupacao("C-2", 50)], altura=0, pavimentos=1,
                                  lotacao=80))
    assert o["classificacao"] == "secundaria"
    for i in o["itens"]:
        assert i["abrangencia"] in (None, "toda a edificação") or i["abrangencia"].endswith("C-2")


def test_subsidiaria_segue_predominante():
    o = avaliar_conjunto(Conjunto(ocupacoes=[Ocupacao("D-1", 900), Ocupacao("F-8", 100, lotacao=40, subsidiaria=True)],
                                  altura=0, pavimentos=1))
    assert o["partes"][1]["alcance"] == "nenhum"
    o = avaliar_conjunto(Conjunto(ocupacoes=[Ocupacao("D-1", 900), Ocupacao("F-8", 100, lotacao=150, subsidiaria=True)],
                                  altura=0, pavimentos=1))
    assert o["partes"][1]["alcance"] == "local"   # art. 10, § 4º


def test_uma_ocupacao_igual_ao_avaliar_simples():
    a = avaliar(Imovel(divisao="E-1", area=5107.16, altura=15.4, pavimentos=5, lotacao=997))
    o = avaliar_conjunto(Conjunto(ocupacoes=[Ocupacao("E-1", 5107.16, 997)], altura=15.4, pavimentos=5))
    assert [(i["smsci"], i["status"]) for i in a.itens] == [(i["smsci"], i["status"]) for i in o["itens"]]
