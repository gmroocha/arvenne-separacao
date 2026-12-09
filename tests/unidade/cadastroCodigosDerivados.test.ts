import { expect, test } from 'vitest'
import { codigosDerivados, errosDosCodigosProprios, linhasDaGrade, type Atributo, type Grade } from '../../src/lib/cadastro'

// Bug (09/12/2026): o código do irmão do Bling (32T2-07J, da pedra Jaspe) só valia para a variação pedra=jaspe. Ao somar Tamanho, a linha
// vira pedra=jaspe|tamanho=n°14, o código próprio não era achado e o banco montava 32T2-07-J-14. O certo é 32T2-07J-14.
const PAI = '32T2-07'
const SIGLAS: Record<string, string> = { jaspe: 'J', apatita: 'A' }
const grade = (tamanhos: string[]): Grade => ({
  removidas: [],
  grupos: [
    { tipo: 'Pedra', nome: '', itens: [{ valor: 'Jaspe', codigo: '' }, { valor: 'Apatita', codigo: '' }] },
    ...(tamanhos.length ? [{ tipo: 'Tamanho' as const, nome: '', itens: tamanhos.map((valor) => ({ valor, codigo: '' })) }] : []),
  ],
})
// O banco monta pai-sigla(s)-medida: "n°14" vira "14" (cadastro_codigo_medida).
const medida = (v: string) => v.replace(/\D/g, '')
function montar(g: Grade) {
  const linhas = linhasDaGrade(g, 'ANEL')
  const mapa = new Map(linhas.map((l) => [l.chave, [PAI, ...l.atributos.map((a) => (a.grupo === 'Pedra' ? SIGLAS[a.valor.toLowerCase()] : medida(a.valor)))].join('-')]))
  return { linhas, codigoDe: (chave: string) => mapa.get(chave) ?? null }
}
const sigla = (a: Atributo) => (a.grupo === 'Pedra' ? SIGLAS[a.valor.toLowerCase()] ?? null : null)
const PROPRIOS = { 'pedra=jaspe': '32T2-07J', 'pedra=apatita': '32T2-07A' }

test('com a pedra sozinha, o código próprio vale direto e nada é derivado', () => {
  const { linhas, codigoDe } = montar(grade([]))
  expect(codigosDerivados(linhas, PROPRIOS, PAI, codigoDe, sigla)).toEqual({})
})

test('ao somar Tamanho, cada linha ganha o código do irmão + o resto do montado (32T2-07J-14, não 32T2-07-J-14)', () => {
  const { linhas, codigoDe } = montar(grade(['N°14', 'N°16']))
  const d = codigosDerivados(linhas, PROPRIOS, PAI, codigoDe, sigla)
  expect(linhas.map((l) => [l.chave, d[l.id]])).toEqual([
    ['pedra=jaspe|tamanho=n°14', '32T2-07J-14'], ['pedra=jaspe|tamanho=n°16', '32T2-07J-16'],
    ['pedra=apatita|tamanho=n°14', '32T2-07A-14'], ['pedra=apatita|tamanho=n°16', '32T2-07A-16'],
  ])
  expect(codigoDe(linhas[0].chave)).toBe('32T2-07-J-14') // o que o banco montaria sem a derivação
})

test('só deriva da pedra que tem código próprio; a outra segue com o montado; o código próprio exato da linha vence', () => {
  const { linhas, codigoDe } = montar(grade(['N°14']))
  const d = codigosDerivados(linhas, { 'pedra=jaspe': '32T2-07J', 'pedra=apatita|tamanho=n°14': 'XYZ-99' }, PAI, codigoDe, sigla)
  expect(d).toEqual({ [linhas[0].id]: '32T2-07J-14' }) // Apatita não tem código do irmão; a linha com código exato fica fora
})

test('ao remover o grupo extra, volta ao normal (sem derivados)', () => {
  const { linhas, codigoDe } = montar(grade(['N°14']))
  expect(Object.keys(codigosDerivados(linhas, PROPRIOS, PAI, codigoDe, sigla))).toHaveLength(2)
  const sem = montar(grade([]))
  expect(codigosDerivados(sem.linhas, PROPRIOS, PAI, sem.codigoDe, sigla)).toEqual({})
})

test('sem como achar o prefixo no montado (sem sigla nem prévia), a linha fica com o montado', () => {
  const { linhas, codigoDe } = montar(grade(['N°14']))
  expect(codigosDerivados(linhas, PROPRIOS, PAI, codigoDe, () => null)).toEqual({})
  expect(codigosDerivados(linhas, PROPRIOS, PAI, () => null, sigla)).toEqual({}) // prévia ainda sem códigos
  expect(codigosDerivados(linhas, PROPRIOS, '', codigoDe, sigla)).toEqual({}) // produto sem código
})

test('os derivados entram na conferência de repetidos junto com os próprios', () => {
  const { linhas, codigoDe } = montar(grade(['N°14', 'N°16']))
  const d = codigosDerivados(linhas, PROPRIOS, PAI, codigoDe, sigla)
  expect(errosDosCodigosProprios(linhas, { ...d, ...PROPRIOS }, PAI, codigoDe)).toEqual({})
  const repetido = errosDosCodigosProprios(linhas, { ...d, [linhas[1].id]: '32T2-07J-14' }, PAI, codigoDe)
  expect(Object.keys(repetido)).toContain(linhas[1].id)
})
