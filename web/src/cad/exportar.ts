/**
 * Exportação para AutoCAD (DWG 2000 ou DXF) com @node-projects/acad-ts.
 *
 * As coordenadas voltam à unidade do desenho original (mm, cm ou m): o
 * arquivo "somente prevenção" pode ser colado sobre a arquitetura com
 * "Colar nas coordenadas originais" ou anexado como referência externa
 * no ponto 0,0. O "completo" leva também a arquitetura (explodida).
 *
 * Cada tipo de elemento vira um bloco (PPCI_EXT_ABC4, PPCI_IE…), para o
 * AutoCAD contar e selecionar iguais; as identificações (EX-01…) vão como
 * texto na camada do sistema.
 */
import { CATALOGO, SISTEMAS, TIPOS, type Prim } from '../engine/catalogo'
import type { Analise } from '../engine/analise'
import { FATOR_UNIDADE, type Projeto } from '../engine/tipos'
import { transformar } from './simbolos'

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Altura das maiúsculas da Arial em relação ao corpo da fonte. */
const ALTURA_MAIUSCULA = 0.716

export type Formato = 'dwg' | 'dxf'

export async function exportarCad(p: Projeto, a: Analise, formato: Formato, comBase: boolean): Promise<Blob> {
  const A: any = await import('@node-projects/acad-ts')
  const k = p.base ? FATOR_UNIDADE[p.base.unidade] : 1 // unidades do desenho por metro
  const doc = new A.CadDocument()
  const cab = doc.header
  cab.version = A.ACadVersion.AC1015
  cab.codePage = 'ANSI_1252'
  cab.insUnits = p.base ? { mm: 4, cm: 5, m: 6 }[p.base.unidade] : 6
  const estilo = doc.textStyles.get('Standard')
  estilo.filename = 'arial.ttf'

  const camadas = new Map<string, any>()
  const camada = (nome: string, cor = 7) => {
    let l = camadas.get(nome)
    if (!l) {
      l = new A.Layer(nome)
      l.color = new A.Color(cor)
      doc.layers.add(l)
      camadas.set(nome, l)
    }
    return l
  }
  const xyz = (x: number, y: number) => new A.XYZ(x * k, y * k, 0)

  /** Entidades de primitivas (já em metros absolutos ou locais). */
  const entidades = (prims: Prim[], lay: any, escala = k): any[] => {
    const out: any[] = []
    for (const q of prims) {
      let e: any
      if (q.t === 'l') {
        if (q.cheio && q.p.length >= 6) {
          e = new A.Solid()
          const v = (i: number) => new A.XYZ(q.p[i] * escala, q.p[i + 1] * escala, 0)
          e.firstCorner = v(0)
          e.secondCorner = v(2)
          e.thirdCorner = v(4)
          e.fourthCorner = q.p.length >= 8 ? v(6) : v(4)
        } else {
          const pts = []
          for (let i = 0; i < q.p.length; i += 2) pts.push(new A.XY(q.p[i] * escala, q.p[i + 1] * escala))
          e = new A.LwPolyline(pts)
          e.isClosed = !!q.f
        }
      } else if (q.t === 'c') {
        e = new A.Circle()
        e.center = new A.XYZ(q.x * escala, q.y * escala, 0)
        e.radius = q.r * escala
      } else {
        e = texto(q.s, q.x * escala, q.y * escala, q.h * escala, 0, true)
      }
      e.layer = lay
      out.push(e)
    }
    return out
  }

  /** Texto alinhado à esquerda na linha de base (o AutoCAD abre sem regenerar). */
  const texto = (s: string, x: number, y: number, h: number, rotGraus: number, centrado: boolean) => {
    const t = new A.TextEntity()
    t.value = s
    t.height = h * ALTURA_MAIUSCULA
    const w = s.length * h * 0.56
    const r = (rotGraus * Math.PI) / 180
    const dx = centrado ? -w / 2 : 0
    const dy = centrado ? -0.36 * h : 0
    const ix = x + dx * Math.cos(r) - dy * Math.sin(r)
    const iy = y + dx * Math.sin(r) + dy * Math.cos(r)
    t.rotation = r
    t.insertPoint = new A.XYZ(ix, iy, 0)
    t.alignmentPoint = new A.XYZ(ix, iy, 0)
    return t
  }

  // ---- arquitetura (opcional) ----
  if (comBase && p.base) {
    const lays = p.base.camadas.map((c) => camada(c.nome, 8))
    for (const e of p.base.entidades) {
      if (!p.base.camadas[e.c]?.visivel) continue
      let ent: any
      if (e.t === 'l' || e.t === 'h') {
        const pts = []
        for (let i = 0; i < e.p.length; i += 2) pts.push(new A.XY(e.p[i] * k, e.p[i + 1] * k))
        ent = new A.LwPolyline(pts)
        ent.isClosed = e.t === 'h' || !!(e as { f?: 1 }).f
      } else if (e.t === 'c') {
        ent = new A.Circle()
        ent.center = xyz(e.x, e.y)
        ent.radius = e.r * k
      } else {
        ent = texto(e.s, e.x * k, e.y * k, e.h * k / ALTURA_MAIUSCULA, e.r, false)
      }
      ent.layer = lays[e.c]
      doc.modelSpace.entities.add(ent)
    }
  }

  // ---- blocos dos símbolos ----
  const blocos = new Map<string, any>()
  const bloco = (tipo: string) => {
    let b = blocos.get(tipo)
    if (!b) {
      const t = TIPOS[tipo]
      b = new A.BlockRecord(`PPCI_${tipo.toUpperCase()}`)
      doc.blockRecords.add(b)
      const lay = camada('0')
      for (const e of entidades(t.simbolo, lay)) b.entities.add(e)
      blocos.set(tipo, b)
    }
    return b
  }

  for (const el of p.elementos) {
    const t = TIPOS[el.tipo]
    if (!t) continue
    const s = SISTEMAS[t.sistema]
    const lay = camada(s.camada, s.cor)
    const ins = new A.Insert(bloco(el.tipo))
    ins.insertPoint = xyz(el.x, el.y)
    ins.rotation = (el.rot * Math.PI) / 180
    ins.layer = lay
    doc.modelSpace.entities.add(ins)
    const [lx, ly] = transformar({ x: el.x, y: el.y, rot: 0 }, 0, -0.45)
    const tx = texto(a.rotulos.get(el.id) ?? '', lx * k, ly * k, 0.15 * k, 0, true)
    tx.layer = camada(`${s.camada}-TXT`, s.cor)
    doc.modelSpace.entities.add(tx)
  }

  // ---- rotas de fuga ----
  if (p.rotas.length) {
    const lay = camada('PCI-ROTA', 6)
    for (const r of p.rotas) {
      const pl = new A.LwPolyline(r.pts.map(([x, y]) => new A.XY(x * k, y * k)))
      pl.layer = lay
      doc.modelSpace.entities.add(pl)
    }
    for (const rr of a.rotas) {
      const r = p.rotas.find((x) => x.id === rr.id)!
      const [x, y] = r.pts[r.pts.length - 1]
      const t = texto(`${rr.nome}: ${rr.comprimento.toFixed(2).replace('.', ',')} m`, (x + 0.3) * k, (y + 0.3) * k, 0.15 * k, 0, false)
      t.layer = lay
      doc.modelSpace.entities.add(t)
    }
  }

  // ---- legenda à direita do desenho ----
  const usados = CATALOGO.filter((t) => p.elementos.some((e) => e.tipo === t.id))
  if (usados.length) {
    const lim = p.base?.limites ?? limitesElementos(p)
    const x0 = lim.x1 + 2
    let y = lim.y1 - 1
    const lay = camada('PCI-LEGENDA', 7)
    const tit = texto('LEGENDA - PREVENÇÃO E COMBATE A INCÊNDIO', x0 * k, y * k, 0.25 * k, 0, false)
    tit.layer = lay
    doc.modelSpace.entities.add(tit)
    y -= 0.9
    for (const t of usados) {
      const ins = new A.Insert(bloco(t.id))
      ins.insertPoint = xyz(x0 + 0.4, y)
      ins.layer = camada(SISTEMAS[t.sistema].camada, SISTEMAS[t.sistema].cor)
      doc.modelSpace.entities.add(ins)
      const n = p.elementos.filter((e) => e.tipo === t.id).length
      const tx = texto(`${t.nome} (${n} ${t.unidade})`, (x0 + 1.1) * k, (y - 0.07) * k, 0.18 * k, 0, false)
      tx.layer = lay
      doc.modelSpace.entities.add(tx)
      y -= 0.8
    }
  }

  if (formato === 'dwg') {
    const bytes = A.DwgWriter.writeToBuffer(doc)
    return new Blob([new Uint8Array(bytes)], { type: 'application/acad' })
  }
  const partes: string[] = []
  A.DxfWriter.writeToStream({ write: (s: string) => partes.push(s) }, doc, false)
  return new Blob(partes, { type: 'application/dxf' })
}

function limitesElementos(p: Projeto) {
  const xs = p.elementos.map((e) => e.x)
  const ys = p.elementos.map((e) => e.y)
  return xs.length ? { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) } : { x0: 0, y0: 0, x1: 0, y1: 0 }
}
