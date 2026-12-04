/**
 * Aba Planta baixa: a arquitetura importada (DWG/DXF) como fundo e os
 * elementos de prevenção por cima, editáveis. Inserir, mover, girar ou
 * apagar um elemento atualiza na hora o memorial e o orçamento.
 *
 * O fundo é desenhado num <canvas> (rápido mesmo com plantas grandes) e os
 * elementos num <svg> sobreposto. Coordenadas do desenho em metros.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CATALOGO, ORDEM_SISTEMAS, SISTEMAS, TIPOS, type Prim } from '../engine/catalogo'
import { fmt, comprimento } from '../engine/analise'
import { exportarCad, type Formato } from '../cad/exportar'
import { colocar, raioSimbolo } from '../cad/simbolos'
import type { Base, Projeto } from '../engine/tipos'
import { novoId } from '../engine/tipos'
import { baixarArquivo } from './arquivo'
import { useAnalise } from './calculo'
import DialogoImportar from './DialogoImportar'
import { processar } from './acaoProcessar'
import { PainelPlanta } from './PainelPlanta'
import { useProjeto } from './store'

/** Cores ACI na tela (fundo claro). */
export const COR_ACI: Record<number, string> = {
  1: '#d1342f',
  2: '#b58900',
  3: '#2b8a3e',
  4: '#0b8fa8',
  5: '#1d6fd8',
  6: '#b0207a',
  7: '#18212c',
  30: '#d9730d',
}
export const corDoTipo = (tipo: string) => COR_ACI[SISTEMAS[TIPOS[tipo]?.sistema]?.cor ?? 7] ?? '#18212c'

type Vista = { s: number; tx: number; ty: number }

/** Símbolo em SVG (prévia da paleta e legenda). */
export function IconeSimbolo({ tipo, tam = 30 }: { tipo: string; tam?: number }) {
  const t = TIPOS[tipo]
  const r = raioSimbolo(t.simbolo) * 1.1
  const s = tam / (2 * r)
  return (
    <svg width={tam} height={tam} viewBox={`0 0 ${tam} ${tam}`} aria-hidden="true">
      <g transform={`translate(${tam / 2} ${tam / 2})`}>
        <Prims prims={t.simbolo} X={(x) => x * s} Y={(y) => -y * s} s={s} cor={corDoTipo(tipo)} />
      </g>
    </svg>
  )
}

function Prims({ prims, X, Y, s, cor, largura = 1.4 }: { prims: Prim[]; X: (x: number) => number; Y: (y: number) => number; s: number; cor: string; largura?: number }) {
  return (
    <>
      {prims.map((q, i) => {
        if (q.t === 'l') {
          const pts: string[] = []
          for (let k = 0; k < q.p.length; k += 2) pts.push(`${X(q.p[k]).toFixed(1)},${Y(q.p[k + 1]).toFixed(1)}`)
          return q.f ? (
            <polygon key={i} points={pts.join(' ')} fill={q.cheio ? cor : '#fff'} fillOpacity={q.cheio ? 1 : 0.85} stroke={cor} strokeWidth={largura} />
          ) : (
            <polyline key={i} points={pts.join(' ')} fill="none" stroke={cor} strokeWidth={largura} />
          )
        }
        if (q.t === 'c') return <circle key={i} cx={X(q.x)} cy={Y(q.y)} r={q.r * s} fill={q.cheio ? cor : '#fff'} fillOpacity={0.85} stroke={cor} strokeWidth={largura} />
        const px = q.h * s
        if (px < 4) return null
        return (
          <text key={i} x={X(q.x)} y={Y(q.y)} fontSize={px} fill={cor} textAnchor="middle" dominantBaseline="central" fontWeight={600}>
            {q.s}
          </text>
        )
      })}
    </>
  )
}

