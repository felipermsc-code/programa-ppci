/**
 * Ligação entre os dados do imóvel e o motor de regras (motor.js), com as
 * bases de dados extraídas das INs (pasta dados/ na raiz do repositório).
 */
import condicoes from '../../../dados/condicoes_notas.json'
import exigencias from '../../../dados/exigencias.json'
import ocupacoes from '../../../dados/ocupacoes.json'
import riscos from '../../../dados/riscos_especificos.json'
import { criarMotor, type ConjuntoEntrada, type Divisao, type ItemExigencia, type ResultadoConjunto, type Status } from './motor.js'
import type { DadosImovel } from './tipos'

export const MOTOR = criarMotor(ocupacoes, exigencias, condicoes, riscos)
export const LISTA_DIVISOES: Divisao[] = (ocupacoes as { ocupacoes: Divisao[] }).ocupacoes

export type Avaliacao = { ok: true; r: ResultadoConjunto } | { ok: false; mensagem: string }

/** Monta a entrada do motor: a área da predominante é a total menos as demais. */
export function paraConjunto(d: DadosImovel): ConjuntoEntrada {
  const ex = d.extras.filter((x) => x.divisao)
  const somaA = ex.reduce((s, x) => s + (x.area || 0), 0)
  const todasLot = ex.every((x) => x.lotacao != null)
  const pred = {
    divisao: d.divisao,
    area: (d.area ?? 0) - somaA,
    coluna: d.coluna,
    lotacao: d.lotacao != null && todasLot ? Math.max(0, d.lotacao - ex.reduce((s, x) => s + (x.lotacao ?? 0), 0)) : null,
    altura: d.relacao !== 'nao_isoladas' && d.alturaPrincipal != null ? d.alturaPrincipal : null,
  }
  return {
    ocupacoes: [
      pred,
      ...ex.map((x) => ({ divisao: x.divisao, area: x.area || 0, lotacao: x.lotacao, altura: x.altura, subsidiaria: !!x.subsidiaria, coluna: x.coluna })),
    ],
    altura: d.altura,
    pavimentos: d.pavimentos,
    area_total: d.area,
    lotacao: d.lotacao,
    relacao: d.relacao,
    gas: d.gas,
    riscos: d.riscos,
    forcar_mista: d.forcarMista,
  }
}

export function avaliar(d: DadosImovel): Avaliacao {
  if (!d.divisao || d.area == null || !(d.area >= 0)) return { ok: false, mensagem: 'Escolha a ocupação e informe a área para ver os sistemas exigidos.' }
  const ex = d.extras.filter((x) => x.divisao)
  if (ex.some((x) => !((x.area ?? 0) > 0))) return { ok: false, mensagem: 'Informe a área de cada ocupação acrescentada.' }
  if (ex.length && d.area - ex.reduce((s, x) => s + (x.area ?? 0), 0) <= 0)
    return { ok: false, mensagem: 'A soma das áreas das outras ocupações é maior ou igual à área total: confira as áreas.' }
  try {
    return { ok: true, r: MOTOR.avaliarConjunto(paraConjunto(d)) }
  } catch (e) {
    return { ok: false, mensagem: (e as Error).message }
  }
}

export const nomeDivisao = (d: string) => (MOTOR.DIVISOES[d] ? `${d} – ${MOTOR.DIVISOES[d].descricao}` : d)

export const ROTULO_STATUS: Record<Status, string> = { exigido: 'Exigido', verificar: 'A verificar', nao_exigido: 'Não exigido' }

/** Item do motor correspondente a um sistema do catálogo (pelo início do nome). */
const PREFIXO_ITEM: Record<string, string> = {
  extintores: 'extintores',
  iluminacao: 'iluminação de emergência',
  sinalizacao: 'sinalização',
  alarme: 'alarme',
  deteccao: 'detecção',
  hidrantes: 'hidráulico preventivo',
  saidas: 'saídas de emergência',
}
export function itemDoSistema(r: ResultadoConjunto | null, sistema: string): ItemExigencia | null {
  if (!r) return null
  const p = PREFIXO_ITEM[sistema]
  return r.itens.find((i) => i.smsci.toLowerCase().startsWith(p)) ?? null
}
