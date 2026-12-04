"""
Gera a base de regras (JSON) a partir do PDF da IN 1 - Parte 2 do CBMSC.

Uso:  python ferramentas/gerar_base_in01.py normas_pdf/IN01_parte2.pdf dados/

Produz:
  dados/ocupacoes.json   -> Tabela 1 (classificação das ocupações)
  dados/exigencias.json  -> Tabelas 2 a 29 (exigências de SMSCI) com notas

O texto das notas é copiado do PDF. A identificação de qual tabela vale para
qual divisão está no REGISTRO abaixo (feito à mão, conferindo os títulos).
"""
import json
import re
import sys
from pathlib import Path

import pdfplumber

FONTE = "IN 1 - Parte 2 (CBMSC), vigente a partir de 24/04/2024"

# (página, índice da tabela na página) -> metadados
# tipo_coluna: "divisao" (Tabela 2), "altura" (faixas de altura) ou "manual"
# (o usuário escolhe a coluna: tipo construtivo, volume, extensão etc.)
REGISTRO = {
    (20, 0): dict(id="T2", nome="Tabela 2 - Imóveis com área ≤ 750 m² e altura ≤ 12 m", tipo_coluna="divisao"),
    (21, 0): dict(id="T3-A1", nome="Tabela 3 - Grupo A - Divisão A-1", divisoes=["A-1"], tipo_coluna="manual"),
    (21, 1): dict(id="T3-A2A3", nome="Tabela 3 - Grupo A - Divisões A-2 e A-3 (área ≥ 750 m² ou altura ≥ 12 m)", divisoes=["A-2", "A-3"], tipo_coluna="altura"),
    (23, 0): dict(id="T4", nome="Tabela 4 - Grupo B", divisoes=["B-1", "B-2"], tipo_coluna="altura"),
    (24, 0): dict(id="T5", nome="Tabela 5 - Grupo C", divisoes=["C-1", "C-2", "C-3"], tipo_coluna="altura"),
    (25, 0): dict(id="T6", nome="Tabela 6 - Grupo D", divisoes=["D-1", "D-2", "D-3", "D-4"], tipo_coluna="altura"),
    (26, 0): dict(id="T7", nome="Tabela 7 - Grupo E", divisoes=["E-1", "E-2", "E-3", "E-4", "E-5", "E-6"], tipo_coluna="altura"),
    (27, 0): dict(id="T8", nome="Tabela 8 - Divisões F-1 e F-2", divisoes=["F-1", "F-2"], tipo_coluna="altura"),
    (28, 0): dict(id="T9", nome="Tabela 9 - Divisões F-3 e F-9", divisoes=["F-3", "F-9"], tipo_coluna="altura"),
    (29, 0): dict(id="T10", nome="Tabela 10 - Divisões F-5, F-6, F-8 e F-10", divisoes=["F-5", "F-6", "F-8", "F-10"], tipo_coluna="altura"),
    (30, 0): dict(id="T11", nome="Tabela 11 - Divisão F-4", divisoes=["F-4"], tipo_coluna="altura"),
    (31, 0): dict(id="T12", nome="Tabela 12 - Divisão F-11", divisoes=["F-11"], tipo_coluna="altura"),
    (32, 0): dict(id="T13", nome="Tabela 13 - Divisões G-1, G-2 e G-5", divisoes=["G-1", "G-2", "G-5"], tipo_coluna="altura"),
    (33, 0): dict(id="T14", nome="Tabela 14 - Divisões G-3 e G-4", divisoes=["G-3", "G-4"], tipo_coluna="altura"),
    (34, 0): dict(id="T15", nome="Tabela 15 - Divisões H-1, H-2 e H-6", divisoes=["H-1", "H-2", "H-6"], tipo_coluna="altura"),
    (35, 0): dict(id="T16", nome="Tabela 16 - Divisão H-3", divisoes=["H-3"], tipo_coluna="altura"),
    (36, 0): dict(id="T17", nome="Tabela 17 - Divisões H-4 e H-5", divisoes=["H-4", "H-5"], tipo_coluna="altura"),
    (37, 0): dict(id="T18", nome="Tabela 18 - Divisões I-1 e I-2", divisoes=["I-1", "I-2"], tipo_coluna="altura"),
    (38, 0): dict(id="T19", nome="Tabela 19 - Divisão I-3", divisoes=["I-3"], tipo_coluna="altura"),
    (39, 0): dict(id="T20", nome="Tabela 20 - Divisões J-1 e J-2", divisoes=["J-1", "J-2"], tipo_coluna="altura"),
    (40, 0): dict(id="T21", nome="Tabela 21 - Divisões J-3 e J-4", divisoes=["J-3", "J-4"], tipo_coluna="altura"),
    (41, 0): dict(id="T22", nome="Tabela 22 - Divisões K-1 e K-2", divisoes=["K-1", "K-2"], tipo_coluna="manual"),
    (42, 0): dict(id="T23", nome="Tabela 23 - Divisão M-1 (túnel)", divisoes=["M-1"], tipo_coluna="manual"),
    (43, 0): dict(id="T24", nome="Tabela 24 - Divisão M-2", divisoes=["M-2"], tipo_coluna="manual"),
    (44, 0): dict(id="T25", nome="Tabela 25 - Divisão M-3", divisoes=["M-3"], tipo_coluna="altura"),
    (45, 0): dict(id="T26", nome="Tabela 26 - Divisões M-4 e M-7", divisoes=["M-4", "M-7"], tipo_coluna="manual"),
    (45, 1): dict(id="T27", nome="Tabela 27 - Divisão M-5", divisoes=["M-5"], tipo_coluna="manual"),
    (46, 0): dict(id="T28", nome="Tabela 28 - Divisão M-6", divisoes=["M-6"], tipo_coluna="manual"),
    (46, 1): dict(id="T29", nome="Tabela 29 - Divisão M-11", divisoes=["M-11"], tipo_coluna="manual"),
}

