/** Painel à direita da planta: propriedades da seleção, verificações e camadas. */
import { useState } from 'react'
import { CATALOGO, SISTEMAS, TIPOS } from '../engine/catalogo'
import { fmt } from '../engine/analise'
import { useAnalise } from './calculo'
import { CampoNum } from './campos'
import { IconeSimbolo } from './Planta'
import { useProjeto } from './store'

export function PainelPlanta() {
  const selecao = useProjeto((s) => s.selecao)
  return <aside className="painel">{selecao.length === 1 ? <Propriedades id={selecao[0]} /> : selecao.length > 1 ? <Varios n={selecao.length} /> : <Geral />}</aside>
}

function Varios({ n }: { n: number }) {
  const { removerSelecao, setSelecao } = useProjeto()
  return (
    <>
      <h2>{n} elementos selecionados</h2>
      <p className="sub">Arraste para mover todos juntos; R gira 90°.</p>
      <div className="acoes">
        <button className="perigo" onClick={removerSelecao}>
          Apagar ({n})
        </button>
        <button onClick={() => setSelecao([])}>Limpar seleção</button>
      </div>
    </>
  )
}

function Propriedades({ id }: { id: string }) {
  const p = useProjeto((s) => s.projeto)
  const { alterar, removerSelecao, setSelecao } = useProjeto()
  const a = useAnalise()
  const el = p.elementos.find((e) => e.id === id)
  const rota = p.rotas.find((r) => r.id === id)
  if (rota) {
    const c = a.rotas.find((r) => r.id === id)
    return (
      <>
        <h2>
          Rota de fuga
          <button className="fechar" onClick={() => setSelecao([])} aria-label="Fechar">
            ×
          </button>
        </h2>
        <div className="linha">
          <span>Nome</span>
          <input value={rota.nome ?? ''} placeholder={c?.nome} onChange={(e) => alterar((x) => ({ ...x, rotas: x.rotas.map((r) => (r.id === id ? { ...r, nome: e.target.value, auto: false } : r)) }), `rn-${id}`)} />
        </div>
        <div className="resumo">
          <div className="valor">
            <span>Comprimento</span>
            <b>{fmt(c?.comprimento ?? 0)} m</b>
          </div>
          <div className="valor">
            <span>Vértices</span>
            <b>{rota.pts.length}</b>
          </div>
        </div>
        <p className="nota">Compare com a distância máxima a percorrer da IN 9 (Tabela 8), conforme ocupação, número de saídas e sistemas instalados.</p>
        <div className="acoes">
          <button className="perigo" onClick={removerSelecao}>
            Apagar rota
          </button>
        </div>
      </>
    )
  }
  if (!el) return <Geral />
  const t = TIPOS[el.tipo]
  const set = (m: Partial<typeof el>, g?: string) => alterar((x) => ({ ...x, elementos: x.elementos.map((e) => (e.id === id ? { ...e, ...m, auto: false } : e)) }), g)
  return (
    <>
      <h2>
        {a.rotulos.get(id)}
        <button className="fechar" onClick={() => setSelecao([])} aria-label="Fechar">
          ×
        </button>
      </h2>
      <p className="sub">
        {SISTEMAS[t.sistema].nome} · {SISTEMAS[t.sistema].in}
        {el.auto && ' · gerado pelo processamento'}
      </p>
      <div className="linha">
        <span>Tipo</span>
        <select value={el.tipo} onChange={(e) => set({ tipo: e.target.value })}>
          {CATALOGO.filter((c) => c.sistema === t.sistema).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="linha">
        <span>Identificação</span>
        <input value={el.rotulo ?? ''} placeholder="automática" onChange={(e) => set({ rotulo: e.target.value }, `rot-${id}`)} />
      </div>
      <div className="linha">
        <span>Rotação (graus)</span>
        <CampoNum valor={el.rot} aoMudar={(v) => set({ rot: (((v ?? 0) % 360) + 360) % 360 }, `g-${id}`)} />
      </div>
      <div className="linha">
        <span>X (m)</span>
        <CampoNum valor={Math.round(el.x * 100) / 100} aoMudar={(v) => v != null && set({ x: v }, `x-${id}`)} />
      </div>
      <div className="linha">
        <span>Y (m)</span>
        <CampoNum valor={Math.round(el.y * 100) / 100} aoMudar={(v) => v != null && set({ y: v }, `y-${id}`)} />
      </div>
      <label className="campo">
        <span>Observação (vai para o memorial)</span>
        <textarea rows={2} value={el.obs ?? ''} onChange={(e) => set({ obs: e.target.value }, `o-${id}`)} />
      </label>
      <p className="nota">Especificação: {t.especificacao}.</p>
      <div className="acoes">
        <button className="perigo" onClick={removerSelecao}>
          Apagar
        </button>
        <button onClick={() => set({ rot: (el.rot + 90) % 360 })}>Girar 90°</button>
      </div>
    </>
  )
}

function Geral() {
  const p = useProjeto((s) => s.projeto)
  const { alterar, setSelecao } = useProjeto()
  const a = useAnalise()
  const [verCamadas, setVerCamadas] = useState(false)
  return (
    <>
      <h2>Verificações</h2>
      {a.avisos.length ? (
        <ul className="avisos">
          {a.avisos.map((x, i) => (
            <li key={i} className={`av-${x.nivel}`} onClick={() => x.ids && setSelecao(x.ids)} style={{ cursor: x.ids ? 'pointer' : undefined }}>
              {x.texto}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ok-msg">Nenhuma pendência encontrada nas verificações automáticas.</p>
      )}

      {p.processamento && (
        <>
          <h3>Processamento automático</h3>
          <p className="nota">
            {new Date(p.processamento.em).toLocaleString('pt-BR')} · área livre reconhecida {fmt(p.processamento.areaDetectada)} m² · paredes nas camadas{' '}
            {p.processamento.camadasParede.join(', ') || '—'}
          </p>
          <ul className="avisos proc">
            {p.processamento.notas.map((n, i) => (
              <li key={i} className="av-info">
                {n}
              </li>
            ))}
          </ul>
          <p className="nota">
            Ao processar de novo, os elementos gerados pelo programa são refeitos; os que você inseriu, moveu ou editou ficam como estão.
          </p>
        </>
      )}

      <h3>Quantidades</h3>
      {a.sistemas.filter((s) => s.total).length ? (
        <table className="qtd">
          <tbody>
            {a.sistemas
              .filter((s) => s.total)
              .flatMap((s) =>
                s.tipos.map((q) => (
                  <tr key={q.tipo}>
                    <td>
                      <IconeSimbolo tipo={q.tipo} tam={20} />
                    </td>
                    <td>{TIPOS[q.tipo].nome}</td>
                    <td className="n">{q.qtd}</td>
                  </tr>
                )),
              )}
          </tbody>
        </table>
      ) : (
        <p className="nota">Nenhum elemento inserido.</p>
      )}
      {a.rotas.map((r) => (
        <p key={r.id} className="nota">
          {r.nome}: {fmt(r.comprimento)} m
        </p>
      ))}

      <h3>Parâmetros</h3>
      <div className="linha">
        <span>Altura das luminárias (m)</span>
        <CampoNum valor={p.alturaLuminaria} min={0.5} aoMudar={(v) => v && alterar((x) => ({ ...x, alturaLuminaria: v }), 'alt-lum')} />
      </div>
      <p className="nota">Espaçamento máximo entre luminárias: 4 × altura = {fmt(4 * p.alturaLuminaria, 1)} m (IN 11, art. 11).</p>

      {p.base && (
        <>
          <h3>
            <button className="link-btn" onClick={() => setVerCamadas(!verCamadas)}>
              {verCamadas ? '▾' : '▸'} Camadas da arquitetura ({p.base.camadas.length})
            </button>
          </h3>
          {verCamadas && (
            <div className="camadas">
              {p.base.camadas.map((c, i) => (
                <label key={c.nome} className="chk">
                  <input
                    type="checkbox"
                    checked={c.visivel}
                    onChange={(e) =>
                      alterar((x) => (x.base ? { ...x, base: { ...x.base, camadas: x.base.camadas.map((y, j) => (j === i ? { ...y, visivel: e.target.checked } : y)) } } : x))
                    }
                  />
                  {c.nome} <span className="nota">({c.n})</span>
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </>
  )
}
