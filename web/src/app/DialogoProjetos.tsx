/** Lista de projetos guardados no navegador. */
import { useEffect, useState } from 'react'
import { nomeDivisao } from '../engine/exigencias'
import { baixarArquivo } from './arquivo'
import { excluirProjeto, gravarProjeto, lerProjeto, listarProjetos, normalizar, type Resumo } from './persistencia'
import { useProjeto } from './store'

export default function DialogoProjetos({ aoFechar }: { aoFechar: () => void }) {
  const { carregar, setMensagem, projeto } = useProjeto()
  const [lista, setLista] = useState<Resumo[] | null>(null)
  const [confirmar, setConfirmar] = useState<string | null>(null)
  const atualizar = () => listarProjetos().then(setLista)
  useEffect(() => {
    atualizar()
  }, [])

  async function abrir(id: string) {
    const p = await lerProjeto(id)
    if (!p) return setMensagem('Projeto não encontrado.')
    carregar(p)
    aoFechar()
  }

  async function excluir(id: string) {
    if (confirmar !== id) return setConfirmar(id)
    await excluirProjeto(id)
    setConfirmar(null)
    atualizar()
  }

  async function exportarTodos() {
    const ps = []
    for (const r of lista ?? []) {
      const p = await lerProjeto(r.id)
      if (p) ps.push(p)
    }
    const d = new Date().toISOString().slice(0, 10)
    baixarArquivo(`projetos-ppci-${d}.json`, new Blob([JSON.stringify({ formato: 'programa-ppci/projetos', versao: 2, projetos: ps })], { type: 'application/json' }))
  }

  async function importarLista(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const o = JSON.parse(await f.text())
      const ps: unknown[] = Array.isArray(o.projetos) ? o.projetos : [o]
      let n = 0
      for (const p of ps) if (p && typeof p === 'object' && (await gravarProjeto(normalizar(p), false))) n++
      setMensagem(n ? `${n} projeto(s) importado(s).` : 'Nenhum projeto válido no arquivo.')
      atualizar()
    } catch {
      setMensagem('Arquivo inválido.')
    }
  }

  return (
    <div className="modal-fundo" onClick={aoFechar}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>
          Projetos
          <button className="fechar" onClick={aoFechar} aria-label="Fechar">
            ×
          </button>
        </h2>
        <p className="nota">
          Guardados automaticamente neste navegador. Para ter cópia em outro computador (ou no Google Drive), use "Exportar todos" ou "Salvar arquivo" no topo.
        </p>
        {!lista ? (
          <p>Carregando…</p>
        ) : !lista.length ? (
          <p className="vazio">Nenhum projeto guardado ainda.</p>
        ) : (
          <ul className="projs">
            {lista.map((r) => (
              <li key={r.id} className={r.id === projeto.id ? 'atual' : ''}>
                <div>
                  <b>{r.nome}</b>
                  <small>
                    {r.divisao ? nomeDivisao(r.divisao) : 'sem ocupação'}
                    {r.temPlanta ? ' · com planta' : ''} · {new Date(r.atualizadoEm).toLocaleString('pt-BR')}
                  </small>
                </div>
                <div className="grupo">
                  <button onClick={() => abrir(r.id)} disabled={r.id === projeto.id}>
                    {r.id === projeto.id ? 'Aberto' : 'Abrir'}
                  </button>
                  <button className={confirmar === r.id ? 'primario' : 'perigo'} onClick={() => excluir(r.id)}>
                    {confirmar === r.id ? 'Confirmar exclusão' : 'Excluir'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="acoes rodape">
          <button onClick={exportarTodos} disabled={!lista?.length}>
            Exportar todos
          </button>
          <label className="botao-arquivo">
            Importar lista
            <input type="file" accept=".json" hidden onChange={importarLista} />
          </label>
        </div>
      </div>
    </div>
  )
}
