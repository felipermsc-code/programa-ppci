/**
 * Aba Orçamento: quantidades vêm da planta (atualizam sozinhas); preço,
 * código SINAPI e BDI são editáveis e ficam gravados no projeto.
 */
import { fmt, moeda, type ItemOrcamento } from '../engine/analise'
import { TIPOS } from '../engine/catalogo'
import { novoId } from '../engine/tipos'
import { baixarArquivo } from './arquivo'
import { useOrcamento } from './calculo'
import { CampoNum } from './campos'
import { IconeSimbolo } from './Planta'
import { useProjeto } from './store'

function csv(linhas: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false }) : v
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return new Blob(['﻿' + linhas.map((l) => l.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
}

export default function Orcamento() {
  const o = useOrcamento()
  const p = useProjeto((s) => s.projeto)
  const { alterar, setAba } = useProjeto()

  const setPreco = (i: ItemOrcamento, m: { preco?: number; codigo?: string }) => {
    if (i.manual) return alterar((x) => ({ ...x, itensManuais: x.itensManuais.map((y) => (y.id === i.chave ? { ...y, ...m } : y)) }), `orc-${i.chave}`)
    alterar(
      (x) => ({
        ...x,
        precos: { ...x.precos, [i.chave]: { ...(x.precos[i.chave] ?? { preco: i.preco, codigo: i.codigo }), ...m } },
      }),
      `orc-${i.chave}`,
    )
  }
  const setManual = (id: string, m: Partial<{ descricao: string; unidade: string; qtd: number }>) =>
    alterar((x) => ({ ...x, itensManuais: x.itensManuais.map((y) => (y.id === id ? { ...y, ...m } : y)) }), `man-${id}`)

  function exportarCsv() {
    const l: (string | number)[][] = [['Item', 'Código SINAPI', 'Descrição', 'Un.', 'Qtd.', 'Preço unitário (R$)', 'Total (R$)']]
    o.grupos.forEach((g, gi) => {
      l.push([`${gi + 1}`, '', g.nome, '', '', '', g.subtotal])
      g.itens.forEach((i, ii) => l.push([`${gi + 1}.${ii + 1}`, i.codigo, i.descricao, i.unidade, i.qtd, i.preco, i.total]))
    })
    l.push(['', '', 'Custo direto', '', '', '', o.custo], ['', '', `BDI (${fmt(p.bdi, 1)}%)`, '', '', '', o.bdi], ['', '', 'Total', '', '', '', o.total])
    baixarArquivo(`${p.nome || 'projeto'} - orçamento PPCI.csv`, csv(l))
  }

  return (
    <div className="tabela-wrap">
      <div className="barra-tabela">
        <button className="primario" onClick={exportarCsv} disabled={!o.grupos.length}>
          Exportar planilha (CSV)
        </button>
        <button
          onClick={() => alterar((x) => ({ ...x, itensManuais: [...x.itensManuais, { id: novoId(), descricao: 'Novo item', unidade: 'un', qtd: 1, preco: 0, codigo: '' }] }))}
        >
          + Item avulso
        </button>
        <span className="espaco" />
        <label className="bdi">
          BDI (%)
          <CampoNum valor={p.bdi} min={0} aoMudar={(v) => alterar((x) => ({ ...x, bdi: v ?? 0 }), 'bdi')} />
        </label>
      </div>
      <div className="aviso-faixa">
        As quantidades vêm da planta baixa e mudam sozinhas ao inserir ou apagar elementos. Preços padrão são <b>ilustrativos</b>: troque pelos valores de referência
        (SINAPI-SC ou cotação). Os códigos SINAPI foram conferidos na tabela 03/2023; extintor PQS ABC e alarme não têm composição SINAPI.
      </div>
      {!o.grupos.length ? (
        <p className="vazio pad">
          Sem itens: insira elementos na <button className="link-btn" onClick={() => setAba('planta')}>planta baixa</button> ou acrescente um item avulso.
        </p>
      ) : (
        <table className="tabela orcamento">
          <thead>
            <tr>
              <th>Item</th>
              <th>Cód. SINAPI</th>
              <th>Descrição</th>
              <th>Un.</th>
              <th>Qtd.</th>
              <th>Preço unit. (R$)</th>
              <th>Total</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {o.grupos.map((g, gi) => (
              <GrupoLinhas key={g.nome} g={g} gi={gi} setPreco={setPreco} setManual={setManual} />
            ))}
            <tr className="soma">
              <td />
              <td />
              <td>Custo direto</td>
              <td colSpan={3} />
              <td>{moeda(o.custo)}</td>
              <td />
            </tr>
            <tr className="soma">
              <td />
              <td />
              <td>BDI ({fmt(p.bdi, 1)}%)</td>
              <td colSpan={3} />
              <td>{moeda(o.bdi)}</td>
              <td />
            </tr>
            <tr className="soma total">
              <td />
              <td />
              <td>Total</td>
              <td colSpan={3} />
              <td>{moeda(o.total)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      )}
    </div>
  )
}

function GrupoLinhas({
  g,
  gi,
  setPreco,
  setManual,
}: {
  g: ReturnType<typeof useOrcamento>['grupos'][number]
  gi: number
  setPreco: (i: ItemOrcamento, m: { preco?: number; codigo?: string }) => void
  setManual: (id: string, m: Partial<{ descricao: string; unidade: string; qtd: number }>) => void
}) {
  const alterar = useProjeto((s) => s.alterar)
  return (
    <>
      <tr className="linha-grupo">
        <td>{gi + 1}</td>
        <td />
        <td>
          {g.nome}
          {g.in && <span className="nota"> · {g.in}</span>}
        </td>
        <td colSpan={3} />
        <td>{moeda(g.subtotal)}</td>
        <td />
      </tr>
      {g.itens.map((i, ii) => (
        <tr key={i.chave}>
          <td>
            {gi + 1}.{ii + 1}
          </td>
          <td className="codigo">
            <input value={i.codigo} placeholder="—" onChange={(e) => setPreco(i, { codigo: e.target.value })} aria-label="Código SINAPI" />
          </td>
          <td className="desc">
            {i.manual ? (
              <input className="desc-input" value={i.descricao} onChange={(e) => setManual(i.chave, { descricao: e.target.value })} />
            ) : (
              <span className="desc-el">
                {TIPOS[i.chave] && <IconeSimbolo tipo={i.chave} tam={20} />}
                {i.descricao}
              </span>
            )}
          </td>
          <td className="un">{i.manual ? <input className="un-input" value={i.unidade} onChange={(e) => setManual(i.chave, { unidade: e.target.value })} /> : i.unidade}</td>
          <td className={i.manual ? 'edit' : ''}>{i.manual ? <CampoNum valor={i.qtd} min={0} aoMudar={(v) => setManual(i.chave, { qtd: v ?? 0 })} /> : i.qtd}</td>
          <td className="edit">
            <CampoNum valor={i.preco} min={0} aoMudar={(v) => setPreco(i, { preco: v ?? 0 })} />
          </td>
          <td>{moeda(i.total)}</td>
          <td className="remover">
            {i.manual && (
              <button onClick={() => alterar((x) => ({ ...x, itensManuais: x.itensManuais.filter((y) => y.id !== i.chave) }))} aria-label="Remover item" title="Remover item">
                ×
              </button>
            )}
          </td>
        </tr>
      ))}
    </>
  )
}
