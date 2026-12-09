import { expect, test } from 'vitest'
import { variacoesNoNome } from '../../src/lib/nomeProduto'

test('acha valores de variação no nome, palavra inteira, sem ligar para acento e maiúscula', () => {
  expect(variacoesNoNome('Pingente Ponta Pedra Natural Jaspe P', ['Jaspe', 'Apatita', 'P', 'M', 'G', 'Jaspe'])).toEqual(['Jaspe', 'P'])
  expect(variacoesNoNome('Pingente Ônix Quartzo Rosa', ['Onix', 'Quartzo rosa', 'Rosa claro'])).toEqual(['Onix', 'Quartzo rosa'])
})

test('pedaço de palavra não conta; nome limpo não avisa', () => {
  expect(variacoesNoNome('Pingente Ponta Pedra Natural', ['P', 'M', 'G', 'Jaspe'])).toEqual([])
  expect(variacoesNoNome('Anel Jasper', ['Jaspe'])).toEqual([])
  expect(variacoesNoNome('', ['Jaspe'])).toEqual([])
})
