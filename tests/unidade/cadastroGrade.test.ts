import { expect, test } from 'vitest'
import {
  alternarValor, atributosParaEnvio, chaveVariacao, entradaPrevia, faltaNaGrade, gradeCorDe, gradeDeVariacoes, gradeVazia, idVariacao, itensOrdenados,
  linhasDaGrade, mascaraMultiplicador, nomeGradeDe, opcoesDe, rotuloVariacao, tipoDoNome, tiposDeCor, tiposDeMedida, tiposQueCabem, trocarCategoria,
  valoresOrdenados, variaPorPedra, type Grade, type Grupo, type Tipo,
} from '../../src/lib/cadastro'
import { camposDe, detalhesParaEnvio, detalhesParaTela, gruposDePedras, medidasOpcionaisDe, pedrasDe } from '../../src/lib/cadastroDetalhes'

// A grade da tela tem até 4 grupos (cor, pedra, medidas e personalizadas); as variações são o cruzamento deles menos as tiradas.
// Ao abrir um produto salvo o caminho de volta tem de dar a mesma lista. Código e preço não são calculados aqui (vêm do banco).
const grupo = (tipo: Tipo, itens: (string | [string, string])[], nome = ''): Grupo => ({ tipo, nome, itens: itens.map((i) => (typeof i === 'string' ? { valor: i, codigo: '' } : { valor: i[0], codigo: i[1] })) })
const grade = (...grupos: Grupo[]): Grade => ({ grupos, removidas: [] })
const rotulos = (g: Grade, categoria = 'ANEL') => linhasDaGrade(g, categoria).map(rotuloVariacao)

test('cada categoria oferece só os tipos que fazem sentido (inclusive o piercing)', () => {
  expect(tiposDeMedida('ANEL')).toEqual(['Tamanho', 'Tamanho da pedra', 'Personalizada'])
  expect(tiposDeMedida('COLAR')).toEqual(['Comprimento', 'Tamanho da pedra', 'Personalizada'])
  expect(tiposDeMedida('CORRENTE')).toEqual(['Comprimento', 'Espessura', 'Personalizada'])
  expect(tiposDeMedida('PULSEIRA')).toEqual(['Espessura', 'Personalizada'])
  expect(tiposDeMedida('PINGENTE')).toEqual(['Tamanho', 'Tamanho da pedra', 'Criança', 'Personalizada'])
  expect(tiposDeMedida('PIERCING')).toEqual(['Espessura', 'Tamanho', 'Tamanho da pedra', 'Personalizada'])
  expect(tiposDeMedida('CONJUNTO')).toEqual(['Tamanho da pedra', 'Personalizada']) // sem corrente/kit na tela
  expect(tiposDeMedida('OUTRO')).toEqual(['Tamanho', 'Comprimento', 'Espessura', 'Tamanho da pedra', 'Criança', 'Personalizada'])
  expect(tiposDeCor('ANEL')).toEqual(['Cor', 'Pedra'])
  expect(tiposDeCor('PIERCING')).toEqual(['Cor', 'Pedra'])
  expect(tiposDeCor('CORRENTE')).toEqual([]) // corrente não varia por cor nem pedra
  expect(tiposDeMedida('')).toEqual([]) // tipo de peça ainda não escolhido
})

