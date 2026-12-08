import { expect, test } from 'vitest'
import {
  alternarValor, faltaNaGrade, gradeDeVariacoes, gradeVazia, linhasDaGrade, nomeGradeDe, opcoesDe, ordemDaMedida, tiposDeCor, tiposDeMedida,
  tiposQueCabem, trocarCategoria, valoresOrdenados, type Grade,
} from '../../src/lib/cadastro'
import { camposDe, detalhesParaEnvio, detalhesParaTela } from '../../src/lib/cadastroDetalhes'

// A grade da tela tem até dois grupos (cor ou pedra + uma medida); as variações são o cruzamento dos dois menos as tiradas.
// Ao abrir um produto salvo o caminho de volta tem de dar a mesma lista. Código e preço não são calculados aqui.
const ANEL = opcoesDe('ANEL', 'Tamanho').todos
const rotulos = (g: Grade, ordem = ANEL) => linhasDaGrade(g, ordem).map((l) => [l.cor, l.codigo_cor, l.tamanho].filter(Boolean).join('/'))
const cores = (...c: [string, string][]) => ({ tipo: 'Cor' as const, itens: c.map(([cor, codigo_cor]) => ({ cor, codigo_cor })) })
const medida = (valores: string[], tipo: 'Tamanho' | 'Comprimento' | 'Espessura' | 'Criança' | 'Personalizada' = 'Tamanho', nome = '') => ({ tipo, nome, valores })

test('cada categoria oferece só os tipos que fazem sentido', () => {
  expect(tiposDeMedida('ANEL')).toEqual(['Tamanho', 'Personalizada'])
  expect(tiposDeMedida('COLAR')).toEqual(['Comprimento', 'Personalizada'])
  expect(tiposDeMedida('CORRENTE')).toEqual(['Comprimento', 'Espessura', 'Personalizada'])
  expect(tiposDeMedida('PULSEIRA')).toEqual(['Espessura', 'Personalizada'])
  expect(tiposDeMedida('PINGENTE')).toEqual(['Tamanho', 'Criança', 'Personalizada'])
  expect(tiposDeMedida('CONJUNTO')).toEqual(['Personalizada']) // sem corrente/kit na tela
  expect(tiposDeMedida('OUTRO')).toEqual(['Tamanho', 'Comprimento', 'Espessura', 'Criança', 'Personalizada'])
  expect(tiposDeCor('ANEL')).toEqual(['Cor', 'Pedra'])
  expect(tiposDeCor('CORRENTE')).toEqual([]) // corrente não varia por cor nem pedra
  expect(tiposDeMedida('')).toEqual([]) // tipo de peça ainda não escolhido
})

test('opções de cada tipo: anel com Mais tamanhos, brinco em mm, colar em cm, pingente P/M/G ou Menino/Menina', () => {
  const a = opcoesDe('ANEL', 'Tamanho')
  expect(a.destaque).toEqual(['N°14', 'N°16', 'N°18', 'N°20', 'N°22'])
  expect(a.todos.filter((t) => !a.destaque.includes(t))).toEqual(['N°10', 'N°11', 'N°12', 'N°13', 'N°15', 'N°17', 'N°19', 'N°21', 'N°23', 'N°24'])
  expect(opcoesDe('BRINCO', 'Tamanho').todos).toEqual(['4mm', '6mm', '8mm', '10mm', '12mm'])
  expect(opcoesDe('COLAR', 'Comprimento').todos).toEqual(['40cm', '45cm', '50cm', '60cm', '70cm'])
  expect(opcoesDe('CORRENTE', 'Espessura').todos).toEqual(['1mm', '2mm', '3mm', '4mm', '5mm', '6mm', '8mm'])
  expect(opcoesDe('PINGENTE', 'Tamanho').todos).toEqual(['P', 'M', 'G'])
  expect(opcoesDe('PINGENTE', 'Criança').todos).toEqual(['Menino', 'Menina'])
  expect(opcoesDe('OUTRO', 'Tamanho').todos).toEqual([]) // livre
})

