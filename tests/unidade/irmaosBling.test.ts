import { expect, test } from 'vitest'
import { errosDosCodigosProprios, linhasDaGrade, type LinhaVariacao } from '../../src/lib/cadastro'
import { candidatosBling, categoriaDoNome, coresDoBling, corDoNomeBling, fimDoNome, gradeDeIrmaos, GRUPO_DOS_IRMAOS, multiplicadoresDosIrmaos, nomeTemCor, nucleoDoNome, tipoSugerido } from '../../src/lib/irmaosBling'

// Irmãos do Bling (mesma base do código): a cor sai do fim do nome e cada variação guarda o código do irmão como código próprio.
const PEDRAS = ['Jade', 'Quartzo rosa', 'Ágata', 'Ônix']
const CORES = ['Cristal', 'Safira', 'Rosa opala', 'Rosé', 'Água-marinha', 'Citrino']

test('cor do nome do Bling: a da lista em qualquer posição, sem acento nem maiúscula, ignorando o tamanho do fim; a mais longa ganha', () => {
  expect(corDoNomeBling('BRINCO GOTA - CRISTAL', CORES)).toBe('Cristal')
  expect(corDoNomeBling('Brinco Gota - cristal', CORES)).toBe('Cristal')
  expect(corDoNomeBling('BRINCO GOTA SAFIRA', CORES)).toBe('Safira') // última palavra
  expect(corDoNomeBling('BRINCO GOTA ROSA OPALA', CORES)).toBe('Rosa opala') // duas palavras
  expect(corDoNomeBling('BRINCO - ROSE', CORES)).toBe('Rosé') // sem acento
  expect(corDoNomeBling('BRINCO - AGUA-MARINHA', CORES)).toBe('Água-marinha')
  expect(corDoNomeBling('BRINCO CITRINO - 14MM', CORES)).toBe('Citrino') // qualquer posição
  expect(corDoNomeBling('BRINCO GOTA - AMARELO', CORES)).toBeNull() // fora da lista
  expect(corDoNomeBling('', CORES)).toBeNull()
  expect(corDoNomeBling('Pingente ponta pedra natural jaspe p', ['Jaspe', ...PEDRAS])).toBe('Jaspe') // tamanho no fim
  expect(corDoNomeBling('Pingente gota quartzo rosa', ['Quartzo', 'Quartzo rosa'])).toBe('Quartzo rosa') // a mais longa
  expect(corDoNomeBling('Pingente jadeite', ['Jade'])).toBeNull() // palavra inteira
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

test('alguma cor fora da lista (ou repetida): personalizada "Modelo" com o que diferencia o nome (nunca o nome inteiro) e um código curto tirado do código do irmão', () => {
  const r = gradeDeIrmaos([
    { codigo: 'BRP0091A', nome: 'BRINCO GOTA - AMARELO' }, // é o código do produto: fora
    { codigo: 'BRP0091R', nome: 'BRINCO GOTA - CRISTAL' },
    { codigo: 'BRP0091-ZZ', nome: 'BRINCO GOTA' }, // sem " - ": o nome inteiro
  ], 'BRP0091A', CORES)!
  expect(r.grade.grupos).toHaveLength(1)
  expect(r.grade.grupos[0]).toMatchObject({ tipo: 'Personalizada', nome: GRUPO_DOS_IRMAOS })
  expect(r.grade.grupos[0].itens).toEqual([{ valor: 'Cristal', codigo: 'R' }, { valor: 'BRP0091-ZZ', codigo: 'ZZ' }]) // nada sobra: o código do irmão
  const linhas = linhasDaGrade(r.grade, 'BRINCO')
  expect(linhas.map((l) => r.codigos[l.id])).toEqual(['BRP0091R', 'BRP0091-ZZ'])
  // Mesma cor em dois irmãos: não dá para usar o grupo Cor.
  const d = gradeDeIrmaos([{ codigo: 'X10A', nome: 'P - CRISTAL' }, { codigo: 'X10B', nome: 'P - CRISTAL' }], 'X10', CORES)!
  expect(d.grade.grupos[0].tipo).toBe('Personalizada')
  expect(d.grade.grupos[0].itens.map((i) => i.valor)).toEqual(['X10A', 'X10B'])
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

// V-cadastro 08/12/2026 (print do 32T2-07J): o lote 32T2 tem 21 produtos diferentes; só o mesmo modelo (32T2-07) com o mesmo nome é desta peça.
test('miolo do nome: sem cor, pedra, tamanho e o que vem depois do último " - "', () => {
  expect(nucleoDoNome('PINGENTE GOTA - JADE', [...CORES, ...PEDRAS])).toBe('pingente gota')
  expect(nucleoDoNome('Pingente gota quartzo rosa', [...CORES, ...PEDRAS])).toBe('pingente gota')
  expect(nucleoDoNome('PINGENTE MEIA LUA P', [...CORES, ...PEDRAS])).toBe('pingente meia lua')
  expect(nucleoDoNome('pingente coração cristal m', [...CORES, ...PEDRAS])).toBe('pingente coracao')
  expect(nucleoDoNome('', CORES)).toBe('')
})

test('candidatos do card: mesmo modelo e mesmo nome marcados; mesmo modelo com outro nome desmarcado; resto do lote desmarcado e depois', () => {
  const irmaos = [
    { codigo: '32T2-02', nome: 'pingente coração cristal m' },
    { codigo: '32T2-03L', nome: 'PINGENTE MEIA LUA P' },
    { codigo: '32T2-07', nome: 'PINGENTE GOTA ÁGATA' },
    { codigo: '32T2-07Q', nome: 'PINGENTE GOTA QUARTZO ROSA' },
    { codigo: '32T2-07X', nome: 'BRINCO ARGOLA' },
  ]
  const c = candidatosBling('32t2-07j', { nome: 'PINGENTE GOTA JADE' }, irmaos, [...CORES, ...PEDRAS])
  expect(c.map((x) => [x.codigo, x.desta, x.marcado])).toEqual([
    ['32T2-07J', true, true], ['32T2-07', true, true], ['32T2-07Q', true, true], ['32T2-07X', true, false],
    ['32T2-02', false, false], ['32T2-03L', false, false],
  ])
  // Sem o nome do código digitado: todos do modelo marcados.
  expect(candidatosBling('32T2-07J', null, irmaos, CORES).filter((x) => x.marcado).map((x) => x.codigo)).toEqual(['32T2-07', '32T2-07Q', '32T2-07X'])
})

test('criar só as escolhidas: modelo vira o código do produto (ou MODELO-PAI) e pedras da lista viram a variação Pedra', () => {
  const irmaos = [{ codigo: '32T2-07', nome: 'PINGENTE GOTA ÁGATA' }, { codigo: '32T2-07Q', nome: 'PINGENTE GOTA QUARTZO ROSA' }, { codigo: '32T2-03L', nome: 'PINGENTE MEIA LUA P' }]
  const r = coresDoBling('32T2-07J', { nome: 'PINGENTE GOTA JADE' }, irmaos, CORES, { pedras: PEDRAS, escolhidos: ['32T2-07J', '32t2-07', '32T2-07Q'] })!
  expect(r.pai).toBe('32T2-07-PAI')
  expect(r.grade.grupos[0].tipo).toBe('Pedra')
  const linhas = linhasDaGrade(r.grade, 'PINGENTE')
  expect(linhas.map((l) => [l.atributos[0].valor, r.codigos[l.id]])).toEqual([['Jade', '32T2-07J'], ['Ágata', '32T2-07'], ['Quartzo rosa', '32T2-07Q']])
  // Sem o modelo na escolha: o produto fica 32T2-07 e só as marcadas entram.
  const s = coresDoBling('32T2-07J', { nome: 'PINGENTE GOTA JADE' }, irmaos, CORES, { pedras: PEDRAS, escolhidos: ['32T2-07J', '32T2-07Q'] })!
  expect(s.pai).toBe('32T2-07')
  expect(Object.values(s.codigos).sort()).toEqual(['32T2-07J', '32T2-07Q'])
})

// Bling de 08/12/2026 (32T2-07J): o nome termina em tamanho "p" e a pedra fica no meio; o grupo virava "Cores" com o nome inteiro.
const LOTE = [
  { codigo: '32T2-07AM', nome: 'Pingente ponta pedra natural amazonita p' },
  { codigo: '32T2-07J', nome: 'Pingente ponta pedra natural jaspe p' },
  { codigo: '32T2-07S', nome: 'Pingente ponta pedra natural sodalita p' },
]
const PEDRAS_LOTE = ['Amazonita', 'Jaspe', 'Sodalita', 'Apatita']
test('pedra no meio do nome com tamanho no fim: sugere Pedra e cria Jaspe, Amazonita e Sodalita (nunca o nome inteiro)', () => {
  expect(tipoSugerido(LOTE.map((i) => i.nome), CORES, PEDRAS_LOTE)).toBe('Pedra')
  expect(tipoSugerido(['BRINCO - SAFIRA', 'BRINCO - CRISTAL'], CORES, PEDRAS_LOTE)).toBe('Cor')
  expect(tipoSugerido(['Pingente ponta granada p', 'Pingente ponta jaspe p'], CORES, PEDRAS_LOTE)).toBe('Outra')
  expect(tipoSugerido([], CORES, PEDRAS_LOTE)).toBe('Outra')
  const r = coresDoBling('32T2-07J', { nome: LOTE[1].nome }, [LOTE[0], LOTE[2]], CORES, { pedras: PEDRAS_LOTE, escolhidos: LOTE.map((i) => i.codigo) })!
  expect(r.pai).toBe('32T2-07')
  expect(r.grade.grupos[0]).toMatchObject({ tipo: 'Pedra', nome: '' })
  expect(r.grade.grupos[0].itens.map((i) => i.valor)).toEqual(['Jaspe', 'Amazonita', 'Sodalita'])
})
test('tipo Outra: grupo "Modelo" com o que sobra do nome sem o miolo comum e sem o tamanho; nunca o nome inteiro', () => {
  const r = gradeDeIrmaos([...LOTE, { codigo: '32T2-07A', nome: 'Pingente ponta pedra natural apatite p' }], '32T2-07', CORES, PEDRAS_LOTE, 'Outra')!
  expect(r.grade.grupos[0]).toMatchObject({ tipo: 'Personalizada', nome: GRUPO_DOS_IRMAOS })
  expect(r.grade.grupos[0].itens.map((i) => i.valor)).toEqual(['Amazonita', 'Jaspe', 'Sodalita', 'Apatite'])
  // Cor pedida mas nem todos reconhecidos: cai em Outra, ainda sem o nome inteiro.
  const c = gradeDeIrmaos(LOTE, '32T2-07', CORES, PEDRAS_LOTE, 'Cor')!
  expect(c.grade.grupos[0].tipo).toBe('Personalizada')
  expect(c.grade.grupos[0].itens.every((i) => i.valor.length < 15)).toBe(true)
  // Um só marcado: nada sobra, vale o código do irmão.
  expect(gradeDeIrmaos([LOTE[1]], '32T2-07', CORES, PEDRAS_LOTE, 'Outra')!.grade.grupos[0].itens[0].valor).toBe('32T2-07J')
})
test('categoria pela primeira palavra do nome do Bling', () => {
  expect(categoriaDoNome('Pingente ponta pedra natural jaspe p')).toBe('PINGENTE')
  expect(categoriaDoNome('PINGENTES de prata')).toBe('PINGENTE')
  expect(categoriaDoNome('Brincos argola')).toBe('BRINCO')
  expect(categoriaDoNome('Anéis solitário')).toBe('ANEL')
  expect(categoriaDoNome('Colares')).toBe('COLAR')
  expect(categoriaDoNome('Outro item')).toBeNull()
  expect(categoriaDoNome('Argola grande')).toBeNull()
  expect(categoriaDoNome('')).toBeNull()
})
test('multiplicador pelo preço do Bling: produto = preço mais comum (empate: o do digitado); preço diferente vira próprio', () => {
  const ids = { a: '32T2-07AM', j: '32T2-07J', s: '32T2-07S', t: '32T2-07T' }
  expect(multiplicadoresDosIrmaos({ '32T2-07AM': 9.4, '32T2-07J': 9.4, '32T2-07S': 7, '32T2-07T': 0 }, '32T2-07J', ids)).toEqual({ produto: 9.4, proprios: { s: 7 } })
  // Empate 1 a 1: vale o do digitado.
  expect(multiplicadoresDosIrmaos({ '32T2-07AM': 5, '32T2-07J': 6 }, '32t2-07j', { a: ids.a, j: ids.j })).toEqual({ produto: 6, proprios: { a: 5 } })
  // Arredonda a 1 casa; fora de 0 a 99,9 ou ausente é ignorado.
  expect(multiplicadoresDosIrmaos({ '32T2-07AM': 9.44, '32T2-07J': 150 }, '32T2-07J', { a: ids.a, j: ids.j })).toEqual({ produto: 9.4, proprios: {} })
  expect(multiplicadoresDosIrmaos({}, '32T2-07J', ids)).toEqual({ produto: null, proprios: {} })
})

test('apatite (grafia do Bling) é a mesma pedra que Apatita (lista): reconhece e começa marcada junto com as outras do modelo', () => {
  const pedras = ['Apatita', 'Jaspe', 'Amazonita']
  expect(corDoNomeBling('Pingente ponta pedra natural apatite p', pedras)).toBe('Apatita')
  expect(nucleoDoNome('Pingente ponta pedra natural apatite p', pedras)).toBe(nucleoDoNome('Pingente ponta pedra natural jaspe p', pedras))
  const c = candidatosBling('32T2-07J', { nome: 'Pingente ponta pedra natural jaspe p' },
    [{ codigo: '32T2-07A', nome: 'Pingente ponta pedra natural apatite p' }], pedras)
  expect(c.find((x) => x.codigo === '32T2-07A')?.marcado).toBe(true)
})
