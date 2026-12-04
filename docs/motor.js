// Motor de regras — IN 1 - Parte 2 (CBMSC). Mesma lógica de app/motor.py.
// Escopo: imóvel com UMA ocupação (sem ocupações mistas/secundárias).
(function (raiz) {
  const LIMITE_AREA_T2 = 750, LIMITE_ALTURA_T2 = 12;

  function criarMotor(ocupacoes, exigencias, condicoesBrutas) {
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

    return { avaliar, DIVISOES, TABELAS, fonte: exigencias.fonte };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { criarMotor };
  else raiz.criarMotor = criarMotor;
})(this);