/** Caminhos do fundo por camada (montados uma vez por base). */
function prepararBase(b: Base) {
  const traco = b.camadas.map(() => new Path2D())
  const cheio = b.camadas.map(() => new Path2D())
  const textos: { c: number; x: number; y: number; h: number; s: string; r: number }[] = []
  for (const e of b.entidades) {
    if (e.t === 'l') {
      const pa = traco[e.c]
      pa.moveTo(e.p[0], e.p[1])
      for (let i = 2; i < e.p.length; i += 2) pa.lineTo(e.p[i], e.p[i + 1])
      if (e.f) pa.closePath()
    } else if (e.t === 'h') {
      const pa = cheio[e.c]
      pa.moveTo(e.p[0], e.p[1])
      for (let i = 2; i < e.p.length; i += 2) pa.lineTo(e.p[i], e.p[i + 1])
      pa.closePath()
    } else if (e.t === 'c') {
      traco[e.c].moveTo(e.x + e.r, e.y)
      traco[e.c].arc(e.x, e.y, e.r, 0, 2 * Math.PI)
    } else textos.push(e)
  }
  return { traco, cheio, textos }
}

function limitesProjeto(p: Projeto) {
  // depois de processar: enquadra a edificação (a prancha pode ter cortes e fachadas ao lado)
  if (p.base && p.processamento?.ambientes.length) {
    const pts = [...p.processamento.ambientes.map((a) => [a.x, a.y]), ...p.elementos.map((e) => [e.x, e.y])]
    const xs = pts.map((q) => q[0])
    const ys = pts.map((q) => q[1])
    return { x0: Math.min(...xs) - 5, y0: Math.min(...ys) - 5, x1: Math.max(...xs) + 5, y1: Math.max(...ys) + 5 }
  }
  if (p.base) return p.base.limites
  const xs = [...p.elementos.map((e) => e.x), ...p.rotas.flatMap((r) => r.pts.map((q) => q[0]))]
  const ys = [...p.elementos.map((e) => e.y), ...p.rotas.flatMap((r) => r.pts.map((q) => q[1]))]
  if (!xs.length) return { x0: 0, y0: 0, x1: 30, y1: 20 }
  return { x0: Math.min(...xs) - 3, y0: Math.min(...ys) - 3, x1: Math.max(...xs) + 3, y1: Math.max(...ys) + 3 }
}

