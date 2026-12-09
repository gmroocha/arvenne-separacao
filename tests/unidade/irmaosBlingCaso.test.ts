import { expect, test } from 'vitest'
import { linhasDaGrade } from '../../src/lib/cadastro'
import { candidatosBling, coresDoBling, corDoNomeBling, gradeDeIrmaos, nucleoDoNome, tipoSugerido, tiposDaCategoria } from '../../src/lib/irmaosBling'

// Caso real do Bling (09/12/2026): código 32T2-07J com 7 irmãos; "quartzo verde" é a Jade da lista e "ponta de pedra" = "ponta pedra".
const CORES = ['Cristal', 'Safira', 'Rosa opala']
const CASO = [
  { codigo: '32T2-07J', nome: 'Pingente ponta pedra natural jaspe p' },
  { codigo: '32T2-07A', nome: 'Pingente ponta pedra natural apatite p' },
  { codigo: '32T2-07AM', nome: 'Pingente ponta pedra natural amazonita p' },
  { codigo: '32T2-07QV', nome: 'Pingente ponta pedra natural quartzo verde p' },
  { codigo: '32T2-07S', nome: 'Pingente ponta pedra natural sodalita p' },
  { codigo: '32T2-07T', nome: 'Pingente ponta pedra natural turmalina p' },
  { codigo: '32T2-07TQ', nome: 'PINGENTE PONTA DE PEDRA NATURAL TURQUESA' },
]
const PEDRAS_CASO = ['Amazonita', 'Apatita', 'Jade', 'Jaspe', 'Sodalita', 'Turquesa']

test('sinônimo de várias palavras: "quartzo verde" é a Jade da lista (e a mais longa continua ganhando)', () => {
  expect(corDoNomeBling('Pingente ponta pedra natural quartzo verde p', PEDRAS_CASO)).toBe('Jade')
  expect(corDoNomeBling('Pingente quartzo verde', ['Quartzo', 'Jade'])).toBe('Jade')
  expect(corDoNomeBling('Pingente quartzo rosa', ['Quartzo rosa', 'Jade'])).toBe('Quartzo rosa')
  expect(corDoNomeBling('Pingente quartzo', ['Jade'])).toBeNull() // só junto com "verde"
  expect(nucleoDoNome('Pingente ponta pedra natural quartzo verde p', PEDRAS_CASO)).toBe(nucleoDoNome('Pingente ponta pedra natural jaspe p', PEDRAS_CASO))
})

test('o miolo do nome ignora "de", "da", "do", "das" e "dos": a Turquesa (TQ) passa a vir marcada com o resto do modelo', () => {
  expect(nucleoDoNome('PINGENTE PONTA DE PEDRA NATURAL TURQUESA', PEDRAS_CASO)).toBe('pingente ponta pedra natural')
  expect(nucleoDoNome('Pingente da ponta dos cristais', [])).toBe('pingente ponta cristais')
  expect(nucleoDoNome('Pingente olho de tigre p', ['Olho de tigre'])).toBe('pingente') // o "de" da própria pedra sai com ela
  const c = candidatosBling('32T2-07J', CASO[0], CASO.slice(1), PEDRAS_CASO)
  // Turmalina não está na lista: o miolo é o do digitado seguido de uma palavra a mais, e vem marcada (a pessoa desmarca se não for desta peça).
  expect(c.map((x) => [x.codigo, x.marcado])).toEqual(CASO.map((x) => [x.codigo, true]))
})

test('tipo de medida: grupo fixo da categoria, o valor de cada irmão é o que diferencia o nome e cada variação guarda o código do irmão', () => {
  const r = gradeDeIrmaos(CASO, '32T2-07', CORES, PEDRAS_CASO, 'Tamanho')!
  expect(r.grade.grupos).toHaveLength(1)
  expect(r.grade.grupos[0]).toMatchObject({ tipo: 'Tamanho', nome: '' })
  expect(r.grade.grupos[0].itens.map((i) => i.valor)).toEqual(['Jaspe', 'Apatite', 'Amazonita', 'Quartzo verde', 'Sodalita', 'Turmalina', 'Turquesa'])
  expect(r.grade.grupos[0].itens.every((i) => i.codigo === '')).toBe(true) // medida não tem código por item
  const linhas = linhasDaGrade(r.grade, 'PINGENTE')
  expect(linhas.map((l) => r.codigos[l.id])).toEqual(CASO.map((i) => i.codigo))
  const c = coresDoBling('32T2-07J', { nome: CASO[0].nome }, CASO.slice(1), CORES, { pedras: PEDRAS_CASO, tipo: 'Tamanho da pedra' })!
  expect(c.grade.grupos[0].tipo).toBe('Tamanho da pedra')
  expect(Object.keys(c.codigos)).toHaveLength(7)
})

