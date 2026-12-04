/** Resultados memorizados: exigências, análise da planta e orçamento. */
import { useMemo } from 'react'
import { analisar, orcar } from '../engine/analise'
import { avaliar } from '../engine/exigencias'
import { useProjeto } from './store'

export function useExigencias() {
  const dados = useProjeto((s) => s.projeto.dados)
  return useMemo(() => avaliar(dados), [dados])
}

export function useAnalise() {
  const p = useProjeto((s) => s.projeto)
  const ex = useExigencias()
  return useMemo(() => analisar(p, ex.ok ? ex.r : null), [p, ex])
}

export function useOrcamento() {
  const p = useProjeto((s) => s.projeto)
  const a = useAnalise()
  return useMemo(() => orcar(p, a), [p, a])
}
