/**
 * Análise da planta: identificação automática dos elementos, quantidades por
 * sistema e verificações das INs. É o que liga a planta ao memorial e ao
 * orçamento: qualquer elemento inserido, movido ou removido muda o resultado.
 */
import { ORDEM_SISTEMAS, SISTEMAS, TIPOS, type Sistema } from './catalogo'
import { itemDoSistema } from './exigencias'
import type { ItemExigencia, ResultadoConjunto } from './motor.js'
import type { Elemento, Projeto } from './tipos'

export interface Aviso {
  nivel: 'erro' | 'aviso' | 'info'
  sistema: Sistema | 'geral'
  texto: string
  /** elementos envolvidos (para selecionar na planta) */
  ids?: string[]
}

export interface QtdTipo {
  tipo: string
  qtd: number
  rotulos: string[]
}

export interface ResumoSistema {
  sistema: Sistema
  item: ItemExigencia | null
  tipos: QtdTipo[]
  total: number
}

export interface Analise {
  rotulos: Map<string, string>
  sistemas: ResumoSistema[]
  avisos: Aviso[]
  rotas: { id: string; nome: string; comprimento: number }[]
  saidas: { populacao: number; capacidade: number; up: number; largura: number } | null
}

export const fmt = (v: number, casas = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })

/** EX-01, EX-02… por prefixo, na ordem de inserção (estável ao mover). */
export function rotulosAutomaticos(els: Elemento[]): Map<string, string> {
  const cont = new Map<string, number>()
  const m = new Map<string, string>()
  for (const e of els) {
    const t = TIPOS[e.tipo]
    if (!t) continue
    const n = (cont.get(t.prefixo) ?? 0) + 1
    cont.set(t.prefixo, n)
    m.set(e.id, e.rotulo?.trim() || `${t.prefixo}-${String(n).padStart(2, '0')}`)
  }
  return m
}

export const comprimento = (pts: [number, number][]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0)

/** Capacidade de escoamento das portas (IN 9, Tabela 7), pessoas por unidade de passagem. */
function capacidadePortas(divisao: string): number {
  if (divisao === 'E-5' || divisao === 'E-6') return 30
  return 100
}