test('opções de cada tipo: anel com Mais tamanhos, brinco em mm, colar em cm, pingente P/M/G ou Menino/Menina, piercing em mm', () => {
  const a = opcoesDe('ANEL', 'Tamanho')
  expect(a.destaque).toEqual(['N°14', 'N°16', 'N°18', 'N°20', 'N°22'])
  expect(a.todos.filter((t) => !a.destaque.includes(t))).toEqual(['N°10', 'N°11', 'N°12', 'N°13', 'N°15', 'N°17', 'N°19', 'N°21', 'N°23', 'N°24'])
  expect(opcoesDe('BRINCO', 'Tamanho').todos).toEqual(['4mm', '6mm', '8mm', '10mm', '12mm'])
  expect(opcoesDe('COLAR', 'Comprimento').todos).toEqual(['40cm', '45cm', '50cm', '60cm', '70cm'])
  expect(opcoesDe('CORRENTE', 'Espessura').todos).toEqual(['1mm', '2mm', '3mm', '4mm', '5mm', '6mm', '8mm'])
  expect(opcoesDe('PINGENTE', 'Tamanho').todos).toEqual(['P', 'M', 'G'])
  expect(opcoesDe('PINGENTE', 'Criança').todos).toEqual(['Menino', 'Menina'])
  expect(opcoesDe('PIERCING', 'Espessura').todos).toEqual(['0,8mm', '1mm', '1,2mm'])
  expect(opcoesDe('PIERCING', 'Tamanho').todos).toEqual(['6mm', '8mm', '10mm'])
  expect(opcoesDe('OUTRO', 'Tamanho').todos).toEqual([]) // livre
})

test('cada tipo fixo entra uma vez, Personalizada enquanto couber (até 4 grupos), só os que a categoria permite', () => {
  const g = gradeVazia()
  expect(tiposQueCabem('ANEL', g)).toEqual(['Cor', 'Pedra', 'Tamanho', 'Tamanho da pedra', 'Personalizada'])
  expect(tiposQueCabem('ANEL', grade(grupo('Cor', ['Safira'])))).toEqual(['Pedra', 'Tamanho', 'Tamanho da pedra', 'Personalizada'])
  // Personalizada sempre sobra, mesmo com todos os fixos da categoria usados.
  expect(tiposQueCabem('ANEL', grade(grupo('Cor', ['A']), grupo('Pedra', ['B']), grupo('Tamanho', ['N°14'])))).toEqual(['Tamanho da pedra', 'Personalizada'])
  expect(tiposQueCabem('ANEL', grade(grupo('Cor', ['A']), grupo('Personalizada', [['X', 'X1']], 'Formato'), grupo('Tamanho', ['N°14'])))).toEqual(['Pedra', 'Tamanho da pedra', 'Personalizada'])
  // Com 4 grupos, nada cabe.
  expect(tiposQueCabem('ANEL', grade(grupo('Cor', ['A']), grupo('Pedra', ['B']), grupo('Tamanho', ['N°14']), grupo('Personalizada', [['X', 'X1']], 'Formato')))).toEqual([])
  expect(tiposQueCabem('CORRENTE', g)).toEqual(['Comprimento', 'Espessura', 'Personalizada'])
  expect(tiposQueCabem('PIERCING', g)).toEqual(['Cor', 'Pedra', 'Espessura', 'Tamanho', 'Tamanho da pedra', 'Personalizada'])
  expect(tiposQueCabem('', g)).toEqual([])
})

test('valores saem na ordem da lista do tipo e os livres depois', () => {
  const ANEL = opcoesDe('ANEL', 'Tamanho').todos
  expect(valoresOrdenados(['N°16', 'Único', 'N°12', ' N°14 ', 'N°12'], ANEL)).toEqual(['N°12', 'N°14', 'N°16', 'Único'])
  expect(valoresOrdenados(['70cm', '40cm', '50 cm', '45cm'], opcoesDe('COLAR', 'Comprimento').todos)).toEqual(['40cm', '45cm', '70cm', '50 cm'])
  expect(alternarValor(['a'], 'b')).toEqual(['a', 'b'])
  expect(alternarValor(['a', 'b'], 'a')).toEqual(['b'])
  expect(itensOrdenados('ANEL', grupo('Tamanho', ['N°16', 'N°12', 'n°12', 'Único'])).map((i) => i.valor)).toEqual(['N°12', 'N°16', 'Único'])
})

