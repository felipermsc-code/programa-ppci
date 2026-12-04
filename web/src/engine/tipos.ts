import type { Processamento } from './processar'
/** Modelo de dados do projeto PPCI (tudo em metros no desenho). */

export type Relacao = 'nao_isoladas' | 'compartimentadas' | 'isoladas'

export interface OcupacaoExtra {
  divisao: string
  area: number | null
  lotacao: number | null
  altura: number | null
  subsidiaria: boolean
  coluna: number | null
}

export interface DadosImovel {
  divisao: string
  area: number | null
  altura: number
  pavimentos: number
  lotacao: number | null
  coluna: number | null
  extras: OcupacaoExtra[]
  relacao: Relacao
  alturaPrincipal: number | null
  forcarMista: boolean
  gas: boolean | null
  riscos: string[]
}

/** Elemento de prevenção inserido na planta (símbolo). */
export interface Elemento {
  id: string
  tipo: string
  x: number
  y: number
  /** rotação em graus, anti-horária */
  rot: number
  /** identificação mostrada na planta (ex.: EX-01); vazio = automática */
  rotulo?: string
  obs?: string
  /** gerado pelo botão Processar (some ao processar de novo, se não foi ajustado) */
  auto?: boolean
}

/** Rota de fuga desenhada (polilinha). */
export interface Rota {
  id: string
  pts: [number, number][]
  nome?: string
  auto?: boolean
}

/**
 * Entidade da arquitetura de base, já "explodida" (blocos, cotas e
 * hachuras viram linhas) e convertida para metros. `c` é o índice da camada.
 */
export type EntBase =
  | { t: 'l'; c: number; p: number[]; f?: 1 } // polilinha [x0,y0,x1,y1,…]; f=1 fechada
  | { t: 'h'; c: number; p: number[] } // área preenchida (hachura sólida)
  | { t: 'c'; c: number; x: number; y: number; r: number }
  | { t: 't'; c: number; x: number; y: number; h: number; s: string; r: number }

export interface CamadaBase {
  nome: string
  visivel: boolean
  n: number
}

export interface Base {
  arquivo: string
  /** unidade do desenho original */
  unidade: Unidade
  entidades: EntBase[]
  camadas: CamadaBase[]
  limites: { x0: number; y0: number; x1: number; y1: number }
}

export type Unidade = 'mm' | 'cm' | 'm'
export const FATOR_UNIDADE: Record<Unidade, number> = { mm: 1000, cm: 100, m: 1 }

export interface PrecoItem {
  preco: number
  codigo: string
}

/** Item acrescentado à mão na planilha orçamentária. */
export interface ItemManual {
  id: string
  descricao: string
  unidade: string
  qtd: number
  preco: number
  codigo: string
}

export interface Projeto {
  versao: 2
  id: string
  nome: string
  endereco: string
  responsavel: string
  observacoes: string
  dados: DadosImovel
  base: Base | null
  elementos: Elemento[]
  rotas: Rota[]
  /** preços e códigos por tipo de elemento (sobrepõem o catálogo) */
  precos: Record<string, PrecoItem>
  itensManuais: ItemManual[]
  bdi: number
  /** altura de instalação das luminárias (m), para o espaçamento de 4×h */
  alturaLuminaria: number
  /** resultado do último processamento automático da planta */
  processamento?: Processamento | null
  atualizadoEm: string
}

export function dadosVazios(): DadosImovel {
  return {
    divisao: '',
    area: null,
    altura: 0,
    pavimentos: 1,
    lotacao: null,
    coluna: null,
    extras: [],
    relacao: 'nao_isoladas',
    alturaPrincipal: null,
    forcarMista: false,
    gas: null,
    riscos: [],
  }
}

export const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export function projetoVazio(): Projeto {
  return {
    versao: 2,
    id: novoId(),
    nome: '',
    endereco: '',
    responsavel: '',
    observacoes: '',
    dados: dadosVazios(),
    base: null,
    elementos: [],
    rotas: [],
    precos: {},
    itensManuais: [],
    bdi: 25,
    alturaLuminaria: 2.5,
    atualizadoEm: new Date().toISOString(),
  }
}
