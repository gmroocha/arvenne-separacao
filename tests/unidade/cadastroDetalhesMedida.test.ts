import { expect, test } from 'vitest'
import { linhasDaGrade, type Grade, type Grupo, type Tipo } from '../../src/lib/cadastro'
import { camposDeMedida, camposGerais, chaveMedida, chavesDeMedida, detalhesAoAbrir, detalhesDaPeca, dividePorMedida } from '../../src/lib/cadastroDetalhes'

// Detalhes por medida: só Tamanho, Tamanho da pedra, Espessura e Comprimento dividem os campos de medida; a chave é o valor
// (ou os valores, na ordem dos grupos). Cor, Pedra, Criança e personalizadas não dividem.
const grupo = (tipo: Tipo, valores: string[], nome = ''): Grupo => ({ tipo, nome, itens: valores.map((valor) => ({ valor, codigo: tipo === 'Cor' || tipo === 'Pedra' || tipo === 'Personalizada' ? valor.slice(0, 2).toUpperCase() : '' })) })
const grade = (...grupos: Grupo[]): Grade => ({ grupos, removidas: [] })

test('só Tamanho, Tamanho da pedra, Espessura e Comprimento dividem', () => {
  for (const g of ['Tamanho', 'Tamanho da pedra', 'Espessura', 'Comprimento']) expect(dividePorMedida(g)).toBe(true)
  for (const g of ['Cor', 'Pedra', 'Criança', 'Formato da pedra']) expect(dividePorMedida(g)).toBe(false)
  expect(chaveMedida([{ grupo: 'Cor', valor: 'Safira' }, { grupo: 'Tamanho', valor: 'P' }])).toBe('P')
  expect(chaveMedida([{ grupo: 'Comprimento', valor: '45cm' }, { grupo: 'Espessura', valor: '3mm' }, { grupo: 'Cor', valor: 'Rubi' }])).toBe('45cm · 3mm')
  expect(chaveMedida([{ grupo: 'Cor', valor: 'Safira' }, { grupo: 'Criança', valor: 'Menina' }])).toBe('')
})

test('chaves: uma por valor da medida, as cores repetem a mesma chave', () => {
  const l = linhasDaGrade(grade(grupo('Cor', ['Safira', 'Rubi']), grupo('Tamanho', ['P', 'M', 'G'])), 'PINGENTE')
  expect(l).toHaveLength(6)
  expect(chavesDeMedida(l)).toEqual(['P', 'M', 'G'])
  expect(chavesDeMedida(linhasDaGrade(grade(grupo('Cor', ['Safira', 'Rubi'])), 'PINGENTE'))).toEqual([]) // cor não divide
  expect(chavesDeMedida(linhasDaGrade(grade(grupo('Comprimento', ['45cm', '50cm']), grupo('Espessura', ['2mm', '3mm'])), 'CORRENTE'))).toEqual(['45cm · 2mm', '45cm · 3mm', '50cm · 2mm', '50cm · 3mm'])
  expect(chavesDeMedida(linhasDaGrade(grade(grupo('Criança', ['Menino', 'Menina'])), 'PINGENTE'))).toEqual([])
})

test('campos de medida (numéricos) por aba; os outros ficam no produto', () => {
  expect(camposDeMedida('COLAR').map((c) => c.chave)).toEqual(['comprimento_cm', 'extensor_cm', 'pingente_altura_mm', 'pingente_largura_mm', 'pingente_espessura_mm', 'peso_g'])
  expect(camposGerais('COLAR', false).map((c) => c.chave)).toEqual(['pedras', 'tipo_corrente', 'fecho'])
  expect(camposGerais('COLAR', true).map((c) => c.chave)).toEqual(['tipo_corrente', 'fecho'])
  expect(camposGerais('ANEL', false).map((c) => c.chave)).toEqual(['pedras', 'ajustavel'])
  expect(camposDeMedida('ANEL').map((c) => c.chave)).not.toContain('peso_g') // anel não tem peso
  expect(camposDeMedida('ANEL', true).map((c) => c.chave)).not.toContain('tamanho_pedra_mm') // varia por tamanho da pedra
  expect(camposDeMedida('PIERCING').map((c) => c.chave)).toEqual(['peso_g', 'espessura_haste_mm', 'comprimento_haste_mm', 'diametro_interno_mm', 'altura_mm', 'largura_mm', 'tamanho_pedra_mm'])
})

test('envio: pingente P/M/G com alturas diferentes; cada variação leva as medidas da sua chave (cores iguais)', () => {
  const linhas = linhasDaGrade(grade(grupo('Cor', ['Safira', 'Rubi']), grupo('Tamanho', ['P', 'M', 'G'])), 'PINGENTE')
  const r = detalhesDaPeca({
    categoria: 'PINGENTE', linhas, variaPorPedra: false, variaPorTamanhoPedra: false,
    geral: { altura_mm: '99', pedras: ['Ônix'] }, // medida do produto: ignorada quando divide
    porMedida: { P: { altura_mm: '10', largura_mm: '5' }, M: { altura_mm: '12,5' }, G: { altura_mm: '15', peso_g: '3' } },
  })
  expect(r.erro).toBeNull()
  expect(r.produto).toEqual({ pedras: ['Ônix'] })
  expect(r.variantes).toHaveLength(6)
  const porRotulo = Object.fromEntries(linhas.map((l, i) => [l.atributos.map((a) => a.valor).join('/'), r.variantes[i]]))
  expect(porRotulo['Rubi/P']).toEqual({ altura_mm: 10, largura_mm: 5 })
  expect(porRotulo['Safira/P']).toEqual(porRotulo['Rubi/P'])
  expect(porRotulo['Safira/M']).toEqual({ altura_mm: 12.5 })
  expect(porRotulo['Rubi/G']).toEqual({ altura_mm: 15, peso_g: 3 })
})

