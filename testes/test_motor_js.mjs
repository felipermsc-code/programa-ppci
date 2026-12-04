// Mesmos casos de testes/test_motor.py, rodando o motor em JavaScript.
import fs from "fs";
import path from "path";
import assert from "assert";
import { fileURLToPath } from "url";
import { criarMotor } from "../web/src/engine/motor.js";
const aqui = path.dirname(fileURLToPath(import.meta.url));
const ler = (f) => JSON.parse(fs.readFileSync(path.join(aqui, "../dados", f), "utf8"));
const M = criarMotor(ler("ocupacoes.json"), ler("exigencias.json"), ler("condicoes_notas.json"), ler("riscos_especificos.json"));
const st = (r, n) => r.itens.find((i) => i.smsci.toLowerCase().startsWith(n.toLowerCase()));
let ok = 0;
const caso = (nome, f) => { f(); ok++; };
caso("loja pequena", () => {
  const r = M.avaliar({ divisao: "C-1", area: 300, altura: 0, pavimentos: 1, lotacao: 40 });
  assert.equal(r.tabela.id, "T2"); assert.equal(r.coluna.rotulo, "C");
  assert.equal(st(r, "Brigada").status, "exigido");
  assert.ok(st(r, "Extintores").vital);
  assert.equal(st(r, "Hidráulico").status, "nao_exigido");
  assert.equal(st(r, "Instalações elétricas").status, "exigido");
  assert.equal(st(r, "Plano").status, "nao_exigido");
});
caso("loja 150", () => assert.equal(st(M.avaliar({ divisao: "C-1", area: 150, altura: 0, lotacao: 20 }), "Instalações elétricas").status, "nao_exigido"));
caso("restaurante", () => {
  const r = M.avaliar({ divisao: "F-8", area: 500, altura: 3.5, pavimentos: 2, lotacao: 120 });
  assert.equal(st(r, "Controle de Materiais").status, "exigido");
  assert.equal(st(r, "Iluminação").status, "exigido");
  assert.equal(st(r, "Instalações elétricas").status, "nao_exigido");
  assert.equal(st(r, "Proteção estrutural").status, "nao_exigido");
  assert.equal(st(r, "Saídas").vital, true);
});
caso("sem lotação", () => {
  const r = M.avaliar({ divisao: "F-8", area: 500, altura: 0, pavimentos: 1 });
  assert.equal(st(r, "Controle de Materiais").status, "verificar");
  assert.ok(r.alertas.some((a) => a.includes("lotação")));
});
caso("A-2", () => {
  const r = M.avaliar({ divisao: "A-2", area: 2000, altura: 20, pavimentos: 7 });
  assert.equal(r.tabela.id, "T3-A2A3"); assert.equal(r.coluna.rotulo, "15 < H ≤ 30");
  assert.equal(st(r, "Chuveiros").status, "nao_exigido");
});
caso("C-2 térreo", () => assert.equal(M.avaliar({ divisao: "C-2", area: 1000, altura: 0, pavimentos: 1 }).coluna.rotulo, "Térreo"));
caso("D-1 alto", () => { const r = M.avaliar({ divisao: "D-1", area: 600, altura: 15, pavimentos: 6 }); assert.equal(r.tabela.id, "T6"); assert.equal(r.coluna.rotulo, "12 < H ≤ 23"); });
caso("limite 750", () => { const r = M.avaliar({ divisao: "D-1", area: 750, altura: 0 }); assert.equal(r.tabela.id, "T2"); assert.ok(r.alertas.length); });
caso("A-1", () => {
  assert.ok(M.avaliar({ divisao: "A-1", area: 120, altura: 0 }).precisa_coluna);
  assert.equal(st(M.avaliar({ divisao: "A-1", area: 120, altura: 0, coluna: 0 }), "Isolamento").status, "exigido");
});
caso("F-7", () => { const r = M.avaliar({ divisao: "F-7", area: 100, altura: 0 }); assert.equal(r.tabela, null); assert.ok(r.mensagem.includes("IN 24")); });
caso("térrea zera altura", () => assert.equal(M.avaliar({ divisao: "C-1", area: 1000, altura: 5, pavimentos: 1 }).coluna.rotulo, "Térreo"));