test('no máximo um tipo de cada grupo: o que já está na grade sai da lista de "Adicionar variação"', () => {
  const g = gradeVazia()
  expect(tiposQueCabem('ANEL', g)).toEqual(['Cor', 'Pedra', 'Tamanho', 'Personalizada'])
  expect(tiposQueCabem('ANEL', { ...g, cor: cores(['Azul', '']) })).toEqual(['Tamanho', 'Personalizada'])
  expect(tiposQueCabem('ANEL', { ...g, cor: { tipo: 'Pedra', itens: [] }, medida: medida(['N°14']) })).toEqual([])
  expect(tiposQueCabem('CORRENTE', g)).toEqual(['Comprimento', 'Espessura', 'Personalizada'])
  expect(tiposQueCabem('', g)).toEqual([])
})

test('valores saem na ordem da lista do tipo e os livres depois', () => {
  expect(valoresOrdenados(['N°16', 'Único', 'N°12', ' N°14 ', 'N°12'], ANEL)).toEqual(['N°12', 'N°14', 'N°16', 'Único'])
  expect(valoresOrdenados(['70cm', '40cm', '50 cm', '45cm'], opcoesDe('COLAR', 'Comprimento').todos)).toEqual(['40cm', '45cm', '70cm', '50 cm'])
  expect(alternarValor(['a'], 'b')).toEqual(['a', 'b'])
  expect(alternarValor(['a', 'b'], 'a')).toEqual(['b'])
})

test('trocar o tipo de peça tira o grupo que não existe e os botões fixos de outro tipo; os escritos à mão ficam', () => {
  const g: Grade = { ...gradeVazia(), cor: cores(['Azul', '']), medida: medida(['N°14', 'Único']) }
  const colar = trocarCategoria(g, 'COLAR') // colar não tem "Tamanho"
  expect(colar.medida).toBeNull()
  expect(colar.cor?.itens).toHaveLength(1)
  expect(trocarCategoria(g, 'CORRENTE').cor).toBeNull() // corrente não varia por cor
  expect(trocarCategoria(g, 'OUTRO').medida?.valores).toEqual(['Único']) // N°14 é fixo do anel; "Único" foi escrito à mão
  expect(trocarCategoria({ ...gradeVazia(), medida: medida(['3mm', '8mm'], 'Espessura') }, 'PULSEIRA').medida?.valores).toEqual(['3mm', '8mm'])
  expect(trocarCategoria({ ...gradeVazia(), medida: medida(['Formato A'], 'Personalizada', 'Formato') }, 'COLAR').medida?.nome).toBe('Formato') // personalizada vale em todas
  expect(trocarCategoria(g, 'ANEL')).toEqual(g)
})

test('cada cor repete a grade; sem cor, uma só linha por valor; sem nada, uma variação única', () => {
  const g: Grade = { ...gradeVazia(), cor: cores(['Prata', 'AN1-PR'], ['Dourado', 'AN1-DO']), medida: medida(['N°14', 'N°12']) }
  expect(rotulos(g)).toEqual(['Prata/AN1-PR/N°12', 'Prata/AN1-PR/N°14', 'Dourado/AN1-DO/N°12', 'Dourado/AN1-DO/N°14'])
  expect(rotulos({ ...g, cor: null })).toEqual(['N°12', 'N°14'])
  expect(rotulos({ ...g, medida: null })).toEqual(['Prata/AN1-PR', 'Dourado/AN1-DO'])
  expect(linhasDaGrade(gradeVazia())).toHaveLength(1) // peça única
  expect(rotulos(gradeVazia())).toEqual([''])
})

