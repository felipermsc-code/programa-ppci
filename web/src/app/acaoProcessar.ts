/**
 * Ação do botão "Processar": gera a proposta de prevenção na planta (com
 * as exigências da aba Exigências) num só passo de desfazer. Os elementos
 * gerados antes pelo processamento e não ajustados à mão são substituídos;
 * os inseridos ou ajustados à mão ficam.
 */
import { avaliar } from '../engine/exigencias'
import { processarPlanta } from '../engine/processar'
import { novoId } from '../engine/tipos'
import { useProjeto } from './store'

export async function processar(): Promise<boolean> {
  const st = useProjeto.getState()
  const p = st.projeto
  if (!p.base) {
    st.setMensagem('Importe a planta de arquitetura antes de processar.')
    return false
  }
  if (!p.dados.divisao) {
    st.setAba('exigencias')
    st.setMensagem('Escolha a ocupação na aba Exigências (e informe área e lotação) antes de processar.')
    return false
  }
  // deixa a mensagem "Processando…" aparecer antes do cálculo
  useProjeto.setState({ processando: true })
  await new Promise((r) => setTimeout(r, 30))
  try {
    let dados = p.dados
    if (dados.area == null) {
      // sem área informada: usa a área reconhecida na planta
      const pre = processarPlanta({ ...p, dados: { ...dados, divisao: '' } }, null)
      dados = { ...dados, area: Math.round(pre.info.areaDetectada * dados.pavimentos * 100) / 100 }
    }
    const ex = avaliar(dados)
    const res = processarPlanta({ ...p, dados }, ex.ok ? ex.r : null)
    const manuais = p.elementos.filter((e) => !e.auto)
    st.alterar((x) => ({
      ...x,
      dados,
      elementos: [...x.elementos.filter((e) => !e.auto), ...res.elementos.map((e) => ({ ...e, id: novoId() }))],
      rotas: [...x.rotas.filter((r) => !r.auto), ...res.rotas.map((r) => ({ ...r, id: novoId() }))],
      processamento: res.info,
    }))
    useProjeto.setState({ selecao: [], aba: 'planta' })
    st.setMensagem(
      `Planta processada: ${res.elementos.length} elementos e ${res.rotas.length} rota(s) gerados` +
        (manuais.length ? `; ${manuais.length} elemento(s) inseridos à mão foram mantidos` : '') +
        (dados !== p.dados && p.dados.area == null ? `; área ${String(dados.area).replace('.', ',')} m² tirada da planta` : '') +
        '. Memorial e orçamento já estão atualizados.',
    )
    return true
  } catch (e) {
    st.setMensagem(`Não foi possível processar: ${(e as Error).message}`)
    return false
  } finally {
    useProjeto.setState({ processando: false })
  }
}
