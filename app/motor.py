"""
Motor de regras: define quais sistemas e medidas de segurança contra incêndio
(SMSCI) são exigidos para um imóvel, conforme a IN 1 - Parte 2 do CBMSC.

Escopo desta versão: imóvel com UMA ocupação (sem ocupações mistas/secundárias).
"""
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

DADOS = Path(__file__).resolve().parent.parent / "dados"

LIMITE_AREA_T2 = 750.0   # m²  (Tabela 2: área ≤ 750 m² E altura ≤ 12 m)
LIMITE_ALTURA_T2 = 12.0  # m


def _carrega(nome):
    return json.loads((DADOS / nome).read_text(encoding="utf-8"))


OCUPACOES = _carrega("ocupacoes.json")
EXIGENCIAS = _carrega("exigencias.json")
_COND = _carrega("condicoes_notas.json")
CONDICOES = {k: v for k, v in _COND.items() if not k.startswith("_")}
CONDICOES_GRUPOS_OU = _COND.get("_grupos_ou", [])
TABELAS = {t["id"]: t for t in EXIGENCIAS["tabelas"]}
DIVISOES = {o["divisao"]: o for o in OCUPACOES["ocupacoes"]}


@dataclass
class Imovel:
    divisao: str
    area: float                      # área total construída considerada (art. 7º), m²
    altura: float                    # altura (art. 8º), m — térrea = 0
    pavimentos: int = 1              # nº de pavimentos (térrea = 1, mezanino não conta)
    lotacao: Optional[int] = None    # população / capacidade de lotação (pessoas)
    coluna: Optional[int] = None     # coluna escolhida, nas tabelas de escolha manual

    @property
    def terrea(self) -> bool:
        return self.pavimentos <= 1


@dataclass
class Resultado:
    tabela: Optional[dict] = None
    coluna: Optional[dict] = None
    motivo: list = field(default_factory=list)       # por que esta tabela/coluna
    alertas: list = field(default_factory=list)
    itens: list = field(default_factory=list)
    precisa_coluna: bool = False                       # usuário deve escolher a coluna
    mensagem: Optional[str] = None                     # quando não há tabela


# ---------------------------------------------------------------- seleção

def escolher_tabela(im: Imovel, r: Resultado):
    d = im.divisao
    if d not in DIVISOES:
        raise ValueError(f"Divisão desconhecida: {d}")
    if d in EXIGENCIAS["sem_tabela"]:
        r.mensagem = EXIGENCIAS["sem_tabela"][d]
        return None
    if d == "A-1":
        r.motivo.append("A-1 segue a Tabela 3 independentemente de área ou altura.")
        return TABELAS["T3-A1"]

    t2 = TABELAS["T2"]
    pequeno = im.area <= LIMITE_AREA_T2 and im.altura <= LIMITE_ALTURA_T2
    if d in t2["divisoes"] and pequeno:
        r.motivo.append(f"Área {im.area:g} m² ≤ 750 m² e altura {im.altura:g} m ≤ 12 m → Tabela 2.")
        if im.area == LIMITE_AREA_T2 or im.altura == LIMITE_ALTURA_T2:
            r.alertas.append("Área ou altura exatamente no limite (750 m² / 12 m): os títulos das tabelas "
                             "usam '≤' na Tabela 2 e '≥' nas demais. Confirme o enquadramento.")
        return t2

    for t in EXIGENCIAS["tabelas"]:
        if t["id"] not in ("T2", "T3-A1") and d in t.get("divisoes", []):
            if t["tipo_coluna"] == "altura":
                r.motivo.append(f"Área {im.area:g} m² ou altura {im.altura:g} m acima dos limites da "
                                f"Tabela 2 → {t['nome']}.")
            else:
                r.motivo.append(f"Divisão {d} → {t['nome']}.")
            return t
    r.mensagem = f"Nenhuma tabela do anexo B encontrada para {d}."
    return None


def escolher_coluna(t: dict, im: Imovel, r: Resultado):
    cols = t["colunas"]
    if t["tipo_coluna"] == "divisao":
        return next(c for c in cols if im.divisao in c["divisoes"])
    if t["tipo_coluna"] == "altura":
        if im.terrea:
            r.motivo.append("Edificação térrea (1 pavimento, art. 3º V) → altura 0 e coluna 'Térrea'.")
            return next(c for c in cols if c.get("terrea"))
        for c in cols:
            if c.get("terrea"):
                continue
            hmax = c["h_max"]
            if im.altura > c["h_min_exclusivo"] and (hmax is None or im.altura <= hmax):
                r.motivo.append(f"Altura {im.altura:g} m → coluna '{c['rotulo']}'.")
                return c
        # altura 0 com mais de um pavimento (ex.: subsolo não computado) cai na 1ª faixa
        c = next(c for c in cols if not c.get("terrea"))
        r.alertas.append("Altura informada é 0 m mas há mais de um pavimento; adotada a primeira faixa "
                         "de altura. Confira a altura conforme o art. 8º.")
        return c
    # manual
    if im.coluna is None or not (0 <= im.coluna < len(cols)):
        r.precisa_coluna = True
        return None
    return cols[im.coluna]


# ---------------------------------------------------------------- notas

