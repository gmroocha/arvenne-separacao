import { expect, test } from 'vitest'
import { agruparPorAparencia, caminhosDaVariacao, chaveAparencia, chaveFotoPropria, separarFotosSalvas, ehGrupoDeAparencia, linhasDaGrade, prefixoComum, rotuloMedida, type Grade } from '../../src/lib/cadastro'

const grade = (pedras: string[], tamanhos: string[]): Grade => ({
  removidas: [],
  grupos: [
    ...(pedras.length ? [{ tipo: 'Pedra' as const, nome: '', itens: pedras.map((valor) => ({ valor, codigo: '' })) }] : []),
    ...(tamanhos.length ? [{ tipo: 'Tamanho' as const, nome: '', itens: tamanhos.map((valor) => ({ valor, codigo: '' })) }] : []),
  ],
})

test('grupos de aparência pedem foto; os de medida não', () => {
  for (const t of ['Cor', 'Pedra', 'Personalizada', 'Modelo', 'Tamanho da pedra', 'Criança']) expect(ehGrupoDeAparencia(t)).toBe(true)
  for (const t of ['Tamanho', 'Comprimento', 'Espessura']) expect(ehGrupoDeAparencia(t)).toBe(false)
})

test('7 pedras x P/M/G viram 7 aparências, na ordem da grade, com 3 variações cada', () => {
  const pedras = ['Jaspe', 'Apatita', 'Ônix', 'Quartzo', 'Ametista', 'Citrino', 'Turquesa']
  const linhas = linhasDaGrade(grade(pedras, ['P', 'M', 'G']), 'PINGENTE')
  expect(linhas).toHaveLength(21)
  const gs = agruparPorAparencia(linhas)
  expect(gs).toHaveLength(7)
  expect(gs.every((g) => g.linhas.length === 3)).toBe(true)
  expect(gs[0].rotulo).toBe('Jaspe')
  expect(new Set(gs.map((g) => g.chave)).size).toBe(7)
  expect(gs[0].linhas.map(rotuloMedida)).toEqual(['P', 'M', 'G'])
})

test('chave: só os atributos de aparência; vazia quando a peça só tem medidas', () => {
  const [jp, jm] = linhasDaGrade(grade(['Jaspe'], ['P', 'M']), 'PINGENTE')
  expect(chaveAparencia(jp)).toBe('pedra=jaspe')
  expect(chaveAparencia(jp)).toBe(chaveAparencia(jm))
  const so = linhasDaGrade(grade([], ['14', '16']), 'ANEL')
  expect(so.map(chaveAparencia)).toEqual(['', ''])
  expect(agruparPorAparencia(so)).toHaveLength(1)
})

test('prefixo comum dos códigos finais', () => {
  expect(prefixoComum(['32T2-07J-P', '32T2-07J-M', '32T2-07J-G'])).toBe('32T2-07J')
  expect(prefixoComum(['32T2-07J-14'])).toBe('32T2-07J-14')
  expect(prefixoComum([])).toBe('')
})

test('fotos próprias de uma medida passam na frente das da aparência; sem elas vale a aparência', () => {
  const [jp, jm] = linhasDaGrade(grade(['Jaspe'], ['P', 'M']), 'PINGENTE')
  const f = (c: string) => ({ caminho: c })
  const fotos = { [chaveAparencia(jp)]: [f('j1'), f('j2'), f('j3')], [chaveFotoPropria(jp)]: [f('p1'), null, f('p2')] }
  expect(caminhosDaVariacao(fotos, jp)).toEqual(['p1', 'p2'])
  expect(caminhosDaVariacao(fotos, jm)).toEqual(['j1', 'j2', 'j3'])
  expect(caminhosDaVariacao({ ...fotos, [chaveFotoPropria(jp)]: [null, null, null] }, jp)).toEqual(['j1', 'j2', 'j3'])
})

test('produto salvo reabre: as fotos mais repetidas são da aparência, a diferente vira foto própria (mesmo vindo primeiro)', () => {
  const [jp, jm, jg] = linhasDaGrade(grade(['Jaspe'], ['P', 'M', 'G']), 'PINGENTE')
  const ap = chaveAparencia(jp)
  const r = separarFotosSalvas([
    { id: jp.id, aparencia: ap, referencias: ['p1', 'p2', 'p3'] },
    { id: jm.id, aparencia: ap, referencias: ['j1', 'j2', 'j3'] },
    { id: jg.id, aparencia: ap, referencias: ['j1', 'j2', 'j3'] },
  ])
  expect(r[ap]).toEqual(['j1', 'j2', 'j3'])
  expect(r[chaveFotoPropria(jp)]).toEqual(['p1', 'p2', 'p3'])
  expect(r[chaveFotoPropria(jm)]).toBeUndefined()
  expect(Object.keys(r)).toHaveLength(2)
})