test('trocar o tipo de peça tira o grupo que não existe e os botões fixos de outro tipo; os escritos à mão e as personalizadas ficam', () => {
  const g = grade(grupo('Cor', ['Safira']), grupo('Tamanho', ['N°14', 'Único']), grupo('Personalizada', [['Redondo', 'RD']], 'Formato'))
  const colar = trocarCategoria(g, 'COLAR') // colar não tem "Tamanho", mas a personalizada fica
  expect(colar.grupos.map((x) => x.tipo)).toEqual(['Cor', 'Personalizada'])
  expect(trocarCategoria(g, 'CORRENTE').grupos.map((x) => x.tipo)).toEqual(['Personalizada']) // corrente não varia por cor
  expect(trocarCategoria(g, 'OUTRO').grupos[1].itens.map((i) => i.valor)).toEqual(['Único']) // N°14 é fixo do anel; "Único" foi escrito à mão
  expect(trocarCategoria(grade(grupo('Espessura', ['3mm', '8mm'])), 'PULSEIRA').grupos[0].itens.map((i) => i.valor)).toEqual(['3mm', '8mm'])
  expect(trocarCategoria(grade(grupo('Tamanho', ['N°14'])), 'COLAR').grupos).toEqual([]) // ficou sem valores: o grupo sai
  expect(trocarCategoria(g, 'ANEL')).toEqual(g)
})

test('o cruzamento sai na ordem do código (Pedra, Cor, personalizadas, medidas) e cada grupo repete a lista do outro', () => {
  const g = grade(grupo('Tamanho', ['N°14', 'N°12']), grupo('Cor', [['Prata', 'PR'], ['Dourado', 'DO']]))
  expect(rotulos(g)).toEqual(['Prata · N°12', 'Prata · N°14', 'Dourado · N°12', 'Dourado · N°14'])
  expect(rotulos(grade(grupo('Tamanho', ['N°14']), grupo('Personalizada', [['Redondo', 'RD']], 'Formato'), grupo('Cor', ['Safira'])))).toEqual(['Safira · Redondo · N°14'])
  expect(rotulos(grade(grupo('Cor', ['Safira']), grupo('Pedra', ['Zircônia'])))).toEqual(['Zircônia · Safira'])
  expect(rotulos({ ...g, grupos: [g.grupos[0]] })).toEqual(['N°12', 'N°14'])
  expect(linhasDaGrade(gradeVazia())).toHaveLength(1) // peça única
  expect(rotulos(gradeVazia())).toEqual(['Única'])
  // 3 grupos: 2 x 2 x 3.
  const tres = grade(grupo('Cor', ['A', 'B']), grupo('Personalizada', [['Redondo', 'RD'], ['Gota', 'GT']], 'Formato'), grupo('Tamanho', ['N°12', 'N°14', 'N°16']))
  expect(linhasDaGrade(tres, 'ANEL')).toHaveLength(12)
  expect(rotulos(tres)[0]).toBe('A · Redondo · N°12')
})

test('a chave da prévia é "grupo=valor" em minúsculas, sem espaço nas pontas, na ordem enviada (igual à do banco); o id não muda com o código', () => {
  const g = grade(grupo('Cor', ['Safira']), grupo('Personalizada', [['Redondo', '']], 'Formato da pedra'), grupo('Tamanho', ['N°14']))
  const [l] = linhasDaGrade(g, 'ANEL')
  expect(l.chave).toBe('cor=safira|formato da pedra=redondo|tamanho=n°14')
  expect(chaveVariacao([{ grupo: ' Cor ', valor: ' SAFIRA ' }, { grupo: 'Criança', valor: 'Ônix' }])).toBe('cor=safira|criança=ônix')
  expect(chaveVariacao([])).toBe('')
  const g2 = grade(grupo('Cor', [['Safira', 'SFX']]), grupo('Personalizada', [['Redondo', 'RD']], 'Formato da pedra'), grupo('Tamanho', ['N°14']))
  const [m] = linhasDaGrade(g2, 'ANEL')
  expect(m.chave).toBe(l.chave) // o código não entra na chave
  expect(m.id).toBe(l.id) // tirar/multiplicador próprio seguem valendo depois de mudar o código
  expect(idVariacao([{ grupo: 'Tamanho', valor: 'N°14' }, { grupo: 'Cor', valor: 'Safira' }])).toBe(idVariacao([{ grupo: 'Cor', valor: 'Safira' }, { grupo: 'Tamanho', valor: 'N°14' }]))
})

