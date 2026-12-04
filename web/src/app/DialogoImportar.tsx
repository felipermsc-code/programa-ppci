/** Importação da planta de arquitetura (DWG ou DXF). */
import { useState } from 'react'
import { lerCad, paraBase, type Lido } from '../cad/leitura'
import { fmt } from '../engine/analise'
import { FATOR_UNIDADE, type Unidade } from '../engine/tipos'
import { processar } from './acaoProcessar'
import { useProjeto } from './store'

export default function DialogoImportar({ aoFechar }: { aoFechar: () => void }) {
  const { alterar, projeto } = useProjeto()
  const [lido, setLido] = useState<(Lido & { nome: string }) | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [lendo, setLendo] = useState(false)
  const [unidade, setUnidade] = useState<Unidade>('mm')
  const [ocultas, setOcultas] = useState<Set<string>>(new Set())

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    setErro(null)
    setLido(null)
    setLendo(true)
    try {
      // dá tempo de a mensagem "Lendo…" aparecer antes do trabalho pesado
      await new Promise((r) => setTimeout(r, 30))
      const l = await lerCad(await f.arrayBuffer(), f.name)
      if (!l.entidades.length) throw new Error('nenhum elemento de desenho encontrado no espaço do modelo.')
      setLido({ ...l, nome: f.name })
      setUnidade(l.unidadeDeclarada && l.unidadeDeclarada === l.unidadeSugerida ? l.unidadeDeclarada : l.unidadeSugerida)
      // camadas de carimbo/selo e cotas começam ocultas (dá para ligar depois)
      setOcultas(new Set(l.camadas.filter((c) => /selo|carimbo|folha|viewport|defpoints/i.test(c.nome)).map((c) => c.nome)))
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setLendo(false)
    }
  }

  function importar(eProcessar: boolean) {
    if (!lido) return
    const base = paraBase(lido, unidade, lido.nome)
    base.camadas.forEach((c) => (c.visivel = !ocultas.has(c.nome)))
    alterar((p) => ({ ...p, base, processamento: null }))
    aoFechar()
    if (eProcessar) processar()
  }

  const dim = lido?.limites
    ? { w: (lido.limites.x1 - lido.limites.x0) / FATOR_UNIDADE[unidade], h: (lido.limites.y1 - lido.limites.y0) / FATOR_UNIDADE[unidade] }
    : null

  return (
    <div className="modal-fundo" onClick={aoFechar}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>
          Importar planta de arquitetura
          <button className="fechar" onClick={aoFechar} aria-label="Fechar">
            ×
          </button>
        </h2>
        <p className="nota">
          Arquivo DWG (AutoCAD R14 a 2018+) ou DXF. Blocos (portas, janelas, mobiliário), cotas e hachuras são lidos como estão no desenho. O arquivo não sai do seu
          computador: a leitura é feita no navegador.
        </p>
        <input type="file" accept=".dwg,.dxf" onChange={escolher} />
        {lendo && <p>Lendo o desenho… (arquivos grandes podem levar alguns segundos)</p>}
        {erro && <p className="erro-msg">{erro}</p>}
        {lido && (
          <>
            <h3>Unidade do desenho</h3>
            <div className="linha-radio">
              {(['mm', 'cm', 'm'] as Unidade[]).map((u) => (
                <label key={u} className="radio">
                  <input type="radio" checked={unidade === u} onChange={() => setUnidade(u)} />
                  {u === 'mm' ? 'milímetros' : u === 'cm' ? 'centímetros' : 'metros'}
                  {lido.unidadeSugerida === u && <span className="nota"> (sugerida)</span>}
                </label>
              ))}
            </div>
            {dim && (
              <p className="nota">
                Com essa unidade, o desenho mede cerca de {fmt(dim.w, 1)} × {fmt(dim.h, 1)} m.
                {lido.unidadeDeclarada && lido.unidadeDeclarada !== unidade && ` O arquivo declara "${lido.unidadeDeclarada}", mas o tamanho indica outra unidade.`}
              </p>
            )}
            <h3>Camadas ({lido.camadas.length})</h3>
            <div className="camadas-import">
              {lido.camadas.map((c) => (
                <label key={c.nome} className="chk">
                  <input
                    type="checkbox"
                    checked={!ocultas.has(c.nome)}
                    onChange={(e) => {
                      const n = new Set(ocultas)
                      if (e.target.checked) n.delete(c.nome)
                      else n.add(c.nome)
                      setOcultas(n)
                    }}
                  />
                  {c.nome} <span className="nota">({c.n})</span>
                </label>
              ))}
            </div>
            <p className="nota">
              {lido.entidades.length} elementos lidos{lido.ignoradas ? `; ${lido.ignoradas} ignorados (malhas 3D, imagens e outros sem uso na planta)` : ''}.
              {projeto.elementos.length > 0 && ' Os elementos de prevenção já inseridos continuam nas mesmas coordenadas.'}
            </p>
            <p className="nota">
              <b>Importar e processar</b> reconhece paredes, portas, ambientes e saídas e já distribui os elementos exigidos na aba Exigências (preencha-a antes).
              Tudo fica editável na planta.
            </p>
            <div className="acoes rodape">
              <button onClick={aoFechar}>Cancelar</button>
              <button onClick={() => importar(false)}>Só importar</button>
              <button className="primario" onClick={() => importar(true)} title="Importa e já gera a prevenção, o memorial e o orçamento">
                Importar e processar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
