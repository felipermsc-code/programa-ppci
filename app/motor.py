"""
Motor de regras: define quais sistemas e medidas de segurança contra incêndio
(SMSCI) são exigidos para um imóvel, conforme a IN 1 - Parte 2 do CBMSC.

Escopo desta versão: imóvel com UMA ocupação (sem ocupações mistas/secundárias).
"""
import json
from decimal import ROUND_HALF_UP, Decimal
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

DADOS = Path(__file__).resolve().parent.parent / "dados"

LIMITE_AREA_T2 = 750.0   # m²  (Tabela 2: área ≤ 750 m² E altura ≤ 12 m)
LIMITE_ALTURA_T2 = 12.0  # m


def _n(x):
    """Número no formato brasileiro, até 2 casas (igual ao toLocaleString("pt-BR") da página)."""
    d = Decimal(repr(float(x))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    inteiro, dec = f"{d:,.2f}".split(".")
    dec = dec.rstrip("0")
    return inteiro.replace(",", ".") + ("," + dec if dec else "")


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
        r.motivo.append(f"Área {_n(im.area)} m² ≤ 750 m² e altura {_n(im.altura)} m ≤ 12 m → Tabela 2.")
        if im.area == LIMITE_AREA_T2 or im.altura == LIMITE_ALTURA_T2:
            r.alertas.append("Área ou altura exatamente no limite (750 m² / 12 m): os títulos das tabelas "
                             "usam '≤' na Tabela 2 e '≥' nas demais. Confirme o enquadramento.")
        return t2

    for t in EXIGENCIAS["tabelas"]:
        if t["id"] not in ("T2", "T3-A1") and d in t.get("divisoes", []):
            if t["tipo_coluna"] == "altura":
                r.motivo.append(f"Área {_n(im.area)} m² ou altura {_n(im.altura)} m acima dos limites da "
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
                r.motivo.append(f"Altura {_n(im.altura)} m → coluna '{c['rotulo']}'.")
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


# ================================================================ várias ocupações
# IN 1 - Parte 1, art. 4º (definições) e IN 1 - Parte 2, arts. 10 a 12, 14 § 5º e 15.

RISCOS = _carrega("riscos_especificos.json")["riscos"]
RISCOS_POR_ID = {r["id"]: r for r in RISCOS}

LIMITE_MISTA = 0.10          # área das ocupações secundárias > 10% da área total -> mista
LIMITE_DEPOSITO_MISTA = 1000.0  # subsidiária depósito com área > 1.000 m² -> mista
ORDEM_STATUS = {"nao_exigido": 0, "verificar": 1, "exigido": 2}
# art. 11, III: sistemas que podem ser definidos de forma autônoma por área quando compartimentadas
AUTONOMOS_TERREA = ("chuveiros automáticos", "controle de fumaça", "compartimentação horizontal")
AUTONOMOS_PAVIMENTOS = ("controle de fumaça", "compartimentação horizontal")


@dataclass
class Ocupacao:
    divisao: str
    area: float                       # área ocupada por esta ocupação, m²
    lotacao: Optional[int] = None
    altura: Optional[float] = None    # altura do último pavimento desta ocupação (art. 11, III)
    subsidiaria: bool = False         # atividade vinculada e fundamental à predominante
    coluna: Optional[int] = None


@dataclass
class Conjunto:
    ocupacoes: list                   # a primeira é a predominante
    altura: float = 0.0               # altura da edificação (art. 8º)
    pavimentos: int = 1
    area_total: Optional[float] = None    # padrão: soma das áreas das ocupações
    lotacao: Optional[int] = None         # padrão: soma das lotações (se todas informadas)
    relacao: str = "nao_isoladas"         # nao_isoladas | compartimentadas | isoladas
    gas: Optional[bool] = None            # há instalação de gás combustível (GLP/GN)?
    riscos: list = field(default_factory=list)
    forcar_mista: bool = False


def _pct(x):
    d = Decimal(repr(float(x * 100))).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    return f"{d}".replace(".", ",") + "%"


def _chave(smsci):
    return smsci.lower().split(" ou ")[0].strip()


def classificar(cj: Conjunto):
    """Devolve (classificação, texto). classificação: unica | isoladas | mista | secundaria."""
    oc = cj.ocupacoes
    if len(oc) == 1:
        return "unica", "Uma ocupação."
    if cj.relacao == "isoladas":
        return "isoladas", ("Ocupações em áreas ou blocos isolados entre si: cada um é tratado de forma independente "
                            "(art. 11, I).")
    total = cj.area_total or sum(o.area for o in oc)
    sec = sum(o.area for o in oc[1:] if not o.subsidiaria)
    pct = sec / total if total else 0
    dep = [o for o in oc[1:] if o.subsidiaria and o.divisao.startswith("J-") and o.area > LIMITE_DEPOSITO_MISTA]
    if cj.forcar_mista or pct > LIMITE_MISTA or dep:
        if cj.forcar_mista:
            porque = "marcada como mista pelo usuário (ex.: ocupação secundária com ≥ 90% de algum pavimento)"
        elif dep:
            porque = f"subsidiária depósito com {_n(dep[0].area)} m² (> 1.000 m²)"
        else:
            porque = f"ocupações secundárias somam {_pct(pct)} da área total (> 10%)"
        return "mista", f"Ocupação mista: {porque} (IN 1 - Parte 1, art. 4º, IV)."
    if all(o.subsidiaria for o in oc[1:]):
        return "secundaria", "As demais ocupações são subsidiárias da predominante (art. 10)."
    return "secundaria", (f"Ocupações secundárias somam {_pct(pct)} da área total (≤ 10%): não é mista. "
                          "Vale a predominante em toda a edificação e, nas áreas secundárias, também os sistemas "
                          "da sua própria ocupação (art. 12).")


def avaliar_conjunto(cj: Conjunto) -> dict:
    if not cj.ocupacoes:
        raise ValueError("Informe ao menos uma ocupação.")
    oc = cj.ocupacoes
    area_total = cj.area_total if cj.area_total is not None else sum(o.area for o in oc)
    lot_total = cj.lotacao
    if lot_total is None and all(o.lotacao is not None for o in oc):
        lot_total = sum(o.lotacao for o in oc)
    classe, texto = classificar(cj)
    out = {"classificacao": classe, "motivo": [texto] if classe != "unica" else [], "alertas": [],
           "partes": [], "itens": [], "precisa_coluna": False}
    if classe not in ("unica", "isoladas"):
        maior = max(oc, key=lambda o: o.area)
        if maior is not oc[0]:
            out["alertas"].append(f"A ocupação com maior área é {maior.divisao}; confira qual é a predominante "
                                  "(a primeira da lista).")
    terrea = cj.pavimentos <= 1
    for k, o in enumerate(oc):
        if classe == "isoladas":
            papel, area, lot = "bloco isolado", o.area, o.lotacao
            alt = o.altura if o.altura is not None else cj.altura
        else:
            area, lot = area_total, lot_total
            alt = o.altura if (cj.relacao == "compartimentadas" and o.altura is not None) else cj.altura
            if k == 0:
                papel = "predominante"
            elif classe == "mista":
                papel = "mista"
            elif o.subsidiaria:
                papel = "subsidiária"
            else:
                papel = "secundária"
        pav = cj.pavimentos if alt > 0 else 1
        if classe == "unica":
            area, lot, alt, pav = area_total, lot_total, cj.altura, cj.pavimentos
        r = avaliar(Imovel(divisao=o.divisao, area=area, altura=alt, pavimentos=pav, lotacao=lot, coluna=o.coluna))
        # alcance dos sistemas desta parte
        if papel in ("predominante", "mista"):
            alcance = "global"
        elif papel == "subsidiária":
            alcance = "local" if (o.divisao.startswith("F-") and (o.lotacao or 0) > 100) else "nenhum"
        else:
            alcance = "local"
        if papel == "subsidiária":
            out["motivo"].append(
                f"{o.divisao} subsidiária: segue os sistemas da predominante (art. 10)." if alcance == "nenhum" else
                f"{o.divisao} subsidiária do grupo F com lotação > 100: além da predominante, recebe os sistemas da "
                "sua ocupação (art. 10, § 4º).")
        if classe != "unica":
            out["motivo"].append(f"{o.divisao} ({papel}): área considerada {_n(area)} m², altura {_n(alt)} m"
                                 + (f", lotação {lot}" if lot is not None else "") + ".")
        out["partes"].append({"divisao": o.divisao, "papel": papel, "alcance": alcance, "area": area,
                              "altura": alt, "resultado": r})
        out["precisa_coluna"] |= r.precisa_coluna
        for a in ([r.mensagem] if r.mensagem else []) + r.alertas:
            msg = a if classe == "unica" else f"{o.divisao}: {a}"
            if msg not in out["alertas"]:
                out["alertas"].append(msg)
    if classe == "unica":
        p = out["partes"][0]["resultado"]
        out["motivo"] = list(p.motivo)
    if cj.relacao == "compartimentadas" and classe == "mista":
        out["alertas"].append("Compartimentadas (art. 11, III): chuveiros automáticos nas áreas exclusivamente "
                              "residenciais e elevador de emergência de ocupações abaixo de 21 m também podem ser "
                              "definidos por área — confira.")
    _combinar(out, cj, classe, terrea)
    _aplicar_gas(out, cj)
    _aplicar_riscos(out, cj)
    if classe == "unica":
        r = out["partes"][0]["resultado"]
        out["tabela"], out["coluna"] = r.tabela, r.coluna
    return out


def _combinar(out, cj, classe, terrea):
    itens = {}
    autonomos = AUTONOMOS_TERREA if terrea else AUTONOMOS_PAVIMENTOS
    for p in out["partes"]:
        if p["alcance"] == "nenhum":
            continue
        for i in p["resultado"].itens:
            k = _chave(i["smsci"])
            alc = p["alcance"]
            if classe == "mista" and cj.relacao == "compartimentadas" and k.startswith(autonomos):
                alc = "local"
            it = itens.setdefault(k, {"smsci": i["smsci"], "in": i["in"], "origens": []})
            it["origens"].append({"divisao": p["divisao"], "tabela": p["resultado"].tabela["id"],
                                  "alcance": alc, "status": i["status"], "vital": i["vital"], "notas": i["notas"]})
    for it in itens.values():
        org = it["origens"]
        g = [o for o in org if o["alcance"] == "global"]
        st_g = max((o["status"] for o in g), key=ORDEM_STATUS.get, default="nao_exigido")
        st = max((o["status"] for o in org), key=ORDEM_STATUS.get)
        it["status"] = st
        it["vital"] = any(o["vital"] and o["status"] != "nao_exigido" for o in org)
        if classe == "unica" or st == "nao_exigido" or ORDEM_STATUS[st_g] >= ORDEM_STATUS[st]:
            it["abrangencia"] = None if classe == "unica" else (
                "toda a edificação" if st != "nao_exigido" and classe != "isoladas" else None)
        else:
            locais = [o["divisao"] for o in org if o["status"] == st]
            it["abrangencia"] = "somente na área de " + ", ".join(locais)
        if classe == "isoladas" and st != "nao_exigido":
            locais = [o["divisao"] for o in org if o["status"] == st]
            it["abrangencia"] = "nos blocos " + ", ".join(locais) if len(locais) < len(out["partes"]) else "em todos os blocos"
        it["notas"] = [dict(n, divisao=o["divisao"], tabela=o["tabela"]) for o in org for n in o["notas"]]
        out["itens"].append(it)


def _aplicar_gas(out, cj):
    if cj.gas is not False:
        return
    for it in out["itens"]:
        if it["smsci"].lower().startswith("gás combustível") and it["status"] != "nao_exigido":
            it["status"], it["vital"], it["abrangencia"] = "nao_exigido", False, None
            it["notas"].append({"numero": "—", "texto": "Informado que o imóvel não tem instalação de gás "
                                "combustível (GLP/GN); a IN 8 se aplica quando houver.", "avaliacao": "dispensa"})


def _aplicar_riscos(out, cj):
    for rid in cj.riscos:
        r = RISCOS_POR_ID.get(rid)
        if r is None:
            raise ValueError(f"Risco específico desconhecido: {rid}")
        lst = r.get("itens") or [{"smsci": f"Risco específico: {r['nome']}", "in": "IN específica"}]
        for x in lst:
            out["itens"].append({"smsci": x["smsci"], "in": x["in"], "status": "exigido", "vital": False,
                                 "abrangencia": None, "origens": [], "risco": rid,
                                 "notas": [{"numero": "—", "texto": f"Risco específico — {r['nome']} ({r['base']}).",
                                            "avaliacao": "informativa"}]})