export function analisar(p: Projeto, r: ResultadoConjunto | null): Analise {
  const rotulos = rotulosAutomaticos(p.elementos)
  const avisos: Aviso[] = []
  const porTipo = new Map<string, Elemento[]>()
  for (const e of p.elementos) {
    if (!TIPOS[e.tipo]) continue
    porTipo.set(e.tipo, [...(porTipo.get(e.tipo) ?? []), e])
  }
  const sistemas: ResumoSistema[] = ORDEM_SISTEMAS.map((s) => {
    const tipos = [...porTipo.entries()]
      .filter(([t]) => TIPOS[t].sistema === s)
      .map(([tipo, els]) => ({ tipo, qtd: els.length, rotulos: els.map((e) => rotulos.get(e.id)!) }))
    return { sistema: s, item: itemDoSistema(r, s), tipos, total: tipos.reduce((a, t) => a + t.qtd, 0) }
  })
  const daSistema = (s: Sistema) => p.elementos.filter((e) => TIPOS[e.tipo]?.sistema === s)
  const temPlanta = !!p.base || p.elementos.length > 0

  // ---- exigido x inserido ----
  for (const s of sistemas) {
    if (s.sistema === 'saidas') continue
    const nome = SISTEMAS[s.sistema].nome
    if (s.item?.status === 'exigido' && !s.total && temPlanta)
      avisos.push({ nivel: 'aviso', sistema: s.sistema, texto: `${nome} é exigido (${SISTEMAS[s.sistema].in}), mas nenhum elemento foi inserido na planta.` })
    if (s.item?.status === 'nao_exigido' && s.total)
      avisos.push({ nivel: 'info', sistema: s.sistema, texto: `${nome} não é exigido para este imóvel; os ${s.total} elemento(s) inseridos são opcionais.` })
  }

  // ---- extintores (IN 6, art. 9) ----
  const ext = daSistema('extintores')
  const area = p.dados.area ?? 0
  if (r && itemDoSistema(r, 'extintores')?.status === 'exigido' && ext.length) {
    const minimo = area < 100 ? 1 : 2 * Math.max(1, p.dados.pavimentos)
    if (ext.length < minimo)
      avisos.push({
        nivel: 'erro',
        sistema: 'extintores',
        texto: `São necessários pelo menos ${minimo} extintores (${area < 100 ? 'área menor que 100 m²: 1 unidade' : 'no mínimo 2 por pavimento'}, IN 6 art. 9); há ${ext.length}.`,
      })
  }
  // placa de identificação junto a cada extintor
  const placasExt = p.elementos.filter((e) => e.tipo === 'sinal_ext')
  const semPlaca = ext.filter((e) => !placasExt.some((q) => Math.hypot(q.x - e.x, q.y - e.y) <= 1.0))
  if (semPlaca.length && (itemDoSistema(r, 'sinalizacao')?.status === 'exigido' || placasExt.length))
    avisos.push({
      nivel: 'aviso',
      sistema: 'sinalizacao',
      texto: `Sem placa de extintor a até 1 m: ${semPlaca.map((e) => rotulos.get(e.id)).join(', ')}.`,
      ids: semPlaca.map((e) => e.id),
    })

  // ---- iluminação: espaçamento máximo de 4 × altura (IN 11, art. 11) ----
  const ie = daSistema('iluminacao')
  const maxIE = 4 * p.alturaLuminaria
  if (ie.length > 1) {
    const longe = ie.filter((a) => Math.min(...ie.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.y - b.y))) > maxIE)
    if (longe.length)
      avisos.push({
        nivel: 'aviso',
        sistema: 'iluminacao',
        texto: `Luminária a mais de ${fmt(maxIE, 1)} m (4 × ${fmt(p.alturaLuminaria)} m) da vizinha mais próxima: ${longe.map((e) => rotulos.get(e.id)).join(', ')}. Confira o art. 11 da IN 11.`,
        ids: longe.map((e) => e.id),
      })
  }

  // ---- sinalização: placa de saída ----
  if (itemDoSistema(r, 'sinalizacao')?.status === 'exigido' && temPlanta && !p.elementos.some((e) => e.tipo === 'sinal_saida'))
    avisos.push({ nivel: 'aviso', sistema: 'sinalizacao', texto: 'Nenhuma placa "SAÍDA" inserida (IN 13: sobre cada saída de emergência).' })

  // ---- alarme: central e acionadores ----
  const al = daSistema('alarme')
  if (al.length) {
    if (!al.some((e) => e.tipo === 'al_central')) avisos.push({ nivel: 'aviso', sistema: 'alarme', texto: 'Há elementos de alarme, mas falta a central de alarme.' })
    if (!al.some((e) => e.tipo === 'al_acionador')) avisos.push({ nivel: 'aviso', sistema: 'alarme', texto: 'Há elementos de alarme, mas nenhum acionador manual.' })
  }

  // ---- rotas de fuga ----
  const rotas = p.rotas.map((x, i) => ({ id: x.id, nome: x.nome || `Rota ${i + 1}`, comprimento: comprimento(x.pts) }))

  // ---- saídas: unidades de passagem (IN 9, art. 17) ----
  let saidas: Analise['saidas'] = null
  if (p.dados.lotacao && p.dados.lotacao > 0) {
    const capacidade = capacidadePortas(p.dados.divisao)
    const up = Math.ceil(p.dados.lotacao / capacidade)
    saidas = { populacao: p.dados.lotacao, capacidade, up, largura: Math.max(1.2, up * 0.55) }
  }

  if (!p.dados.divisao) avisos.unshift({ nivel: 'info', sistema: 'geral', texto: 'Preencha a aba Exigências para o programa conferir a planta com as INs.' })
  return { rotulos, sistemas, avisos, rotas, saidas }
}

// ---------------------------------------------------------------- orçamento

export interface ItemOrcamento {
  chave: string
  sistema: string
  codigo: string
  descricao: string
  unidade: string
  qtd: number
  preco: number
  total: number
  manual?: boolean
}

export interface Orcamento {
  grupos: { nome: string; in: string; itens: ItemOrcamento[]; subtotal: number }[]
  custo: number
  bdi: number
  total: number
}

export function orcar(p: Projeto, a: Analise): Orcamento {
  const grupos: Orcamento['grupos'] = []
  for (const s of a.sistemas) {
    if (!s.total) continue
    const itens = s.tipos.map((q) => {
      const t = TIPOS[q.tipo]
      const pr = p.precos[q.tipo]
      const preco = pr?.preco ?? t.preco
      return {
        chave: q.tipo,
        sistema: s.sistema,
        codigo: pr?.codigo ?? t.codigo,
        descricao: t.descricao,
        unidade: t.unidade,
        qtd: q.qtd,
        preco,
        total: q.qtd * preco,
      }
    })
    grupos.push({ nome: SISTEMAS[s.sistema].nome, in: SISTEMAS[s.sistema].in, itens, subtotal: itens.reduce((x, i) => x + i.total, 0) })
  }
  if (p.itensManuais.length) {
    const itens = p.itensManuais.map((m) => ({
      chave: m.id,
      sistema: 'outros',
      codigo: m.codigo,
      descricao: m.descricao,
      unidade: m.unidade,
      qtd: m.qtd,
      preco: m.preco,
      total: m.qtd * m.preco,
      manual: true,
    }))
    grupos.push({ nome: 'Outros serviços', in: '', itens, subtotal: itens.reduce((x, i) => x + i.total, 0) })
  }
  const custo = grupos.reduce((x, g) => x + g.subtotal, 0)
  const bdi = (custo * p.bdi) / 100
  return { grupos, custo, bdi, total: custo + bdi }
}

export const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
