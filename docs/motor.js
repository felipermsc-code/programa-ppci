// Motor de regras — IN 1 - Parte 2 (CBMSC). Mesma lógica de app/motor.py.
// Escopo: imóvel com UMA ocupação (sem ocupações mistas/secundárias).
(function (raiz) {
  const LIMITE_AREA_T2 = 750, LIMITE_ALTURA_T2 = 12;

  function criarMotor(ocupacoes, exigencias, condicoesBrutas, riscosBrutos) {
    const CONDICOES = {};
    for (const [k, v] of Object.entries(condicoesBrutas)) if (!k.startsWith("_")) CONDICOES[k] = v;
    const GRUPOS_OU = condicoesBrutas._grupos_ou || [];
    const TABELAS = Object.fromEntries(exigencias.tabelas.map((t) => [t.id, t]));
    const DIVISOES = Object.fromEntries(ocupacoes.ocupacoes.map((o) => [o.divisao, o]));
    const g = (x) => Number(x).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

    function escolherTabela(im, r) {
      const d = im.divisao;
      if (!DIVISOES[d]) throw new Error("Divisão desconhecida: " + d);
      if (exigencias.sem_tabela[d]) { r.mensagem = exigencias.sem_tabela[d]; return null; }
      if (d === "A-1") { r.motivo.push("A-1 segue a Tabela 3 independentemente de área ou altura."); return TABELAS["T3-A1"]; }
      const t2 = TABELAS.T2;
      const pequeno = im.area <= LIMITE_AREA_T2 && im.altura <= LIMITE_ALTURA_T2;
      if (t2.divisoes.includes(d) && pequeno) {
        r.motivo.push(`Área ${g(im.area)} m² ≤ 750 m² e altura ${g(im.altura)} m ≤ 12 m → Tabela 2.`);
        if (im.area === LIMITE_AREA_T2 || im.altura === LIMITE_ALTURA_T2)
          r.alertas.push("Área ou altura exatamente no limite (750 m² / 12 m): os títulos das tabelas usam '≤' na Tabela 2 e '≥' nas demais. Confirme o enquadramento.");
        return t2;
      }
      for (const t of exigencias.tabelas) {
        if (t.id !== "T2" && t.id !== "T3-A1" && (t.divisoes || []).includes(d)) {
          if (t.tipo_coluna === "altura")
            r.motivo.push(`Área ${g(im.area)} m² ou altura ${g(im.altura)} m acima dos limites da Tabela 2 → ${t.nome}.`);
          else r.motivo.push(`Divisão ${d} → ${t.nome}.`);
          return t;
        }
      }
      r.mensagem = `Nenhuma tabela do anexo B encontrada para ${d}.`;
      return null;
    }

    function escolherColuna(t, im, r) {
      const cols = t.colunas;
      if (t.tipo_coluna === "divisao") return cols.find((c) => c.divisoes.includes(im.divisao));
      if (t.tipo_coluna === "altura") {
        if (im.pavimentos <= 1) {
          r.motivo.push("Edificação térrea (1 pavimento, art. 3º V) → altura 0 e coluna 'Térrea'.");
          return cols.find((c) => c.terrea);
        }
        for (const c of cols) {
          if (c.terrea) continue;
          if (im.altura > c.h_min_exclusivo && (c.h_max == null || im.altura <= c.h_max)) {
            r.motivo.push(`Altura ${g(im.altura)} m → coluna '${c.rotulo}'.`);
            return c;
          }
        }
        r.alertas.push("Altura informada é 0 m mas há mais de um pavimento; adotada a primeira faixa de altura. Confira a altura conforme o art. 8º.");
        return cols.find((c) => !c.terrea);
      }
      if (im.coluna == null || im.coluna < 0 || im.coluna >= cols.length) { r.precisa_coluna = true; return null; }
      return cols[im.coluna];
    }

    // true / false, ou null quando não dá para decidir; motivos do null vão para `pend`
    // ("lotacao" = falta o dado; outro texto = condição que o programa não sabe avaliar)
    function avaliarCondicao(c, im, pend) {
      const v = c.valor;
      switch (c.tipo) {
        case "area_min": return im.area >= v;
        case "area_maior_que": return im.area > v;
        case "altura_min": return im.altura >= v;
        case "altura_maior_que": return im.altura > v;
        case "lotacao_min":
        case "lotacao_maior_que":
          if (im.lotacao == null) { pend.push("lotacao"); return null; }
          return c.tipo === "lotacao_min" ? im.lotacao >= v : im.lotacao > v;
        case "pavimentos_min": return im.pavimentos >= v;
        case "pavimentos_maior_que": return im.pavimentos > v;
        case "isentas": return !c.divisoes.includes(im.divisao);
        case "somente": return c.divisoes.includes(im.divisao);
        case "nunca": return false;
        case "verificar": pend.push(c.texto); return null;
        case "por_divisao": {
          const sub = Object.prototype.hasOwnProperty.call(c.casos, im.divisao) ? c.casos[im.divisao] : (c.padrao || { tipo: "sempre" });
          return avaliarCondicao(sub, im, pend);
        }
        case "ou":
        case "e": {
          const locais = [];
          const res = c.condicoes.map((x) => avaliarCondicao(x, im, locais));
          const decisivo = c.tipo === "ou";
          if (res.includes(decisivo)) return decisivo;
          if (res.includes(null)) { pend.push(...locais); return null; }
          return !decisivo;
        }
        default: return true; // sempre, info, vital_para
      }
    }

    function grupoOu(tId, n) {
      const g = GRUPOS_OU.find((g) => g.tabela === tId && g.notas.includes(n));
      return g ? g.notas : null;
    }

    function avaliarCelula(t, linha, cel, im) {
      const item = { smsci: linha.smsci, in: linha.in, texto_tabela: cel.texto, vital: cel.vital, notas: [] };
      if (!cel.exigido) { item.status = "nao_exigido"; return item; }
      for (const n of cel.notas) {
        const nota = { numero: n, texto: t.notas[String(n)] || "(texto da nota não encontrado)" };
        const c = CONDICOES[`${t.id}:${n}`];
        if (!c) nota.avaliacao = "verificar";
        else if (c.tipo === "vital_para") { item.vital = c.divisoes.includes(im.divisao); nota.avaliacao = "informativa"; }
        else if (c.tipo === "info") nota.avaliacao = "informativa";
        else {
          const pend = [];
          const ok = avaliarCondicao(c, im, pend);
          if (ok === false) nota.avaliacao = "dispensa";
          else if (ok === null) {
            nota.avaliacao = pend.includes("lotacao") ? "falta_dado" : "verificar";
            const textos = [...new Set(pend.filter((p) => p !== "lotacao"))];
            if (textos.length) nota.complemento = textos.join(" ");
          } else {
            nota.avaliacao = "atendida";
            if (c.complemento) nota.complemento = c.complemento;
          }
        }
        item.notas.push(nota);
      }
      // notas da mesma célula que valem como alternativas ("ou")
      const avs = Object.fromEntries(item.notas.map((nt) => [nt.numero, nt.avaliacao]));
      for (const nt of item.notas) {
        const g = grupoOu(t.id, nt.numero);
        if (g && nt.avaliacao === "dispensa") {
          const outras = g.filter((m) => m !== nt.numero && m in avs).map((m) => avs[m]);
          if (outras.some((a) => a === "atendida" || a === "falta_dado" || a === "verificar")) nt.avaliacao = "alternativa";
        }
      }
      const lista = item.notas.map((nt) => nt.avaliacao);
      if (lista.includes("dispensa")) item.status = "nao_exigido";
      else if (lista.some((a) => a === "falta_dado" || a === "verificar") ||
               item.notas.some((nt) => nt.avaliacao === "atendida" && nt.complemento)) item.status = "verificar";
      else item.status = "exigido";
      if (item.status === "nao_exigido") item.vital = false;
      return item;
    }

    function avaliar(entrada) {
      const im = { pavimentos: 1, lotacao: null, coluna: null, ...entrada };
      const r = { tabela: null, coluna: null, motivo: [], alertas: [], itens: [], precisa_coluna: false, mensagem: null };
      if (im.pavimentos <= 1 && im.altura > 0) {
        r.alertas.push("Com 1 pavimento a edificação é térrea e a altura para exigências é 0 (art. 8º, V).");
        im.altura = 0;
      }
      const t = escolherTabela(im, r);
      r.ocupacao = DIVISOES[im.divisao];
      if (!t) return r;
      r.tabela = { id: t.id, nome: t.nome, pagina: t.pagina, tipo_coluna: t.tipo_coluna, colunas: t.colunas, notas_gerais: t.notas_gerais || {} };
      if (t.observacao) r.alertas.push(t.observacao);
      const c = escolherColuna(t, im, r);
      if (!c) return r;
      r.coluna = c;
      for (const n of c.notas || []) r.alertas.push(`Nota ${n} da coluna: ${t.notas[String(n)] || ""}`);
      for (const linha of t.linhas) r.itens.push(avaliarCelula(t, linha, linha.celulas[c.indice], im));
      if (im.lotacao == null && r.itens.some((i) => i.notas.some((n) => n.avaliacao === "falta_dado")))
        r.alertas.push("Informe a lotação (população) para o programa decidir as notas que dependem dela.");
      return r;
    }

    // ============================================================ várias ocupações
    // IN 1 - Parte 1, art. 4º (definições) e IN 1 - Parte 2, arts. 10 a 12, 14 § 5º e 15.
    const RISCOS = (riscosBrutos && riscosBrutos.riscos) || [];
    const RISCOS_POR_ID = Object.fromEntries(RISCOS.map((r) => [r.id, r]));
    const ORDEM = { nao_exigido: 0, verificar: 1, exigido: 2 };
    const AUTONOMOS_TERREA = ["chuveiros automáticos", "controle de fumaça", "compartimentação horizontal"];
    const AUTONOMOS_PAVIMENTOS = ["controle de fumaça", "compartimentação horizontal"];
    const chave = (s) => s.toLowerCase().split(" ou ")[0].trim();
    const pctTxt = (x) => (x * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
    const maxSt = (l, padrao) => l.reduce((a, b) => (a === null || ORDEM[b] > ORDEM[a] ? b : a), null) ?? padrao;

    function classificar(cj) {
      const oc = cj.ocupacoes;
      if (oc.length === 1) return ["unica", "Uma ocupação."];
      if (cj.relacao === "isoladas")
        return ["isoladas", "Ocupações em áreas ou blocos isolados entre si: cada um é tratado de forma independente (art. 11, I)."];
      const total = cj.area_total || oc.reduce((s, o) => s + o.area, 0);
      const sec = oc.slice(1).filter((o) => !o.subsidiaria).reduce((s, o) => s + o.area, 0);
      const pct = total ? sec / total : 0;
      const dep = oc.slice(1).filter((o) => o.subsidiaria && o.divisao.startsWith("J-") && o.area > 1000);
      if (cj.forcar_mista || pct > 0.10 || dep.length) {
        const porque = cj.forcar_mista ? "marcada como mista pelo usuário (ex.: ocupação secundária com ≥ 90% de algum pavimento)"
          : dep.length ? `subsidiária depósito com ${g(dep[0].area)} m² (> 1.000 m²)`
          : `ocupações secundárias somam ${pctTxt(pct)} da área total (> 10%)`;
        return ["mista", `Ocupação mista: ${porque} (IN 1 - Parte 1, art. 4º, IV).`];
      }
      if (oc.slice(1).every((o) => o.subsidiaria)) return ["secundaria", "As demais ocupações são subsidiárias da predominante (art. 10)."];
      return ["secundaria", `Ocupações secundárias somam ${pctTxt(pct)} da área total (≤ 10%): não é mista. ` +
        "Vale a predominante em toda a edificação e, nas áreas secundárias, também os sistemas da sua própria ocupação (art. 12)."];
    }

    function avaliarConjunto(entrada) {
      const cj = { altura: 0, pavimentos: 1, area_total: null, lotacao: null, relacao: "nao_isoladas", gas: null, riscos: [], forcar_mista: false, ...entrada };
      cj.ocupacoes = (cj.ocupacoes || []).map((o) => ({ lotacao: null, altura: null, subsidiaria: false, coluna: null, ...o }));
      const oc = cj.ocupacoes;
      if (!oc.length) throw new Error("Informe ao menos uma ocupação.");
      const areaTotal = cj.area_total != null ? cj.area_total : oc.reduce((s, o) => s + o.area, 0);
      let lotTotal = cj.lotacao;
      if (lotTotal == null && oc.every((o) => o.lotacao != null)) lotTotal = oc.reduce((s, o) => s + o.lotacao, 0);
      const [classe, texto] = classificar(cj);
      const out = { classificacao: classe, motivo: classe !== "unica" ? [texto] : [], alertas: [], partes: [], itens: [], precisa_coluna: false };
      if (classe !== "unica" && classe !== "isoladas") {
        const maior = oc.reduce((a, b) => (b.area > a.area ? b : a));
        if (maior !== oc[0]) out.alertas.push(`A ocupação com maior área é ${maior.divisao}; confira qual é a predominante (a primeira da lista).`);
      }
      const terrea = cj.pavimentos <= 1;
      oc.forEach((o, k) => {
        let papel, area, lot, alt;
        if (classe === "isoladas") { papel = "bloco isolado"; area = o.area; lot = o.lotacao; alt = o.altura != null ? o.altura : cj.altura; }
        else {
          area = areaTotal; lot = lotTotal;
          alt = cj.relacao === "compartimentadas" && o.altura != null ? o.altura : cj.altura;
          papel = k === 0 ? "predominante" : classe === "mista" ? "mista" : o.subsidiaria ? "subsidiária" : "secundária";
        }
        let pav = alt > 0 ? cj.pavimentos : 1;
        if (classe === "unica") { area = areaTotal; lot = lotTotal; alt = cj.altura; pav = cj.pavimentos; }
        const r = avaliar({ divisao: o.divisao, area, altura: alt, pavimentos: pav, lotacao: lot, coluna: o.coluna });
        let alcance = papel === "predominante" || papel === "mista" ? "global" : "local";
        if (papel === "subsidiária") alcance = o.divisao.startsWith("F-") && (o.lotacao || 0) > 100 ? "local" : "nenhum";
        if (papel === "subsidiária") out.motivo.push(alcance === "nenhum" ? `${o.divisao} subsidiária: segue os sistemas da predominante (art. 10).`
          : `${o.divisao} subsidiária do grupo F com lotação > 100: além da predominante, recebe os sistemas da sua ocupação (art. 10, § 4º).`);
        if (classe !== "unica") out.motivo.push(`${o.divisao} (${papel}): área considerada ${g(area)} m², altura ${g(alt)} m` + (lot != null ? `, lotação ${lot}` : "") + ".");
        out.partes.push({ divisao: o.divisao, papel, alcance, area, altura: alt, resultado: r });
        out.precisa_coluna = out.precisa_coluna || r.precisa_coluna;
        for (const a of (r.mensagem ? [r.mensagem] : []).concat(r.alertas)) {
          const msg = classe === "unica" ? a : `${o.divisao}: ${a}`;
          if (!out.alertas.includes(msg)) out.alertas.push(msg);
        }
      });
      if (classe === "unica") out.motivo = [...out.partes[0].resultado.motivo];
      if (cj.relacao === "compartimentadas" && classe === "mista")
        out.alertas.push("Compartimentadas (art. 11, III): chuveiros automáticos nas áreas exclusivamente residenciais e elevador de " +
          "emergência de ocupações abaixo de 21 m também podem ser definidos por área — confira.");
      combinar(out, cj, classe, terrea);
      aplicarGas(out, cj);
      aplicarRiscos(out, cj);
      if (classe === "unica") { const r = out.partes[0].resultado; out.tabela = r.tabela; out.coluna = r.coluna; out.ocupacao = r.ocupacao; }
      return out;
    }

    function combinar(out, cj, classe, terrea) {
      const itens = new Map();
      const auton = terrea ? AUTONOMOS_TERREA : AUTONOMOS_PAVIMENTOS;
      for (const p of out.partes) {
        if (p.alcance === "nenhum") continue;
        for (const i of p.resultado.itens) {
          const k = chave(i.smsci);
          let alc = p.alcance;
          if (classe === "mista" && cj.relacao === "compartimentadas" && auton.some((a) => k.startsWith(a))) alc = "local";
          if (!itens.has(k)) itens.set(k, { smsci: i.smsci, in: i.in, origens: [] });
          itens.get(k).origens.push({ divisao: p.divisao, tabela: p.resultado.tabela.id, alcance: alc, status: i.status, vital: i.vital, notas: i.notas });
        }
      }
      for (const it of itens.values()) {
        const org = it.origens;
        const stG = maxSt(org.filter((o) => o.alcance === "global").map((o) => o.status), "nao_exigido");
        const st = maxSt(org.map((o) => o.status));
        it.status = st;
        it.vital = org.some((o) => o.vital && o.status !== "nao_exigido");
        if (classe === "unica" || st === "nao_exigido" || ORDEM[stG] >= ORDEM[st])
          it.abrangencia = classe === "unica" ? null : st !== "nao_exigido" && classe !== "isoladas" ? "toda a edificação" : null;
        else it.abrangencia = "somente na área de " + org.filter((o) => o.status === st).map((o) => o.divisao).join(", ");
        if (classe === "isoladas" && st !== "nao_exigido") {
          const locais = org.filter((o) => o.status === st).map((o) => o.divisao);
          it.abrangencia = locais.length < out.partes.length ? "nos blocos " + locais.join(", ") : "em todos os blocos";
        }
        it.notas = org.flatMap((o) => o.notas.map((n) => ({ ...n, divisao: o.divisao, tabela: o.tabela })));
        out.itens.push(it);
      }
    }

    function aplicarGas(out, cj) {
      if (cj.gas !== false) return;
      for (const it of out.itens)
        if (it.smsci.toLowerCase().startsWith("gás combustível") && it.status !== "nao_exigido") {
          it.status = "nao_exigido"; it.vital = false; it.abrangencia = null;
          it.notas.push({ numero: "—", texto: "Informado que o imóvel não tem instalação de gás combustível (GLP/GN); a IN 8 se aplica quando houver.", avaliacao: "dispensa" });
        }
    }

    function aplicarRiscos(out, cj) {
      for (const rid of cj.riscos) {
        const r = RISCOS_POR_ID[rid];
        if (!r) throw new Error("Risco específico desconhecido: " + rid);
        const lst = r.itens || [{ smsci: `Risco específico: ${r.nome}`, in: "IN específica" }];
        for (const x of lst)
          out.itens.push({ smsci: x.smsci, in: x.in, status: "exigido", vital: false, abrangencia: null, origens: [], risco: rid,
            notas: [{ numero: "—", texto: `Risco específico — ${r.nome} (${r.base}).`, avaliacao: "informativa" }] });
      }
    }

    return { avaliar, avaliarConjunto, DIVISOES, TABELAS, RISCOS, fonte: exigencias.fonte };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { criarMotor };
  else raiz.criarMotor = criarMotor;
})(this);
