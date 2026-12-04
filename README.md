# Programa PPCI (CBMSC)

Aplicação web de apoio a projetos de prevenção contra incêndio conforme as Instruções
Normativas do Corpo de Bombeiros Militar de Santa Catarina.

**Página:** publicada pelo GitHub Pages a partir da pasta `docs/`.

## Etapa atual: 2 — Exigências de SMSCI (IN 1 - Parte 2)
- Tabela 1 (ocupações) e Tabelas 2 a 29 (exigências) extraídas do PDF da norma, com o texto das notas.
- Escolha automática da tabela e da coluna (área, altura, pavimentos — arts. 7º e 8º).
- Notas de todas as tabelas (2 a 29) escritas como regras: o programa decide sozinho as que dependem de
  área, altura, pavimentos, lotação ou divisão. As que dependem de algo que ele não sabe (átrios, GLP,
  área de depósito, carga de incêndio…) aparecem como "a verificar", com o motivo.
- Várias ocupações no mesmo imóvel (arts. 10 a 12): o programa classifica em mista (> 10% da área),
  secundária (≤ 10%) ou subsidiária, e aplica soma de áreas, altura total ou por ocupação
  (compartimentadas) e blocos isolados. Cada sistema mostra a abrangência (toda a edificação ou só uma área).
- Gás combustível (IN 8) só quando há instalação; riscos específicos do art. 15 (ex.: piscinas — IN 33).
- Conferido com memoriais reais aprovados: escola E-1 (Tabela 7) e complexo aquático F-3 + E-1
  (mesmos 14 sistemas do comprovante do CBMSC).
- Projetos salvos no navegador, com exportar/importar arquivo; relatório para baixar ou imprimir.

Resultado de apoio:
a verificação final e a responsabilidade técnica são do RT.

## Estrutura
| Pasta | Conteúdo |
|---|---|
| `docs/` | a aplicação web (HTML + `motor.js` + `dados/`) servida pelo GitHub Pages |
| `dados/` | base gerada das normas e `condicoes_notas.json` (notas escritas como regras) |
| `app/motor.py` | o mesmo motor de regras em Python (testes e futuras etapas com DXF) |
| `ferramentas/` | scripts que geram `dados/` a partir dos PDFs |
| `testes/` | casos conferidos manualmente com a norma |

## Atualizar a base quando a norma mudar
```bash
python ferramentas/gerar_base_in01.py normas_pdf/IN01_parte2.pdf dados/
python -c "import json;[json.dump(json.load(open(f'dados/{f}.json')),open(f'docs/dados/{f}.json','w'),ensure_ascii=False,separators=(',',':')) for f in ('ocupacoes','exigencias','condicoes_notas','riscos_especificos')]"
python -m pytest testes && node testes/test_motor_js.js
```
