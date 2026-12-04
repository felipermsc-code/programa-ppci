import { describe, expect, it } from 'vitest'
import { arcosDePorta, processarPlanta } from './processar'
import { avaliar } from './exigencias'
import { projetoVazio, type Base, type EntBase } from './tipos'

/** parede retangular (contorno fechado), como num desenho sem padrão de camadas */
const parede = (x0: number, y0: number, x1: number, y1: number): EntBase => ({ t: 'l', c: 0, p: [x0, y0, x1, y0, x1, y1, x0, y1], f: 1 })
const arco = (cx: number, cy: number, r: number, a0: number, a1: number): EntBase => {
  const p: number[] = []
  for (let i = 0; i <= 12; i++) {
    const a = ((a0 + ((a1 - a0) * i) / 12) * Math.PI) / 180
    p.push(cx + r * Math.cos(a), cy + r * Math.sin(a))
  }
  return { t: 'l', c: 1, p }
}

/** casa 12 × 8 m: sala e depósito ligados por porta; porta (ou vão) para a rua */
function planta(comPortaExterna: boolean): Base {
  const ents: EntBase[] = [
    parede(0, 0, 5, 0.15),
    parede(6, 0, 12, 0.15),
    parede(0, 7.85, 12, 8),
    parede(0, 0, 0.15, 8),
    parede(11.85, 0, 12, 8),
    parede(6, 0.15, 6.15, 3),
    parede(6, 4, 6.15, 7.85),
    arco(6.15, 3, 1, 0, 90),
    { t: 't', c: 2, x: 2.5, y: 4, h: 0.2, s: 'Sala', r: 0 },
    { t: 't', c: 2, x: 8.5, y: 4, h: 0.2, s: 'Depósito', r: 0 },
    { t: 't', c: 2, x: 8.5, y: 3.5, h: 0.12, s: 'A = 44,00 m²', r: 0 },
  ]
  if (comPortaExterna) ents.push(arco(5, 0.15, 1, 0, 90))
  return {
    arquivo: 'teste.dxf',
    unidade: 'm',
    entidades: ents,
    camadas: [
      { nome: 'Layer1', visivel: true, n: 7 },
      { nome: 'Layer2', visivel: true, n: 2 },
      { nome: 'Textos', visivel: true, n: 3 },
    ],
    limites: { x0: -1, y0: -1, x1: 13, y1: 9 },
  }
}

function processa(comPortaExterna: boolean) {
  const p = projetoVazio()
  p.base = planta(comPortaExterna)
  p.dados = { ...p.dados, divisao: 'F-2', area: 96, lotacao: 60 }
  const ex = avaliar(p.dados)
  return processarPlanta(p, ex.ok ? ex.r : null)
}

describe('processamento automático da planta', () => {
  it('reconhece arcos de porta', () => {
    const e = arco(0, 0, 0.9, 0, 90)
    expect(arcosDePorta(e.t === 'l' ? e.p : [])).toHaveLength(1)
    // retângulo não é arco, mesmo com os cantos num círculo
    expect(arcosDePorta([0, 0, 1, 0, 1, 1, 0, 1, 0, 0])).toHaveLength(0)
  })

  it('acha paredes, ambientes, saída e distribui os elementos', () => {
    const r = processa(true)
    expect(r.info.camadasParede).toEqual(['Layer1'])
    expect(r.info.ambientes.map((a) => a.nome).sort()).toEqual(['Depósito', 'Sala'])
    for (const a of r.info.ambientes) expect(a.area).toBeGreaterThan(40)
    expect(r.info.saidas).toHaveLength(1)
    expect(r.info.saidas[0].largura).toBeCloseTo(1, 1)
    const n = (t: string) => r.elementos.filter((e) => e.tipo === t).length
    expect(n('ext_abc4')).toBeGreaterThanOrEqual(1)
    expect(n('sinal_ext')).toBe(n('ext_abc4'))
    expect(n('ie_bloco')).toBeGreaterThanOrEqual(3)
    expect(n('sinal_saida')).toBe(1)
    // tudo dentro da edificação e marcado como automático
    for (const e of r.elementos) {
      expect(e.auto).toBe(true)
      expect(e.x).toBeGreaterThan(0.15)
      expect(e.x).toBeLessThan(11.85)
      expect(e.y).toBeGreaterThan(0.1)
      expect(e.y).toBeLessThan(7.85)
    }
    // rota do fundo do depósito até a porta, passando pela porta interna
    expect(r.rotas).toHaveLength(1)
    expect(r.info.rotaMax).toBeGreaterThan(9)
    expect(r.info.rotaMax).toBeLessThan(16)
  })

  it('vão sem porta desenhada também é saída', () => {
    const r = processa(false)
    expect(r.info.saidas).toHaveLength(1)
    expect(r.info.saidas[0].origem).toBe('vao')
    expect(r.info.ambientes).toHaveLength(2)
  })
})
