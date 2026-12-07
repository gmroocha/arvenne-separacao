import { expect, test } from 'vitest'
import { nomePadrao } from '../../src/lib/nomeProduto'

// Resultados conferidos contra titulo() de ~/arvenne-brain/scripts/olist_nomes_titulo_fn.py (padrão Olist de 03/12/2026);
// os casos de pontuação colada (parênteses, vírgula, ponto, dois-pontos) divergem do Python de propósito.
const CASOS: [string, string][] = [
  ['ANEL ABAULADO NAS PONTAS', 'Anel Abaulado nas Pontas'],
  ['ANEL 2 V VAZADOS', 'Anel 2 V Vazados'],
  ['COLAR PONTO DE LUZ 45CM', 'Colar Ponto de Luz 45cm'],
  ['BRINCO ARGOLA 10MM EM PRATA 925', 'Brinco Argola 10mm em Prata 925'],
  ['ANEL FOLHA 18K', 'Anel Folha 18K'],
  ['PULSEIRA LR 20CM P', 'Pulseira LR 20cm P'],
  ['PINGENTE N°14 COM ZIRCONIA', 'Pingente N°14 com Zirconia'],
  ['ANEL (VAZADO) - PU', 'Anel (Vazado) - PU'],
  ['ANEL C/ PEDRA', 'Anel c/ Pedra'],
  ['BRINCO ARGOLA 3X5MM', 'Brinco Argola 3x5mm'],
  ['ANEL AAA ABC', 'Anel AAA ABC'],
  ['PULSEIRA-ELO', 'Pulseira-Elo'],
  ['DE ANEL', 'De Anel'],
  ['  anel   de   prata  ', 'Anel de Prata'],
  ['CORRENTE 1,5MM + PINGENTE | LED', 'Corrente 1,5mm + Pingente | LED'],
  ['ANEL A E O', 'Anel a e o'],
  ['BRINCO "LUA" GG', 'Brinco "Lua" GG'],
  ['COLAR 1/2M', 'Colar 1/2m'],
  ['ANEL SOLITÁRIO À MÃO', 'Anel Solitário à Mão'],
  ['anel n°16 ou n°18', 'Anel n°16 ou n°18'],
  ['CORRENTE (10MM)', 'Corrente (10mm)'],
  ['ANEL (PU)', 'Anel (PU)'],
  ['BRINCO 45CM,', 'Brinco 45cm,'],
  ['COLAR (LR), 18K: LISO.', 'Colar (LR), 18K: Liso.'],
  ['ANEL (VAZADO), (PU)', 'Anel (Vazado), (PU)'],
]

test.each(CASOS)('nomePadrao(%s)', (entrada, esperado) => {
  expect(nomePadrao(entrada)).toBe(esperado)
})

test('nomePadrao: vazio continua vazio e o resultado não muda se aplicado de novo', () => {
  expect(nomePadrao('')).toBe('')
  for (const [, saida] of CASOS) expect(nomePadrao(nomePadrao(saida))).toBe(nomePadrao(saida))
})