# Colunas da Tabela 2 -> divisões (conferido com o cabeçalho da tabela, pág. 20)
GRUPOS = {
    "A": ["A-1", "A-2", "A-3"], "B": ["B-1", "B-2"], "C": ["C-1", "C-2", "C-3"],
    "D": ["D-1", "D-2", "D-3", "D-4"], "E": ["E-1", "E-2", "E-3", "E-4", "E-5", "E-6"],
    "G": ["G-1", "G-2", "G-3", "G-4", "G-5"], "I": ["I-1", "I-2", "I-3"],
    "J": ["J-1", "J-2", "J-3", "J-4"],
}
T2_COLUNAS = [
    ("A-2, A-3, D, E e G", ["A-2", "A-3"] + GRUPOS["D"] + GRUPOS["E"] + GRUPOS["G"]),
    ("B", GRUPOS["B"]),
    ("C", GRUPOS["C"]),
    ("F-1, F-2, F-3, F-4, F-5, F-6, F-8, F-10", ["F-1", "F-2", "F-3", "F-4", "F-5", "F-6", "F-8", "F-10"]),
    ("F-9", ["F-9"]),
    ("F-11", ["F-11"]),
    ("H-1, H-4 e H-6", ["H-1", "H-4", "H-6"]),
    ("H-2, H-3 e H-5", ["H-2", "H-3", "H-5"]),
    ("I, J e M-3", GRUPOS["I"] + GRUPOS["J"] + ["M-3"]),
    ("L-1", ["L-1"]),
]

# Divisões sem tabela no anexo B (art. 26 e textos das IN específicas)
SEM_TABELA = {
    "F-7": "Construção provisória: exigências conforme IN 24.",
    "L-2": "Explosivos: exigências conforme IN 30.",
    "L-3": "Explosivos: exigências conforme IN 30.",
    "M-8": "Posto de revenda de GLP: ver art. 26 da IN 1 - Parte 2 e IN específica.",
    "M-9": "Posto de revenda de GLP: ver art. 26 da IN 1 - Parte 2 e IN específica.",
    "M-10": "Minas subterrâneas: sem tabela no anexo B; consultar o CBMSC.",
}

SUP = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹⁻", "0123456789 ")


def limpa(s):
    return re.sub(r"\s+", " ", (s or "").replace("\n", " ")).strip()