def _avaliar_condicao(cond, im: Imovel, pendencias: list):
    """Devolve True/False, ou None quando não dá para decidir.

    Em `pendencias` ficam os motivos do None: "lotacao" (falta o dado) ou o texto
    de uma condição que o programa não sabe avaliar.
    """
    tp = cond["tipo"]
    v = cond.get("valor")
    if tp == "area_min":
        return im.area >= v
    if tp == "area_maior_que":
        return im.area > v
    if tp == "altura_min":
        return im.altura >= v
    if tp == "altura_maior_que":
        return im.altura > v
    if tp in ("lotacao_min", "lotacao_maior_que"):
        if im.lotacao is None:
            pendencias.append("lotacao")
            return None
        return im.lotacao >= v if tp == "lotacao_min" else im.lotacao > v
    if tp == "pavimentos_min":
        return im.pavimentos >= v
    if tp == "pavimentos_maior_que":
        return im.pavimentos > v
    if tp == "isentas":
        return im.divisao not in cond["divisoes"]
    if tp == "somente":
        return im.divisao in cond["divisoes"]
    if tp == "nunca":
        return False
    if tp == "verificar":
        pendencias.append(cond["texto"])
        return None
    if tp == "por_divisao":
        sub = cond["casos"].get(im.divisao, cond.get("padrao", {"tipo": "sempre"}))
        return _avaliar_condicao(sub, im, pendencias)
    if tp in ("ou", "e"):
        locais = []
        res = [_avaliar_condicao(c, im, locais) for c in cond["condicoes"]]
        decisivo = True if tp == "ou" else False
        if decisivo in res:
            return decisivo
        if None in res:
            pendencias.extend(locais)
            return None
        return not decisivo
    return True  # sempre, info, vital_para: não condicionam a exigência


def _grupo_ou(t_id, n):
    for g in CONDICOES_GRUPOS_OU:
        if g["tabela"] == t_id and n in g["notas"]:
            return tuple(g["notas"])
    return None


def avaliar_celula(t: dict, linha: dict, celula: dict, im: Imovel):
    item = {
        "smsci": linha["smsci"],
        "in": linha["in"],
        "texto_tabela": celula["texto"],
        "vital": celula["vital"],
        "notas": [],
    }
    if not celula["exigido"]:
        item["status"] = "nao_exigido"
        return item

    for n in celula["notas"]:
        texto = t["notas"].get(str(n), "(texto da nota não encontrado)")
        nota = {"numero": n, "texto": texto}
        cond = CONDICOES.get(f"{t['id']}:{n}")
        if cond is None:
            nota["avaliacao"] = "verificar"
        elif cond["tipo"] == "vital_para":
            item["vital"] = im.divisao in cond["divisoes"]
            nota["avaliacao"] = "informativa"
        elif cond["tipo"] == "info":
            nota["avaliacao"] = "informativa"
        else:
            pend = []
            ok = _avaliar_condicao(cond, im, pend)
            if ok is False:
                nota["avaliacao"] = "dispensa"
            elif ok is None:
                nota["avaliacao"] = "falta_dado" if "lotacao" in pend else "verificar"
                textos = [p for p in pend if p != "lotacao"]
                if textos:
                    nota["complemento"] = " ".join(dict.fromkeys(textos))
            else:
                nota["avaliacao"] = "atendida"
                if cond.get("complemento"):
                    nota["complemento"] = cond["complemento"]
        item["notas"].append(nota)

    # notas da mesma célula que valem como alternativas ("ou")
    avs = {nt["numero"]: nt["avaliacao"] for nt in item["notas"]}
    for nt in item["notas"]:
        g = _grupo_ou(t["id"], nt["numero"])
        if g and nt["avaliacao"] == "dispensa":
            outras = [avs[m] for m in g if m != nt["numero"] and m in avs]
            if "atendida" in outras:
                nt["avaliacao"] = "alternativa"
            elif any(a in ("falta_dado", "verificar") for a in outras):
                nt["avaliacao"] = "alternativa"

    avs = [nt["avaliacao"] for nt in item["notas"]]
    if "dispensa" in avs:
        status = "nao_exigido"
    elif any(a in ("falta_dado", "verificar") for a in avs) or any(
            nt.get("complemento") for nt in item["notas"] if nt["avaliacao"] == "atendida"):
        status = "verificar"
    else:
        status = "exigido"
    item["status"] = status
    if status == "nao_exigido":
        item["vital"] = False
    return item


# ---------------------------------------------------------------- entrada

def avaliar(im: Imovel) -> Resultado:
    r = Resultado()
    if im.pavimentos <= 1 and im.altura > 0:
        r.alertas.append("Com 1 pavimento a edificação é térrea e a altura para exigências é 0 (art. 8º, V).")
        im.altura = 0.0
    t = escolher_tabela(im, r)
    if t is None:
        return r
    r.tabela = {k: t[k] for k in ("id", "nome", "pagina", "tipo_coluna")}
    r.tabela["colunas"] = t["colunas"]
    r.tabela["notas_gerais"] = t.get("notas_gerais", {})
    if t.get("observacao"):
        r.alertas.append(t["observacao"])
    c = escolher_coluna(t, im, r)
    if c is None:
        return r
    r.coluna = c
    for n in c.get("notas", []):
        r.alertas.append(f"Nota {n} da coluna: {t['notas'].get(str(n), '')}")
    for linha in t["linhas"]:
        r.itens.append(avaliar_celula(t, linha, linha["celulas"][c["indice"]], im))
    if im.lotacao is None and any(n["avaliacao"] == "falta_dado" for i in r.itens for n in i["notas"]):
        r.alertas.append("Informe a lotação (população) para o programa decidir as notas que dependem dela.")
    return r
