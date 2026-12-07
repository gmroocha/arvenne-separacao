import { expect, test } from 'vitest'
import { gradeDeVariacoes, gradeVazia, linhasDaGrade, tamanhosOrdenados } from '../../src/lib/cadastro'

// A grade da tela (tamanhos x cores + personalizadas - as tiradas) vira a lista de variações que vai para o banco;
// ao abrir um produto salvo o caminho de volta tem de dar a mesma lista. Código e preço não são calculados aqui.
const rotulos = (g: ReturnType<typeof gradeVazia>) => linhasDaGrade(g).map((l) => [l.cor, l.codigo_cor, l.tamanho].filter(Boolean).join('/'))

test('tamanhos saem na ordem do anel e os livres depois', () => {
  expect(tamanhosOrdenados(['N°16', 'Único', 'N°12', ' N°14 ', 'N°12'])).toEqual(['N°12', 'N°14', 'N°16', 'Único'])
})

test('cada cor repete a grade; sem cor, uma só linha por tamanho', () => {
  const g = { ...gradeVazia(), tamanhos: ['N°14', 'N°12'], cores: [{ cor: 'Prata', codigo_cor: 'LR-PR' }, { cor: 'Dourado', codigo_cor: 'LR-DO' }] }
  expect(rotulos(g)).toEqual(['Prata/LR-PR/N°12', 'Prata/LR-PR/N°14', 'Dourado/LR-DO/N°12', 'Dourado/LR-DO/N°14'])
  expect(rotulos({ ...g, cores: [] })).toEqual(['N°12', 'N°14'])
})

test('sem tamanho: uma variação por cor (ou uma só); linha em branco de cor é ignorada', () => {
  expect(rotulos({ ...gradeVazia(), semTamanho: true })).toEqual([''])
  expect(rotulos({ ...gradeVazia(), semTamanho: true, cores: [{ cor: 'Rosa', codigo_cor: 'LR-RS' }, { cor: '', codigo_cor: '' }] })).toEqual(['Rosa/LR-RS'])
  expect(linhasDaGrade(gradeVazia())).toEqual([])
})

test('variação tirada some; personalizada entra no fim e não repete', () => {
  const g = { ...gradeVazia(), tamanhos: ['N°12', 'N°14'], extras: [{ cor: '', codigo_cor: '', tamanho: '45 cm' }, { cor: '', codigo_cor: '', tamanho: 'N°12' }] }
  const base = linhasDaGrade(g)
  expect(base.map((l) => l.tamanho)).toEqual(['N°12', 'N°14', '45 cm'])
  expect(rotulos({ ...g, removidas: [base[1].chave] })).toEqual(['N°12', '45 cm'])
})

test('abrir um produto salvo reconstrói a mesma lista', () => {
  const salvas = [
    { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°12' }, { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°14' },
    { cor: 'Dourado', codigo_cor: 'LR-DO', tamanho: 'N°12' }, { cor: null, codigo_cor: null, tamanho: '45 cm' },
  ]
  const g = gradeDeVariacoes(salvas)
  expect(g.cores).toHaveLength(2)
  expect(g.removidas).toHaveLength(1) // Dourado N°14 nunca existiu
  expect(g.extras).toEqual([{ cor: '', codigo_cor: '', tamanho: '45 cm' }])
  expect(rotulos(g).sort()).toEqual(['45 cm', 'Dourado/LR-DO/N°12', 'Prata/LR-PR/N°12', 'Prata/LR-PR/N°14'].sort())
  expect(gradeDeVariacoes([{ cor: null, codigo_cor: null, tamanho: null }]).semTamanho).toBe(true)
})