export default function Planta({ ativa }: { ativa: boolean }) {
  const projeto = useProjeto((s) => s.projeto)
  const carga = useProjeto((s) => s.carga)
  const { ferramenta, tipoInserir, rotInserir, selecao } = useProjeto()
  const { setFerramenta, setRotInserir, setSelecao, inserir, moverElementos, removerSelecao, alterar, setMensagem } = useProjeto()
  const analise = useAnalise()
  const [importar, setImportar] = useState(false)
  const [exportando, setExportando] = useState(false)
  const processando = useProjeto((s) => s.processando)
  const [verAmbientes, setVerAmbientes] = useState(true)

  const caixa = useRef<HTMLDivElement>(null)
  const tela = useRef<HTMLCanvasElement>(null)
  const [tam, setTam] = useState({ w: 800, h: 600 })
  const [vista, setVista] = useState<Vista | null>(null)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const [rotaTemp, setRotaTemp] = useState<[number, number][]>([])
  const arraste = useRef<{ modo: 'pan' | 'mover'; x: number; y: number; v: Vista; wx: number; wy: number; chave: string; moveu: boolean } | null>(null)

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setTam({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const ajustar = useCallback((): Vista => {
    const l = limitesProjeto(projeto)
    const w = Math.max(l.x1 - l.x0, 1)
    const h = Math.max(l.y1 - l.y0, 1)
    const s = Math.min((tam.w - 40) / w, (tam.h - 40) / h)
    return { s, tx: tam.w / 2 - ((l.x0 + l.x1) / 2) * s, ty: tam.h / 2 + ((l.y0 + l.y1) / 2) * s }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projeto.base?.limites, projeto.processamento?.em, tam])
  // enquadra ao abrir projeto, ao importar planta e ao redimensionar até o usuário mexer
  const interagiu = useRef(false)
  useEffect(() => {
    interagiu.current = false
  }, [carga, projeto.base?.entidades, projeto.processamento?.em])
  useEffect(() => {
    if (!interagiu.current && ativa) setVista(ajustar())
  }, [ajustar, ativa])
  const v = vista ?? ajustar()
  // testes automatizados (somente em desenvolvimento): vista atual e ajuste da vista
  if (import.meta.env.DEV) Object.assign(window, { __vista: v, __setVista: (x: Vista) => ((interagiu.current = true), setVista(x)) })

  // ---------- fundo (canvas) ----------
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fundo = useMemo(() => (projeto.base ? prepararBase(projeto.base) : null), [projeto.base?.entidades])
  useEffect(() => {
    const cv = tela.current
    if (!cv || !ativa) return
    const dpr = window.devicePixelRatio || 1
    cv.width = Math.round(tam.w * dpr)
    cv.height = Math.round(tam.h * dpr)
    const ctx = cv.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#fbfbfa'
    ctx.fillRect(0, 0, cv.width, cv.height)
    if (!fundo || !projeto.base) return
    ctx.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * v.tx, dpr * v.ty)
    ctx.lineWidth = 0.9 / v.s
    ctx.lineJoin = 'round'
    projeto.base.camadas.forEach((c, i) => {
      if (!c.visivel) return
      ctx.fillStyle = '#c3c8cf'
      ctx.fill(fundo.cheio[i])
      ctx.strokeStyle = '#7b828c'
      ctx.stroke(fundo.traco[i])
    })
    ctx.fillStyle = '#5b6370'
    for (const t of fundo.textos) {
      const px = t.h * v.s
      if (px < 5 || !projeto.base.camadas[t.c].visivel) continue
      const sx = t.x * v.s + v.tx
      const sy = -t.y * v.s + v.ty
      if (sx < -400 || sx > tam.w + 400 || sy < -100 || sy > tam.h + 100) continue
      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, dpr * sx, dpr * sy)
      ctx.rotate((-t.r * Math.PI) / 180)
      ctx.font = `${px}px Arial, Helvetica, sans-serif`
      ctx.fillText(t.s, 0, 0)
      ctx.restore()
    }
  }, [fundo, projeto.base, v, tam, ativa])

  // ---------- coordenadas ----------
  const X = (x: number) => x * v.s + v.tx
  const Y = (y: number) => -y * v.s + v.ty
  const paraDesenho = (ev: { clientX: number; clientY: number }) => {
    const r = caixa.current!.getBoundingClientRect()
    return { x: (ev.clientX - r.left - v.tx) / v.s, y: -(ev.clientY - r.top - v.ty) / v.s }
  }
  /** símbolos nunca menores que ~16 px na tela (legíveis com a planta inteira) */
  const escalaSimb = (prims: Prim[]) => Math.max(1, 16 / (raioSimbolo(prims) * 2 * v.s))

  const tolerancia = 9 / v.s
  const acharElemento = (x: number, y: number) => {
    for (let i = projeto.elementos.length - 1; i >= 0; i--) {
      const e = projeto.elementos[i]
      const t = TIPOS[e.tipo]
      if (!t) continue
      const r = raioSimbolo(t.simbolo) * escalaSimb(t.simbolo)
      if (Math.hypot(e.x - x, e.y - y) <= r + tolerancia * 0.3) return e.id
    }
    for (const r of projeto.rotas)
      for (let i = 1; i < r.pts.length; i++) if (distSeg(x, y, r.pts[i - 1], r.pts[i]) <= tolerancia) return r.id
    return null
  }

  const ortho = (p: { x: number; y: number }, ev: { shiftKey: boolean }) => {
    if (!ev.shiftKey || !rotaTemp.length) return p
    const [lx, ly] = rotaTemp[rotaTemp.length - 1]
    return Math.abs(p.x - lx) > Math.abs(p.y - ly) ? { x: p.x, y: ly } : { x: lx, y: p.y }
  }

  const concluirRota = () => {
    if (rotaTemp.length >= 2) {
      const id = novoId()
      alterar((p) => ({ ...p, rotas: [...p.rotas, { id, pts: rotaTemp }] }))
      setSelecao([id])
    }
    setRotaTemp([])
  }

  // ---------- teclado ----------
  useEffect(() => {
    if (!ativa) return
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(alvo.tagName) || e.ctrlKey || e.metaKey) return
      if (e.key === 'Escape') {
        setRotaTemp([])
        setFerramenta('selecionar')
      } else if (e.key === 'Enter' && ferramenta === 'rota') concluirRota()
      else if ((e.key === 'Delete' || e.key === 'Backspace') && ferramenta === 'rota' && rotaTemp.length) setRotaTemp(rotaTemp.slice(0, -1))
      else if (e.key === 'Delete' || e.key === 'Backspace') removerSelecao()
      else if (e.key.toLowerCase() === 'r') {
        if (ferramenta === 'inserir') setRotInserir(rotInserir + 90)
        else if (selecao.length) {
          const sel = new Set(selecao)
          alterar((p) => ({ ...p, elementos: p.elementos.map((x) => (sel.has(x.id) ? { ...x, rot: (x.rot + 90) % 360, auto: false } : x)) }))
        }
      } else if (e.key.toLowerCase() === 's') setFerramenta('selecionar')
      else if (e.key.toLowerCase() === 'f') setFerramenta('rota')
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  async function exportar(formato: Formato, comBase: boolean) {
    setExportando(true)
    try {
      const blob = await exportarCad(projeto, analise, formato, comBase)
      baixarArquivo(`${projeto.nome || 'projeto'} - PPCI${comBase ? ' completo' : ''}.${formato}`, blob)
    } catch (e) {
      setMensagem(`Não foi possível gerar o ${formato.toUpperCase()}: ${(e as Error).message}`)
    } finally {
      setExportando(false)
    }
  }

  // ---------- desenho dos elementos ----------
  const sel = new Set(selecao)
  const desenhos = projeto.elementos.map((e) => {
    const t = TIPOS[e.tipo]
    if (!t) return null
    const k = escalaSimb(t.simbolo)
    const cor = corDoTipo(e.tipo)
    const prims = colocar(t.simbolo, e, k)
    const rot = analise.rotulos.get(e.id)
    const r = raioSimbolo(t.simbolo) * k
    const fonte = Math.max(10, Math.min(14, 0.16 * v.s))
    return (
      <g key={e.id} className="elemento">
        {sel.has(e.id) && <circle cx={X(e.x)} cy={Y(e.y)} r={r * v.s + 6} className="halo" />}
        <Prims prims={prims} X={X} Y={Y} s={v.s} cor={cor} />
        {rot && v.s * r > 5 && (
          <text x={X(e.x)} y={Y(e.y) + r * v.s + fonte + 1} fontSize={fonte} className="rotulo-el" fill={cor} textAnchor="middle">
            {rot}
          </text>
        )}
      </g>
    )
  })
  const rotaPts = (pts: [number, number][]) => pts.map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')
  const tipoPrev = ferramenta === 'inserir' && tipoInserir ? TIPOS[tipoInserir] : null

  const dica =
    ferramenta === 'inserir' && tipoPrev
      ? `Clique para inserir: ${tipoPrev.nome}. R gira 90° (agora ${rotInserir}°). Esc termina.`
      : ferramenta === 'rota'
        ? rotaTemp.length
          ? `Rota: ${fmt(comprimento(cursor ? [...rotaTemp, [cursor.x, cursor.y]] : rotaTemp))} m. Clique para continuar, Enter ou duplo clique para concluir, Shift trava na horizontal/vertical, Esc cancela.`
          : 'Rota de fuga: clique no ponto mais distante e siga até a saída.'
        : projeto.base || projeto.elementos.length
          ? 'Clique num elemento para selecionar; arraste para mover. Delete apaga, R gira. Roda do mouse aproxima; arraste o fundo para mover a vista.'
          : null

  return (
    <div className="planta-editor">
      <aside className="paleta" aria-label="Elementos de prevenção">
        <div className="paleta-ferr">
          <button className={ferramenta === 'selecionar' ? 'ativo' : ''} onClick={() => setFerramenta('selecionar')} title="Selecionar e mover (S)">
            ➚ Selecionar
          </button>
          <button className={ferramenta === 'rota' ? 'ativo' : ''} onClick={() => setFerramenta('rota')} title="Desenhar rota de fuga (F)">
            ⤳ Rota de fuga
          </button>
        </div>
        {ORDEM_SISTEMAS.map((s) => {
          const tipos = CATALOGO.filter((t) => t.sistema === s)
          const item = analise.sistemas.find((x) => x.sistema === s)?.item
          return (
            <div key={s} className="paleta-grupo">
              <h4>
                {SISTEMAS[s].nome}
                {item && <span className={`mini ${item.status}`}>{item.status === 'exigido' ? 'exigido' : item.status === 'verificar' ? 'verificar' : 'não exigido'}</span>}
              </h4>
              {tipos.map((t) => (
                <button
                  key={t.id}
                  className={`paleta-item${ferramenta === 'inserir' && tipoInserir === t.id ? ' ativo' : ''}`}
                  onClick={() => setFerramenta('inserir', t.id)}
                  title={`Inserir ${t.nome}`}
                >
                  <IconeSimbolo tipo={t.id} tam={26} />
                  <span>{t.nome}</span>
                  <b>{projeto.elementos.filter((e) => e.tipo === t.id).length || ''}</b>
                </button>
              ))}
            </div>
          )
        })}
      </aside>

      <div className="planta-centro">
        <div className="barra-planta">
          <button className="primario" onClick={() => setImportar(true)}>
            {projeto.base ? 'Trocar planta…' : 'Importar planta (DWG/DXF)…'}
          </button>
          <button
            className="primario processar"
            disabled={!projeto.base || processando}
            onClick={() => processar()}
            title="Gera automaticamente extintores, iluminação, sinalização, alarme, rota de fuga… conforme as exigências (substitui o que foi gerado antes e não foi ajustado à mão)"
          >
            {processando ? 'Processando…' : '⚙ Processar'}
          </button>
          {projeto.processamento && (
            <label className="chk" title="Mostra os ambientes e saídas reconhecidos no processamento">
              <input type="checkbox" checked={verAmbientes} onChange={(e) => setVerAmbientes(e.target.checked)} /> ambientes
            </label>
          )}
          <span className="sep" />
          <button disabled={exportando || (!projeto.elementos.length && !projeto.rotas.length)} onClick={() => exportar('dwg', false)} title="Só as camadas de prevenção, nas coordenadas da arquitetura">
            DWG prevenção
          </button>
          <button disabled={exportando || !projeto.base} onClick={() => exportar('dwg', true)} title="Arquitetura + prevenção num só arquivo">
            DWG completo
          </button>
          <button disabled={exportando || (!projeto.elementos.length && !projeto.base)} onClick={() => exportar('dxf', true)} title="Arquitetura + prevenção em DXF">
            DXF completo
          </button>
          <span className="espaco" />
          {projeto.base && <span className="nota">{projeto.base.arquivo} · unidade {projeto.base.unidade}</span>}
          <button
            onClick={() => {
              interagiu.current = false
              setVista(ajustar())
            }}
          >
            Ajustar à tela
          </button>
        </div>
        <div className="editor" ref={caixa}>
          <canvas ref={tela} style={{ width: tam.w, height: tam.h }} />
          <svg
            width={tam.w}
            height={tam.h}
            className={`ferr-${ferramenta}`}
            onContextMenu={(ev) => {
              ev.preventDefault()
              if (ferramenta === 'rota') concluirRota()
              else setFerramenta('selecionar')
            }}
            onWheel={(ev) => {
              const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect()
              const mx = ev.clientX - r.left
              const my = ev.clientY - r.top
              interagiu.current = true
              const f = ev.deltaY > 0 ? 1 / 1.2 : 1.2
              setVista({ s: v.s * f, tx: mx - (mx - v.tx) * f, ty: my - (my - v.ty) * f })
            }}
            onDoubleClick={() => ferramenta === 'rota' && concluirRota()}
            onPointerDown={(ev) => {
              if (ev.button === 2) return
              ;(ev.currentTarget as Element).setPointerCapture?.(ev.pointerId)
              interagiu.current = true
              const p = paraDesenho(ev)
              const pan = { modo: 'pan' as const, x: ev.clientX, y: ev.clientY, v, wx: p.x, wy: p.y, chave: '', moveu: false }
              if (ev.button === 1) {
                arraste.current = pan
                return
              }
              if (ferramenta === 'inserir' && tipoInserir) {
                const id = inserir({ tipo: tipoInserir, x: p.x, y: p.y, rot: rotInserir })
                setSelecao([id])
                return
              }
              if (ferramenta === 'rota') {
                if (ev.detail > 1) return
                const q = ortho(p, ev)
                setRotaTemp([...rotaTemp, [q.x, q.y]])
                return
              }
              const id = acharElemento(p.x, p.y)
              if (id) {
                const nova = ev.shiftKey ? (sel.has(id) ? selecao.filter((x) => x !== id) : [...selecao, id]) : sel.has(id) ? selecao : [id]
                setSelecao(nova)
                arraste.current = { ...pan, modo: 'mover', chave: `mover-${novoId()}` }
              } else arraste.current = pan
            }}
            onPointerMove={(ev) => {
              const p = paraDesenho(ev)
              setCursor(ferramenta === 'rota' ? ortho(p, ev) : p)
              const a = arraste.current
              if (!a) return
              if (Math.abs(ev.clientX - a.x) + Math.abs(ev.clientY - a.y) > 3) a.moveu = true
              if (a.modo === 'pan') setVista({ ...a.v, tx: a.v.tx + ev.clientX - a.x, ty: a.v.ty + ev.clientY - a.y })
              else if (a.moveu) {
                moverElementos(useProjeto.getState().selecao, p.x - a.wx, p.y - a.wy, a.chave)
                a.wx = p.x
                a.wy = p.y
              }
            }}
            onPointerUp={() => {
              const a = arraste.current
              if (a && a.modo === 'pan' && !a.moveu && ferramenta === 'selecionar') setSelecao([])
              arraste.current = null
            }}
            onPointerLeave={() => setCursor(null)}
          >
            {projeto.rotas.map((r) => {
              const c = analise.rotas.find((x) => x.id === r.id)
              const [lx, ly] = r.pts[r.pts.length - 1]
              return (
                <g key={r.id}>
                  {sel.has(r.id) && <polyline points={rotaPts(r.pts)} className="halo-rota" />}
                  <polyline points={rotaPts(r.pts)} className="rota" />
                  <circle cx={X(r.pts[0][0])} cy={Y(r.pts[0][1])} r={4} className="rota-ini" />
                  {c && (
                    <text x={X(lx) + 8} y={Y(ly) - 8} className="rota-txt">
                      {c.nome}: {fmt(c.comprimento)} m
                    </text>
                  )}
                </g>
              )
            })}
            {verAmbientes && projeto.processamento && (
              <g className="ambientes" pointerEvents="none">
                {projeto.processamento.ambientes.map((a, i) => (
                  <text key={i} x={X(a.x)} y={Y(a.y)} textAnchor="middle">
                    <tspan x={X(a.x)}>{a.nome}</tspan>
                    <tspan x={X(a.x)} dy="1.2em">
                      {fmt(a.area)} m²
                    </tspan>
                  </text>
                ))}
                {projeto.processamento.saidas.map((s, i) => (
                  <g key={'s' + i}>
                    <circle cx={X(s.x)} cy={Y(s.y)} r={Math.max(6, (s.largura / 2) * v.s)} className="saida-det" />
                    <text x={X(s.x)} y={Y(s.y) + Math.max(6, (s.largura / 2) * v.s) + 12} textAnchor="middle" className="saida-txt">
                      saída {fmt(s.largura)} m
                    </text>
                  </g>
                ))}
              </g>
            )}
            {desenhos}
            {ferramenta === 'rota' && rotaTemp.length > 0 && <polyline points={rotaPts(cursor ? [...rotaTemp, [cursor.x, cursor.y]] : rotaTemp)} className="rota temp" />}
            {tipoPrev && cursor && (
              <g opacity={0.55} pointerEvents="none">
                <Prims prims={colocar(tipoPrev.simbolo, { x: cursor.x, y: cursor.y, rot: rotInserir }, escalaSimb(tipoPrev.simbolo))} X={X} Y={Y} s={v.s} cor={corDoTipo(tipoPrev.id)} />
              </g>
            )}
          </svg>
          {!projeto.base && !projeto.elementos.length && (
            <div className="vazio-planta">
              <p>Importe a planta de arquitetura em DWG ou DXF (do AutoCAD, sem padrão de camadas) e clique em <b>Processar</b>: o programa distribui os elementos exigidos e já monta o memorial e o orçamento.</p>
              <button className="primario" onClick={() => setImportar(true)}>
                Importar planta…
              </button>
              <p className="nota">Também dá para inserir elementos sem planta, num quadro em branco (escolha um elemento à esquerda).</p>
            </div>
          )}
          {dica && <div className="dica">{dica}</div>}
          {cursor && (
            <div className="coords">
              x {fmt(cursor.x)} · y {fmt(cursor.y)} m
            </div>
          )}
        </div>
      </div>

      <PainelPlanta />
      {importar && <DialogoImportar aoFechar={() => setImportar(false)} />}
    </div>
  )
}

function distSeg(x: number, y: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
}