def parse_celula(s, linha_vital):
    """'x¹', 'x (V)', 'x 7 (V)', 'x⁹⁻¹⁰', '-' -> dict."""
    bruto = limpa(s)
    vital = "(V)" in bruto
    resto = bruto.replace("(V)", "").translate(SUP).strip()
    exigido = resto.lower().startswith("x")
    notas = [int(n) for n in re.findall(r"\d+", resto)] if exigido else []
    return {"texto": bruto, "exigido": exigido, "vital": exigido and (vital or linha_vital), "notas": notas}


def parse_faixa_altura(rot):
    """Converte o rótulo da coluna em faixa (min exclusivo, max inclusivo) de altura."""
    r = limpa(rot).replace(",", ".")
    if r.lower().startswith("térre"):
        return {"terrea": True}
    m = re.match(r"^(\d+(?:\.\d+)?)\s*<\s*H\s*≤\s*(\d+(?:\.\d+)?)$", r)
    if m:
        return {"h_min_exclusivo": float(m[1]), "h_max": float(m[2])}
    m = re.match(r"^H\s*≤\s*(\d+(?:\.\d+)?)$", r)
    if m:
        return {"h_min_exclusivo": 0.0, "h_max": float(m[1])}
    m = re.match(r"^(?:H\s*)?>\s*(\d+(?:\.\d+)?)$", r)
    if m:
        return {"h_min_exclusivo": float(m[1]), "h_max": None}
    raise ValueError(f"faixa de altura não reconhecida: {rot!r}")


def tabelas_da_pagina(page):
    """Tabelas 'de verdade' (com linha de SMSCI), em ordem de cima para baixo."""
    res = []
    for t in page.find_tables():
        rows = t.extract()
        if (len(rows) > 2 and max(len(r) for r in rows) >= 3
                and any(r and r[0] and limpa(r[0]) == "SMSCI" for r in rows)):
            res.append((t, rows))
    res.sort(key=lambda x: x[0].bbox[1])
    return res


def monta_tabela(rows, meta):
    # separa cabeçalho e linhas de dados (linha de dados: 2ª coluna começa com 'IN ')
    i0 = next(i for i, r in enumerate(rows) if r[1] and re.match(r"^IN\s*\d", limpa(r[1])))
    cab = rows[:i0]
    ncol = len(rows[i0]) - 2
    # rótulo de cada coluna = junção dos níveis do cabeçalho (a partir da linha "SMSCI")
    k = next(i for i, r in enumerate(cab) if r[0] and "SMSCI" in r[0])
    niveis = cab[k:]
    rotulos = []
    pai = None
    for c in range(ncol):
        partes = []
        for nv in niveis:
            v = limpa(nv[c + 2]) if c + 2 < len(nv) else ""
            if nv is niveis[0]:
                if v:
                    pai = v
                v = pai if len(niveis) > 1 else v
            if v and v not in partes:
                partes.append(v)
        rotulos.append(" — ".join(partes))
    # a 1ª linha de cabeçalho com "Classificação quanto à altura" vale para todas as colunas: tira
    rotulos = [re.sub(r"^Classificação quanto à altura \(em metros\) — ", "", r) for r in rotulos]
    rotulos = [re.sub(r"^Classificação quanto a construção das edificações — ", "", r) for r in rotulos]
    rotulos = [re.sub(r"^Em relação a área \(m²\) — ", "", r) for r in rotulos]
    rotulos = [re.sub(r"^Extensão em metros \(m\) — ", "", r) for r in rotulos]

    colunas = []
    for c, rot in enumerate(rotulos):
        col = {"indice": c, "rotulo": rot}
        if meta["tipo_coluna"] == "altura":
            col.update(parse_faixa_altura(rot))
        if meta["tipo_coluna"] == "divisao":
            col["rotulo"], col["divisoes"] = T2_COLUNAS[c]
        colunas.append(col)

    linhas = [monta_linha(r) for r in rows[i0:] if r[0]]
    return colunas, linhas


def monta_linha(r):
    nome = limpa(r[0])
    vital_linha = "(V)" in nome
    nome_limpo = limpa(nome.replace("(V)", ""))
    return {
        "smsci": nome_limpo,
        "in": limpa(r[1]),
        "vital_na_linha": vital_linha,
        "celulas": [parse_celula(c, vital_linha) for c in r[2:]],
    }


