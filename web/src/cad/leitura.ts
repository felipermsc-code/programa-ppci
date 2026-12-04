/**
 * Leitura da arquitetura (DWG ou DXF) com @node-projects/acad-ts.
 *
 * Tudo vira um conjunto simples de entidades em metros (`EntBase`): blocos
 * (portas, janelas, mobiliário), cotas e hachuras são "explodidos" com a
 * transformação de cada inserção, de modo que a planta na tela fica igual à
 * do AutoCAD. Entidades em camada "0" dentro de blocos ficam na camada do
 * bloco inserido, como no AutoCAD.
 */
import { FATOR_UNIDADE, type Base, type CamadaBase, type EntBase, type Unidade } from '../engine/tipos'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Ent = any

/** Matriz afim 2D: x' = a·x + c·y + e ; y' = b·x + d·y + f */
type M = [number, number, number, number, number, number]
const ID: M = [1, 0, 0, 1, 0, 0]
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]
const ap = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
const escalaM = (m: M) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
const anguloM = (m: M) => Math.atan2(m[1], m[0])

export interface Lido {
  /** entidades nas unidades do arquivo (convertidas para metros em `paraBase`) */
  entidades: EntBase[]
  camadas: CamadaBase[]
  limites: { x0: number; y0: number; x1: number; y1: number } | null
  /** unidade declarada no arquivo ($INSUNITS), se reconhecida */
  unidadeDeclarada: Unidade | null
  /** unidade sugerida pelo tamanho do desenho */
  unidadeSugerida: Unidade
  ignoradas: number
}

/** Remove os códigos de formatação do MTEXT. */
export function textoSimples(s: string): string {
  return s
    .replace(/\\P/g, '\n')
    .replace(/\\[ACcFfHhQqTtWw][^;\\{}]*;/g, '')
    .replace(/\\S([^;]*)\^([^;]*);/g, '$1/$2')
    .replace(/\\[LlOoKk]/g, '')
    .replace(/\\~/g, ' ')
    .replace(/[{}]/g, '')
    .replace(/%%[cC]/g, 'Ø')
    .replace(/%%[dD]/g, '°')
    .replace(/%%[pP]/g, '±')
    .trim()
}

const UNIDADES_DXF: Record<number, Unidade> = { 4: 'mm', 5: 'cm', 6: 'm' }

/** Lê o arquivo (DWG ou DXF, pelo conteúdo). */
export async function lerCad(bytes: ArrayBuffer, nome: string): Promise<Lido> {
  const A = await import('@node-projects/acad-ts')
  const u8 = new Uint8Array(bytes)
  const ehDwg = u8[0] === 0x41 && u8[1] === 0x43 // "AC10xx"
  let doc: Ent
  try {
    doc = ehDwg ? A.DwgReader.readFromStream(bytes, () => {}) : A.DxfReader.readFromStream(u8, () => {})
  } catch (e) {
    throw new Error(`Não foi possível ler ${nome}: ${(e as Error).message}`)
  }
  return converterDocumento(doc)
}

