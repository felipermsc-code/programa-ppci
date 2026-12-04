# Programa PPCI (CBMSC)

Aplicação web de apoio a projetos de prevenção contra incêndio conforme as Instruções
Normativas do Corpo de Bombeiros Militar de Santa Catarina.

**Página:** publicada pelo GitHub Pages a partir da pasta `docs/`.

## Etapa atual: 3 — Planta baixa, memorial e orçamento
A aplicação tem quatro abas, todas ligadas ao mesmo projeto:

| Aba | O que faz |
|---|---|
| **Exigências** | dados do imóvel e sistemas exigidos pela IN 1 (Tabelas 1 a 29, notas, ocupações mistas) |
| **Planta baixa** | importa o DWG/DXF da arquitetura e permite inserir, mover, girar e apagar extintores, iluminação, sinalização, alarme, detecção, hidrantes, barras antipânico e rotas de fuga |
| **Memorial** | memorial descritivo gerado a partir das exigências e da planta (imprimir/PDF ou baixar HTML) |
| **Orçamento** | quantitativo tirado da planta, preço unitário e código SINAPI editáveis, itens avulsos, BDI e exportação CSV |

Qualquer mudança na planta atualiza na hora o memorial e o orçamento. Desfazer/Refazer (Ctrl+Z / Ctrl+Y)
vale para tudo. Os projetos ficam gravados no navegador (salvamento automático) e podem ser exportados
em arquivo `.ppci.json`.

### Planta baixa
- **Importar planta:** DWG (R14 a 2018+) ou DXF. A leitura é feita no próprio navegador (o arquivo não é enviado
  a lugar nenhum). A unidade (mm, cm ou m) é sugerida pelo tamanho do desenho; camadas de selo/carimbo começam ocultas.
- **Inserir:** escolha o símbolo na paleta e clique na planta (R gira antes de inserir).
- **Editar:** clique para selecionar (Shift soma à seleção), arraste para mover, R gira, Delete apaga, Esc cancela.
- **Rota de fuga:** clique os pontos (Shift = ortogonal), Enter ou duplo clique termina, Backspace volta um ponto.
- **Verificações:** número mínimo de extintores, placa junto ao extintor, espaçamento da iluminação (4 × altura),
  placa de SAÍDA, central e acionador de alarme, unidades de passagem das saídas e comprimento das rotas.
- **Exportar:** "DWG prevenção" só com as camadas PCI-* (colar no desenho original com *Colar nas coordenadas
  originais*); "DWG completo"/"DXF completo" com a arquitetura junto. Cada tipo vira um bloco `PPCI_<TIPO>` e há legenda.

Preços padrão do orçamento são ilustrativos: troque pelos valores de referência (SINAPI-SC ou cotação).

Resultado de apoio:
a verificação final e a responsabilidade técnica são do RT.

## Estrutura
| Pasta | Conteúdo |
|---|---|
| `web/` | código-fonte da aplicação (React + TypeScript + Vite) |
| `docs/` | aplicação compilada (`npm run build` em `web/`), servida pelo GitHub Pages |
| `dados/` | base gerada das normas e `condicoes_notas.json` (notas escritas como regras) |
| `app/motor.py` | o mesmo motor de regras em Python (testes) |
| `ferramentas/` | scripts que geram `dados/` a partir dos PDFs |
| `testes/` | casos conferidos manualmente com a norma |

## Desenvolver
```bash
cd web && npm install && npm run dev     # servidor local
npm test && npm run build                # testes e recompilar docs/
```

## Atualizar a base quando a norma mudar
```bash
python ferramentas/gerar_base_in01.py normas_pdf/IN01_parte2.pdf dados/
python -m pytest testes && node testes/test_motor_js.mjs
cd web && npm run build
```