test('o que vai ao banco: atributos na ordem do código, código só quando existe (medida não manda); a prévia leva a mesma chave', () => {
  const g = grade(grupo('Cor', [['Safira', 'sf']]), grupo('Personalizada', [['Redondo', 'rd']], 'Formato da pedra'), grupo('Tamanho', ['N°14']))
  const [l] = linhasDaGrade(g, 'ANEL')
  expect(atributosParaEnvio(l)).toEqual([
    { grupo: 'Cor', valor: 'Safira', codigo: 'SF' }, { grupo: 'Formato da pedra', valor: 'Redondo', codigo: 'RD' }, { grupo: 'Tamanho', valor: 'N°14' }])
  expect(atributosParaEnvio(linhasDaGrade(grade(grupo('Pedra', ['Ágata'])), 'ANEL')[0], { 'ágata': 'Pedra natural' })).toEqual([{ grupo: 'Pedra', valor: 'Ágata', grupo_pedra: 'Pedra natural' }])
  expect(entradaPrevia(' an335 ', 'ANEL', [l])).toEqual({ codigo: 'AN335', categoria: 'ANEL', variacoes: [{ atributos: atributosParaEnvio(l) }] })
})

test('variação tirada some; as outras ficam', () => {
  const g = grade(grupo('Cor', [['Prata', 'X-PR']]), grupo('Tamanho', ['N°12', 'N°14']))
  const base = linhasDaGrade(g, 'ANEL')
  expect(rotulos({ ...g, removidas: [base[1].id] })).toEqual(['Prata · N°12'])
})

test('a grade só vale com valores, personalizada com nome e cada valor com código', () => {
  expect(faltaNaGrade(gradeVazia())).toBeNull()
  expect(faltaNaGrade(grade(grupo('Cor', [])))).toMatch(/uma cor/)
  expect(faltaNaGrade(grade(grupo('Pedra', [])))).toMatch(/uma pedra/)
  expect(faltaNaGrade(grade(grupo('Personalizada', [['A', 'A1']], '')))).toMatch(/nome/)
  expect(faltaNaGrade(grade(grupo('Tamanho', [])))).toMatch(/Tamanho/)
  expect(faltaNaGrade(grade(grupo('Personalizada', [['Redondo', '']], 'Formato')))).toMatch(/código a "Redondo"/)
  expect(faltaNaGrade(grade(grupo('Personalizada', [['Redondo', 'R-D']], 'Formato')))).toMatch(/letras e números/)
  expect(faltaNaGrade(grade(grupo('Personalizada', [['Redondo', 'RD'], ['Rodado', 'rd']], 'Formato')))).toMatch(/duas vezes/)
  expect(faltaNaGrade(grade(grupo('Personalizada', [['A', 'A1']], 'Formato'), grupo('Personalizada', [['B', 'B1']], 'formato')))).toMatch(/mais de uma vez/)
  expect(faltaNaGrade(grade(grupo('Personalizada', [['A', 'A1']], 'Cor')))).toMatch(/já é uma variação da lista/)
  expect(faltaNaGrade(grade(grupo('Personalizada', [['Redondo', 'RD']], 'Formato'), grupo('Tamanho', ['N°14'])))).toBeNull()
})