export function converterDocumento(doc: Ent): Lido {
  const camadas: CamadaBase[] = []
  const idx = new Map<string, number>()
  const camada = (nome: string) => {
    let i = idx.get(nome)
    if (i === undefined) {
      i = camadas.length
      idx.set(nome, i)
      camadas.push({ nome, visivel: true, n: 0 })
    }
    camadas[i].n++
    return i
  }
  const saida: EntBase[] = []
  let ignoradas = 0

  const poli = (c: number, pts: [number, number][], fechada = false) => {
    if (pts.length < 2) return
    const p: number[] = []
    for (const [x, y] of pts) if (Number.isFinite(x) && Number.isFinite(y)) p.push(x, y)
    if (p.length >= 4) saida.push(fechada ? { t: 'l', c, p, f: 1 } : { t: 'l', c, p })
  }

  /** Pontos de um arco (centro, raio, ângulos em radianos, sentido anti-horário). */
  const arco = (cx: number, cy: number, r: number, a0: number, a1: number): [number, number][] => {
    let d = a1 - a0
    while (d <= 0) d += 2 * Math.PI
    const n = Math.max(4, Math.ceil((d / (2 * Math.PI)) * 48))
    const pts: [number, number][] = []
    for (let i = 0; i <= n; i++) {
      const a = a0 + (d * i) / n
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
    return pts
  }

  /** Vértices de polilinha com bulge (arcos entre vértices). */
  const comBulge = (vs: { x: number; y: number; b: number }[], fechada: boolean): [number, number][] => {
    const pts: [number, number][] = []
    const n = vs.length
    for (let i = 0; i < n; i++) {
      const v = vs[i]
      pts.push([v.x, v.y])
      const w = vs[(i + 1) % n]
      if (!v.b || (!fechada && i === n - 1)) continue
      const ang = 4 * Math.atan(v.b)
      const dx = w.x - v.x
      const dy = w.y - v.y
      const corda = Math.hypot(dx, dy)
      if (!corda) continue
      const r = corda / (2 * Math.sin(ang / 2))
      const meio = [v.x + dx / 2, v.y + dy / 2]
      const h = r * Math.cos(ang / 2)
      const cx = meio[0] - (h * dy) / corda
      const cy = meio[1] + (h * dx) / corda
      const a0 = Math.atan2(v.y - cy, v.x - cx)
      const segs = Math.max(2, Math.ceil(Math.abs(ang) / (Math.PI / 16)))
      for (let k = 1; k < segs; k++) {
        const a = a0 + (ang * k) / segs
        pts.push([cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a)])
      }
    }
    return pts
  }

  const nomeCamada = (e: Ent, herdada: string | null) => {
    const n: string = e.layer?.name ?? '0'
    return n === '0' && herdada ? herdada : n
  }

  const visitar = (e: Ent, m: M, herdada: string | null, nivel: number) => {
    if (e.isInvisible) return
    const tipo = String(e.objectName ?? '')
    const lc = nomeCamada(e, herdada)
    const T = (x: number, y: number) => ap(m, x, y)
    switch (tipo) {
      case 'LINE':
        poli(camada(lc), [T(e.startPoint.x, e.startPoint.y), T(e.endPoint.x, e.endPoint.y)])
        return
      case 'LWPOLYLINE': {
        const vs = [...e.vertices].map((v: Ent) => ({ x: v.location.x, y: v.location.y, b: v.bulge ?? 0 }))
        poli(camada(lc), comBulge(vs, !!e.isClosed).map(([x, y]) => T(x, y)), !!e.isClosed)
        return
      }
      case 'POLYLINE':
      case 'POLYLINE_2D':
      case 'POLYLINE_3D': {
        if ((e.flags ?? 0) & (16 | 64)) {
          ignoradas++
          return
        }
        const vs = [...e.vertices].filter((v: Ent) => v.location).map((v: Ent) => ({ x: v.location.x, y: v.location.y, b: v.bulge ?? 0 }))
        poli(camada(lc), comBulge(vs, !!e.isClosed).map(([x, y]) => T(x, y)), !!e.isClosed)
        return
      }
      case 'ARC':
        poli(camada(lc), arco(e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle).map(([x, y]) => T(x, y)))
        return
      case 'CIRCLE': {
        const s = escalaM(m)
        const [x, y] = T(e.center.x, e.center.y)
        saida.push({ t: 'c', c: camada(lc), x, y, r: e.radius * s })
        return
      }
      case 'ELLIPSE':
      case 'SPLINE': {
        let vs: Ent[] = []
        try {
          vs = e.polygonalVertexes(48)
        } catch {
          vs = [...(e.fitPoints?.length ? e.fitPoints : (e.controlPoints ?? []))]
        }
        poli(camada(lc), vs.map((v: Ent) => T(v.x, v.y)))
        return
      }
      case 'SOLID':
      case 'TRACE': {
        const q = [e.firstCorner, e.secondCorner, e.fourthCorner, e.thirdCorner].map((v: Ent) => T(v.x, v.y))
        saida.push({ t: 'h', c: camada(lc), p: q.flat() })
        return
      }
      case 'HATCH': {
        const c = camada(lc)
        for (const caminho of e.paths ?? []) {
          let pts: Ent[] = []
          try {
            pts = caminho.getPoints(24)
          } catch {
            continue
          }
          const tp = pts.map((v: Ent) => T(v.x, v.y))
          if (tp.length < 3) continue
          if (e.isSolid) saida.push({ t: 'h', c, p: tp.flat() })
          else poli(c, tp, true)
        }
        return
      }
      case 'TEXT':
      case 'MTEXT':
      case 'ATTRIB': {
        const bruto = String(e.value ?? '')
        const s = tipo === 'MTEXT' ? textoSimples(bruto) : bruto
        if (!s || e.isInvisible) return
        const p = e.insertPoint ?? e.alignmentPoint
        if (!p) return
        const h = (e.height || 1) * escalaM(m)
        const r = (e.rotation ?? 0) + anguloM(m)
        const [x, y] = T(p.x, p.y)
        // MTEXT ancorado pelo canto superior: a primeira linha começa abaixo do ponto
        const linhas = s.split('\n')
        const topo = tipo === 'MTEXT' && [1, 2, 3].includes(Number(e.attachmentPoint))
        const meio = tipo === 'MTEXT' && [4, 5, 6].includes(Number(e.attachmentPoint))
        const c = camada(lc)
        linhas.forEach((l, i) => {
          if (!l.trim()) return
          const dy = topo ? -h * (1 + i * 1.6) : meio ? -h * (0.4 + i * 1.6 - (linhas.length - 1) * 0.8) : -h * i * 1.6
          saida.push({ t: 't', c, x: x - Math.sin(r) * dy, y: y + Math.cos(r) * dy, h, s: l, r: (r * 180) / Math.PI })
        })
        return
      }
      case 'INSERT':
      case 'DIMENSION':
      default: {
        const bloco = e.block
        if (!bloco || nivel > 12) {
          ignoradas++
          return
        }
        if (tipo !== 'INSERT' && tipo !== 'DIMENSION') {
          ignoradas++
          return
        }
        let mi: M = ID
        if (tipo === 'INSERT') {
          const base = bloco.blockEntity?.basePoint ?? { x: 0, y: 0 }
          const sx = e.xScale ?? e._xscale ?? 1
          const sy = e.yScale ?? e._yscale ?? 1
          const r = e.rotation ?? 0
          const cs = Math.cos(r)
          const sn = Math.sin(r)
          mi = mul([cs, sn, -sn, cs, e.insertPoint.x, e.insertPoint.y], [sx, 0, 0, sy, -base.x * sx, -base.y * sy])
        }
        const mm = mul(m, mi)
        const herdar = tipo === 'INSERT' ? lc : (herdada ?? lc)
        const cols = Math.max(1, e.columnCount ?? 1)
        const lins = Math.max(1, e.rowCount ?? 1)
        for (let i = 0; i < lins; i++)
          for (let j = 0; j < cols; j++) {
            const desl: M = [1, 0, 0, 1, j * (e.columnSpacing ?? 0), i * (e.rowSpacing ?? 0)]
            const mf = i || j ? mul(m, mul(mi, desl)) : mm
            for (const f of bloco.entities ?? []) visitar(f, mf, herdar, nivel + 1)
          }
        if (tipo === 'INSERT') for (const at of e.attributes ?? []) visitar(at, m, lc, nivel + 1)
        return
      }
    }
  }

  for (const e of doc.modelSpace?.entities ?? []) {
    try {
      visitar(e, ID, null, 0)
    } catch {
      ignoradas++
    }
  }

  const limites = calcularLimites(saida)
  const ins = Number(doc.header?.insUnits ?? 0)
  const unidadeDeclarada = UNIDADES_DXF[ins] ?? null
  return { entidades: saida, camadas, limites, unidadeDeclarada, unidadeSugerida: sugerirUnidade(limites), ignoradas }
}

