/**
 * Catálogo dos elementos de prevenção que podem ser inseridos na planta:
 * símbolo (em metros, em torno do ponto de inserção), camada, sistema,
 * texto do memorial e dados do orçamento.
 *
 * Códigos SINAPI conferidos na tabela de referência 03/2023 (só onde a
 * descrição bate). Não há composição SINAPI para extintor PQS **ABC** nem
 * para o sistema de alarme endereçável: ficam sem código. Preços padrão são
 * ilustrativos e editáveis na aba Orçamento.
 */

export type Sistema = 'extintores' | 'iluminacao' | 'sinalizacao' | 'alarme' | 'deteccao' | 'hidrantes' | 'saidas'

export const SISTEMAS: Record<Sistema, { nome: string; in: string; camada: string; cor: number }> = {
  extintores: { nome: 'Extintores de incêndio', in: 'IN 6', camada: 'PCI-EXTINTOR', cor: 1 },
  iluminacao: { nome: 'Iluminação de emergência', in: 'IN 11', camada: 'PCI-ILUMINACAO', cor: 30 },
  sinalizacao: { nome: 'Sinalização para abandono de local', in: 'IN 13', camada: 'PCI-SINALIZACAO', cor: 3 },
  alarme: { nome: 'Alarme de incêndio', in: 'IN 12', camada: 'PCI-ALARME', cor: 5 },
  deteccao: { nome: 'Detecção automática de incêndio', in: 'IN 12', camada: 'PCI-DETECCAO', cor: 4 },
  hidrantes: { nome: 'Sistema hidráulico preventivo', in: 'IN 7', camada: 'PCI-HIDRANTE', cor: 1 },
  saidas: { nome: 'Saídas de emergência', in: 'IN 9', camada: 'PCI-SAIDAS', cor: 6 },
}

/** Primitivas de símbolo (m, relativas ao ponto de inserção, antes da rotação). */
export type Prim =
  | { t: 'l'; p: number[]; f?: 1; cheio?: 1 }
  | { t: 'c'; x: number; y: number; r: number; cheio?: 1 }
  | { t: 't'; x: number; y: number; h: number; s: string; fixo?: 1 }

export interface TipoElemento {
  id: string
  nome: string
  /** prefixo da identificação na planta (EX-01, IE-01…) */
  prefixo: string
  sistema: Sistema
  simbolo: Prim[]
  /** descrição na planilha orçamentária */
  descricao: string
  unidade: string
  preco: number
  codigo: string
  /** especificação no memorial */
  especificacao: string
}

const ret = (w: number, h: number, dx = 0, dy = 0): Prim => ({
  t: 'l',
  p: [dx - w / 2, dy - h / 2, dx + w / 2, dy - h / 2, dx + w / 2, dy + h / 2, dx - w / 2, dy + h / 2],
  f: 1,
})
const txt = (s: string, h = 0.13, x = 0, y = 0): Prim => ({ t: 't', x, y, h, s })

const extintor = (sigla: string): Prim[] => [
  { t: 'c', x: 0, y: 0, r: 0.25 },
  { t: 'l', p: [-0.17, -0.1, 0.17, -0.1, 0, 0.19], f: 1 },
  txt(sigla, 0.085, 0, -0.05),
]
const placa = (s: string): Prim[] => [ret(0.28, 0.28), txt(s, 0.16)]
const caixaLetras = (s: string, w = 0.34, h = 0.34): Prim[] => [ret(w, h), txt(s, 0.13)]

