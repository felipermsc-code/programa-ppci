/** Geometria dos símbolos posicionados (rotação + translação), em metros. */
import type { Prim } from '../engine/catalogo'

export interface Colocado {
  x: number
  y: number
  rot: number
}

/** Aplica a posição do elemento a um ponto do símbolo. */
export function transformar(c: Colocado, px: number, py: number, escala = 1): [number, number] {
  const r = (c.rot * Math.PI) / 180
  const cs = Math.cos(r)
  const sn = Math.sin(r)
  return [c.x + (px * cs - py * sn) * escala, c.y + (px * sn + py * cs) * escala]
}

/** Primitivas do símbolo já posicionadas (coordenadas absolutas). */
export function colocar(prims: Prim[], c: Colocado, escala = 1): Prim[] {
  return prims.map((p) => {
    if (p.t === 'l') {
      const q: number[] = []
      for (let i = 0; i < p.p.length; i += 2) q.push(...transformar(c, p.p[i], p.p[i + 1], escala))
      return { ...p, p: q }
    }
    if (p.t === 'c') {
      const [x, y] = transformar(c, p.x, p.y, escala)
      return { ...p, x, y, r: p.r * escala }
    }
    const [x, y] = transformar(c, p.x, p.y, escala)
    return { ...p, x, y, h: p.h * escala }
  })
}

/** Meia-largura aproximada do símbolo (para seleção e enquadramento). */
export function raioSimbolo(prims: Prim[]): number {
  let r = 0.2
  for (const p of prims) {
    if (p.t === 'l') for (let i = 0; i < p.p.length; i += 2) r = Math.max(r, Math.hypot(p.p[i], p.p[i + 1]))
    else if (p.t === 'c') r = Math.max(r, Math.hypot(p.x, p.y) + p.r)
  }
  return r
}
