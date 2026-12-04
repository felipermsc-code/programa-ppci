import { useMemo, useRef } from 'react'
import { baixarArquivo } from './arquivo'
import { useAnalise, useExigencias, useOrcamento } from './calculo'
import { gerarMemorial } from './memorial'
import { useProjeto } from './store'

export default function Memorial() {
  const p = useProjeto((s) => s.projeto)
  const setAba = useProjeto((s) => s.setAba)
  const ex = useExigencias()
  const a = useAnalise()
  const o = useOrcamento()
  const html = useMemo(() => gerarMemorial(p, ex.ok ? ex.r : null, a, o), [p, ex, a, o])
  const quadro = useRef<HTMLIFrameElement>(null)
  const pend = a.avisos.filter((x) => x.nivel !== 'info')

  return (
    <div className="memorial-wrap">
      <div className="barra-tabela">
        <button className="primario" onClick={() => quadro.current?.contentWindow?.print()} title="Imprimir ou salvar em PDF">
          Imprimir / PDF
        </button>
        <button onClick={() => baixarArquivo(`${p.nome || 'projeto'} - memorial PPCI.html`, new Blob([html], { type: 'text/html' }))}>Baixar (HTML)</button>
        <span className="nota">O memorial acompanha a planta: inserir, mover ou apagar um elemento atualiza o texto e os quadros.</span>
      </div>
      {pend.length > 0 && (
        <div className="aviso-faixa">
          <b>Pendências da planta</b> (não saem no memorial):
          <ul>
            {pend.map((x, i) => (
              <li key={i}>{x.texto}</li>
            ))}
          </ul>
          <button className="link-btn" onClick={() => setAba('planta')}>
            Ir para a planta
          </button>
        </div>
      )}
      <iframe ref={quadro} className="memorial" title="Memorial descritivo" srcDoc={html} />
    </div>
  )
}