export const CATALOGO: TipoElemento[] = [
  {
    id: 'ext_abc4',
    nome: 'Extintor PQS ABC 4 kg',
    prefixo: 'EX',
    sistema: 'extintores',
    simbolo: extintor('ABC'),
    descricao: 'Extintor de incêndio portátil com carga de pó químico seco (PQS) ABC de 4 kg, capacidade extintora 2-A:20-B:C, com suporte de parede - fornecimento e instalação',
    unidade: 'un',
    preco: 220,
    codigo: '',
    especificacao: 'portátil, pó químico seco ABC, 4 kg, capacidade extintora mínima 2-A:20-B:C',
  },
  {
    id: 'ext_abc6',
    nome: 'Extintor PQS ABC 6 kg',
    prefixo: 'EX',
    sistema: 'extintores',
    simbolo: extintor('ABC'),
    descricao: 'Extintor de incêndio portátil com carga de pó químico seco (PQS) ABC de 6 kg, com suporte de parede - fornecimento e instalação',
    unidade: 'un',
    preco: 280,
    codigo: '',
    especificacao: 'portátil, pó químico seco ABC, 6 kg',
  },
  {
    id: 'ext_co2',
    nome: 'Extintor CO₂ 6 kg',
    prefixo: 'EX',
    sistema: 'extintores',
    simbolo: extintor('CO2'),
    descricao: 'Extintor de incêndio portátil com carga de CO2 de 6 kg, classe BC - fornecimento e instalação',
    unidade: 'un',
    preco: 650,
    codigo: '101907',
    especificacao: 'portátil, gás carbônico (CO₂), 6 kg, classes B e C',
  },
  {
    id: 'ext_ap',
    nome: 'Extintor água 10 L',
    prefixo: 'EX',
    sistema: 'extintores',
    simbolo: extintor('AP'),
    descricao: 'Extintor de incêndio portátil com carga de água pressurizada de 10 L, classe A - fornecimento e instalação',
    unidade: 'un',
    preco: 230,
    codigo: '101905',
    especificacao: 'portátil, água pressurizada, 10 L, classe A',
  },
  {
    id: 'ie_bloco',
    nome: 'Iluminação de emergência (bloco autônomo)',
    prefixo: 'IE',
    sistema: 'iluminacao',
    simbolo: [ret(0.5, 0.18), { t: 'l', p: [-0.25, -0.09, 0.25, 0.09] }, { t: 'l', p: [-0.25, 0.09, 0.25, -0.09] }],
    descricao: 'Luminária de emergência (bloco autônomo) com LEDs, bateria recarregável, autonomia mínima de 1 h - fornecimento e instalação',
    unidade: 'un',
    preco: 60,
    codigo: '97599',
    especificacao: 'bloco autônomo com LEDs, bateria selada recarregável, autonomia mínima de 1 hora',
  },
  {
    id: 'sinal_saida',
    nome: 'Placa SAÍDA',
    prefixo: 'S',
    sistema: 'sinalizacao',
    simbolo: [ret(0.6, 0.24), txt('SAÍDA', 0.12)],
    descricao: 'Placa de sinalização de saída de emergência, fotoluminescente, retangular 20 x 40 cm, PVC 2 mm antichamas - fornecimento e instalação',
    unidade: 'un',
    preco: 35,
    codigo: '37558',
    especificacao: 'placa "SAÍDA" fotoluminescente, 20 x 40 cm, instalada acima da porta, a até 0,10 m da verga',
  },
  {
    id: 'sinal_rota',
    nome: 'Placa de orientação (seta)',
    prefixo: 'S',
    sistema: 'sinalizacao',
    simbolo: [ret(0.6, 0.24), { t: 'l', p: [-0.2, 0, 0.12, 0] }, { t: 'l', p: [0.04, 0.07, 0.18, 0, 0.04, -0.07], f: 1, cheio: 1 }],
    descricao: 'Placa de orientação de rota de saída (seta), fotoluminescente, retangular 20 x 40 cm, PVC 2 mm antichamas - fornecimento e instalação',
    unidade: 'un',
    preco: 35,
    codigo: '37558',
    especificacao: 'placa de orientação com seta, fotoluminescente, 20 x 40 cm, a no mínimo 1,80 m do piso',
  },
  {
    id: 'sinal_ext',
    nome: 'Placa de extintor',
    prefixo: 'S',
    sistema: 'sinalizacao',
    simbolo: placa('E'),
    descricao: 'Placa de sinalização de equipamento (extintor), fotoluminescente, quadrada 20 x 20 cm, PVC 2 mm antichamas - fornecimento e instalação',
    unidade: 'un',
    preco: 22,
    codigo: '37556',
    especificacao: 'placa de identificação de extintor, fotoluminescente, 20 x 20 cm, acima do equipamento',
  },
  {
    id: 'sinal_alarme',
    nome: 'Placa de acionador de alarme',
    prefixo: 'S',
    sistema: 'sinalizacao',
    simbolo: placa('A'),
    descricao: 'Placa de sinalização de equipamento (acionador manual de alarme), fotoluminescente, quadrada 20 x 20 cm - fornecimento e instalação',
    unidade: 'un',
    preco: 22,
    codigo: '37556',
    especificacao: 'placa de identificação do acionador manual, fotoluminescente, 20 x 20 cm',
  },
  {
    id: 'sinal_hidrante',
    nome: 'Placa de hidrante',
    prefixo: 'S',
    sistema: 'sinalizacao',
    simbolo: placa('H'),
    descricao: 'Placa de sinalização de equipamento (abrigo de hidrante), fotoluminescente, quadrada 20 x 20 cm - fornecimento e instalação',
    unidade: 'un',
    preco: 22,
    codigo: '37556',
    especificacao: 'placa de identificação do abrigo de hidrante, fotoluminescente, 20 x 20 cm',
  },
  {
    id: 'al_acionador',
    nome: 'Acionador manual de alarme',
    prefixo: 'AM',
    sistema: 'alarme',
    simbolo: caixaLetras('AM'),
    descricao: 'Acionador manual de alarme de incêndio (botoeira tipo quebra-vidro) - fornecimento e instalação',
    unidade: 'un',
    preco: 120,
    codigo: '',
    especificacao: 'acionador manual tipo quebra-vidro, instalado entre 0,90 m e 1,35 m do piso',
  },
  {
    id: 'al_avisador',
    nome: 'Avisador sonoro e visual',
    prefixo: 'AV',
    sistema: 'alarme',
    simbolo: [{ t: 'c', x: 0, y: 0, r: 0.18 }, txt('AV', 0.11)],
    descricao: 'Avisador sonoro e visual (sirene com flash) para alarme de incêndio - fornecimento e instalação',
    unidade: 'un',
    preco: 110,
    codigo: '',
    especificacao: 'avisador sonoro e visual (sirene com sinalizador luminoso)',
  },
  {
    id: 'al_central',
    nome: 'Central de alarme',
    prefixo: 'CA',
    sistema: 'alarme',
    simbolo: caixaLetras('CA', 0.5, 0.34),
    descricao: 'Central de alarme de incêndio com bateria de autonomia - fornecimento e instalação',
    unidade: 'un',
    preco: 900,
    codigo: '',
    especificacao: 'central de alarme com fonte de alimentação e bateria',
  },
  {
    id: 'det_fumaca',
    nome: 'Detector de fumaça',
    prefixo: 'DF',
    sistema: 'deteccao',
    simbolo: [{ t: 'c', x: 0, y: 0, r: 0.18 }, txt('DF', 0.11)],
    descricao: 'Detector pontual de fumaça óptico - fornecimento e instalação',
    unidade: 'un',
    preco: 90,
    codigo: '',
    especificacao: 'detector pontual de fumaça, óptico',
  },
  {
    id: 'hid_abrigo',
    nome: 'Abrigo de hidrante',
    prefixo: 'H',
    sistema: 'hidrantes',
    simbolo: [ret(0.6, 0.3), txt('H', 0.16)],
    descricao: 'Abrigo para hidrante 90x60x17 cm com registro globo angular 45° 2 1/2", adaptador storz, mangueira de 20 m, redução e esguicho - fornecimento e instalação',
    unidade: 'un',
    preco: 2200,
    codigo: '96765',
    especificacao: 'abrigo 90 x 60 x 17 cm com registro globo angular 2 1/2", mangueira e esguicho',
  },
  {
    id: 'barra_antipanico',
    nome: 'Barra antipânico (porta dupla)',
    prefixo: 'BA',
    sistema: 'saidas',
    simbolo: [{ t: 'l', p: [-0.45, 0, 0.45, 0] }, { t: 'l', p: [-0.45, -0.08, -0.45, 0.08] }, { t: 'l', p: [0.45, -0.08, 0.45, 0.08] }, txt('BA', 0.11, 0, 0.14)],
    descricao: 'Barra antipânico dupla, cega no lado oposto - fornecimento e instalação',
    unidade: 'par',
    preco: 900,
    codigo: '39621',
    especificacao: 'barra antipânico dupla',
  },
]

export const TIPOS: Record<string, TipoElemento> = Object.fromEntries(CATALOGO.map((t) => [t.id, t]))

/** Ordem de exibição dos sistemas. */
export const ORDEM_SISTEMAS: Sistema[] = ['extintores', 'iluminacao', 'sinalizacao', 'alarme', 'deteccao', 'hidrantes', 'saidas']
