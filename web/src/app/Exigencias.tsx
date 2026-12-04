import { useMemo, useState } from 'react'
import { LISTA_DIVISOES, MOTOR, nomeDivisao, ROTULO_STATUS } from '../engine/exigencias'
import type { Avaliacao as AvNota, Status } from '../engine/motor.js'
import type { DadosImovel, OcupacaoExtra, Relacao } from '../engine/tipos'
import { useExigencias } from './calculo'
import { CampoNum } from './campos'
import { useProjeto } from './store'

const AV: Record<AvNota, string> = {
  atendida: 'nota confere: exigido',
  dispensa: 'nota confere: dispensado',
  verificar: 'verificar no projeto',
  falta_dado: 'falta informar dado',
  informativa: 'informativa',
  alternativa: 'outra nota da célula já exige',
}
const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

function OpcoesDivisao({ filtro = '' }: { filtro?: string }) {
  const q = semAcento(filtro)
  const grupos = new Map<string, typeof LISTA_DIVISOES>()
  for (const o of LISTA_DIVISOES) {
    if (q && !semAcento(`${o.divisao} ${o.ocupacao} ${o.descricao} ${o.exemplos}`).includes(q)) continue
    grupos.set(o.grupo, [...(grupos.get(o.grupo) ?? []), o])
  }
  return (
    <>
      {[...grupos.entries()].map(([g, l]) => (
        <optgroup key={g} label={`Grupo ${g} – ${l[0].ocupacao}`}>
          {l.map((o) => (
            <option key={o.divisao} value={o.divisao}>
              {o.divisao} · {o.descricao}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  )
}

export default function Exigencias() {
  const p = useProjeto((s) => s.projeto)
  const alterar = useProjeto((s) => s.alterar)
  const d = p.dados
  const set = (m: Partial<DadosImovel>, grupo?: string) => alterar((x) => ({ ...x, dados: { ...x.dados, ...m } }), grupo)
  const setExtra = (k: number, m: Partial<OcupacaoExtra>, grupo?: string) =>
    alterar((x) => ({ ...x, dados: { ...x.dados, extras: x.dados.extras.map((e, i) => (i === k ? { ...e, ...m } : e)) } }), grupo)
  const [busca, setBusca] = useState('')
  const ex = useExigencias()
  const descricao = MOTOR.DIVISOES[d.divisao]?.exemplos

  return (
    <div className="exig">
      <section className="cartao form-imovel" aria-label="Dados do imóvel">
        <h2>Dados do imóvel</h2>
        <label className="campo">
          <span>Endereço</span>
          <input value={p.endereco} onChange={(e) => alterar((x) => ({ ...x, endereco: e.target.value }), 'endereco')} placeholder="Rua, número, cidade" />
        </label>
        <label className="campo">
          <span>Responsável técnico</span>
          <input value={p.responsavel} onChange={(e) => alterar((x) => ({ ...x, responsavel: e.target.value }), 'resp')} placeholder="Nome, CREA/CAU" />
        </label>
        <label className="campo">
          <span>Ocupação (divisão)</span>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar: igreja, restaurante, galpão…" />
        </label>
        <select className="lista-div" size={8} value={d.divisao} onChange={(e) => set({ divisao: e.target.value, coluna: null })} aria-label="Divisão">
          <OpcoesDivisao filtro={busca} />
        </select>
        {descricao && <p className="nota">Exemplos: {descricao}</p>}
        <div className="duas">
          <label className="campo">
            <span>Área total (m²)</span>
            <CampoNum valor={d.area} min={0} aoMudar={(v) => set({ area: v }, 'area')} />
            <small>Art. 7º: soma das áreas não isoladas.</small>
          </label>
          <label className="campo">
            <span>Nº de pavimentos</span>
            <CampoNum valor={d.pavimentos} min={1} inteiro aoMudar={(v) => set({ pavimentos: v ?? 1 }, 'pav')} />
            <small>Mezanino não conta.</small>
          </label>
          <label className="campo">
            <span>Altura (m)</span>
            <CampoNum valor={d.altura} min={0} aoMudar={(v) => set({ altura: v ?? 0 }, 'altura')} />
            <small>Art. 8º: do piso mais baixo ocupado ao piso do último pavimento.</small>
          </label>
          <label className="campo">
            <span>Lotação (pessoas)</span>
            <CampoNum valor={d.lotacao} min={0} inteiro aoMudar={(v) => set({ lotacao: v }, 'lot')} />
            <small>IN 9, Tabela 7 (bancos: 0,5 m por pessoa).</small>
          </label>
        </div>
        {ex.ok && ex.r.partes[0].resultado.tabela?.tipo_coluna === 'manual' && (
          <label className="campo">
            <span>Coluna da tabela</span>
            <select value={d.coluna ?? ''} onChange={(e) => set({ coluna: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">— escolha —</option>
              {ex.r.partes[0].resultado.tabela.colunas.map((c) => (
                <option key={c.indice} value={c.indice}>
                  {c.rotulo}
                </option>
              ))}
            </select>
          </label>
        )}

        <h3>Outras ocupações no imóvel</h3>
        <p className="nota">A ocupação escolhida acima é a predominante; a área dela é a total menos as demais.</p>
        {d.extras.map((x, k) => {
          const parte = ex.ok ? ex.r.partes.find((pp, j) => j > 0 && pp.divisao === x.divisao) : undefined
          const tab = parte?.resultado.tabela
          return (
            <fieldset key={k} className="ocx">
              <legend>Ocupação {k + 2}</legend>
              <select value={x.divisao} onChange={(e) => setExtra(k, { divisao: e.target.value, coluna: null })}>
                <option value="">— escolha —</option>
                <OpcoesDivisao />
              </select>
              <div className="duas">
                <label className="campo">
                  <span>Área (m²)</span>
                  <CampoNum valor={x.area} min={0} aoMudar={(v) => setExtra(k, { area: v }, `ex-a${k}`)} />
                </label>
                <label className="campo">
                  <span>Lotação</span>
                  <CampoNum valor={x.lotacao} min={0} inteiro aoMudar={(v) => setExtra(k, { lotacao: v }, `ex-l${k}`)} />
                </label>
              </div>
              {d.relacao !== 'nao_isoladas' && (
                <label className="campo">
                  <span>Altura do último pavimento desta ocupação (m)</span>
                  <CampoNum valor={x.altura} min={0} aoMudar={(v) => setExtra(k, { altura: v }, `ex-h${k}`)} />
                </label>
              )}
              <label className="chk">
                <input type="checkbox" checked={x.subsidiaria} onChange={(e) => setExtra(k, { subsidiaria: e.target.checked })} />
                Subsidiária (atividade vinculada à predominante, ex.: refeitório, depósito da própria empresa)
              </label>
              {tab?.tipo_coluna === 'manual' && (
                <label className="campo">
                  <span>Coluna da tabela</span>
                  <select value={x.coluna ?? ''} onChange={(e) => setExtra(k, { coluna: e.target.value === '' ? null : Number(e.target.value) })}>
                    <option value="">— escolha —</option>
                    {tab.colunas.map((c) => (
                      <option key={c.indice} value={c.indice}>
                        {c.rotulo}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button className="perigo" onClick={() => alterar((y) => ({ ...y, dados: { ...y.dados, extras: y.dados.extras.filter((_, i) => i !== k) } }))}>
                Remover
              </button>
            </fieldset>
          )
        })}
        <button onClick={() => set({ extras: [...d.extras, { divisao: '', area: null, lotacao: null, altura: null, subsidiaria: false, coluna: null }] })}>+ Adicionar ocupação</button>
        {d.extras.length > 0 && (
          <>
            <label className="campo">
              <span>Relação entre as ocupações</span>
              <select value={d.relacao} onChange={(e) => set({ relacao: e.target.value as Relacao })}>
                <option value="nao_isoladas">Não isoladas e não compartimentadas (art. 11, II)</option>
                <option value="compartimentadas">Compartimentadas entre si (art. 11, III)</option>
                <option value="isoladas">Isoladas entre si: blocos independentes (art. 11, I)</option>
              </select>
            </label>
            {d.relacao !== 'nao_isoladas' && (
              <label className="campo">
                <span>Altura do último pavimento da predominante (m)</span>
                <CampoNum valor={d.alturaPrincipal} min={0} aoMudar={(v) => set({ alturaPrincipal: v }, 'altp')} />
              </label>
            )}
            <label className="chk">
              <input type="checkbox" checked={d.forcarMista} onChange={(e) => set({ forcarMista: e.target.checked })} />
              Considerar mista mesmo com até 10% de área (ex.: secundária ocupando 90% ou mais de um pavimento)
            </label>
          </>
        )}

        <h3>Situações do imóvel</h3>
        <label className="campo">
          <span>Instalação de gás combustível (GLP/GN)</span>
          <select value={d.gas == null ? '' : d.gas ? 'sim' : 'nao'} onChange={(e) => set({ gas: e.target.value === '' ? null : e.target.value === 'sim' })}>
            <option value="">Não informado</option>
            <option value="sim">Sim, tem</option>
            <option value="nao">Não tem</option>
          </select>
        </label>
        <details open={d.riscos.length > 0}>
          <summary>Riscos específicos (art. 15)</summary>
          {MOTOR.RISCOS.map((r) => (
            <label key={r.id} className="chk">
              <input
                type="checkbox"
                checked={d.riscos.includes(r.id)}
                onChange={(e) => set({ riscos: e.target.checked ? [...d.riscos, r.id] : d.riscos.filter((x) => x !== r.id) })}
              />
              {r.nome} <span className="nota">({r.base})</span>
            </label>
          ))}
        </details>
        <label className="campo">
          <span>Observações</span>
          <textarea rows={3} value={p.observacoes} onChange={(e) => alterar((x) => ({ ...x, observacoes: e.target.value }), 'obs')} />
        </label>
      </section>

      <section className="cartao resultado-exig" aria-live="polite">
        {ex.ok ? <Resultado /> : <p className="vazio pad">{ex.mensagem}</p>}
      </section>
    </div>
  )
}

const CLASSE: Record<Status, string> = { exigido: 's-ex', verificar: 's-ve', nao_exigido: 's-na' }

function Resultado() {
  const ex = useExigencias()
  const [filtro, setFiltro] = useState<'todos' | Status>('todos')
  const r = ex.ok ? ex.r : null
  const itens = useMemo(() => {
    if (!r) return []
    const ordem = { exigido: 0, verificar: 1, nao_exigido: 2 }
    return r.itens.filter((i) => filtro === 'todos' || i.status === filtro).sort((a, b) => ordem[a.status] - ordem[b.status])
  }, [r, filtro])
  if (!r) return null
  const multi = r.partes.length > 1
  const n = { exigido: 0, verificar: 0, nao_exigido: 0 }
  r.itens.forEach((i) => n[i.status]++)
  const alertas = [...r.alertas]
  if (r.precisa_coluna) alertas.unshift('A tabela depende da situação do imóvel: escolha a coluna no formulário.')
  return (
    <>
      <div className="enq">
        <div>
          <span>Ocupação</span>
          <b>{multi ? r.partes.map((p) => `${p.divisao} (${p.papel})`).join(' + ') : nomeDivisao(r.partes[0].divisao)}</b>
        </div>
        <div>
          <span>Tabela aplicável</span>
          <b>
            {r.partes
              .map((p) => (p.resultado.tabela ? `${multi ? p.divisao + ': ' : ''}${p.resultado.tabela.nome} (pág. ${p.resultado.tabela.pagina})` : '—'))
              .join(' · ')}
          </b>
        </div>
        <div>
          <span>Coluna</span>
          <b>{r.partes.map((p) => (multi ? `${p.divisao}: ` : '') + (p.resultado.coluna?.rotulo ?? (p.resultado.precisa_coluna ? 'escolha no formulário' : '—'))).join(' · ')}</b>
        </div>
      </div>
      <ul className="motivos">
        {r.motivo.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
      {alertas.map((a) => (
        <div key={a} className="aviso-faixa">
          {a}
        </div>
      ))}
      <div className="barra-tabela">
        <div className="segmentado">
          {(['todos', 'exigido', 'verificar', 'nao_exigido'] as const).map((f) => (
            <button key={f} className={filtro === f ? 'ativo' : ''} onClick={() => setFiltro(f)}>
              {f === 'todos' ? `Todos (${r.itens.length})` : `${ROTULO_STATUS[f]} (${n[f]})`}
            </button>
          ))}
        </div>
      </div>
      <table className="tabela exig-tabela">
        <thead>
          <tr>
            <th>Sistema / medida</th>
            <th>Norma</th>
            <th>Situação</th>
            <th>Notas da tabela</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((i) => (
            <tr key={i.smsci + i.in} className={i.status === 'nao_exigido' ? 'na' : ''}>
              <td className="sis">
                {i.smsci}
                {i.vital && (
                  <span className="vital" title="Sistema ou medida vital">
                    VITAL
                  </span>
                )}
              </td>
              <td className="centro">{i.in}</td>
              <td>
                <span className={`sit ${CLASSE[i.status]}`}>{ROTULO_STATUS[i.status]}</span>
                {i.abrangencia && <span className="abr">{i.abrangencia}</span>}
              </td>
              <td className="notas">
                {i.notas.map((x, j) => (
                  <p key={j}>
                    {multi && x.divisao && (
                      <span className="org">
                        [{x.divisao} · {x.tabela}]{' '}
                      </span>
                    )}
                    {x.numero !== '—' && <b>Nota {x.numero}: </b>}
                    {x.texto} <span className={`av av-${x.avaliacao}`}>{AV[x.avaliacao]}</span>
                    {x.complemento && (
                      <>
                        <br />
                        <em>{x.complemento}</em>
                      </>
                    )}
                  </p>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="nota">
        Fonte: {MOTOR.fonte}. Resultado de apoio ao projeto; a verificação final e a responsabilidade técnica são do RT.
      </p>
    </>
  )
}