test('a chave da prévia usa o código digitado (vazio = o sugerido pelo banco) e o id não muda quando o código muda', () => {
  const g: Grade = { ...gradeVazia(), cor: cores(['Azul', '']), medida: medida(['N°14']) }
  const [l] = linhasDaGrade(g, ANEL)
  expect(l.chave).toBe('azul||n°14')
  expect(l.id).toBe('azul|n°14')
  const [m] = linhasDaGrade({ ...g, cor: cores(['Azul', 'AN1-AZ']) }, ANEL)
  expect(m.chave).toBe('azul|an1-az|n°14')
  expect(m.id).toBe(l.id) // tirar/multiplicador próprio seguem valendo depois de mudar o código
})

test('variação tirada some; as outras ficam', () => {
  const g: Grade = { ...gradeVazia(), cor: cores(['Prata', 'X-PR']), medida: medida(['N°12', 'N°14']) }
  const base = linhasDaGrade(g, ANEL)
  expect(rotulos({ ...g, removidas: [base[1].id] })).toEqual(['Prata/X-PR/N°12'])
})

test('a grade só vale com valores e, na personalizada, com nome', () => {
  expect(faltaNaGrade(gradeVazia())).toBeNull()
  expect(faltaNaGrade({ ...gradeVazia(), cor: { tipo: 'Cor', itens: [] } })).toMatch(/uma cor/)
  expect(faltaNaGrade({ ...gradeVazia(), cor: { tipo: 'Pedra', itens: [] } })).toMatch(/uma pedra/)
  expect(faltaNaGrade({ ...gradeVazia(), medida: medida([], 'Personalizada', '') })).toMatch(/nome/)
  expect(faltaNaGrade({ ...gradeVazia(), medida: medida([], 'Tamanho') })).toMatch(/Tamanho/)
  expect(faltaNaGrade({ ...gradeVazia(), medida: medida(['A'], 'Personalizada', 'Formato') })).toBeNull()
})

test('nome_grade: o tipo, ou o nome livre da personalizada; sem medida fica Tamanho', () => {
  expect(nomeGradeDe(gradeVazia())).toBe('Tamanho')
  expect(nomeGradeDe({ ...gradeVazia(), medida: medida(['40cm'], 'Comprimento') })).toBe('Comprimento')
  expect(nomeGradeDe({ ...gradeVazia(), medida: medida(['Redondo'], 'Personalizada', ' Formato ') })).toBe('Formato')
  expect(ordemDaMedida('ANEL', medida([], 'Tamanho'))).toEqual(ANEL)
  expect(ordemDaMedida('ANEL', medida([], 'Personalizada', 'X'))).toEqual([])
})

test('abrir um produto salvo reconstrói a mesma lista (cor, pedra, medida, personalizada e as tiradas)', () => {
  const salvas = [
    { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°12' }, { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°14' },
    { cor: 'Dourado', codigo_cor: 'LR-DO', tamanho: 'N°12' }, // Dourado N°14 foi tirada
  ]
  const g = gradeDeVariacoes(salvas, { categoria: 'ANEL', nome_grade: 'Tamanho', grade_cor: 'Cor' })
  expect(g.cor).toEqual({ tipo: 'Cor', itens: [{ cor: 'Prata', codigo_cor: 'LR-PR' }, { cor: 'Dourado', codigo_cor: 'LR-DO' }] })
  expect(g.medida).toEqual({ tipo: 'Tamanho', nome: '', valores: ['N°12', 'N°14'] })
  expect(g.removidas).toHaveLength(1)
  expect(rotulos(g).sort()).toEqual(['Dourado/LR-DO/N°12', 'Prata/LR-PR/N°12', 'Prata/LR-PR/N°14'])
  // Pedra e personalizada voltam pelo grade_cor e pelo nome_grade.
  const p = gradeDeVariacoes([{ cor: 'Ônix', codigo_cor: 'X-ON', tamanho: 'Redondo' }], { categoria: 'BRINCO', nome_grade: 'Formato', grade_cor: 'Pedra' })
  expect(p.cor?.tipo).toBe('Pedra')
  expect(p.medida).toEqual({ tipo: 'Personalizada', nome: 'Formato', valores: ['Redondo'] })
  expect(nomeGradeDe(p)).toBe('Formato')
  // Sem cor nem medida: peça única.
  const u = gradeDeVariacoes([{ cor: null, codigo_cor: null, tamanho: null }], { categoria: 'ANEL' })
  expect(u.cor).toBeNull()
  expect(u.medida).toBeNull()
  expect(linhasDaGrade(u)).toHaveLength(1)
})