test('nome_grade (o primeiro grupo que não é cor nem pedra), grade_cor e "varia por pedra"', () => {
  expect(nomeGradeDe(gradeVazia())).toBe('Tamanho')
  expect(nomeGradeDe(grade(grupo('Cor', ['Safira'])))).toBe('Tamanho')
  expect(nomeGradeDe(grade(grupo('Comprimento', ['40cm'])))).toBe('Comprimento')
  expect(nomeGradeDe(grade(grupo('Cor', ['Safira']), grupo('Personalizada', [['Redondo', 'RD']], ' Formato ')))).toBe('Formato')
  expect(gradeCorDe(grade(grupo('Pedra', ['Ágata'])))).toBe('Pedra')
  expect(gradeCorDe(grade(grupo('Pedra', ['Ágata']), grupo('Cor', ['Safira'])))).toBe('Cor')
  expect(gradeCorDe(gradeVazia())).toBe('Cor')
  expect(variaPorPedra(grade(grupo('Pedra', ['Ágata']), grupo('Cor', ['Safira'])))).toBe(true)
  expect(variaPorPedra(grade(grupo('Cor', ['Safira'])))).toBe(false)
  expect(tipoDoNome(' CRIANÇA ')).toBe('Criança')
  expect(tipoDoNome('crianca')).toBe('Criança')
  expect(tipoDoNome('Formato da pedra')).toBe('Personalizada')
})

test('abrir um produto salvo reconstrói a mesma lista (grupos, códigos e as tiradas)', () => {
  const at = (...a: [string, string, string][]) => a.map(([grupo, valor, codigo]) => ({ grupo, valor, codigo }))
  const v = (cor: string, forma: [string, string], tam: string) => ({
    cor, codigo_cor: cor === 'Safira' ? 'SF' : 'RU', tamanho: `${forma[0]} / ${tam}`,
    atributos: at(['Cor', cor, cor === 'Safira' ? 'SF' : 'RU'], ['Formato da pedra', forma[0], forma[1]], ['Tamanho', tam, tam.replace('N°', '')]),
  })
  const salvas = [v('Safira', ['Redondo', 'RD'], 'N°12'), v('Safira', ['Redondo', 'RD'], 'N°14'), v('Rubi', ['Gota', 'GT'], 'N°12')]
  const g = gradeDeVariacoes(salvas, { categoria: 'ANEL', nome_grade: 'Formato da pedra', grade_cor: 'Cor' })
  expect(g.grupos.map((x) => [x.tipo, nomeGradeDe({ grupos: [x], removidas: [] })])).toEqual([['Cor', 'Tamanho'], ['Personalizada', 'Formato da pedra'], ['Tamanho', 'Tamanho']])
  expect(g.grupos[0].itens).toEqual([{ valor: 'Safira', codigo: 'SF' }, { valor: 'Rubi', codigo: 'RU' }])
  expect(g.grupos[1]).toMatchObject({ nome: 'Formato da pedra', itens: [{ valor: 'Redondo', codigo: 'RD' }, { valor: 'Gota', codigo: 'GT' }] })
  expect(g.grupos[2].itens).toEqual([{ valor: 'N°12', codigo: '' }, { valor: 'N°14', codigo: '' }]) // medida não guarda código
  // 2 x 2 x 2 = 8 no cruzamento; 3 foram salvas: 5 viram "tiradas" e as 3 salvas voltam.
  expect(g.removidas).toHaveLength(5)
  expect(rotulos(g).sort()).toEqual(['Rubi · Gota · N°12', 'Safira · Redondo · N°12', 'Safira · Redondo · N°14'])
  // Sem cor nem medida: peça única.
  const u = gradeDeVariacoes([{ cor: null, codigo_cor: null, tamanho: null, atributos: [] }], { categoria: 'ANEL' })
  expect(u.grupos).toEqual([])
  expect(linhasDaGrade(u)).toHaveLength(1)
})

