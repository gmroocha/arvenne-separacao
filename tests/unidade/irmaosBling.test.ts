import { expect, test } from 'vitest'
import { errosDosCodigosProprios, linhasDaGrade, type LinhaVariacao } from '../../src/lib/cadastro'
import { coresDoBling, corDoNomeBling, fimDoNome, gradeDeIrmaos, GRUPO_DOS_IRMAOS, nomeTemCor } from '../../src/lib/irmaosBling'

// Irmãos do Bling (mesma base do código): a cor sai do fim do nome e cada variação guarda o código do irmão como código próprio.
const CORES = ['Cristal', 'Safira', 'Rosa opala', 'Rosé', 'Água-marinha', 'Citrino']

test('cor do nome do Bling: depois do último " - " ou as últimas palavras que batem com a lista (sem acento e sem diferenciar maiúscula)', () => {
  expect(corDoNomeBling('BRINCO GOTA - CRISTAL', CORES)).toBe('Cristal')
  expect(corDoNomeBling('Brinco Gota - cristal', CORES)).toBe('Cristal')
  expect(corDoNomeBling('BRINCO GOTA SAFIRA', CORES)).toBe('Safira') // última palavra
  expect(corDoNomeBling('BRINCO GOTA ROSA OPALA', CORES)).toBe('Rosa opala') // duas palavras
  expect(corDoNomeBling('BRINCO - ROSE', CORES)).toBe('Rosé') // sem acento
  expect(corDoNomeBling('BRINCO - AGUA-MARINHA', CORES)).toBe('Água-marinha')
  expect(corDoNomeBling('BRINCO CITRINO - 14MM', CORES)).toBeNull() // a lista só olha o fim do nome
  expect(corDoNomeBling('BRINCO GOTA - AMARELO', CORES)).toBeNull() // fora da lista
  expect(corDoNomeBling('', CORES)).toBeNull()
  expect(fimDoNome('A - B - AMARELO ')).toBe('AMARELO')
  expect(fimDoNome('SEM TRACO')).toBe('SEM TRACO')
})

test('irmãos com cor da lista: grupo Cor, uma entrada por irmão e o código do irmão como código próprio (o do produto nunca entra)', () => {
  const r = gradeDeIrmaos([
    { codigo: 'BRP0091A', nome: 'BRINCO GOTA - SAFIRA' },
    { codigo: 'brp0091r', nome: 'BRINCO GOTA - CRISTAL' },
    { codigo: 'BRP0091', nome: 'BRINCO GOTA - ROSE' }, // é o próprio código do produto: fora
    { codigo: 'BRP0091A', nome: 'repetido' },
  ], 'BRP0091', CORES)!
  expect(r.grade.grupos).toEqual([{ tipo: 'Cor', nome: '', itens: [{ valor: 'Safira', codigo: '' }, { valor: 'Cristal', codigo: '' }] }])
  const linhas = linhasDaGrade(r.grade, 'BRINCO')
  expect(linhas.map((l) => [l.atributos[0].valor, r.codigos[l.id]])).toEqual([['Safira', 'BRP0091A'], ['Cristal', 'BRP0091R']])
})

test('alguma cor fora da lista (ou repetida): personalizada "Cores" com o fim do nome e um código curto tirado do código do irmão', () => {
  const r = gradeDeIrmaos([
    { codigo: 'BRP0091A', nome: 'BRINCO GOTA - AMARELO' }, // é o código do produto: fora
    { codigo: 'BRP0091R', nome: 'BRINCO GOTA - CRISTAL' },
    { codigo: 'BRP0091-ZZ', nome: 'BRINCO GOTA' }, // sem " - ": o nome inteiro
  ], 'BRP0091A', CORES)!
  expect(r.grade.grupos).toHaveLength(1)
  expect(r.grade.grupos[0]).toMatchObject({ tipo: 'Personalizada', nome: GRUPO_DOS_IRMAOS })
  expect(r.grade.grupos[0].itens).toEqual([{ valor: 'Cristal', codigo: 'R' }, { valor: 'Brinco gota', codigo: 'ZZ' }])
  const linhas = linhasDaGrade(r.grade, 'BRINCO')
  expect(linhas.map((l) => r.codigos[l.id])).toEqual(['BRP0091R', 'BRP0091-ZZ'])
  // Mesma cor em dois irmãos: não dá para usar o grupo Cor.
  const d = gradeDeIrmaos([{ codigo: 'X10A', nome: 'P - CRISTAL' }, { codigo: 'X10B', nome: 'P - CRISTAL' }], 'X10', CORES)!
  expect(d.grade.grupos[0].tipo).toBe('Personalizada')
  expect(d.grade.grupos[0].itens.map((i) => i.valor)).toEqual(['Cristal', 'Cristal X10B'])
  expect(d.grade.grupos[0].itens.map((i) => i.codigo)).toEqual(['A', 'B'])
})

