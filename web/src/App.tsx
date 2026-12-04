import { useEffect, useRef, useState } from 'react'
import { baixarArquivo } from './app/arquivo'
import { useAnalise, useExigencias } from './app/calculo'
import DialogoProjetos from './app/DialogoProjetos'
import Exigencias from './app/Exigencias'
import Memorial from './app/Memorial'
import Orcamento from './app/Orcamento'
import Planta from './app/Planta'
import { ICONE_URL } from './app/simbolo'
import { iniciar, useProjeto, type Aba } from './app/store'

const ABAS: [Aba, string][] = [
  ['exigencias', 'Exigências'],
  ['planta', 'Planta baixa'],
  ['memorial', 'Memorial'],
  ['orcamento', 'Orçamento'],
]

/** Resumo no cabeçalho: exigências e avisos da planta. */
function Status() {
  const ex = useExigencias()
  const a = useAnalise()
  const setAba = useProjeto((s) => s.setAba)
  if (!ex.ok)
    return (
      <button className="status neutro" onClick={() => setAba('exigencias')}>
        <span className="luz" />
        Sem enquadramento
      </button>
    )
  const n = ex.r.itens.filter((i) => i.status === 'exigido').length
  const erros = a.avisos.filter((x) => x.nivel === 'erro').length
  const avisos = a.avisos.filter((x) => x.nivel === 'aviso').length
  const classe = erros ? 'erro' : avisos ? 'aviso' : 'ok'
  return (
    <button className={`status ${classe}`} onClick={() => setAba('planta')} title="Ver verificações da planta">
      <span className="luz" />
      {n} exigidos
      <span className="pendencia">{erros + avisos ? `${erros + avisos} pendência${erros + avisos > 1 ? 's' : ''} na planta` : 'planta sem pendências'}</span>
    </button>
  )
}

export default function App() {
  const projeto = useProjeto((s) => s.projeto)
  const { aba, mensagem, passado, futuro, salvo } = useProjeto()
  const { setAba, setMensagem, desfazer, refazer, novo, carregar, alterar } = useProjeto()
  const [projetos, setProjetos] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    iniciar()
  }, [])

  useEffect(() => {
    document.title = projeto.nome ? `${projeto.nome} – PPCI` : 'Programa PPCI'
  }, [projeto.nome])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement
      const editando = ['INPUT', 'SELECT', 'TEXTAREA'].includes(alvo.tagName)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !editando) {
        e.preventDefault()
        if (e.shiftKey) refazer()
        else desfazer()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !editando) {
        e.preventDefault()
        refazer()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        salvarArquivo()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  useEffect(() => {
    if (!mensagem) return
    const t = setTimeout(() => setMensagem(null), 6000)
    return () => clearTimeout(t)
  }, [mensagem, setMensagem])

  function salvarArquivo() {
    const p = useProjeto.getState().projeto
    baixarArquivo(`${p.nome || 'projeto'}.ppci.json`, new Blob([JSON.stringify(p)], { type: 'application/json' }))
  }

  async function abrirArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const o = JSON.parse(await f.text())
      if (o?.formato === 'programa-ppci/projetos') {
        setMensagem('Este arquivo é uma lista de projetos da versão anterior: use "Projetos → Importar lista".')
        return
      }
      carregar({ ...o, id: o.id ?? undefined })
    } catch {
      setMensagem('Arquivo inválido: não é um projeto salvo por este programa.')
    }
  }

  return (
    <div className="app">
      <header className="topo">
        <div className="marca">
          <img className="logo" src={ICONE_URL} alt="" aria-hidden="true" />
          <span className="marca-nome" title="Programa PPCI – prevenção e combate a incêndio (CBMSC)">
            PPCI
          </span>
          <input className="nome-projeto" value={projeto.nome} placeholder="Nome do projeto" onChange={(e) => alterar((p) => ({ ...p, nome: e.target.value }), 'nome')} aria-label="Nome do projeto" />
          <span className="salvo" title="Os projetos ficam guardados neste navegador">
            {salvo ? 'salvo' : 'salvando…'}
          </span>
        </div>
        <div className="grupo">
          <button onClick={() => confirm('Começar um projeto novo? O atual continua guardado em "Projetos".') && novo()}>Novo</button>
          <button onClick={() => setProjetos(true)}>Projetos</button>
        </div>
        <div className="grupo">
          <button onClick={() => arquivo.current?.click()} title="Abrir um projeto salvo em arquivo (.ppci.json)">
            Abrir arquivo
          </button>
          <button onClick={salvarArquivo} title="Cópia do projeto em arquivo, para guardar no Drive ou levar a outro computador (Ctrl+S)">
            Salvar arquivo
          </button>
          <input ref={arquivo} type="file" accept=".json" hidden onChange={abrirArquivo} />
        </div>
        <div className="grupo">
          <button onClick={desfazer} disabled={!passado.length} title="Desfazer (Ctrl+Z)">
            ↶ Desfazer
          </button>
          <button onClick={refazer} disabled={!futuro.length} title="Refazer (Ctrl+Y)">
            ↷ Refazer
          </button>
        </div>
        <div className="espaco" />
        <Status />
      </header>

      <nav className="abas">
        {ABAS.map(([k, t]) => (
          <button key={k} className={aba === k ? 'ativo' : ''} onClick={() => setAba(k)}>
            {t}
          </button>
        ))}
      </nav>

      <main className="corpo">
        <section className="area">
          {aba === 'exigencias' && <Exigencias />}
          <div className={aba === 'planta' ? 'visivel' : 'oculto'}>
            <Planta ativa={aba === 'planta'} />
          </div>
          {aba === 'memorial' && <Memorial />}
          {aba === 'orcamento' && <Orcamento />}
        </section>
      </main>

      {mensagem && (
        <div className="toast" role="status" onClick={() => setMensagem(null)}>
          {mensagem}
        </div>
      )}
      {projetos && <DialogoProjetos aoFechar={() => setProjetos(false)} />}
    </div>
  )
}
