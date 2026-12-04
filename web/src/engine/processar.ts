/**
 * Processamento automático da planta ("botão Processar").
 *
 * A partir da arquitetura importada (sem padrão de camadas) e das exigências
 * da aba Exigências, o programa:
 *   1. reconhece as camadas de parede (pares de linhas paralelas a 6–50 cm,
 *      hachuras finas ou nome da camada) e as portas (arcos de abertura);
 *   2. monta uma grade da planta, separa o interior do exterior e divide o
 *      interior em ambientes (as portas fecham os vãos);
 *   3. acha as saídas (portas e vãos que dão para o exterior);
 *   4. calcula as distâncias a percorrer dentro da edificação;
 *   5. distribui os elementos de cada sistema exigido seguindo as INs
 *      (critérios em CRITERIOS) e traça a rota de fuga mais desfavorável.
 *
 * É uma proposta inicial para conferência do responsável técnico: tudo o que
 * é gerado fica marcado como automático e pode ser movido, trocado ou apagado.
 */
import { analisar } from './analise'
import { itemDoSistema } from './exigencias'
import type { ResultadoConjunto } from './motor.js'
import type { Base, Elemento, EntBase, Projeto, Rota } from './tipos'
import { TIPOS, type Sistema } from './catalogo'

export const CRITERIOS = {
  /** IN 6, art. 7: caminhamento máximo até um extintor (carga de incêndio < 1.200 MJ/m²) */
  distExtintor: 30,
  /** IN 12: caminhamento máximo até um acionador manual */
  distAcionador: 30,
  /** IN 7: alcance da mangueira (2 lances de 15 m) */
  distHidrante: 30,
  /** NBR 17240: detector de fumaça cobre ~81 m² (malha de 9 m) */
  malhaDetector: 9,
  /** IN 11: ambientes menores que isto e com um só acesso dispensam iluminação */
  areaMinimaIluminacao: 8,
  /** IN 13: distância máxima entre placas de orientação ao longo da rota */
  distOrientacao: 15,
}

export interface Ambiente {
  nome: string
  area: number
  x: number
  y: number
  saidas: number
}

export interface SaidaDetectada {
  x: number
  y: number
  largura: number
  /** origem: arco de porta ou vão aberto */
  origem: 'porta' | 'vao'
}

export interface Processamento {
  em: string
  ambientes: Ambiente[]
  saidas: SaidaDetectada[]
  areaDetectada: number
  camadasParede: string[]
  rotaMax: number | null
  notas: string[]
}

export interface ResultadoProcessamento {
  elementos: Omit<Elemento, 'id'>[]
  rotas: Omit<Rota, 'id'>[]
  info: Processamento
}

type P = [number, number]

// ------------------------------------------------------------------ camadas

const NAO_PAREDE = /dim|cota|anno|iden|text|txt|selo|carimbo|mob|furn|layout|eixo|grid|corte|nota|legen|ttl|title|viewport|defpoint|hatch.*piso|piso|flor|roof|cobert|telh|ceil|clng|forro/i
const PAREDE = /wall|parede|alven|muro|^par\b|[-_ ]par([-_ ]|$)/i
const ABERTURA = /door|porta|glaz|janel|window|esquad|caixil|vidro|frame|vao|vão/i

interface Seg {
  x0: number
  y0: number
  x1: number
  y1: number
  len: number
}

function segmentos(e: EntBase): Seg[] {
  if (e.t !== 'l') return []
  const out: Seg[] = []
  const n = e.p.length / 2
  const tot = e.f ? n : n - 1
  for (let i = 0; i < tot; i++) {
    const j = (i + 1) % n
    const x0 = e.p[2 * i]
    const y0 = e.p[2 * i + 1]
    const x1 = e.p[2 * j]
    const y1 = e.p[2 * j + 1]
    const len = Math.hypot(x1 - x0, y1 - y0)
    if (len > 1e-6) out.push({ x0, y0, x1, y1, len })
  }
  return out
}

/** Fração do comprimento das linhas que tem uma paralela a 6–50 cm (face oposta da parede). */
function pontuacaoParede(segs: Seg[]): { pareado: number; total: number } {
  const longos = segs.filter((s) => s.len >= 0.25)
  const total = longos.reduce((a, s) => a + s.len, 0)
  const grupos = new Map<number, { s: Seg; c: number; t0: number; t1: number }[]>()
  for (const s of longos) {
    let ang = Math.atan2(s.y1 - s.y0, s.x1 - s.x0)
    if (ang < 0) ang += Math.PI
    if (ang >= Math.PI) ang -= Math.PI
    const k = Math.round((ang * 180) / Math.PI) % 180
    const ux = Math.cos(ang)
    const uy = Math.sin(ang)
    const c = -uy * s.x0 + ux * s.y0
    const a = ux * s.x0 + uy * s.y0
    const b = ux * s.x1 + uy * s.y1
    const g = grupos.get(k) ?? []
    g.push({ s, c, t0: Math.min(a, b), t1: Math.max(a, b) })
    grupos.set(k, g)
  }
  let pareado = 0
  for (const [k, g] of grupos) {
    const viz = [...g, ...(grupos.get((k + 1) % 180) ?? []), ...(grupos.get((k + 179) % 180) ?? [])].sort((a, b) => a.c - b.c)
    for (const s of g) {
      let melhor = 0
      // busca binária do início da janela de deslocamento
      let lo = 0
      let hi = viz.length
      while (lo < hi) {
        const m = (lo + hi) >> 1
        if (viz[m].c < s.c - 0.5) lo = m + 1
        else hi = m
      }
      for (let i = lo; i < viz.length && viz[i].c <= s.c + 0.5; i++) {
        const o = viz[i]
        const d = Math.abs(o.c - s.c)
        if (o === s || d < 0.06) continue
        const sobre = Math.min(s.t1, o.t1) - Math.max(s.t0, o.t0)
        if (sobre > melhor) melhor = sobre
      }
      pareado += Math.min(melhor, s.s.len)
    }
  }
  return { pareado, total }
}

/** Espessura média (2·área/perímetro) de um polígono preenchido. */
function espessura(p: number[]): number {
  let a = 0
  let per = 0
  const n = p.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]
    per += Math.hypot(p[2 * j] - p[2 * i], p[2 * j + 1] - p[2 * i + 1])
  }
  return per ? Math.abs(a) / per : 0
}

export function classificarCamadas(base: Base) {
  const visivel = base.camadas.map((c) => c.visivel)
  const porCamada = base.camadas.map(() => ({ segs: [] as Seg[], finas: 0 }))
  for (const e of base.entidades) {
    if (!visivel[e.c]) continue
    if (e.t === 'l') porCamada[e.c].segs.push(...segmentos(e))
    else if (e.t === 'h') {
      const t = espessura(e.p)
      if (t >= 0.04 && t <= 0.5) porCamada[e.c].finas++
    }
  }
  const parede = new Set<number>()
  const abertura = new Set<number>()
  base.camadas.forEach((c, i) => {
    if (!visivel[i]) return
    if (ABERTURA.test(c.nome) && !/iden|dim|txt|text/i.test(c.nome)) abertura.add(i)
    if (PAREDE.test(c.nome) && !/iden|dim|txt|text/i.test(c.nome)) return void parede.add(i)
    if (NAO_PAREDE.test(c.nome) || ABERTURA.test(c.nome)) return
    const { pareado, total } = pontuacaoParede(porCamada[i].segs)
    if ((pareado >= 8 && pareado / Math.max(total, 1e-9) >= 0.35) || porCamada[i].finas >= 3) parede.add(i)
  })
  if (!parede.size) {
    // sem como reconhecer: usa todas as camadas visíveis que não são anotação
    base.camadas.forEach((c, i) => visivel[i] && !NAO_PAREDE.test(c.nome) && !abertura.has(i) && parede.add(i))
  }
  return { parede, abertura, visivel }
}

