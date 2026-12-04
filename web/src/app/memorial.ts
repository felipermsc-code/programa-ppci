/**
 * Memorial descritivo do PPCI, gerado a partir dos dados do imóvel, das
 * exigências (IN 1 – Parte 2) e dos elementos inseridos na planta. Qualquer
 * alteração na planta muda o texto e os quadros na hora.
 */
import { colocar, raioSimbolo } from '../cad/simbolos'
import { fmt, moeda, type Analise, type Orcamento } from '../engine/analise'
import { SISTEMAS, TIPOS, type Prim, type Sistema } from '../engine/catalogo'
import { MOTOR, nomeDivisao, ROTULO_STATUS } from '../engine/exigencias'
import type { ItemExigencia, ResultadoConjunto } from '../engine/motor.js'
import type { Projeto } from '../engine/tipos'
import { ICONE_SVG } from './simbolo'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const COR: Record<number, string> = { 1: '#c62828', 3: '#2e7d32', 4: '#00838f', 5: '#1565c0', 6: '#ad1457', 30: '#d9730d' }

/** Critérios de projeto por sistema (texto do memorial), com a IN de referência. */
function criterios(s: Sistema, p: Projeto, a: Analise): string[] {
  switch (s) {
    case 'extintores':
      return [
        'Os extintores serão distribuídos de modo que o operador não percorra mais que a distância máxima prevista na IN 6 para a classe de risco da edificação (30 m para carga de incêndio até 1.200 MJ/m²).',
        `Quantidade mínima: ${(p.dados.area ?? 0) < 100 ? 'uma unidade (área inferior a 100 m²)' : 'duas unidades por pavimento'} (IN 6, art. 9º).`,
        'Instalação em paredes ou suportes, em áreas de circulação e de uso comum, com a alça a no máximo 1,60 m do piso; um extintor a até 5 m da entrada principal; nunca em escadas ou rampas (IN 6, arts. 16 e 17).',
        'Cada extintor terá placa de identificação acima do equipamento e será mantido desobstruído e com selo de conformidade.',
      ]
    case 'iluminacao':
      return [
        'Sistema de blocos autônomos com autonomia mínima de 1 hora, comutação automática na falta de energia da rede (IN 11).',
        'Iluminamento mínimo de 3 lux em locais planos e 5 lux em desníveis (escadas, rampas, degraus) — IN 11, art. 9º.',
        `Luminárias instaladas a ${fmt(p.alturaLuminaria)} m do piso, abaixo da camada de fumaça, com distância máxima entre pontos de 4 × ${fmt(p.alturaLuminaria)} = ${fmt(4 * p.alturaLuminaria, 1)} m (IN 11, art. 11).`,
        'Pontos previstos nas portas de saída, mudanças de direção e de nível, junto aos extintores e às placas de sinalização (IN 11, art. 7º).',
      ]
    case 'sinalizacao':
      return [
        'Placas fotoluminescentes conforme a IN 13, com símbolos, cores e formas padronizados.',
        'Placa "SAÍDA" sobre cada porta de saída, com a base a até 0,10 m da verga (ou na folha da porta, entre 1,60 m e 2,00 m) — IN 13, art. 23.',
        'Placas de orientação com a base a no mínimo 1,80 m do piso, em cada mudança de direção, de modo que de cada placa se veja a seguinte (IN 13, arts. 18 e 24).',
        'Área mínima das placas A ≥ L²/2000, sendo L a distância de visualização (IN 13, art. 21).',
      ]
    case 'alarme':
      return ['Central de alarme com bateria, acionadores manuais nas rotas de fuga e avisadores sonoros e visuais audíveis em todo o imóvel (IN 12).']
    case 'deteccao':
      return ['Detectores pontuais de fumaça ligados à central, com área de cobertura conforme a IN 12 e a NBR 17240.']
    case 'hidrantes':
      return ['Abrigos de hidrante com mangueiras e esguichos, alcance e vazões conforme a IN 7; reserva técnica e bomba dimensionadas em memorial de cálculo próprio.']
    case 'saidas': {
      const t: string[] = []
      if (a.saidas)
        t.push(
          `População de ${a.saidas.populacao} pessoas; capacidade de ${a.saidas.capacidade} pessoas por unidade de passagem nas portas (IN 9, Tabela 7): N = ${a.saidas.populacao}/${a.saidas.capacidade} → ${a.saidas.up} UP, largura mínima ${fmt(a.saidas.largura)} m (mínimo de 1,20 m para acessos, IN 9, art. 19).`,
        )
      for (const r of a.rotas) t.push(`${r.nome}: percurso de ${fmt(r.comprimento)} m até a saída (comparar com a Tabela 8 da IN 9).`)
      return t
    }
  }
}