test('sem irmão aproveitável: null', () => {
  expect(gradeDeIrmaos([], 'BRP0091', CORES)).toBeNull()
  expect(gradeDeIrmaos([{ codigo: 'BRP0091', nome: 'x' }], 'BRP0091', CORES)).toBeNull()
  expect(gradeDeIrmaos([{ codigo: 'A', nome: 'x' }], 'BRP0091', CORES)).toBeNull() // código de 1 caractere não vale
})

test('erros dos códigos próprios: formato, igual ao do produto e repetido (inclusive com o código montado de outra variação)', () => {
  const l = (id: string, valor: string): LinhaVariacao => ({ id, chave: id, atributos: [{ grupo: 'Cor', valor, codigo: '' }] })
  const linhas = [l('a', 'Safira'), l('b', 'Cristal'), l('c', 'Rubi')]
  const montado = (chave: string) => ({ a: 'P-SF', b: 'P-CR', c: 'P-RU' } as Record<string, string>)[chave] ?? null
  expect(errosDosCodigosProprios(linhas, { a: 'PA', b: 'P-RU' }, 'P', montado)).toEqual({ b: 'Este código já é de outra variação.' })
  expect(errosDosCodigosProprios(linhas, { a: 'p' }, 'P', montado)).toEqual({ a: 'Use de 2 a 40 letras, números ou hífen.' })
  expect(errosDosCodigosProprios(linhas, { a: 'AB CD', c: ' ' }, 'P', montado)).toEqual({ a: 'Use de 2 a 40 letras, números ou hífen.' })
  expect(errosDosCodigosProprios(linhas, { a: 'PP', b: 'pp' }, 'P0', montado)).toEqual({ a: 'Este código já é de outra variação.', b: 'Este código já é de outra variação.' })
  expect(errosDosCodigosProprios(linhas, { a: 'P0X' }, 'p0x', montado)).toEqual({ a: 'Não pode ser igual ao código do produto.' })
  expect(errosDosCodigosProprios(linhas, {}, 'P', montado)).toEqual({})
})

// Opção A (08/12/2026): quando a base também é uma cor no Bling, ela vira variação com o próprio código e o produto ganha BASE-PAI.
test('criar as cores: base com cor no nome vira variação e o produto fica BASE-PAI', () => {
  const irmaos = [
    { codigo: 'BRP0091', nome: 'BRINCO GOTA - CRISTAL' },
    { codigo: 'BRP0091R', nome: 'BRINCO GOTA - SAFIRA' },
  ]
  // Digitou a cor BRP0091A (existe no Bling): ela também entra.
  const r = coresDoBling('brp0091a', { nome: 'BRINCO GOTA - CITRINO' }, irmaos, CORES)!
  expect(r.pai).toBe('BRP0091-PAI')
  const linhas = linhasDaGrade(r.grade, 'BRINCO')
  expect(linhas.map((l) => [l.atributos[0].valor, r.codigos[l.id]])).toEqual([['Citrino', 'BRP0091A'], ['Cristal', 'BRP0091'], ['Safira', 'BRP0091R']])
  expect(errosDosCodigosProprios(linhas, r.codigos, r.pai, () => null)).toEqual({})
  // Digitou a base (o Cristal): mesmo resultado, e de novo a partir de BRP0091-PAI (que não está no Bling) também.
  const b = coresDoBling('BRP0091', { nome: 'BRINCO GOTA - CRISTAL' }, [{ codigo: 'BRP0091A', nome: 'BRINCO GOTA - CITRINO' }, irmaos[1]], CORES)!
  expect(b.pai).toBe('BRP0091-PAI')
  expect(Object.values(b.codigos).sort()).toEqual(['BRP0091', 'BRP0091A', 'BRP0091R'])
  const c = coresDoBling('BRP0091-PAI', null, [...irmaos, { codigo: 'BRP0091A', nome: 'BRINCO GOTA - CITRINO' }], CORES)!
  expect(c.pai).toBe('BRP0091-PAI')
  expect(Object.values(c.codigos).sort()).toEqual(['BRP0091', 'BRP0091A', 'BRP0091R'])
})

test('criar as cores: base sem cor no nome continua o código do produto; código digitado de cor entra como variação', () => {
  const r = coresDoBling('BRP0091A', { nome: 'BRINCO GOTA - SAFIRA' }, [
    { codigo: 'BRP0091', nome: 'BRINCO GOTA' },
    { codigo: 'BRP0091R', nome: 'BRINCO GOTA - CRISTAL' },
  ], CORES)!
  expect(r.pai).toBe('BRP0091')
  expect(Object.values(r.codigos).sort()).toEqual(['BRP0091A', 'BRP0091R'])
  // Base fora do Bling: o produto é a base.
  const s = coresDoBling('BRP0091', null, [{ codigo: 'BRP0091A', nome: 'X - SAFIRA' }], CORES)!
  expect(s.pai).toBe('BRP0091')
  expect(coresDoBling('BRP0091', null, [], CORES)).toBeNull()
  expect(nomeTemCor('BRINCO GOTA', CORES)).toBe(false)
  expect(nomeTemCor('BRINCO GOTA - AMARELO', CORES)).toBe(true)
  expect(nomeTemCor('BRINCO GOTA CRISTAL', CORES)).toBe(true)
})
