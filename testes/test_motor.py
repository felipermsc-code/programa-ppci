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
    assert st(r, "Isolamento")["status"] == "verificar"


def test_divisao_sem_tabela():
    r = avaliar(Imovel(divisao="F-7", area=100, altura=0))
    assert r.tabela is None and "IN 24" in r.mensagem


def test_terrea_zera_altura():
    r = avaliar(Imovel(divisao="C-1", area=1000, altura=5, pavimentos=1))
    assert r.coluna["rotulo"] == "Térreo"