test('Pedra com valor fora da lista: o confirmado como novo entra como item novo (com bolinha e sigla) e o código do irmão continua valendo', () => {
  const pedras = ['Amazonita', 'Apatita', 'Jade', 'Jaspe', 'Sodalita'] // sem Turmalina nem Turquesa
  // Sem confirmar, Pedra não monta e cai em "Outra" (como antes).
  expect(gradeDeIrmaos(CASO, '32T2-07', CORES, pedras, 'Pedra')!.grade.grupos[0].tipo).toBe('Personalizada')
  const novos = { '32T2-07T': { valor: 'Turmalina', hex: '#1B4D3E', codigo: 'TUR' }, '32t2-07tq': { valor: 'Turquesa' } }
  const r = gradeDeIrmaos(CASO, '32T2-07', CORES, pedras, 'Pedra', novos)!
  expect(r.grade.grupos[0]).toMatchObject({ tipo: 'Pedra', nome: '' })
  expect(r.grade.grupos[0].itens).toEqual([
    { valor: 'Jaspe', codigo: '' }, { valor: 'Apatita', codigo: '' }, { valor: 'Amazonita', codigo: '' }, { valor: 'Jade', codigo: '' }, { valor: 'Sodalita', codigo: '' },
    { valor: 'Turmalina', codigo: 'TUR', hex: '#1B4D3E' }, { valor: 'Turquesa', codigo: '' },
  ])
  const linhas = linhasDaGrade(r.grade, 'PINGENTE')
  expect(linhas.map((l) => r.codigos[l.id])).toEqual(CASO.map((i) => i.codigo))
  expect(linhas[5].atributos[0]).toMatchObject({ valor: 'Turmalina', hex: '#1B4D3E', codigo: 'TUR' })
  // Dois com o mesmo nome (um novo igual a um da lista): não monta.
  expect(gradeDeIrmaos(CASO, '32T2-07', CORES, pedras, 'Pedra', { '32T2-07T': { valor: 'jaspe' }, '32T2-07TQ': { valor: 'Turquesa' } })!.grade.grupos[0].tipo).toBe('Personalizada')
})

test('tipos oferecidos no card: os da categoria (Cor, Pedra, medidas) mais Outra; sem categoria, Cor, Pedra e Outra; corrente não tem cor', () => {
  expect(tiposDaCategoria('PINGENTE')).toEqual(['Cor', 'Pedra', 'Tamanho', 'Tamanho da pedra', 'Criança', 'Outra'])
  expect(tiposDaCategoria('ANEL')).toEqual(['Cor', 'Pedra', 'Tamanho', 'Tamanho da pedra', 'Outra'])
  expect(tiposDaCategoria('CORRENTE')).toEqual(['Comprimento', 'Espessura', 'Outra'])
  expect(tiposDaCategoria('')).toEqual(['Cor', 'Pedra', 'Outra'])
})

test('tipo sugerido com a maioria reconhecida: Pedra mesmo com uma fora da lista (vira pedra nova ao criar); metade ou repetido continua Outra', () => {
  const nomes = CASO.map((i) => i.nome)
  const pedras = ['Amazonita', 'Apatita', 'Jade', 'Jaspe', 'Sodalita'] // sem Turmalina nem Turquesa: 5 de 7 reconhecidas
  expect(tipoSugerido(nomes, CORES, pedras)).toBe('Pedra')
  expect(tipoSugerido(nomes, CORES, ['Jaspe'])).toBe('Outra') // 1 de 7
  expect(tipoSugerido(['Pingente ponta granada p', 'Pingente ponta jaspe p'], CORES, pedras)).toBe('Outra') // metade
  expect(tipoSugerido(['X - CRISTAL', 'Y - CRISTAL', 'Z - SAFIRA'], CORES, [])).toBe('Outra') // cristal repete
})