test('produto salvo na versão anterior continua abrindo (variação sem cor ao lado de variações com cor vira extra e é mantida)', () => {
  const salvas = [
    { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°12' }, { cor: null, codigo_cor: null, tamanho: '45 cm' },
  ]
  const g = gradeDeVariacoes(salvas, { categoria: 'ANEL', nome_grade: 'Tamanho', grade_cor: 'Cor' })
  expect(g.extras).toEqual([{ cor: '', codigo_cor: '', tamanho: '45 cm' }])
  expect(rotulos(g).sort()).toEqual(['45 cm', 'Prata/LR-PR/N°12'])
  // Conjunto antigo (nome_grade CORRENTE): vira personalizada com o mesmo nome.
  const c = gradeDeVariacoes([{ cor: null, codigo_cor: null, tamanho: 'Sem Corrente' }, { cor: null, codigo_cor: null, tamanho: 'V12 40CM' }], { categoria: 'CONJUNTO', nome_grade: 'CORRENTE', grade_cor: 'Cor' })
  expect(c.medida).toEqual({ tipo: 'Personalizada', nome: 'CORRENTE', valores: ['Sem Corrente', 'V12 40CM'] })
})

test('detalhes técnicos: campos por categoria; pedra some quando a peça varia por pedra; só números válidos vão para o banco', () => {
  const chaves = (c: string, pedra = false) => camposDe(c, pedra).map((x) => x.chave)
  expect(chaves('ANEL')).toEqual(['pedra', 'tamanho_pedra_mm', 'largura_aro_mm', 'ajustavel', 'peso_g'])
  expect(chaves('ANEL', true)).toEqual(['tamanho_pedra_mm', 'largura_aro_mm', 'ajustavel', 'peso_g'])
  expect(chaves('BRINCO')).toContain('fecho')
  expect(chaves('COLAR')).toEqual(expect.arrayContaining(['comprimento_cm', 'extensor_cm', 'pingente_altura_mm', 'pingente_largura_mm']))
  expect(chaves('CORRENTE')).toEqual(expect.arrayContaining(['modelo', 'espessura_mm', 'fecho']))
  expect(chaves('TORNOZELEIRA')).toEqual(chaves('PULSEIRA'))
  expect(chaves('PINGENTE')).toEqual(expect.arrayContaining(['passante_mm']))
  expect(chaves('CONJUNTO')).toEqual(expect.arrayContaining(['brinco_altura_mm', 'brinco_largura_mm']))
  expect(chaves('')).toEqual([])
  const ok = detalhesParaEnvio('ANEL', false, { pedra: 'Ônix', largura_aro_mm: '3,5', peso_g: '', ajustavel: 'sim', altura_mm: '9' })
  expect(ok).toEqual({ envio: { pedra: 'Ônix', largura_aro_mm: 3.5, ajustavel: true }, erro: null }) // altura_mm não é do anel: fica de fora
  expect(detalhesParaEnvio('ANEL', true, { pedra: 'Ônix' }).envio).toEqual({}) // varia por pedra: a pedra não vai nos detalhes
  expect(detalhesParaEnvio('ANEL', false, { peso_g: '0' }).erro).toMatch(/peso/i)
  expect(detalhesParaEnvio('ANEL', false, { peso_g: '1,234' }).erro).toMatch(/peso/i) // 3 casas
  expect(detalhesParaTela({ peso_g: 2.5, pedra: 'Ônix', ajustavel: true, fecho: '  ' })).toEqual({ peso_g: '2,5', pedra: 'Ônix', ajustavel: 'sim' })
})