/**
 * Limites robustos: ignora pontos isolados muito distantes (blocos perdidos
 * longe do desenho), usando os percentis 1 % e 99 % das coordenadas.
 */
export function calcularLimites(ents: EntBase[]) {
  const xs: number[] = []
  const ys: number[] = []
  for (const e of ents) {
    if (e.t === 'l' || e.t === 'h') {
      for (let i = 0; i < e.p.length; i += 2) {
        xs.push(e.p[i])
        ys.push(e.p[i + 1])
      }
    } else {
      xs.push(e.x)
      ys.push(e.y)
    }
  }
  if (!xs.length) return null
  xs.sort((a, b) => a - b)
  ys.sort((a, b) => a - b)
  const q = (v: number[], f: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(f * (v.length - 1))))]
  const [x0, x1, y0, y1] = [q(xs, 0.005), q(xs, 0.995), q(ys, 0.005), q(ys, 0.995)]
  const mx = (x1 - x0) * 0.05
  const my = (y1 - y0) * 0.05
  return { x0: x0 - mx, y0: y0 - my, x1: x1 + mx, y1: y1 + my }
}

/** Unidade provável pelo tamanho: edificações têm de alguns metros a algumas centenas. */
export function sugerirUnidade(l: { x0: number; y0: number; x1: number; y1: number } | null): Unidade {
  if (!l) return 'm'
  const t = Math.max(l.x1 - l.x0, l.y1 - l.y0)
  if (t > 3000) return 'mm'
  if (t > 600) return 'cm'
  return 'm'
}

/** Converte o que foi lido para a base do projeto, em metros. */
export function paraBase(l: Lido, unidade: Unidade, arquivo: string): Base {
  const k = 1 / FATOR_UNIDADE[unidade]
  const entidades: EntBase[] = l.entidades.map((e) => {
    switch (e.t) {
      case 'l':
        return e.f ? { t: 'l', c: e.c, p: e.p.map((v) => v * k), f: 1 } : { t: 'l', c: e.c, p: e.p.map((v) => v * k) }
      case 'h':
        return { t: 'h', c: e.c, p: e.p.map((v) => v * k) }
      case 'c':
        return { ...e, x: e.x * k, y: e.y * k, r: e.r * k }
      case 't':
        return { ...e, x: e.x * k, y: e.y * k, h: e.h * k }
    }
  })
  const lim = l.limites ?? { x0: 0, y0: 0, x1: 10, y1: 10 }
  return {
    arquivo,
    unidade,
    entidades,
    camadas: l.camadas.map((c) => ({ ...c })),
    limites: { x0: lim.x0 * k, y0: lim.y0 * k, x1: lim.x1 * k, y1: lim.y1 * k },
  }
}
