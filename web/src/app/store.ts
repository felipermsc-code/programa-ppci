import { create } from 'zustand'
import { novoId, projetoVazio, type Elemento, type Projeto } from '../engine/tipos'
import { gravarProjeto, idAtual, lerProjeto, migrarAntigos, normalizar } from './persistencia'

export type Aba = 'exigencias' | 'planta' | 'memorial' | 'orcamento'
export type Ferramenta = 'selecionar' | 'inserir' | 'rota'

const LIMITE_HISTORICO = 100

interface Estado {
  projeto: Projeto
  /** muda a cada projeto aberto (para os componentes recomeçarem a vista) */
  carga: number
  aba: Aba
  ferramenta: Ferramenta
  /** tipo de elemento a inserir */
  tipoInserir: string | null
  /** rotação (graus) aplicada aos próximos elementos inseridos */
  rotInserir: number
  selecao: string[]
  mensagem: string | null
  passado: Projeto[]
  futuro: Projeto[]
  /** chave da última alteração agrupada (arrastes contam como um passo) */
  grupo: { chave: string; t: number } | null
  salvo: boolean
  processando: boolean

  setAba: (a: Aba) => void
  setFerramenta: (f: Ferramenta, tipo?: string | null) => void
  setRotInserir: (g: number) => void
  setSelecao: (ids: string[]) => void
  setMensagem: (m: string | null) => void
  /** altera o projeto com um passo de desfazer; `grupo` junta alterações seguidas (arraste) */
  alterar: (f: (p: Projeto) => Projeto, grupo?: string) => void
  desfazer: () => void
  refazer: () => void
  novo: () => void
  carregar: (p: unknown) => void

  inserir: (e: Omit<Elemento, 'id'>) => string
  moverElementos: (ids: string[], dx: number, dy: number, grupo: string) => void
  removerSelecao: () => void
}

export const useProjeto = create<Estado>((set, get) => ({
  projeto: projetoVazio(),
  carga: 0,
  aba: 'exigencias',
  ferramenta: 'selecionar',
  tipoInserir: null,
  rotInserir: 0,
  selecao: [],
  mensagem: null,
  passado: [],
  futuro: [],
  grupo: null,
  salvo: true,
  processando: false,

  setAba: (aba) => set({ aba }),
  setFerramenta: (ferramenta, tipo = null) => set({ ferramenta, tipoInserir: ferramenta === 'inserir' ? tipo : null }),
  setRotInserir: (rotInserir) => set({ rotInserir: ((rotInserir % 360) + 360) % 360 }),
  setSelecao: (selecao) => set({ selecao }),
  setMensagem: (mensagem) => set({ mensagem }),

  alterar: (f, grupo) =>
    set((s) => {
      const agora = Date.now()
      const junta = grupo && s.grupo && s.grupo.chave === grupo && agora - s.grupo.t < 1500
      const novo = { ...f(s.projeto), atualizadoEm: new Date().toISOString() }
      return {
        projeto: novo,
        passado: junta ? s.passado : [...s.passado, s.projeto].slice(-LIMITE_HISTORICO),
        futuro: [],
        grupo: grupo ? { chave: grupo, t: agora } : null,
        salvo: false,
      }
    }),
  desfazer: () =>
    set((s) => {
      if (!s.passado.length) return s
      return {
        projeto: s.passado[s.passado.length - 1],
        passado: s.passado.slice(0, -1),
        futuro: [s.projeto, ...s.futuro],
        grupo: null,
        selecao: [],
        salvo: false,
      }
    }),
  refazer: () =>
    set((s) => {
      if (!s.futuro.length) return s
      return { projeto: s.futuro[0], futuro: s.futuro.slice(1), passado: [...s.passado, s.projeto], grupo: null, selecao: [], salvo: false }
    }),
  novo: () => set((s) => ({ carga: s.carga + 1, projeto: projetoVazio(), passado: [], futuro: [], selecao: [], aba: 'exigencias', salvo: false })),
  carregar: (p) => set((s) => ({ carga: s.carga + 1, projeto: normalizar(p), passado: [], futuro: [], selecao: [], salvo: true })),

  inserir: (e) => {
    const id = novoId()
    get().alterar((p) => ({ ...p, elementos: [...p.elementos, { ...e, id }] }))
    return id
  },
  moverElementos: (ids, dx, dy, grupo) => {
    const alvo = new Set(ids)
    get().alterar(
      (p) => ({
        ...p,
        elementos: p.elementos.map((e) => (alvo.has(e.id) ? { ...e, x: e.x + dx, y: e.y + dy, auto: false } : e)),
        rotas: p.rotas.map((r) => (alvo.has(r.id) ? { ...r, auto: false, pts: r.pts.map(([x, y]) => [x + dx, y + dy] as [number, number]) } : r)),
      }),
      grupo,
    )
  },
  removerSelecao: () => {
    const sel = new Set(get().selecao)
    if (!sel.size) return
    get().alterar((p) => ({ ...p, elementos: p.elementos.filter((e) => !sel.has(e.id)), rotas: p.rotas.filter((r) => !sel.has(r.id)) }))
    set({ selecao: [] })
  },
}))

// ---------- salvamento automático no navegador ----------
let espera: ReturnType<typeof setTimeout> | undefined
useProjeto.subscribe((s, anterior) => {
  if (s.projeto === anterior.projeto) return
  clearTimeout(espera)
  espera = setTimeout(async () => {
    const p = useProjeto.getState().projeto
    // projeto novo ainda sem nada: não ocupa a lista
    if (!p.nome && !p.dados.divisao && !p.base && !p.elementos.length) return
    const ok = await gravarProjeto(p)
    if (ok) useProjeto.setState({ salvo: true })
    else useProjeto.getState().setMensagem('Não foi possível salvar no navegador (espaço cheio?). Salve uma cópia em arquivo.')
  }, 700)
})

/** Abre o último projeto usado (e traz uma vez os projetos da página antiga). */
export async function iniciar() {
  const n = await migrarAntigos()
  const id = await idAtual()
  const p = id ? await lerProjeto(id) : null
  if (p) useProjeto.getState().carregar(p)
  if (n) useProjeto.getState().setMensagem(`${n} projeto(s) da versão anterior foram trazidos. Veja em "Projetos".`)
}

if (import.meta.env.DEV) Object.assign(window, { __ppci: useProjeto })