/** Planta em SVG (fundo + elementos), para o memorial. */
export function plantaSvg(p: Projeto, a: Analise): string {
  const ls: string[] = []
  const lim = p.base?.limites ?? (() => {
    const xs = p.elementos.map((e) => e.x)
    const ys = p.elementos.map((e) => e.y)
    return { x0: Math.min(...xs) - 2, y0: Math.min(...ys) - 2, x1: Math.max(...xs) + 2, y1: Math.max(...ys) + 2 }
  })()
  const W = lim.x1 - lim.x0
  const H = lim.y1 - lim.y0
  if (!(W > 0 && H > 0)) return ''
  const n = (v: number) => v.toFixed(3)
  const X = (x: number) => n(x - lim.x0)
  const Y = (y: number) => n(lim.y1 - y)
  const lw = W / 900
  if (p.base && p.base.entidades.length <= 60000) {
    for (const e of p.base.entidades) {
      if (!p.base.camadas[e.c]?.visivel) continue
      if (e.t === 'l' || e.t === 'h') {
        const pts: string[] = []
        for (let i = 0; i < e.p.length; i += 2) pts.push(`${X(e.p[i])},${Y(e.p[i + 1])}`)
        ls.push(e.t === 'h' ? `<polygon points="${pts.join(' ')}" fill="#c9ced6"/>` : `<poly${e.f ? 'gon' : 'line'} points="${pts.join(' ')}" fill="none" stroke="#777" stroke-width="${n(lw)}"/>`)
      } else if (e.t === 'c') ls.push(`<circle cx="${X(e.x)}" cy="${Y(e.y)}" r="${n(e.r)}" fill="none" stroke="#777" stroke-width="${n(lw)}"/>`)
      else if (e.h > W / 400)
        ls.push(`<text x="${X(e.x)}" y="${Y(e.y)}" font-size="${n(e.h)}" fill="#666"${e.r ? ` transform="rotate(${-e.r} ${X(e.x)} ${Y(e.y)})"` : ''}>${esc(e.s)}</text>`)
    }
  }
  for (const r of p.rotas)
    ls.push(`<polyline points="${r.pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}" fill="none" stroke="#ad1457" stroke-width="${n(lw * 2.5)}" stroke-dasharray="${n(lw * 10)} ${n(lw * 6)}"/>`)
  for (const e of p.elementos) {
    const t = TIPOS[e.tipo]
    if (!t) continue
    const k = Math.max(1, (W * 0.012) / raioSimbolo(t.simbolo))
    const cor = COR[SISTEMAS[t.sistema].cor] ?? '#222'
    for (const q of colocar(t.simbolo, e, k) as Prim[]) {
      if (q.t === 'l') {
        const pts: string[] = []
        for (let i = 0; i < q.p.length; i += 2) pts.push(`${X(q.p[i])},${Y(q.p[i + 1])}`)
        ls.push(`<poly${q.f ? 'gon' : 'line'} points="${pts.join(' ')}" fill="${q.cheio ? cor : q.f ? '#fff' : 'none'}" stroke="${cor}" stroke-width="${n(lw * 1.6)}"/>`)
      } else if (q.t === 'c') ls.push(`<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="${n(q.r)}" fill="#fff" stroke="${cor}" stroke-width="${n(lw * 1.6)}"/>`)
      else ls.push(`<text x="${X(q.x)}" y="${Y(q.y)}" font-size="${n(q.h)}" fill="${cor}" text-anchor="middle" dominant-baseline="central" font-weight="700">${esc(q.s)}</text>`)
    }
    const r = raioSimbolo(t.simbolo) * k
    ls.push(`<text x="${X(e.x)}" y="${n(lim.y1 - e.y + r + W * 0.014)}" font-size="${n(W * 0.012)}" fill="${cor}" text-anchor="middle">${esc(a.rotulos.get(e.id))}</text>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(W)} ${n(H)}" font-family="Arial, sans-serif" class="planta-svg">${ls.join('')}</svg>`
}

function linhaExigencia(i: ItemExigencia) {
  return `<tr><td>${esc(i.smsci)}${i.vital ? ' <small>(vital)</small>' : ''}</td><td>${esc(i.in)}</td><td>${ROTULO_STATUS[i.status]}${i.abrangencia ? `<br><small>${esc(i.abrangencia)}</small>` : ''}</td></tr>`
}

function ambientesHtml(p: Projeto): string {
  const pr = p.processamento
  if (!pr?.ambientes.length) return ''
  const soma = pr.ambientes.reduce((t, a) => t + a.area, 0)
  return `<h3>Ambientes do pavimento</h3>
<table class="grade"><thead><tr><th>Ambiente</th><th>Área útil (m²)</th><th>Saídas diretas</th></tr></thead><tbody>
${pr.ambientes.map((a) => `<tr><td>${esc(a.nome)}</td><td class="n">${fmt(a.area)}</td><td class="n">${a.saidas || '—'}</td></tr>`).join('')}
<tr><th>Total</th><th class="n">${fmt(soma)}</th><th class="n">${pr.saidas.length}</th></tr>
</tbody></table>
<p>Saídas para o exterior: ${pr.saidas.map((x, i) => `S${i + 1} com ${fmt(x.largura)} m`).join('; ') || 'não identificadas'}.</p>`
}

export function gerarMemorial(p: Projeto, r: ResultadoConjunto | null, a: Analise, o: Orcamento): string {
  const d = p.dados
  const hoje = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
  const multi = (r?.partes.length ?? 0) > 1
  const secoes: string[] = []
  let ns = 0
  const sec = (titulo: string, corpo: string) => secoes.push(`<section><h2>${++ns}. ${esc(titulo)}</h2>${corpo}</section>`)

  // 1. identificação
  sec(
    'Identificação',
    `<table class="dados">
<tr><th>Projeto</th><td>${esc(p.nome || 'Projeto sem nome')}</td></tr>
<tr><th>Endereço</th><td>${esc(p.endereco || '—')}</td></tr>
<tr><th>Responsável técnico</th><td>${esc(p.responsavel || '—')}</td></tr>
<tr><th>Normas</th><td>Instruções Normativas do CBMSC (IN 1 – Parte 2, 2024, e INs específicas de cada sistema)</td></tr>
</table>`,
  )

  // 2. características
  const riscos = d.riscos.map((id) => MOTOR.RISCOS.find((x) => x.id === id)?.nome).filter(Boolean)
  sec(
    'Características da edificação',
    `<table class="dados">
<tr><th>Ocupação${multi ? 'ões' : ''}</th><td>${r ? r.partes.map((x) => `${esc(nomeDivisao(x.divisao))}${multi ? ` — ${esc(x.papel)}, ${fmt(x.area)} m²` : ''}`).join('<br>') : esc(d.divisao ? nomeDivisao(d.divisao) : '—')}</td></tr>
<tr><th>Área total construída</th><td>${d.area != null ? fmt(d.area) + ' m²' : '—'}</td></tr>
<tr><th>Pavimentos</th><td>${d.pavimentos}</td></tr>
<tr><th>Altura (IN 1, art. 8º)</th><td>${fmt(d.altura)} m</td></tr>
<tr><th>Lotação</th><td>${d.lotacao != null ? `${d.lotacao} pessoas` : 'não informada'}</td></tr>
<tr><th>Gás combustível</th><td>${d.gas == null ? 'não informado' : d.gas ? 'possui instalação' : 'não possui instalação'}</td></tr>
${riscos.length ? `<tr><th>Riscos específicos</th><td>${riscos.map(esc).join('; ')}</td></tr>` : ''}
</table>${p.observacoes ? `<p>${esc(p.observacoes).replace(/\n/g, '<br>')}</p>` : ''}${ambientesHtml(p)}`,
  )

  // 3. enquadramento e exigências
  if (r) {
    const parte0 = r.partes[0].resultado
    sec(
      'Enquadramento e medidas de segurança exigidas',
      `<p>${r.motivo.map(esc).join(' ')}</p>
${!multi && parte0.tabela ? `<p>Tabela aplicável: <b>${esc(parte0.tabela.nome)}</b>${parte0.coluna ? `, coluna <b>${esc(parte0.coluna.rotulo)}</b>` : ''}.</p>` : ''}
${r.alertas.map((x) => `<p class="alerta">${esc(x)}</p>`).join('')}
<table class="grade"><thead><tr><th>Sistema / medida</th><th>Norma</th><th>Situação</th></tr></thead><tbody>
${r.itens.filter((i) => i.status !== 'nao_exigido').map(linhaExigencia).join('')}
</tbody></table>
<p class="pequeno">Não exigidos: ${r.itens.filter((i) => i.status === 'nao_exigido').map((i) => esc(i.smsci)).join('; ') || '—'}.</p>`,
    )
  }

  // 4. sistemas projetados
  const projetados = a.sistemas.filter((s) => s.total || (s.sistema === 'saidas' && (a.saidas || a.rotas.length)) || s.item?.status === 'exigido')
  if (projetados.length) {
    const blocos = projetados.map((s) => {
      const info = SISTEMAS[s.sistema]
      const quadro = s.tipos.length
        ? `<table class="grade"><thead><tr><th>Equipamento</th><th>Especificação</th><th>Qtd.</th><th>Identificação na planta</th></tr></thead><tbody>${s.tipos
            .map((q) => {
              const t = TIPOS[q.tipo]
              return `<tr><td>${esc(t.nome)}</td><td>${esc(t.especificacao)}</td><td class="n">${q.qtd} ${esc(t.unidade)}</td><td>${esc(q.rotulos.join(', '))}</td></tr>`
            })
            .join('')}</tbody></table>`
        : s.sistema === 'saidas'
          ? ''
          : '<p class="alerta">Exigido, mas ainda sem elementos lançados na planta.</p>'
      const obs = p.elementos
        .filter((e) => TIPOS[e.tipo]?.sistema === s.sistema && e.obs?.trim())
        .map((e) => `<li><b>${esc(a.rotulos.get(e.id))}</b>: ${esc(e.obs)}</li>`)
        .join('')
      return `<h3>${esc(info.nome)} (${esc(info.in)})${s.item ? ` — ${ROTULO_STATUS[s.item.status].toLowerCase()}` : ''}</h3>
<ul>${criterios(s.sistema, p, a)
        .map((c) => `<li>${esc(c)}</li>`)
        .join('')}</ul>${quadro}${obs ? `<ul class="obs">${obs}</ul>` : ''}`
    })
    sec('Sistemas e medidas projetados', blocos.join(''))
  }

  // 5. demais exigências (sem representação na planta)
  if (r) {
    const comPlanta = new Set(a.sistemas.map((s) => s.item?.smsci).filter(Boolean))
    const outros = r.itens.filter((i) => i.status !== 'nao_exigido' && !comPlanta.has(i.smsci))
    if (outros.length)
      sec(
        'Demais medidas exigidas',
        `<p>Medidas sem representação gráfica nesta planta, a atender conforme as respectivas instruções normativas:</p><ul>${outros
          .map((i) => `<li><b>${esc(i.smsci)}</b> (${esc(i.in)})${i.status === 'verificar' ? ' — a verificar' : ''}</li>`)
          .join('')}</ul>`,
      )
  }

  // 6. planta
  if (p.base || p.elementos.length) {
    const svg = plantaSvg(p, a)
    if (svg) sec('Planta de prevenção (esquema)', `<figure>${svg}<figcaption>Localização dos equipamentos sobre a arquitetura. A prancha em escala é o arquivo DWG exportado.</figcaption></figure>`)
  }

  // 7. quadro de quantidades e estimativa
  if (o.grupos.length)
    sec(
      'Quadro de quantidades e estimativa de custo',
      `<table class="grade"><thead><tr><th>Item</th><th>Un.</th><th>Qtd.</th><th>Total</th></tr></thead><tbody>${o.grupos
        .map(
          (g) =>
            `<tr class="g"><td colspan="4">${esc(g.nome)}</td></tr>` +
            g.itens.map((i) => `<tr><td>${esc(i.descricao)}</td><td>${esc(i.unidade)}</td><td class="n">${fmt(i.qtd, i.qtd % 1 ? 2 : 0)}</td><td class="n">${moeda(i.total)}</td></tr>`).join(''),
        )
        .join('')}
<tr class="g"><td colspan="3">Custo direto</td><td class="n">${moeda(o.custo)}</td></tr>
<tr><td colspan="3">BDI (${fmt(p.bdi, 1)}%)</td><td class="n">${moeda(o.bdi)}</td></tr>
<tr class="g"><td colspan="3">Total estimado</td><td class="n">${moeda(o.total)}</td></tr></tbody></table>`,
    )

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(p.nome || 'Projeto')} – Memorial PPCI</title>
<style>
@page{size:A4;margin:18mm 16mm}
body{font:11pt/1.5 Arial,Helvetica,sans-serif;color:#111;margin:0;padding:24px 32px;max-width:900px}
header.capa{display:flex;gap:14px;align-items:center;border-bottom:2px solid #c8371e;padding-bottom:10px;margin-bottom:18px}
header.capa svg{width:44px;height:44px}
header.capa h1{font-size:17pt;margin:0}header.capa p{margin:2px 0 0;color:#555}
h2{font-size:13pt;margin:22px 0 8px;border-bottom:1px solid #ccc;padding-bottom:3px}
h3{font-size:11.5pt;margin:16px 0 6px}
table{border-collapse:collapse;width:100%;margin:6px 0 10px;font-size:10pt}
td,th{border:1px solid #bbb;padding:4px 7px;vertical-align:top;text-align:left}
th{background:#f0f0f0}table.dados th{width:32%}
td.n{text-align:right;white-space:nowrap}
tr.g td{background:#f5f5f5;font-weight:700}
.alerta{background:#fff4e0;border-left:4px solid #d98b00;padding:5px 9px}
.pequeno{font-size:9.5pt;color:#555}
figure{margin:8px 0;break-inside:avoid}figcaption{font-size:9pt;color:#555;margin-top:4px}
.planta-svg{width:100%;max-height:900px;border:1px solid #ccc}
.assinatura{margin-top:60px;text-align:center}.assinatura div{border-top:1px solid #333;width:320px;margin:0 auto;padding-top:4px}
section{break-inside:auto}h2,h3{break-after:avoid}
</style></head><body>
<header class="capa">${ICONE_SVG}<div><h1>Memorial descritivo – Projeto de Prevenção e Segurança Contra Incêndio</h1><p>${esc(p.nome || 'Projeto sem nome')}${p.endereco ? ' · ' + esc(p.endereco) : ''}</p></div></header>
${secoes.join('\n')}
<div class="assinatura"><p>${esc(p.endereco ? p.endereco.split(',').pop()?.trim() : '')}${p.endereco ? ', ' : ''}${hoje}</p><div>${esc(p.responsavel || 'Responsável técnico')}</div></div>
<p class="pequeno">Documento gerado pelo Programa PPCI como apoio ao projeto; a verificação final e a responsabilidade técnica são do RT. Fonte das exigências: ${esc(MOTOR.fonte)}.</p>
</body></html>`
}
