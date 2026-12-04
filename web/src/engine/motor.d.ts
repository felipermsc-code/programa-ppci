/** Tipos do motor de regras (motor.js, mesma lógica de app/motor.py). */

export type Status = 'exigido' | 'verificar' | 'nao_exigido'
export type Avaliacao = 'atendida' | 'dispensa' | 'verificar' | 'falta_dado' | 'informativa' | 'alternativa'

export interface Nota {
  numero: string | number
  texto: string
  avaliacao: Avaliacao
  complemento?: string
  divisao?: string
  tabela?: string
}

export interface ItemExigencia {
  smsci: string
  in: string
  status: Status
  vital: boolean
  abrangencia?: string | null
  notas: Nota[]
  origens?: string[]
  risco?: string
}

export interface Coluna {
  indice: number
  rotulo: string
  divisoes?: string[]
}

export interface Tabela {
  id: string
  nome: string
  pagina: number
  tipo_coluna: string
  colunas: Coluna[]
}

export interface Resultado {
  tabela: Tabela | null
  coluna: Coluna | null
  precisa_coluna: boolean
  itens: ItemExigencia[]
  motivo: string[]
  alertas: string[]
  mensagem?: string
}

export interface Parte {
  divisao: string
  papel: string
  alcance: string
  area: number
  altura: number
  resultado: Resultado
}

export interface ResultadoConjunto {
  classificacao: string
  motivo: string[]
  alertas: string[]
  partes: Parte[]
  itens: ItemExigencia[]
  precisa_coluna: boolean
}

export interface OcupacaoEntrada {
  divisao: string
  area: number
  lotacao?: number | null
  altura?: number | null
  subsidiaria?: boolean
  coluna?: number | null
}

export interface ConjuntoEntrada {
  ocupacoes: OcupacaoEntrada[]
  altura: number
  pavimentos: number
  area_total?: number | null
  lotacao?: number | null
  relacao: string
  gas: boolean | null
  riscos: string[]
  forcar_mista: boolean
}

export interface Divisao {
  grupo: string
  ocupacao: string
  divisao: string
  descricao: string
  exemplos: string
}

export interface Risco {
  id: string
  nome: string
  base: string
}

export interface Motor {
  avaliarConjunto(cj: ConjuntoEntrada): ResultadoConjunto
  DIVISOES: Record<string, Divisao>
  TABELAS: Record<string, Tabela>
  RISCOS: Risco[]
  fonte: string
}

export function criarMotor(ocupacoes: unknown, exigencias: unknown, condicoes: unknown, riscos: unknown): Motor