// Memorial real (escola E-1): 15 sistemas exigidos, 4 não exigidos
caso("memorial E-1", () => {
  const r = M.avaliar({ divisao: "E-1", area: 5107.16, altura: 15.4, pavimentos: 5, lotacao: 997 });
  assert.equal(r.tabela.id, "T7"); assert.equal(r.coluna.rotulo, "12 < H ≤ 23");
  for (const s of ["Acesso de viaturas", "Alarme", "Brigada", "Compartimentação vertical", "Controle de materiais",
    "Detecção", "Extintores", "Gás", "Hidráulico", "Iluminação", "Instalação elétrica", "Plano",
    "Proteção estrutural", "Saídas", "Sinalização"]) assert.equal(st(r, s).status, "exigido", s);
  for (const s of ["Chuveiros", "Compartimentação horizontal", "Controle de fumaça", "Elevador"])
    assert.equal(st(r, s).status, "nao_exigido", s);
});
caso("E-1 menor sem detecção", () => {
  assert.equal(st(M.avaliar({ divisao: "E-1", area: 4000, altura: 15.4, pavimentos: 5, lotacao: 600 }), "Detecção").status, "nao_exigido");
  assert.equal(st(M.avaliar({ divisao: "E-5", area: 4000, altura: 15.4, pavimentos: 5, lotacao: 600 }), "Detecção").status, "exigido");
});
caso("A-2 isento de brigada", () => {
  assert.equal(st(M.avaliar({ divisao: "A-2", area: 2000, altura: 20, pavimentos: 7 }), "Brigada").status, "nao_exigido");
  assert.equal(st(M.avaliar({ divisao: "A-3", area: 2000, altura: 20, pavimentos: 7 }), "Brigada").status, "exigido");
});
caso("C-2 chuveiros verificar", () => {
  const ch = st(M.avaliar({ divisao: "C-2", area: 4000, altura: 0, pavimentos: 1, lotacao: 300 }), "Chuveiros");
  assert.equal(ch.status, "verificar"); assert.ok(ch.notas[0].complemento.includes("carga de incêndio"));
});
caso("M-2 notas alternativas", () => {
  assert.equal(st(M.avaliar({ divisao: "M-2", area: 500, altura: 15, pavimentos: 5, coluna: 0 }), "Iluminação").status, "exigido");
  assert.equal(st(M.avaliar({ divisao: "M-2", area: 500, altura: 6, pavimentos: 2, coluna: 0 }), "Iluminação").status, "nao_exigido");
});
caso("exemplo 2 (F-3 + E-1 secundária, piscina, sem gás)", () => {
  const o = M.avaliarConjunto({ ocupacoes: [{ divisao: "F-3", area: 3632.42, lotacao: 433 }, { divisao: "E-1", area: 341.69, lotacao: 98 }],
    altura: 0, pavimentos: 1, area_total: 3974.11, gas: false, riscos: ["piscina"] });
  assert.equal(o.classificacao, "secundaria");
  const exig = o.itens.filter((i) => i.status === "exigido").map((i) => i.smsci);
  assert.equal(exig.length, 14);
  assert.ok(exig.includes("Sistema antissucção em piscinas"));
});
caso("mista J-1 + F-8", () => {
  const o = M.avaliarConjunto({ ocupacoes: [{ divisao: "J-1", area: 600 }, { divisao: "F-8", area: 400, lotacao: 300 }], altura: 13, pavimentos: 5 });
  assert.equal(o.classificacao, "mista");
  assert.deepEqual(o.partes.map((p) => p.resultado.coluna.rotulo), ["12 < H ≤ 23", "12 < H ≤ 23"]);
});
console.log(ok + " casos OK");
