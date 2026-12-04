// Mesmos casos de testes/test_motor.py, rodando o motor em JavaScript.
const fs = require("fs"), path = require("path"), assert = require("assert");
const { criarMotor } = require("../docs/motor.js");
const ler = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, "../docs/dados", f), "utf8"));
const M = criarMotor(ler("ocupacoes.json"), ler("exigencias.json"), ler("condicoes_notas.json"));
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
  assert.equal(st(M.avaliar({ divisao: "A-1", area: 120, altura: 0, coluna: 0 }), "Isolamento").status, "verificar");
});
caso("F-7", () => { const r = M.avaliar({ divisao: "F-7", area: 100, altura: 0 }); assert.equal(r.tabela, null); assert.ok(r.mensagem.includes("IN 24")); });
caso("térrea zera altura", () => assert.equal(M.avaliar({ divisao: "C-1", area: 1000, altura: 5, pavimentos: 1 }).coluna.rotulo, "Térreo"));
console.log(ok + " casos OK");