def linhas_texto_fora(page, bboxes):
    """Linhas de texto que não estão dentro de nenhuma tabela."""
    out = []
    for ln in page.extract_text_lines():
        cy = (ln["top"] + ln["bottom"]) / 2
        if any(b[1] - 1 <= cy <= b[3] + 1 for b in bboxes):
            continue
        out.append(ln)
    return out


ROTULO = re.compile(r"^(\d{1,2}|[a-e])(?:\s+(.*))?$")
AVISOS = []  # problemas encontrados na leitura das notas


def parse_notas(linhas):
    """Agrupa as linhas de notas.

    No PDF, linhas da mesma nota ficam a ~1,3 pt umas das outras e notas
    diferentes a ~4,2 pt. O número da nota fica à esquerda (x < 50): na
    mesma linha do texto ou sozinho, centralizado verticalmente no bloco.
    """
    secao = "especificas"
    grupos = []          # cada grupo: {"secao", "linhas": [(top, texto)], "rotulo", "top", "bottom"}
    soltos = []          # números sozinhos: (y_centro, rotulo, secao)
    for ln in sorted(linhas, key=lambda l: l["top"]):
        t = ln["text"].replace("\x00", "ft").strip()  # ligadura "ft" (shafts) vem como NUL
        if t.startswith("NOTAS ESPEC"):
            secao = "especificas"; grupos.append(None); continue
        if t.startswith("NOTAS GERAIS"):
            secao = "gerais"; grupos.append(None); continue
        if t.startswith(("NORMAS DE SEGURANÇA", "TABELA", "Grupo", "DIVISÕES")):
            grupos.append(None); continue
        m = ROTULO.match(t)
        if m and ln["x0"] < 50 and not m[2]:
            soltos.append(((ln["top"] + ln["bottom"]) / 2, m[1], secao)); continue
        rot = None
        if m and ln["x0"] < 50:
            rot, t = m[1], m[2]
        g = grupos[-1] if grupos else None
        if g is None or g["secao"] != secao or ln["top"] - g["bottom"] > 3.0:
            g = {"secao": secao, "linhas": [], "rotulo": None, "top": ln["top"], "bottom": ln["bottom"]}
            grupos.append(g)
        g["linhas"].append((ln["top"], t)); g["bottom"] = ln["bottom"]
        if rot:
            if g["rotulo"]:
                AVISOS.append(f"duas notas no mesmo bloco: {g['rotulo']} e {rot}")
            g["rotulo"] = rot
    grupos = [g for g in grupos if g]
    for y, rot, sec in soltos:
        dentro = [g for g in grupos if g["secao"] == sec and g["top"] - 1 <= y <= g["bottom"] + 1]
        if len(dentro) != 1:
            AVISOS.append(f"número de nota {rot} sem bloco único de texto"); continue
        if dentro[0]["rotulo"]:
            AVISOS.append(f"bloco com dois números: {dentro[0]['rotulo']} e {rot}")
        dentro[0]["rotulo"] = rot
    # itens de lista ("- ...") sem número continuam a nota anterior
    juntos = []
    for g in grupos:
        if (not g["rotulo"] and juntos and juntos[-1]["secao"] == g["secao"]
                and g["linhas"][0][1].startswith("-")):
            juntos[-1]["linhas"] += g["linhas"]
        else:
            juntos.append(g)
    esp, ger = {}, {}
    for g in juntos:
        if not g["rotulo"]:
            AVISOS.append("texto de nota sem número: " + g["linhas"][0][1][:60]); continue
        txt = " ".join(t for _, t in g["linhas"])
        (ger if g["secao"] == "gerais" else esp)[g["rotulo"]] = txt
    return esp, ger


