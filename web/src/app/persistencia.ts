/**
 * Projetos salvos no navegador (IndexedDB: comporta plantas grandes, ao
 * contrário do localStorage, limitado a ~5 MB). Uma loja com o projeto
 * completo e outra só com o resumo, para listar rápido.
 */
import { dadosVazios, projetoVazio, type Projeto } from '../engine/tipos'

const BANCO = 'programa-ppci'
const COMPLETOS = 'projetos'
const RESUMOS = 'resumos'
const CONFIG = 'config'

export interface Resumo {
  id: string
  nome: string
  divisao: string
  atualizadoEm: string
  temPlanta: boolean
}

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const r = indexedDB.open(BANCO, 1)
    r.onupgradeneeded = () => {
      const db = r.result
      for (const n of [COMPLETOS, RESUMOS, CONFIG]) if (!db.objectStoreNames.contains(n)) db.createObjectStore(n)
    }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => falha(r.error)
  })
}

async function tx<T>(lojas: string[], modo: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await abrir()
  try {
    return await new Promise<T | undefined>((ok, falha) => {
      const t = db.transaction(lojas, modo)
      const r = f(t)
      let valor: T | undefined
      if (r) r.onsuccess = () => (valor = r.result)
      t.oncomplete = () => ok(valor)
      t.onerror = () => falha(t.error)
      t.onabort = () => falha(t.error)
    })
  } finally {
    db.close()
  }
}

export const resumoDe = (p: Projeto): Resumo => ({
  id: p.id,
  nome: p.nome || 'Projeto sem nome',
  divisao: p.dados.divisao,
  atualizadoEm: p.atualizadoEm,
  temPlanta: !!p.base,
})

export async function gravarProjeto(p: Projeto, atual = true): Promise<boolean> {
  try {
    await tx([COMPLETOS, RESUMOS, CONFIG], 'readwrite', (t) => {
      t.objectStore(COMPLETOS).put(p, p.id)
      t.objectStore(RESUMOS).put(resumoDe(p), p.id)
      if (atual) t.objectStore(CONFIG).put(p.id, 'atual')
    })
    return true
  } catch {
    return false
  }
}

export async function lerProjeto(id: string): Promise<Projeto | null> {
  try {
    const p = await tx<Projeto>([COMPLETOS], 'readonly', (t) => t.objectStore(COMPLETOS).get(id))
    return p ? normalizar(p) : null
  } catch {
    return null
  }
}

export async function listarProjetos(): Promise<Resumo[]> {
  try {
    const l = (await tx<Resumo[]>([RESUMOS], 'readonly', (t) => t.objectStore(RESUMOS).getAll())) ?? []
    return l.sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))
  } catch {
    return []
  }
}

export async function excluirProjeto(id: string): Promise<void> {
  await tx([COMPLETOS, RESUMOS], 'readwrite', (t) => {
    t.objectStore(COMPLETOS).delete(id)
    t.objectStore(RESUMOS).delete(id)
  })
}

export async function idAtual(): Promise<string | null> {
  try {
    return ((await tx<string>([CONFIG], 'readonly', (t) => t.objectStore(CONFIG).get('atual'))) as string) ?? null
  } catch {
    return null
  }
}

/** Completa campos ausentes e converte projetos da versão anterior (página antiga). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizar(p: any): Projeto {
  const base = projetoVazio()
  if (p && p.versao === 2) {
    return { ...base, ...p, dados: { ...dadosVazios(), ...p.dados }, precos: p.precos ?? {}, itensManuais: p.itensManuais ?? [] }
  }
  // formato da primeira versão do site: { nome, endereco, observacoes, imovel: {...} }
  const im = p?.imovel ?? {}
  return {
    ...base,
    id: typeof p?.id === 'string' ? p.id : base.id,
    nome: p?.nome ?? '',
    endereco: p?.endereco ?? '',
    observacoes: p?.observacoes ?? '',
    atualizadoEm: p?.atualizado_em ?? base.atualizadoEm,
    dados: {
      ...dadosVazios(),
      divisao: im.divisao ?? '',
      area: im.area ?? null,
      altura: im.altura ?? 0,
      pavimentos: im.pavimentos ?? 1,
      lotacao: im.lotacao ?? null,
      coluna: im.coluna ?? null,
      extras: Array.isArray(im.extras) ? im.extras : [],
      relacao: im.relacao ?? 'nao_isoladas',
      alturaPrincipal: im.altura_principal ?? null,
      forcarMista: !!im.forcar_mista,
      gas: im.gas ?? null,
      riscos: Array.isArray(im.riscos) ? im.riscos : [],
    },
  }
}

/**
 * Traz uma única vez os projetos guardados pela página antiga
 * (localStorage "ppci.projetos.v1").
 */
export async function migrarAntigos(): Promise<number> {
  const CHAVE = 'ppci.projetos.v1'
  try {
    if (localStorage.getItem(CHAVE + '.migrado')) return 0
    const todos = JSON.parse(localStorage.getItem(CHAVE) || '{}') as Record<string, unknown>
    let n = 0
    for (const [id, p] of Object.entries(todos)) {
      if (await gravarProjeto(normalizar({ ...(p as object), id }), false)) n++
    }
    localStorage.setItem(CHAVE + '.migrado', '1')
    return n
  } catch {
    return 0
  }
}