test('envio: medida inválida em uma aba dá erro com o nome da aba; sem medida que divide fica tudo no produto', () => {
  const linhas = linhasDaGrade(grade(grupo('Tamanho', ['P', 'M'])), 'PINGENTE')
  const ruim = detalhesDaPeca({ categoria: 'PINGENTE', linhas, variaPorPedra: false, variaPorTamanhoPedra: false, geral: {}, porMedida: { M: { altura_mm: '0' } } })
  expect(ruim.erro).toMatch(/altura em M/i)
  const semDivisao = linhasDaGrade(grade(grupo('Cor', ['Safira', 'Rubi'])), 'PINGENTE')
  const r = detalhesDaPeca({ categoria: 'PINGENTE', linhas: semDivisao, variaPorPedra: false, variaPorTamanhoPedra: false, geral: { altura_mm: '10', pedras: ['Ônix'] }, porMedida: { P: { altura_mm: '1' } } })
  expect(r.produto).toEqual({ altura_mm: 10, pedras: ['Ônix'] })
  expect(r.variantes).toEqual([{}, {}])
})

test('aba que ninguém mexeu começa com as medidas já digitadas no produto', () => {
  const linhas = linhasDaGrade(grade(grupo('Tamanho', ['P', 'M'])), 'PINGENTE')
  const r = detalhesDaPeca({ categoria: 'PINGENTE', linhas, variaPorPedra: false, variaPorTamanhoPedra: false, geral: { altura_mm: '9', pedras: ['Ônix'] }, porMedida: { M: { altura_mm: '12' } } })
  expect(r.variantes).toEqual([{ altura_mm: 9 }, { altura_mm: 12 }])
  expect(r.produto).toEqual({ pedras: ['Ônix'] })
})

test('variação por pedra: o produto não leva pedras e cada variação leva a sua', () => {
  const linhas = linhasDaGrade(grade(grupo('Pedra', ['Ametista', 'Zircônia']), grupo('Tamanho', ['N°14', 'N°16'])), 'ANEL')
  const r = detalhesDaPeca({
    categoria: 'ANEL', linhas, variaPorPedra: true, variaPorTamanhoPedra: false,
    geral: { pedras: ['Ônix'], ajustavel: 'sim' }, porMedida: { 'N°14': { largura_aro_mm: '2' }, 'N°16': { largura_aro_mm: '2,5', peso_g: '9' } }, // peso_g não é do anel
  })
  expect(r.produto).toEqual({ ajustavel: true })
  const v = Object.fromEntries(linhas.map((l, i) => [l.atributos.map((a) => a.valor).join('/'), r.variantes[i]]))
  expect(v['Ametista/N°14']).toEqual({ largura_aro_mm: 2, pedras: ['Ametista'] })
  expect(v['Zircônia/N°16']).toEqual({ largura_aro_mm: 2.5, pedras: ['Zircônia'] })
  // Sem medida que divide, só a pedra.
  const cor = linhasDaGrade(grade(grupo('Pedra', ['Ametista', 'Zircônia'])), 'ANEL')
  expect(detalhesDaPeca({ categoria: 'ANEL', linhas: cor, variaPorPedra: true, variaPorTamanhoPedra: false, geral: { largura_aro_mm: '3' }, porMedida: {} }).variantes).toEqual([{ pedras: ['Ametista'] }, { pedras: ['Zircônia'] }])
})

test('reabrir: as variações viram abas; produto salvo antes leva as medidas do produto para cada aba', () => {
  const atr = (...a: [string, string][]) => a.map(([grupo, valor]) => ({ grupo, valor, codigo: '' }))
  const v = (atributos: ReturnType<typeof atr>, detalhes: Record<string, unknown> | null) => ({ cor: null, codigo_cor: null, tamanho: null, atributos, detalhes })
  const salvo = { detalhes: { pedras: ['Ônix'] }, nome_grade: 'Tamanho', grade_cor: 'Cor' }
  const r = detalhesAoAbrir(salvo, [
    v(atr(['Cor', 'Safira'], ['Tamanho', 'P']), { altura_mm: 10, largura_mm: 5, pedras: ['Safira'] }),
    v(atr(['Cor', 'Rubi'], ['Tamanho', 'P']), { altura_mm: 10, largura_mm: 5 }),
    v(atr(['Cor', 'Safira'], ['Tamanho', 'G']), { altura_mm: 15 }),
  ])
  expect(r.geral).toEqual({ pedras: ['Ônix'] })
  expect(r.porMedida).toEqual({ P: { altura_mm: '10', largura_mm: '5' }, G: { altura_mm: '15' } }) // pedras não vão para a aba
  const antigo = detalhesAoAbrir({ detalhes: { altura_mm: 8, fecho: 'Boia' }, nome_grade: 'Tamanho', grade_cor: 'Cor' }, [v(atr(['Tamanho', 'M']), {}), v(atr(['Tamanho', 'G']), null)])
  expect(antigo.porMedida).toEqual({ M: { altura_mm: '8' }, G: { altura_mm: '8' } })
  expect(detalhesAoAbrir(salvo, [v(atr(['Cor', 'Safira']), {})]).porMedida).toEqual({}) // sem medida: sem abas
})
