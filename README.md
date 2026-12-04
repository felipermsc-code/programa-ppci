# Programa PPCI (CBMSC)

Aplicação web de apoio a projetos de prevenção contra incêndio conforme as Instruções
Normativas do Corpo de Bombeiros Militar de Santa Catarina.

**Página:** publicada pelo GitHub Pages a partir da pasta `docs/`.

## Etapa atual: 4 — Processamento automático da planta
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

### Fluxo
1. **Exigências:** ocupação, área, altura e lotação (parâmetros).
2. **Planta baixa → Importar planta → Importar e processar** (ou o botão **⚙ Processar** depois).
3. O programa gera a proposta: extintores, placas, iluminação, alarme, detecção e hidrantes (só os sistemas
   exigidos), placas de saída e de orientação e a rota de fuga mais desfavorável. Memorial e orçamento ficam prontos.
4. Conferência: mover, trocar ou apagar o que precisar. Processar de novo refaz só o que foi gerado
   automaticamente e não foi ajustado à mão.
5. Exportar DWG/DXF, memorial (PDF) e orçamento (CSV).

### Como o processamento funciona
- **Paredes:** camadas com pares de linhas paralelas a 6–50 cm, hachuras finas ou nome de parede (wall, parede, alvenaria…).
  Camadas de cota, texto, selo, mobiliário, piso e cobertura são ignoradas; camadas ocultas na importação também.
- **Portas:** arcos de abertura (raio 0,45–1,50 m, 60°–120°). Vãos sem porta desenhada também viram passagem.
- **Ambientes e saídas:** a planta vira uma grade (8 cm); o interior é separado do exterior e dividido em ambientes
  pelas portas. Cortes e fachadas desenhados ao lado (sem portas) são descartados. Nomes vêm dos textos dentro de cada ambiente.
- **Critérios:** extintor a no máximo 30 m de caminhamento (IN 6, art. 7) e mínimo de 2 por pavimento acima de 100 m²;
  acionador a no máximo 30 m (IN 12); mangueira de 30 m (IN 7); detector em malha de 9 m (NBR 17240);
  iluminação sobre cada saída e a no máximo 0,6 × 4h de qualquer ponto (IN 11), dispensada em ambientes com menos
  de 8 m² e um só acesso; placa SAÍDA sobre cada saída e placa de orientação na porta dos ambientes sem saída
  própria e a cada 15 m de rota (IN 13). Os critérios estão em `web/src/engine/processar.ts` (`CRITERIOS`).
- O painel da direita mostra o resumo e o que precisa ser conferido (largura das saídas, isenções, rota × Tabela 8 da IN 9).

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
