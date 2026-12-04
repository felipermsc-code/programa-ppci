import { describe, expect, it } from 'vitest'
import { analisar, comprimento, orcar, rotulosAutomaticos } from './analise'
import { avaliar } from './exigencias'
import { projetoVazio, type Projeto } from './tipos'

function igreja(): Projeto {
  const p = projetoVazio()
  p.dados = { ...p.dados, divisao: 'F-2', area: 181.12, lotacao: 141 }
  p.elementos = [
    { id: 'a', tipo: 'ext_abc4', x: 0, y: 0, rot: 0 },
    { id: 'b', tipo: 'ext_abc4', x: 10, y: 0, rot: 0 },
    { id: 'c', tipo: 'ie_bloco', x: 5, y: 0, rot: 0 },
  ]
  return p
}

describe('análise da planta', () => {
  it('numera os elementos por prefixo', () => {
    const r = rotulosAutomaticos(igreja().elementos)
    expect(r.get('a')).toBe('EX-01')
    expect(r.get('b')).toBe('EX-02')
  })

  it('mede rotas de fuga', () => {
    expect(comprimento([[0, 0], [3, 4], [3, 10]])).toBeCloseTo(11)
  })

  it('enquadra a igreja e exige extintores', () => {
    const ex = avaliar(igreja().dados)
    expect(ex.ok).toBe(true)
    const a = analisar(igreja(), ex.ok ? ex.r : null)
    const s = a.sistemas.find((x) => x.sistema === 'extintores')!
    expect(s.total).toBe(2)
    expect(s.item?.status).toBe('exigido')
  })

  it('orçamento acompanha a planta', () => {
    const p = igreja()
    const ex = avaliar(p.dados)
    const o1 = orcar(p, analisar(p, ex.ok ? ex.r : null))
    p.elementos = p.elementos.filter((e) => e.id !== 'b')
    const o2 = orcar(p, analisar(p, ex.ok ? ex.r : null))
    expect(o1.custo - o2.custo).toBeCloseTo(220)
    expect(o2.total).toBeCloseTo(o2.custo * 1.25)
  })
})