test('produto salvo na versão anterior (só cor, codigo_cor e tamanho) continua abrindo', () => {
  const salvas = [
    { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°12' }, { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°14' }, { cor: 'Dourado', codigo_cor: 'LR-DO', tamanho: 'N°12' },
  ]
  const g = gradeDeVariacoes(salvas, { categoria: 'ANEL', nome_grade: 'Tamanho', grade_cor: 'Cor' })
  expect(g.grupos.map((x) => x.tipo)).toEqual(['Cor', 'Tamanho'])
  expect(g.removidas).toHaveLength(1) // Dourado N°14 foi tirada
  expect(rotulos(g).sort()).toEqual(['Dourado · N°12', 'Prata · N°12', 'Prata · N°14'])
  // Pedra e nome livre voltam pelo grade_cor e pelo nome_grade.
  const p = gradeDeVariacoes([{ cor: 'Ônix', codigo_cor: 'X-ON', tamanho: 'Redondo' }], { categoria: 'BRINCO', nome_grade: 'Formato', grade_cor: 'Pedra' })
  expect(p.grupos.map((x) => [x.tipo, x.nome])).toEqual([['Pedra', ''], ['Personalizada', 'Formato']])
})

test('multiplicador digitado: só dígitos e uma vírgula, 2 dígitos antes e 1 depois; o 3º dígito abre a vírgula', () => {
  expect(mascaraMultiplicador('302')).toBe('30,2')
  expect(mascaraMultiplicador('2,5')).toBe('2,5')
  expect(mascaraMultiplicador('2.5')).toBe('2,5')
  expect(mascaraMultiplicador('2,55')).toBe('2,5')
  expect(mascaraMultiplicador('abc')).toBe('')
  expect(mascaraMultiplicador('')).toBe('')
  expect(mascaraMultiplicador('9')).toBe('9')
  expect(mascaraMultiplicador('30')).toBe('30')
  expect(mascaraMultiplicador('2,')).toBe('2,')
  expect(mascaraMultiplicador(',5')).toBe('0,5')
  expect(mascaraMultiplicador('3025')).toBe('30,2')
  expect(mascaraMultiplicador('123,45')).toBe('12,4')
  expect(mascaraMultiplicador('1,2,3')).toBe('1,2')
  expect(mascaraMultiplicador('1a2b')).toBe('12')
})