// ------------------------------------------------------------------ portas

export interface Porta {
  h: P
  r: number
  e1: P
  e2: P
}

function circulo3(a: P, b: P, c: P): { x: number; y: number; r: number } | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
  if (Math.abs(d) < 1e-12) return null
  const a2 = a[0] ** 2 + a[1] ** 2
  const b2 = b[0] ** 2 + b[1] ** 2
  const c2 = c[0] ** 2 + c[1] ** 2
  const x = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d
  const y = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d
  return { x, y, r: Math.hypot(a[0] - x, a[1] - y) }
}

/** Arcos de abertura de porta (raio 0,45–1,50 m, 60°–120°) dentro de uma polilinha. */
export function arcosDePorta(p: number[]): Porta[] {
  const pts: P[] = []
  for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]])
  const n = pts.length
  const out: Porta[] = []
  let i = 0
  while (i < n - 3) {
    let melhor = -1
    let circ: { x: number; y: number; r: number } | null = null
    for (let j = i + 3; j < n; j++) {
      const c = circulo3(pts[i], pts[(i + j) >> 1], pts[j])
      if (!c || c.r > 3) break
      const tol = Math.max(0.004, 0.02 * c.r)
      let ok = true
      for (let k = i; k <= j && ok; k++) if (Math.abs(Math.hypot(pts[k][0] - c.x, pts[k][1] - c.y) - c.r) > tol) ok = false
      // passos angulares pequenos (descarta polígonos cujos cantos caem num círculo)
      for (let k = i; k < j && ok; k++) {
        const a0 = Math.atan2(pts[k][1] - c.y, pts[k][0] - c.x)
        const a1 = Math.atan2(pts[k + 1][1] - c.y, pts[k + 1][0] - c.x)
        let d = Math.abs(a1 - a0)
        if (d > Math.PI) d = 2 * Math.PI - d
        if (d > (30 * Math.PI) / 180) ok = false
      }
      if (!ok) break
      melhor = j
      circ = c
    }
    if (melhor > 0 && circ) {
      let varr = 0
      for (let k = i; k < melhor; k++) {
        let d = Math.atan2(pts[k + 1][1] - circ.y, pts[k + 1][0] - circ.x) - Math.atan2(pts[k][1] - circ.y, pts[k][0] - circ.x)
        while (d > Math.PI) d -= 2 * Math.PI
        while (d < -Math.PI) d += 2 * Math.PI
        varr += d
      }
      const g = (Math.abs(varr) * 180) / Math.PI
      if (circ.r >= 0.45 && circ.r <= 1.5 && g >= 60 && g <= 120) out.push({ h: [circ.x, circ.y], r: circ.r, e1: pts[i], e2: pts[melhor] })
      i = melhor
    } else i++
  }
  return out
}

// ------------------------------------------------------------------ grade

class Grade {
  readonly n: number
  readonly w: number
  readonly h: number
  readonly res: number
  readonly x0: number
  readonly y0: number
  constructor(w: number, h: number, res: number, x0: number, y0: number) {
    this.w = w
    this.h = h
    this.res = res
    this.x0 = x0
    this.y0 = y0
    this.n = w * h
  }
  i(x: number) {
    return Math.floor((x - this.x0) / this.res)
  }
  j(y: number) {
    return Math.floor((y - this.y0) / this.res)
  }
  idx(x: number, y: number) {
    const i = this.i(x)
    const j = this.j(y)
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i
  }
  x(k: number) {
    return this.x0 + ((k % this.w) + 0.5) * this.res
  }
  y(k: number) {
    return this.y0 + (Math.floor(k / this.w) + 0.5) * this.res
  }
  linha(m: Uint8Array, ax: number, ay: number, bx: number, by: number) {
    let i0 = this.i(ax)
    let j0 = this.j(ay)
    const i1 = this.i(bx)
    const j1 = this.j(by)
    const di = Math.abs(i1 - i0)
    const dj = -Math.abs(j1 - j0)
    if (di - dj > 4 * (this.w + this.h)) return // linha absurda (fora do desenho)
    const si = i0 < i1 ? 1 : -1
    const sj = j0 < j1 ? 1 : -1
    let err = di + dj
    for (;;) {
      if (i0 >= 0 && j0 >= 0 && i0 < this.w && j0 < this.h) m[j0 * this.w + i0] = 1
      if (i0 === i1 && j0 === j1) break
      const e2 = 2 * err
      if (e2 >= dj) {
        err += dj
        i0 += si
      }
      if (e2 <= di) {
        err += di
        j0 += sj
      }
    }
  }
  poligono(m: Uint8Array, p: number[]) {
    const n = p.length / 2
    let ymin = Infinity
    let ymax = -Infinity
    for (let k = 0; k < n; k++) {
      ymin = Math.min(ymin, p[2 * k + 1])
      ymax = Math.max(ymax, p[2 * k + 1])
    }
    const ja = Math.max(0, this.j(ymin))
    const jb = Math.min(this.h - 1, this.j(ymax))
    for (let j = ja; j <= jb; j++) {
      const y = this.y0 + (j + 0.5) * this.res
      const xs: number[] = []
      for (let k = 0; k < n; k++) {
        const q = (k + 1) % n
        const ya = p[2 * k + 1]
        const yb = p[2 * q + 1]
        if (ya <= y !== yb <= y) xs.push(p[2 * k] + ((y - ya) / (yb - ya)) * (p[2 * q] - p[2 * k]))
      }
      xs.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const ia = Math.max(0, Math.round((xs[k] - this.x0) / this.res))
        const ib = Math.min(this.w - 1, Math.round((xs[k + 1] - this.x0) / this.res) - 1)
        for (let i = ia; i <= ib; i++) m[j * this.w + i] = 1
      }
    }
    // contorno também (polígonos finos)
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n
      this.linha(m, p[2 * k], p[2 * k + 1], p[2 * q], p[2 * q + 1])
    }
  }
}

/** Distância (em células, chanfro 1/√2) de cada célula à célula marcada mais próxima. */
function distancia(g: Grade, m: Uint8Array): Float32Array {
  const { w, h } = g
  const d = new Float32Array(g.n)
  const INF = 1e9
  for (let k = 0; k < g.n; k++) d[k] = m[k] ? 0 : INF
  const R = Math.SQRT2
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i
      let v = d[k]
      if (!v) continue
      if (i > 0) v = Math.min(v, d[k - 1] + 1)
      if (j > 0) {
        v = Math.min(v, d[k - w] + 1)
        if (i > 0) v = Math.min(v, d[k - w - 1] + R)
        if (i < w - 1) v = Math.min(v, d[k - w + 1] + R)
      }
      d[k] = v
    }
  for (let j = h - 1; j >= 0; j--)
    for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i
      let v = d[k]
      if (!v) continue
      if (i < w - 1) v = Math.min(v, d[k + 1] + 1)
      if (j < h - 1) {
        v = Math.min(v, d[k + w] + 1)
        if (i < w - 1) v = Math.min(v, d[k + w + 1] + R)
        if (i > 0) v = Math.min(v, d[k + w - 1] + R)
      }
      d[k] = v
    }
  return d
}