def gerar(pdf_path, saida):
    saida = Path(saida)
    saida.mkdir(parents=True, exist_ok=True)
    tabelas = []
    with pdfplumber.open(pdf_path) as pdf:
        # ---------- Tabela 1: ocupações ----------
        ocup = []
        grupo = ocupacao = None
        for pn in (17, 18, 19):
            for t in pdf.pages[pn - 1].extract_tables():
                for r in t:
                    if len(r) != 5 or not r[2] or not re.match(r"^[A-M]-\d+$", limpa(r[2])):
                        continue
                    grupo = limpa(r[0]) or grupo
                    ocupacao = limpa(r[1]) or ocupacao
                    ocup.append({"grupo": grupo, "ocupacao": ocupacao, "divisao": limpa(r[2]),
                                 "descricao": limpa(r[3]), "exemplos": limpa(r[4])})

        # ---------- Tabelas 2 a 29 ----------
        pendente = None  # tabela cuja continuação pode estar na página seguinte
        for pn in range(20, 47):
            page = pdf.pages[pn - 1]
            achadas = tabelas_da_pagina(page)
            bboxes = [t.bbox for t, _ in achadas]
            soltas = linhas_texto_fora(page, bboxes)

            if not achadas and pendente:
                # página só de continuação (ex.: pág. 22, fim da Tabela 3 + notas)
                antes = []
                for ln in soltas:
                    t = ln["text"]
                    m = re.match(r"^(.*?)\s+(IN \d+)\s+((?:\S+\s*)+)$", t)
                    if m and not t.startswith(("NOTAS", "NORMAS")) and ln["x0"] < 60 and not re.match(r"^\d", t):
                        celulas = re.findall(r"x\S*(?:\s\(V\))?|-", m[3])
                        if len(celulas) == len(pendente["colunas"]):
                            pendente["linhas"].append(monta_linha([m[1], m[2]] + celulas))
                            continue
                    antes.append(ln)
                esp, ger = parse_notas(antes)
                pendente["notas"].update(esp); pendente["notas_gerais"].update(ger)
                continue

            for idx, (t, rows) in enumerate(achadas):
                meta = REGISTRO[(pn, idx)]
                colunas, linhas = monta_tabela(rows, meta)
                topo = t.bbox[3]
                fundo = achadas[idx + 1][0].bbox[1] if idx + 1 < len(achadas) else 1e9
                notas_ln = [ln for ln in soltas if topo < ln["top"] < fundo]
                esp, ger = parse_notas(notas_ln)
                tab = {**meta, "pagina": pn, "colunas": colunas, "linhas": linhas,
                       "notas": esp, "notas_gerais": ger}
                tabelas.append(tab)
                pendente = tab

    # Tabela 3: as notas (pág. 22) valem para as duas partes (A-1 e A-2/A-3)
    t3a1 = next(t for t in tabelas if t["id"] == "T3-A1")
    t3 = next(t for t in tabelas if t["id"] == "T3-A2A3")
    t3a1["notas"] = dict(t3["notas"])
    for c in t3a1["colunas"]:
        if c["rotulo"].startswith("Unifamiliar mista"):
            c["rotulo"] = "Unifamiliar mista (H < 6 m)"
            c["notas"] = [13]
    # observações de conferência manual
    t27 = next(t for t in tabelas if t["id"] == "T27")
    t27["observacao"] = ("A nota 6 (IN 13) aparece no PDF, mas a tabela não tem a linha "
                         "'Sinalização para abandono de local'. Conferir com o CBMSC.")
    for t in tabelas:
        for c in t["colunas"]:
            m = re.search(r"([¹²³⁴⁵⁶⁷⁸⁹]+)$", c["rotulo"])
            if m:
                c["rotulo"] = c["rotulo"][: m.start()].strip()
                c["notas"] = [int(m[1].translate(SUP))]

    t2 = next(t for t in tabelas if t["id"] == "T2")
    t2["divisoes"] = sorted({d for _, ds in T2_COLUNAS for d in ds})

    json.dump({"fonte": FONTE, "ocupacoes": ocup}, open(saida / "ocupacoes.json", "w"),
              ensure_ascii=False, indent=1)
    json.dump({"fonte": FONTE, "sem_tabela": SEM_TABELA, "tabelas": tabelas},
              open(saida / "exigencias.json", "w"), ensure_ascii=False, indent=1)
    return ocup, tabelas


if __name__ == "__main__":
    ocup, tabs = gerar(sys.argv[1], sys.argv[2])
    for a in AVISOS:
        print("AVISO:", a)
    print(f"{len(ocup)} divisões de ocupação")
    for t in tabs:
        print(f"{t['id']:8} pág {t['pagina']}  {len(t['colunas'])} colunas  {len(t['linhas'])} linhas  "
              f"{len(t['notas'])} notas  {len(t['notas_gerais'])} gerais")