test('detalhes técnicos: campos por categoria; pedras some quando a peça varia por pedra; só números válidos vão para o banco', () => {
  const chaves = (c: string, pedra = false) => camposDe(c, pedra).map((x) => x.chave)
  expect(chaves('ANEL')).toEqual(['pedras', 'tamanho_pedra_mm', 'largura_aro_mm', 'espessura_aro_mm', 'ajustavel']) // anel não tem peso
  expect(chaves('ANEL', true)).toEqual(['tamanho_pedra_mm', 'largura_aro_mm', 'espessura_aro_mm', 'ajustavel'])
  expect(camposDe('ANEL', false, true).map((x) => x.chave)).not.toContain('tamanho_pedra_mm') // varia por tamanho da pedra
  expect(camposDe('BRINCO', false).at(-1)).toMatchObject({ chave: 'peso_g', rotulo: 'Peso aproximado' })
  expect(chaves('BRINCO')).not.toContain('fecho')
  expect(chaves('COLAR')).toEqual(expect.arrayContaining(['tipo_corrente', 'comprimento_cm', 'extensor_cm', 'pingente_altura_mm', 'pingente_largura_mm', 'pingente_espessura_mm']))
  expect(camposDe('COLAR', false).find((c) => c.chave === 'tipo_corrente')).toMatchObject({ rotulo: 'Tipo de corrente', tipo: 'escolha' })
  expect(chaves('CORRENTE')).toEqual(expect.arrayContaining(['espessura_mm', 'fecho']))
  expect(chaves('CORRENTE')).not.toContain('modelo') // o modelo vai no nome
  expect(chaves('PULSEIRA')).not.toContain('modelo')
  expect(chaves('TORNOZELEIRA')).toEqual(chaves('PULSEIRA'))
  expect(chaves('PINGENTE')).toEqual(expect.arrayContaining(['passante_mm']))
  expect(chaves('CONJUNTO')).toEqual(expect.arrayContaining(['brinco_altura_mm', 'brinco_largura_mm']))
  expect(chaves('CONJUNTO')).not.toContain('tamanho_pedra_mm') // conjunto perdeu o tamanho da pedra
  expect(chaves('PIERCING')).toEqual(['pedras', 'tipo_piercing', 'peso_g'])
  expect(camposDe('PIERCING', false).find((c) => c.chave === 'tipo_piercing')).toMatchObject({ opcoes: ['Nostril', 'Argola', 'Fake'] })
  expect(chaves('')).toEqual([])
  const ok = detalhesParaEnvio('ANEL', false, { pedras: ['Ônix', 'Ágata'], largura_aro_mm: '3,5', peso_g: '2', ajustavel: 'sim', altura_mm: '9' })
  expect(ok).toEqual({ envio: { pedras: ['Ônix', 'Ágata'], largura_aro_mm: 3.5, ajustavel: true }, erro: null }) // altura_mm e peso_g não são do anel: ficam de fora
  expect(detalhesParaEnvio('ANEL', true, { pedras: ['Ônix'] }).envio).toEqual({}) // varia por pedra: as pedras não vão nos detalhes
  expect(detalhesParaEnvio('ANEL', false, { pedras: [] }).envio).toEqual({})
  expect(detalhesParaEnvio('BRINCO', false, { peso_g: '0' }).erro).toMatch(/peso/i)
  expect(detalhesParaEnvio('BRINCO', false, { peso_g: '1,234' }).erro).toMatch(/peso/i) // 3 casas
  expect(detalhesParaEnvio('PIERCING', false, { tipo_piercing: 'Fake', espessura_haste_mm: '1,2', altura_mm: '' }).envio).toEqual({ tipo_piercing: 'Fake', espessura_haste_mm: 1.2 })
  expect(medidasOpcionaisDe('PIERCING').map((c) => c.chave)).toEqual(['espessura_haste_mm', 'comprimento_haste_mm', 'diametro_interno_mm', 'altura_mm', 'largura_mm', 'tamanho_pedra_mm'])
  expect(medidasOpcionaisDe('PIERCING', true).map((c) => c.chave)).not.toContain('tamanho_pedra_mm')
  expect(medidasOpcionaisDe('ANEL')).toEqual([])
  expect(detalhesParaTela({ peso_g: 2.5, pedras: ['Ônix'], ajustavel: true, fecho: '  ' })).toEqual({ peso_g: '2,5', pedras: ['Ônix'], ajustavel: 'sim' })
  // `pedra` (texto, versão anterior) abre como uma pedra da lista.
  expect(pedrasDe(detalhesParaTela({ pedra: 'Zircônia' }))).toEqual(['Zircônia'])
})

test('pedras do detalhe: agrupadas pelo grupo da lista, na ordem da lista; cores ficam de fora', () => {
  const lista = [
    { nome: 'Safira', pedra: false, grupo: null, ordem: 3 }, { nome: 'Ágata', pedra: true, grupo: 'Pedra natural', ordem: 2 },
    { nome: 'Ametista', pedra: true, grupo: 'Pedra natural', ordem: 1 }, { nome: 'Pérola barroca', pedra: true, grupo: 'Pérola', ordem: 3 }, { nome: 'Zircônia', pedra: true, grupo: 'Sintéticas', ordem: 4 }, { nome: 'Vidro', pedra: true, grupo: 'Sintéticas', ordem: 5 },
  ]
  expect(gruposDePedras(lista)).toEqual([
    { grupo: 'Pedra natural', pedras: ['Ametista', 'Ágata'] }, { grupo: 'Pérola', pedras: ['Pérola barroca'] }, { grupo: 'Sintéticas', pedras: ['Zircônia', 'Vidro'] }])
})