/** Inunda (4-vizinhos) a partir da borda as células livres (m = 0). */
function inundarBorda(g: Grade, bloqueio: Uint8Array): Uint8Array {
  const fora = new Uint8Array(g.n)
  const pilha: number[] = []
  const pr = (k: number) => {
    if (!bloqueio[k] && !fora[k]) {
      fora[k] = 1
      pilha.push(k)
    }
  }
  for (let i = 0; i < g.w; i++) {
    pr(i)
    pr((g.h - 1) * g.w + i)
  }
  for (let j = 0; j < g.h; j++) {
    pr(j * g.w)
    pr(j * g.w + g.w - 1)
  }
  while (pilha.length) {
    const k = pilha.pop()!
    const i = k % g.w
    if (i > 0) pr(k - 1)
    if (i < g.w - 1) pr(k + 1)
    if (k >= g.w) pr(k - g.w)
    if (k < g.n - g.w) pr(k + g.w)
  }
  return fora
}

/** Componentes conexos (4-vizinhos) das células marcadas. */
function rotular(g: Grade, m: Uint8Array): { rot: Int32Array; tam: number[] } {
  const rot = new Int32Array(g.n)
  const tam = [0]
  const pilha: number[] = []
  for (let s = 0; s < g.n; s++) {
    if (!m[s] || rot[s]) continue
    const id = tam.length
    let c = 0
    rot[s] = id
    pilha.push(s)
    while (pilha.length) {
      const k = pilha.pop()!
      c++
      const i = k % g.w
      const viz = [i > 0 ? k - 1 : -1, i < g.w - 1 ? k + 1 : -1, k - g.w, k + g.w]
      for (const v of viz)
        if (v >= 0 && v < g.n && m[v] && !rot[v]) {
          rot[v] = id
          pilha.push(v)
        }
    }
    tam.push(c)
  }
  return { rot, tam }
}

/** Fila de prioridade mínima simples (heap binário). */
class Heap {
  private k: number[] = []
  private v: number[] = []
  get size() {
    return this.k.length
  }
  push(id: number, val: number) {
    const k = this.k
    const v = this.v
    k.push(id)
    v.push(val)
    let i = k.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (v[p] <= v[i]) break
      ;[k[p], k[i]] = [k[i], k[p]]
      ;[v[p], v[i]] = [v[i], v[p]]
      i = p
    }
  }
  pop(): [number, number] {
    const k = this.k
    const v = this.v
    const top: [number, number] = [k[0], v[0]]
    const lk = k.pop()!
    const lv = v.pop()!
    if (k.length) {
      k[0] = lk
      v[0] = lv
      let i = 0
      for (;;) {
        const a = 2 * i + 1
        const b = a + 1
        let m = i
        if (a < k.length && v[a] < v[m]) m = a
        if (b < k.length && v[b] < v[m]) m = b
        if (m === i) break
        ;[k[m], k[i]] = [k[i], k[m]]
        ;[v[m], v[i]] = [v[i], v[m]]
        i = m
      }
    }
    return top
  }
}

/** Distância a percorrer (m) pelas células andáveis, a partir das fontes. */
function caminhar(g: Grade, andavel: Uint8Array, fontes: number[], max = Infinity): Float64Array {
  const d = new Float64Array(g.n).fill(Infinity)
  const hp = new Heap()
  for (const f of fontes)
    if (f >= 0 && andavel[f] && d[f] > 0) {
      d[f] = 0
      hp.push(f, 0)
    }
  const r = g.res
  const rd = r * Math.SQRT2
  const w = g.w
  while (hp.size) {
    const [k, dk] = hp.pop()
    if (dk > d[k] + 1e-4 || dk > max) continue
    const i = k % w
    const tenta = (v: number, c: number) => {
      if (v < 0 || v >= g.n || !andavel[v]) return
      const nd = dk + c
      if (nd < d[v]) {
        d[v] = nd
        hp.push(v, nd)
      }
    }
    if (i > 0) {
      tenta(k - 1, r)
      tenta(k - w - 1, rd)
      tenta(k + w - 1, rd)
    }
    if (i < w - 1) {
      tenta(k + 1, r)
      tenta(k - w + 1, rd)
      tenta(k + w + 1, rd)
    }
    tenta(k - w, r)
    tenta(k + w, r)
  }
  return d
}

/** Simplificação de polilinha (Douglas-Peucker). */
function simplificar(pts: P[], tol: number): P[] {
  if (pts.length < 3) return pts
  let maxd = 0
  let idx = 0
  const [a, b] = [pts[0], pts[pts.length - 1]]
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L
    if (d > maxd) {
      maxd = d
      idx = i
    }
  }
  if (maxd <= tol) return [a, b]
  return [...simplificar(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplificar(pts.slice(idx), tol)]
}

const grau = (rad: number) => {
  let g = (rad * 180) / Math.PI
  g = ((g % 360) + 360) % 360
  return Math.round(g * 10) / 10
}
/** Ângulo de símbolo retangular alinhado à parede (−90° a 90°). */
const alinhado = (rad: number) => {
  let g = grau(rad)
  if (g > 90 && g <= 270) g -= 180
  if (g > 270) g -= 360
  return Math.round(g * 10) / 10
}

const RUIDO_NOME = /m²|m2\b|^\s*(á|a)rea\s*[:=]?\s*\d|^\s*[\d.,]+|^[a-z]?\d+[a-z]?$|^p\d|^j\d|^sobe|^desce|^[a-z]$|^\W*$|^(nível|nivel|n\.|cota|esc\.|escala)/i

// ------------------------------------------------------------------ processamento

export function processarPlanta(p: Projeto, r: ResultadoConjunto | null, crit = CRITERIOS): ResultadoProcessamento {
  const base = p.base
  if (!base) throw new Error('Importe a planta de arquitetura antes de processar.')
  const notas: string[] = []
  const { parede, abertura, visivel } = classificarCamadas(base)

  // ---- limites: pelas paredes (ignora selo, cortes e textos soltos) ----
  const xs: number[] = []
  const ys: number[] = []
  for (const e of base.entidades)
    if (parede.has(e.c) && (e.t === 'l' || e.t === 'h'))
      for (let i = 0; i < e.p.length; i += 2) {
        xs.push(e.p[i])
        ys.push(e.p[i + 1])
      }
  if (xs.length < 4) throw new Error('Não foi possível reconhecer as paredes da planta.')
  xs.sort((a, b) => a - b)
  ys.sort((a, b) => a - b)
  const q = (v: number[], f: number) => v[Math.round(f * (v.length - 1))]
  const bx0 = q(xs, 0.002) - 2
  const bx1 = q(xs, 0.998) + 2
  const by0 = q(ys, 0.002) - 2
  const by1 = q(ys, 0.998) + 2
  const res = Math.max(0.08, Math.ceil(Math.sqrt(((bx1 - bx0) * (by1 - by0)) / 2.5e6) * 100) / 100)
  const g = new Grade(Math.ceil((bx1 - bx0) / res), Math.ceil((by1 - by0) / res), res, bx0, by0)

  // ---- portas ----
  const portas: Porta[] = []
  for (const e of base.entidades) {
    if (e.t !== 'l' || !visivel[e.c] || e.p.length < 8) continue
    const nome = base.camadas[e.c].nome
    if (/dim|cota|anno/i.test(nome)) continue
    for (const d of arcosDePorta(e.p)) {
      if (d.h[0] < bx0 || d.h[0] > bx1 || d.h[1] < by0 || d.h[1] > by1) continue
      if (!portas.some((o) => Math.hypot(o.h[0] - d.h[0], o.h[1] - d.h[1]) < 0.05 && Math.abs(o.r - d.r) < 0.05)) portas.push(d)
    }
  }

  // ---- máscaras ----
  const W = new Uint8Array(g.n) // paredes
  const A = new Uint8Array(g.n) // aberturas (portas, janelas, caixilhos)
  const RAIOS = new Uint8Array(g.n) // folhas de porta (fecham o vão)
  for (const e of base.entidades) {
    const ehP = parede.has(e.c)
    const ehA = abertura.has(e.c)
    if (!ehP && !ehA) continue
    const m = ehP ? W : A
    if (e.t === 'l') {
      const n = e.p.length / 2
      for (let i = 0; i < n - 1 + (e.f ? 1 : 0); i++) {
        const k = (i + 1) % n
        g.linha(m, e.p[2 * i], e.p[2 * i + 1], e.p[2 * k], e.p[2 * k + 1])
      }
    } else if (e.t === 'h') g.poligono(m, e.p)
    else if (e.t === 'c' && ehP && e.r < 1) g.poligono(m, Array.from({ length: 16 }, (_, i) => [e.x + e.r * Math.cos((i * Math.PI) / 8), e.y + e.r * Math.sin((i * Math.PI) / 8)]).flat())
  }
  for (const d of portas) {
    g.linha(RAIOS, d.h[0], d.h[1], d.e1[0], d.e1[1])
    g.linha(RAIOS, d.h[0], d.h[1], d.e2[0], d.e2[1])
  }
  const barreira = new Uint8Array(g.n)
  for (let k = 0; k < g.n; k++) barreira[k] = W[k] | A[k] | RAIOS[k]

  // ---- interior: fechamento morfológico dos vãos sem porta desenhada ----
  const dBar = distancia(g, barreira)
  const areaRef = p.dados.area && p.dados.pavimentos ? p.dados.area / Math.max(1, p.dados.pavimentos) : null
  let fora: Uint8Array = new Uint8Array(0)
  let areaLivre = 0
  let rcUsado = 0.6
  for (const rc of [0.6, 1.0, 1.6, 2.4]) {
    rcUsado = rc
    const rcel = rc / res
    const dil = new Uint8Array(g.n)
    for (let k = 0; k < g.n; k++) dil[k] = dBar[k] <= rcel ? 1 : 0
    const inv = new Uint8Array(g.n)
    for (let k = 0; k < g.n; k++) inv[k] = dil[k] ? 0 : 1
    const dInv = distancia(g, inv)
    const fechado = new Uint8Array(g.n)
    for (let k = 0; k < g.n; k++) fechado[k] = barreira[k] || (dil[k] && dInv[k] > rcel) ? 1 : 0
    fora = inundarBorda(g, fechado)
    areaLivre = 0
    for (let k = 0; k < g.n; k++) if (!fora[k] && !W[k]) areaLivre++
    areaLivre *= res * res
    if (areaLivre >= Math.max(6, 0.5 * (areaRef ?? 0))) break
  }
  if (areaLivre < 6) throw new Error('Não foi possível achar o contorno da edificação (paredes abertas ou camadas de parede não reconhecidas).')

  // devolve ao exterior o que o fechamento acrescentou por fora das paredes (reentrâncias),
  // até rc de profundidade: um vão sem porta desenhada vira só um "meio círculo" de exterior
  {
    const naoBar = new Uint8Array(g.n)
    for (let k = 0; k < g.n; k++) naoBar[k] = barreira[k] ? 0 : 1
    const fontes: number[] = []
    for (let k = 0; k < g.n; k++) {
      if (!fora[k] || barreira[k]) continue
      const i = k % g.w
      for (const v of [i > 0 ? k - 1 : -1, i < g.w - 1 ? k + 1 : -1, k - g.w, k + g.w])
        if (v >= 0 && v < g.n && !fora[v] && !barreira[v]) {
          fontes.push(k)
          break
        }
    }
    const geo = caminhar(g, naoBar, fontes, rcUsado)
    for (let k = 0; k < g.n; k++) if (!fora[k] && !barreira[k] && geo[k] <= rcUsado) fora[k] = 1
  }

  // só as edificações com portas: descarta cortes, fachadas e detalhes desenhados ao lado da planta
  {
    const dentro = new Uint8Array(g.n)
    for (let k = 0; k < g.n; k++) dentro[k] = fora[k] ? 0 : 1
    const { rot: rb, tam: tb } = rotular(g, dentro)
    const manter = new Set<number>()
    for (const d of portas)
      for (const pt of [d.h, d.e1, d.e2]) {
        const k = g.idx(pt[0], pt[1])
        if (k >= 0 && rb[k]) manter.add(rb[k])
      }
    if (!manter.size) manter.add(tb.indexOf(Math.max(...tb.slice(1))))
    for (let k = 0; k < g.n; k++) if (rb[k] && !manter.has(rb[k])) fora[k] = 1
    for (let i = portas.length - 1; i >= 0; i--) {
      const k = g.idx(portas[i].h[0], portas[i].h[1])
      if (k < 0 || !manter.has(rb[k])) portas.splice(i, 1)
    }
    areaLivre = 0
    for (let k = 0; k < g.n; k++) if (!fora[k] && !W[k]) areaLivre++
    areaLivre *= res * res
  }

  // andável: interior sem parede; ambientes: andável sem aberturas e folhas de porta
  const andavel = new Uint8Array(g.n)
  const livre = new Uint8Array(g.n)
  for (let k = 0; k < g.n; k++) {
    andavel[k] = !fora[k] && !W[k] ? 1 : 0
    livre[k] = andavel[k] && !A[k] && !RAIOS[k] ? 1 : 0
  }
  const { rot, tam } = rotular(g, livre)
  const minCel = 1.0 / (res * res)
  const amb: { id: number; cel: number[]; nome: string; area: number; x: number; y: number; portas: number; saidas: number }[] = []
  const ambDe = new Int32Array(g.n).fill(-1)
  for (let id = 1; id < tam.length; id++) if (tam[id] >= minCel) amb.push({ id, cel: [], nome: '', area: tam[id] * res * res, x: 0, y: 0, portas: 0, saidas: 0 })
  const porId = new Map(amb.map((a, i) => [a.id, i]))
  for (let k = 0; k < g.n; k++) {
    const i = porId.get(rot[k])
    if (i !== undefined) {
      ambDe[k] = i
      amb[i].cel.push(k)
    }
  }
  // células andáveis fora de ambiente (vãos, giro das portas): ambiente mais próximo
  {
    const fila: number[] = []
    for (let k = 0; k < g.n; k++) if (ambDe[k] >= 0) fila.push(k)
    for (let f = 0; f < fila.length; f++) {
      const k = fila[f]
      const i = k % g.w
      for (const v of [i > 0 ? k - 1 : -1, i < g.w - 1 ? k + 1 : -1, k - g.w, k + g.w])
        if (v >= 0 && v < g.n && andavel[v] && ambDe[v] < 0) {
          ambDe[v] = ambDe[k]
          fila.push(v)
        }
    }
  }
  for (const a of amb) {
    let sx = 0
    let sy = 0
    for (const k of a.cel) {
      sx += g.x(k)
      sy += g.y(k)
    }
    a.x = sx / a.cel.length
    a.y = sy / a.cel.length
  }
  // nomes: textos dentro de cada ambiente
  const nomes = amb.map(() => [] as { s: string; h: number }[])
  for (const e of base.entidades) {
    if (e.t !== 't' || !visivel[e.c]) continue
    const s = e.s.trim()
    if (s.length < 3 || RUIDO_NOME.test(s) || !/[a-zá-ú]{3}/i.test(s)) continue
    const k = g.idx(e.x + e.h * 0.3, e.y + e.h * 0.3)
    if (k >= 0 && ambDe[k] >= 0) nomes[ambDe[k]].push({ s, h: e.h })
  }
  amb.forEach((a, i) => {
    const ns = nomes[i].sort((x, y) => y.h - x.h)
    const sel = [...new Set(ns.filter((n) => n.h >= ns[0].h * 0.8).map((n) => n.s))].slice(0, 3)
    a.nome = sel.length ? sel.join(' / ') : `Ambiente ${i + 1}`
  })
  const lado = (x: number, y: number) => {
    const k = g.idx(x, y)
    if (k < 0 || fora[k]) return -2
    return ambDe[k] >= 0 ? ambDe[k] : -1
  }

  // ---- saídas: portas para o exterior ----
  interface Vao {
    a: P
    b: P
    m: P
    n: P // normal para dentro
    amb: number
    larg: number
    origem: 'porta' | 'vao'
  }
  const vaos: Vao[] = []
  const ligacoes: { a: number; b: number; m: P; n: P }[] = []
  for (const d of portas) {
    let ligou = false
    for (const e of [d.e1, d.e2]) {
      const m: P = [(d.h[0] + e[0]) / 2, (d.h[1] + e[1]) / 2]
      const L = Math.hypot(e[0] - d.h[0], e[1] - d.h[1])
      const n: P = [-(e[1] - d.h[1]) / L, (e[0] - d.h[0]) / L]
      const amostra = (s: number) => {
        for (const t of [0.3, 0.5, 0.8, 1.1]) {
          const v = lado(m[0] + n[0] * t * s, m[1] + n[1] * t * s)
          if (v !== -1) return v
        }
        return -1
      }
      const a1 = amostra(1)
      const a2 = amostra(-1)
      if (a1 === a2 || a1 === -1 || a2 === -1) continue
      if (a1 === -2 || a2 === -2) {
        const dentro = a1 === -2 ? a2 : a1
        const nn: P = a1 === -2 ? [-n[0], -n[1]] : n
        vaos.push({ a: d.h, b: e, m, n: nn, amb: dentro, larg: L, origem: 'porta' })
      } else {
        ligacoes.push({ a: a1, b: a2, m, n })
        if (!ligou) {
          amb[a1].portas++
          amb[a2].portas++
        }
        ligou = true
      }
    }
  }
  // portas de duas folhas: junta vãos colineares encostados
  const saidas: Vao[] = []
  for (const v of vaos) {
    const o = saidas.find((s) => s.amb === v.amb && Math.hypot(s.m[0] - v.m[0], s.m[1] - v.m[1]) <= (s.larg + v.larg) / 2 + 0.15 && Math.abs(s.n[0] * v.n[0] + s.n[1] * v.n[1]) > 0.9)
    if (o) {
      const pts = [o.a, o.b, v.a, v.b]
      let best: [P, P] = [o.a, o.b]
      let bd = 0
      for (const x of pts) for (const y of pts) if (Math.hypot(x[0] - y[0], x[1] - y[1]) > bd) [bd, best] = [Math.hypot(x[0] - y[0], x[1] - y[1]), [x, y]]
      o.a = best[0]
      o.b = best[1]
      o.m = [(best[0][0] + best[1][0]) / 2, (best[0][1] + best[1][1]) / 2]
      o.larg = bd
    } else saidas.push({ ...v })
  }
  // vãos abertos para o exterior (sem porta desenhada)
  {
    const foraAberto = inundarBorda(g, barreira)
    const entrada: number[] = []
    for (let k = 0; k < g.n; k++) {
      if (!andavel[k] || !foraAberto[k]) continue
      const i = k % g.w
      const viz = [i > 0 ? k - 1 : -1, i < g.w - 1 ? k + 1 : -1, k - g.w, k + g.w]
      if (viz.some((v) => v >= 0 && v < g.n && fora[v] && foraAberto[v])) entrada.push(k)
    }
    const naEntrada = new Set(entrada)
    const usados = new Set<number>()
    for (const s of entrada) {
      if (usados.has(s)) continue
      const grupo = [s]
      usados.add(s)
      for (let f = 0; f < grupo.length; f++) {
        const k = grupo[f]
        const i = k % g.w
        for (let dj = -2; dj <= 2; dj++)
          for (let di = -2; di <= 2; di++) {
            if (i + di < 0 || i + di >= g.w) continue
            const v = k + dj * g.w + di
            if (naEntrada.has(v) && !usados.has(v)) {
              usados.add(v)
              grupo.push(v)
            }
          }
      }
      let ext = 0
      if (grupo.length > 400) continue // contorno inteiro, não é um vão
      for (const a of grupo) for (const b of grupo) ext = Math.max(ext, Math.hypot(g.x(a) - g.x(b), g.y(a) - g.y(b)))
      if (ext < 0.6) continue
      const mx = grupo.reduce((t, k) => t + g.x(k), 0) / grupo.length
      const my = grupo.reduce((t, k) => t + g.y(k), 0) / grupo.length
      if (saidas.some((x) => Math.hypot(x.m[0] - mx, x.m[1] - my) < 1.5)) continue
      // normal: do exterior para dentro
      let nx = 0
      let ny = 0
      for (const k of grupo) {
        const i = k % g.w
        for (const [v, dx, dy] of [
          [k - 1, -1, 0],
          [k + 1, 1, 0],
          [k - g.w, 0, -1],
          [k + g.w, 0, 1],
        ] as const)
          if (v >= 0 && v < g.n && fora[v] && (dx === 0 || (i + dx >= 0 && i + dx < g.w))) {
            nx -= dx
            ny -= dy
          }
      }
      const L = Math.hypot(nx, ny) || 1
      const ai = ambDe[grupo[0]]
      if (ai < 0) continue
      const t: P = [-ny / L, nx / L]
      saidas.push({ a: [mx - (t[0] * ext) / 2, my - (t[1] * ext) / 2], b: [mx + (t[0] * ext) / 2, my + (t[1] * ext) / 2], m: [mx, my], n: [nx / L, ny / L], amb: ai, larg: ext, origem: 'vao' })
    }
  }
  for (const s of saidas) amb[s.amb].saidas++
  if (!saidas.length) notas.push('Nenhuma saída para o exterior foi reconhecida (porta sem arco desenhado?). Rota de fuga e placas de saída não foram geradas.')
  saidas.sort((a, b) => b.larg - a.larg)

  // ---- distâncias e pontos junto às paredes ----
  const celSaida = saidas.map((s) => {
    for (const t of [0.15, 0.3, 0.5, 0.8]) {
      const k = g.idx(s.m[0] + s.n[0] * t, s.m[1] + s.n[1] * t)
      if (k >= 0 && andavel[k]) return k
    }
    return -1
  })
  const dSaida = caminhar(g, andavel, celSaida.filter((k) => k >= 0))
  const naoAndavel = new Uint8Array(g.n)
  for (let k = 0; k < g.n; k++) naoAndavel[k] = andavel[k] ? 0 : 1
  const dParede = distancia(g, naoAndavel)
  const giro = (x: number, y: number) => portas.some((d) => Math.hypot(x - d.h[0], y - d.h[1]) < d.r + 0.25)
  const candidatos: number[] = []
  const passo = Math.max(1, Math.round(0.25 / res))
  const baldes = new Set<number>()
  for (let k = 0; k < g.n; k++) {
    if (ambDe[k] < 0 || !livre[k]) continue
    const dp = dParede[k] * res
    if (dp < 0.1 || dp > 0.1 + res * 1.01) continue
    const x = g.x(k)
    const y = g.y(k)
    const balde = Math.floor(x / (passo * res)) * 100003 + Math.floor(y / (passo * res))
    if (baldes.has(balde)) continue
    if (giro(x, y) || saidas.some((s) => Math.hypot(x - s.m[0], y - s.m[1]) < s.larg / 2 + 0.3)) continue
    baldes.add(balde)
    candidatos.push(k)
  }
  /** direção da parede (normal para dentro do ambiente) no candidato */
  const normal = (k: number): P => {
    const i = k % g.w
    const at = (v: number) => (v >= 0 && v < g.n ? dParede[v] : 0)
    const nx = (i < g.w - 1 ? at(k + 1) : at(k)) - (i > 0 ? at(k - 1) : at(k))
    const ny = at(k + g.w) - at(k - g.w)
    const L = Math.hypot(nx, ny)
    return L ? [nx / L, ny / L] : [0, 1]
  }
  const tangente = (k: number) => {
    const n = normal(k)
    return Math.atan2(n[0], -n[1]) // perpendicular à normal
  }

  const elementos: Omit<Elemento, 'id'>[] = []
  const rotas: Omit<Rota, 'id'>[] = []
  const status = (s: Sistema) => itemDoSistema(r, s)?.status
  const exigido = (s: Sistema) => status(s) === 'exigido'
  // elementos inseridos ou ajustados à mão: ficam, e contam na distribuição
  const fixos = p.elementos.filter((e) => !e.auto && TIPOS[e.tipo])
  const ocupado: P[] = fixos.map((e) => [e.x, e.y])
  const livreDeOutros = (k: number, dist = 0.6) => !ocupado.some((o) => Math.hypot(o[0] - g.x(k), o[1] - g.y(k)) < dist)
  const fixosDe = (sis: Sistema) => fixos.filter((e) => TIPOS[e.tipo].sistema === sis)
  const porXY = (tipo: string, x0: number, y0: number, rot = 0, obs?: string) => {
    const x = Math.round(x0 * 1000) / 1000
    const y = Math.round(y0 * 1000) / 1000
    if (fixos.some((e) => e.tipo === tipo && Math.hypot(e.x - x, e.y - y) < 1.5)) return
    elementos.push({ tipo, x, y, rot, auto: true, ...(obs ? { obs } : {}) })
    ocupado.push([x, y])
  }
  const por = (tipo: string, k: number, rot = 0, obs?: string, dx = 0, dy = 0) => porXY(tipo, g.x(k) + dx, g.y(k) + dy, rot, obs)
  /** equipamentos postos à mão ainda sem a placa a até 1 m */
  const semPlaca = (tipoEq: string, tipoPlaca: string) =>
    fixos
      .filter((e) => e.tipo.startsWith(tipoEq) && !fixos.some((q) => q.tipo === tipoPlaca && Math.hypot(q.x - e.x, q.y - e.y) <= 1))
      .map((e) => g.idx(e.x, e.y))
      .filter((k) => k >= 0)
  /** placa ao lado do equipamento, ao longo da parede */
  const placaAoLado = (tipo: string, k: number) => {
    const t = tangente(k)
    for (const s of [1, -1]) {
      const x = g.x(k) + Math.cos(t) * 0.45 * s
      const y = g.y(k) + Math.sin(t) * 0.45 * s
      const v = g.idx(x, y)
      if (v >= 0 && andavel[v]) return por(tipo, k, alinhado(t), undefined, Math.cos(t) * 0.45 * s, Math.sin(t) * 0.45 * s)
    }
    por(tipo, k, alinhado(t), undefined, 0, 0)
  }

  const alcancavel = (k: number) => !saidas.length || Number.isFinite(dSaida[k])
  /** Cobertura por caminhamento: distribui até ninguém ficar a mais de dmax. */
  const cobrir = (dmax: number, iniciais: number[], minimo: number, sis: Sistema, tipoPrincipal: string) => {
    const escolhidos: number[] = []
    const dist = new Float64Array(g.n).fill(Infinity)
    const atualiza = (c: number) => {
      const d = caminhar(g, andavel, [c], dmax * 1.6)
      for (let k = 0; k < g.n; k++) if (d[k] < dist[k]) dist[k] = d[k]
    }
    const meus = fixosDe(sis).filter((e) => e.tipo === tipoPrincipal || TIPOS[e.tipo].prefixo === TIPOS[tipoPrincipal].prefixo)
    for (const e of meus) {
      const k = g.idx(e.x, e.y)
      if (k >= 0 && andavel[k]) atualiza(k)
    }
    minimo -= meus.length
    if (meus.length) iniciais = iniciais.filter((c) => meus.every((e) => Math.hypot(e.x - g.x(c), e.y - g.y(c)) > 5))
    for (const c of iniciais) {
      escolhidos.push(c)
      atualiza(c)
    }
    for (let it = 0; it < 60; it++) {
      let pior = -1
      let pd = -1
      for (let k = 0; k < g.n; k++) if (ambDe[k] >= 0 && livre[k] && alcancavel(k) && dist[k] > pd) [pd, pior] = [dist[k], k]
      if (pior < 0 || (pd <= dmax && escolhidos.length >= minimo)) break
      const dp = caminhar(g, andavel, [pior], dmax)
      let c = -1
      let cd = Infinity
      for (const k of candidatos) if (dp[k] < cd && livreDeOutros(k)) [cd, c] = [dp[k], k]
      if (c < 0 || escolhidos.includes(c)) break
      escolhidos.push(c)
      atualiza(c)
    }
    let maior = 0
    for (let k = 0; k < g.n; k++) if (ambDe[k] >= 0 && livre[k] && alcancavel(k) && dist[k] > maior) maior = dist[k]
    return { escolhidos, maior }
  }
  /** candidato junto à saída principal (distância a percorrer entre lo e hi) */
  const juntoSaida = (lo: number, hi: number) => {
    let c = -1
    let cd = Infinity
    for (const k of candidatos) {
      const d = dSaida[k]
      if (d >= lo && d <= hi && d < cd && livreDeOutros(k)) [cd, c] = [d, k]
    }
    if (c < 0) for (const k of candidatos) if (dSaida[k] < cd && livreDeOutros(k)) [cd, c] = [dSaida[k], k]
    return c
  }
  const minimoExt = () => {
    const area = areaRef ?? areaLivre
    return area < 100 ? 1 : 2
  }

  // ---- extintores (IN 6) ----
  if (exigido('extintores')) {
    const c0 = saidas.length ? juntoSaida(1, 5) : -1
    const { escolhidos, maior } = cobrir(crit.distExtintor, c0 >= 0 ? [c0] : [], minimoExt(), 'extintores', 'ext_abc4')
    for (const k of escolhidos) por('ext_abc4', k, 0)
    if (exigido('sinalizacao')) for (const k of [...escolhidos, ...semPlaca('ext_', 'sinal_ext')]) placaAoLado('sinal_ext', k)
    notas.push(`Extintores: ${escolhidos.length + fixosDe('extintores').length} un., caminhamento máximo de ${crit.distExtintor} m (IN 6, art. 7) e mínimo de ${minimoExt()} por pavimento; maior distância a percorrer até um extintor: ${maior.toFixed(1).replace('.', ',')} m.`)
  }

  // ---- hidrantes (IN 7) ----
  if (exigido('hidrantes')) {
    const c0 = saidas.length ? juntoSaida(1, 6) : -1
    const { escolhidos } = cobrir(crit.distHidrante, c0 >= 0 ? [c0] : [], 1, 'hidrantes', 'hid_abrigo')
    for (const k of escolhidos) por('hid_abrigo', k, alinhado(tangente(k)))
    if (exigido('sinalizacao')) for (const k of [...escolhidos, ...semPlaca('hid_', 'sinal_hidrante')]) placaAoLado('sinal_hidrante', k)
    notas.push(`Hidrantes: ${escolhidos.length} abrigo(s), alcance de ${crit.distHidrante} m de mangueira. Confira pressão, vazão e reserva técnica (IN 7).`)
  }

  // ---- alarme (IN 12) ----
  if (exigido('alarme')) {
    const iniciais: number[] = []
    for (const s of saidas) {
      let c = -1
      let cd = Infinity
      for (const k of candidatos) {
        const d = Math.hypot(g.x(k) - s.m[0], g.y(k) - s.m[1])
        if (d < cd && d >= s.larg / 2 + 0.3 && livreDeOutros(k)) [cd, c] = [d, k]
      }
      if (c >= 0 && cd < 3) iniciais.push(c)
    }
    const { escolhidos } = cobrir(crit.distAcionador, iniciais, 1, 'alarme', 'al_acionador')
    for (const k of escolhidos) por('al_acionador', k, 0)
    for (const k of escolhidos) placaAoLado('al_avisador', k)
    if (exigido('sinalizacao')) for (const k of escolhidos) {
      const n = normal(k)
      por('sinal_alarme', k, alinhado(tangente(k)), undefined, n[0] * 0.4, n[1] * 0.4)
    }
    const central = saidas.length ? juntoSaida(1.5, 6) : candidatos[0]
    if (central !== undefined && central >= 0) por('al_central', central, 0)
    notas.push(`Alarme: ${escolhidos.length} acionador(es) com avisador, caminhamento máximo de ${crit.distAcionador} m até um acionador; central junto à entrada principal.`)
  }

  // ---- detecção (IN 12 / NBR 17240) ----
  if (exigido('deteccao')) {
    let n = 0
    for (const a of amb) {
      if (a.area < 2) continue
      let x0 = Infinity
      let x1 = -Infinity
      let y0 = Infinity
      let y1 = -Infinity
      for (const k of a.cel) {
        x0 = Math.min(x0, g.x(k))
        x1 = Math.max(x1, g.x(k))
        y0 = Math.min(y0, g.y(k))
        y1 = Math.max(y1, g.y(k))
      }
      const nx = Math.max(1, Math.ceil((x1 - x0) / crit.malhaDetector))
      const ny = Math.max(1, Math.ceil((y1 - y0) / crit.malhaDetector))
      const feitos = new Set<number>()
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          const px = x0 + ((i + 0.5) * (x1 - x0)) / nx
          const py = y0 + ((j + 0.5) * (y1 - y0)) / ny
          let c = -1
          let cd = Infinity
          for (const k of a.cel) {
            const d = Math.hypot(g.x(k) - px, g.y(k) - py) - dParede[k] * res * 0.01
            if (d < cd) [cd, c] = [d, k]
          }
          if (c >= 0 && !feitos.has(c) && cd < crit.malhaDetector / 2) {
            feitos.add(c)
            por('det_fumaca', c, 0)
            n++
          }
        }
    }
    notas.push(`Detecção: ${n} detector(es) de fumaça em malha de até ${crit.malhaDetector} m por ambiente. Confira os ambientes isentos e o tipo de detector (IN 12).`)
  }

  // ---- iluminação de emergência (IN 11) ----
  if (exigido('iluminacao')) {
    const h = p.alturaLuminaria || 2.5
    const raio = 0.6 * 4 * h
    const lum: { x: number; y: number; amb: number }[] = []
    for (const s of saidas) {
      const x = s.m[0] + s.n[0] * 0.15
      const y = s.m[1] + s.n[1] * 0.15
      porXY('ie_bloco', x, y, alinhado(Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0])), 'sobre a saída')
      lum.push({ x, y, amb: s.amb })
    }
    for (const e of fixosDe('iluminacao')) {
      const a = lado(e.x, e.y)
      if (a >= 0) lum.push({ x: e.x, y: e.y, amb: a })
    }
    let isentos = 0
    amb.forEach((a, ia) => {
      if (a.area < crit.areaMinimaIluminacao && a.portas + a.saidas <= 1) {
        isentos++
        return
      }
      const passoA = Math.max(1, Math.round(0.5 / res))
      const pontos = a.cel.filter((k) => (k % g.w) % passoA === 0 && Math.floor(k / g.w) % passoA === 0)
      const cand = candidatos.filter((k) => ambDe[k] === ia)
      const coberto = new Uint8Array(pontos.length)
      const marca = (x: number, y: number) => pontos.forEach((k, i) => Math.hypot(g.x(k) - x, g.y(k) - y) <= raio && (coberto[i] = 1))
      for (const l of lum) if (l.amb === ia) marca(l.x, l.y)
      for (let it = 0; it < 40; it++) {
        const falta = coberto.reduce((t, c) => t + (c ? 0 : 1), 0)
        if (falta <= Math.max(1, pontos.length * 0.01)) break
        let melhor = -1
        let mg = 0
        for (const c of cand) {
          if (!livreDeOutros(c, 0.5)) continue
          let ganho = 0
          const cx = g.x(c)
          const cy = g.y(c)
          for (let i = 0; i < pontos.length; i++) if (!coberto[i] && Math.hypot(g.x(pontos[i]) - cx, g.y(pontos[i]) - cy) <= raio) ganho++
          if (ganho > mg) [mg, melhor] = [ganho, c]
        }
        if (melhor < 0 || mg < 2) break
        por('ie_bloco', melhor, alinhado(tangente(melhor)))
        lum.push({ x: g.x(melhor), y: g.y(melhor), amb: ia })
        marca(g.x(melhor), g.y(melhor))
      }
    })
    notas.push(
      `Iluminação: ${elementos.filter((e) => e.tipo === 'ie_bloco').length + fixosDe('iluminacao').length} bloco(s) autônomo(s) a ${h.toFixed(2).replace('.', ',')} m do piso, um sobre cada saída e os demais a no máximo ${(raio).toFixed(1).replace('.', ',')} m de qualquer ponto do ambiente (espaçamento ≤ 4 × altura, IN 11).` +
        (isentos ? ` ${isentos} ambiente(s) com menos de ${crit.areaMinimaIluminacao} m² e um só acesso ficaram sem iluminação: confira a isenção.` : ''),
    )
  }

  // ---- rota de fuga mais desfavorável (IN 9) ----
  let rotaMax: number | null = null
  const caminho = (k0: number): P[] => {
    const pts: P[] = [[g.x(k0), g.y(k0)]]
    let k = k0
    for (let it = 0; it < g.n && dSaida[k] > 0; it++) {
      const i = k % g.w
      let prox = -1
      let pd = dSaida[k]
      for (const v of [k - 1, k + 1, k - g.w, k + g.w, k - g.w - 1, k - g.w + 1, k + g.w - 1, k + g.w + 1]) {
        if (v < 0 || v >= g.n) continue
        const vi = v % g.w
        if (Math.abs(vi - i) > 1) continue
        if (dSaida[v] < pd) [pd, prox] = [dSaida[v], v]
      }
      if (prox < 0) break
      k = prox
      pts.push([g.x(k), g.y(k)])
    }
    return pts
  }
  /** encurta o caminho em linhas retas que não atravessam paredes */
  const visivelReta = (a: P, b: P) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.ceil(L / (res * 0.5))
    for (let i = 1; i < n; i++) {
      const k = g.idx(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)
      if (k < 0 || !andavel[k]) return false
    }
    return true
  }
  const puxarFio = (pts: P[]): P[] => {
    const out: P[] = [pts[0]]
    let i = 0
    while (i < pts.length - 1) {
      let j = pts.length - 1
      while (j > i + 1 && !visivelReta(pts[i], pts[j])) j--
      out.push(pts[j])
      i = j
    }
    return simplificar(out, 0.05)
  }
  const saidaDe = (pt: P) => saidas.reduce((m, s) => (Math.hypot(s.m[0] - pt[0], s.m[1] - pt[1]) < Math.hypot(m.m[0] - pt[0], m.m[1] - pt[1]) ? s : m), saidas[0])
  if (saidas.length) {
    let pior = -1
    let pd = -1
    for (let k = 0; k < g.n; k++) if (ambDe[k] >= 0 && livre[k] && Number.isFinite(dSaida[k]) && dSaida[k] > pd) [pd, pior] = [dSaida[k], k]
    if (pior >= 0) {
      const bruto = caminho(pior)
      const s = saidaDe(bruto[bruto.length - 1])
      const pts = puxarFio([...bruto, s.m]).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000] as P)
      rotas.push({ pts, nome: 'Rota mais desfavorável', auto: true })
      rotaMax = pts.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0)
      notas.push(`Rota de fuga mais desfavorável: ${rotaMax.toFixed(1).replace('.', ',')} m até a saída. Compare com o limite da Tabela 8 da IN 9 (depende do número de saídas e de haver detecção).`)
    }
    // ambientes sem acesso à saída (fechados ou portas não reconhecidas)
    const isolados = amb.filter((a) => a.cel.every((k) => !Number.isFinite(dSaida[k])))
    if (isolados.length) notas.push(`Sem caminho até uma saída: ${isolados.map((a) => a.nome).join(', ')}. Confira as portas desses ambientes.`)
  }

  // ---- sinalização de abandono (IN 13) ----
  if (exigido('sinalizacao') && saidas.length) {
    for (const s of saidas) {
      const x = s.m[0] + s.n[0] * 0.3
      const y = s.m[1] + s.n[1] * 0.3
      porXY('sinal_saida', x, y, alinhado(Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0])), 'sobre a saída')
    }
    const setas: { x: number; y: number }[] = []
    const seta = (k: number, dirRad: number) => {
      const x = g.x(k)
      const y = g.y(k)
      if (setas.some((o) => Math.hypot(o.x - x, o.y - y) < 3)) return
      if (saidas.some((s) => Math.hypot(s.m[0] - x, s.m[1] - y) < 3)) return
      setas.push({ x, y })
      por('sinal_rota', k, grau(dirRad))
    }
    // placa no ambiente sem saída própria, junto à porta que leva à saída
    amb.forEach((a, ia) => {
      if (a.saidas || a.area < crit.areaMinimaIluminacao) return
      const lig = ligacoes.filter((l) => l.a === ia || l.b === ia)
      if (!lig.length) return
      let best: { l: (typeof lig)[number]; d: number } | null = null
      for (const l of lig) {
        const k = g.idx(l.m[0], l.m[1])
        const d = k >= 0 ? dSaida[k] : Infinity
        if (!best || d < best.d) best = { l, d }
      }
      if (!best || !Number.isFinite(best.d)) return
      const l = best.l
      const s = l.a === ia ? 1 : -1
      const dentro: P = [l.m[0] + l.n[0] * 0.6 * s, l.m[1] + l.n[1] * 0.6 * s]
      const k = g.idx(dentro[0], dentro[1])
      if (k >= 0 && andavel[k]) seta(k, Math.atan2(-l.n[1] * s, -l.n[0] * s))
    })
    // ao longo das rotas: placa a cada distOrientacao m, na parede mais próxima
    amb.forEach((a) => {
      let pior = -1
      let pd = -1
      for (const k of a.cel) if (Number.isFinite(dSaida[k]) && dSaida[k] > pd) [pd, pior] = [dSaida[k], k]
      if (pior < 0 || pd <= crit.distOrientacao) return
      const pts = caminho(pior)
      for (let alvo = crit.distOrientacao; alvo < pd; alvo += crit.distOrientacao) {
        let idx = pts.findIndex((q) => {
          const k = g.idx(q[0], q[1])
          return k >= 0 && dSaida[k] <= alvo
        })
        if (idx < 0) continue
        idx = Math.min(idx, pts.length - 2)
        const dir = Math.atan2(pts[Math.min(idx + 3, pts.length - 1)][1] - pts[idx][1], pts[Math.min(idx + 3, pts.length - 1)][0] - pts[idx][0])
        let c = -1
        let cd = Infinity
        for (const k of candidatos) {
          const d = Math.hypot(g.x(k) - pts[idx][0], g.y(k) - pts[idx][1])
          if (d < cd && livreDeOutros(k, 0.5)) [cd, c] = [d, k]
        }
        if (c >= 0 && cd < 6) seta(c, dir)
      }
    })
    notas.push(`Sinalização: placa SAÍDA sobre ${saidas.length} saída(s), ${setas.length} placa(s) de orientação e placas junto aos equipamentos (IN 13).`)
  }

  // ---- saídas: largura (IN 9) ----
  const an = analisar({ ...p, elementos: [], rotas: [] }, r)
  if (an.saidas && saidas.length) {
    const soma = saidas.reduce((t, s) => t + s.larg, 0)
    const estreitas = saidas.filter((s) => s.larg < 1.2 - 0.05)
    notas.push(
      `Saídas: ${saidas.length} reconhecida(s), largura total ${soma.toFixed(2).replace('.', ',')} m; exigido ${an.saidas.up} UP (${an.saidas.largura.toFixed(2).replace('.', ',')} m) para ${an.saidas.populacao} pessoas (IN 9).` +
        (soma + 0.05 < an.saidas.largura ? ' A largura total é MENOR que a exigida.' : '') +
        (estreitas.length ? ` ${estreitas.length} saída(s) com menos de 1,20 m: confira.` : ''),
    )
  }
  for (const s of ['iluminacao', 'sinalizacao', 'alarme', 'deteccao', 'hidrantes', 'extintores'] as Sistema[])
    if (status(s) === 'verificar') notas.push(`${s[0].toUpperCase() + s.slice(1)}: exigência "a verificar" na aba Exigências; nada foi inserido automaticamente.`)

  const ambientes: Ambiente[] = amb
    .filter((a) => a.area >= 2)
    .map((a) => ({ nome: a.nome, area: Math.round(a.area * 100) / 100, x: Math.round(a.x * 1000) / 1000, y: Math.round(a.y * 1000) / 1000, saidas: a.saidas }))
  if (areaRef && Math.abs(areaLivre - areaRef) / areaRef > 0.3)
    notas.unshift(`A área livre reconhecida na planta (${areaLivre.toFixed(1).replace('.', ',')} m²) difere bastante da área informada por pavimento (${areaRef.toFixed(1).replace('.', ',')} m²): confira se as paredes foram reconhecidas.`)

  return {
    elementos,
    rotas,
    info: {
      em: new Date().toISOString(),
      ambientes,
      saidas: saidas.map((s) => ({ x: Math.round(s.m[0] * 1000) / 1000, y: Math.round(s.m[1] * 1000) / 1000, largura: Math.round(s.larg * 100) / 100, origem: s.origem })),
      areaDetectada: Math.round(areaLivre * 100) / 100,
      camadasParede: [...parede].map((i) => base.camadas[i].nome),
      rotaMax: rotaMax === null ? null : Math.round(rotaMax * 100) / 100,
      notas,
    },
  }
}
