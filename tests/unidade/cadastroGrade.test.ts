import { expect, test } from 'vitest'
import { alternarTamanho, ehKit, faltaSemCorrente, gradeDeVariacoes, gradeVazia, linhasDaGrade, modoDe, modosDe, tamanhosOrdenados, trocarModo } from '../../src/lib/cadastro'

// A grade da tela (tamanhos x cores + personalizadas - as tiradas) vira a lista de variações que vai para o banco;
// ao abrir um produto salvo o caminho de volta tem de dar a mesma lista. Código e preço não são calculados aqui.
const ANEL = modoDe('ANEL').todos
const rotulos = (g: ReturnType<typeof gradeVazia>, ordem = ANEL) => linhasDaGrade(g, ordem).map((l) => [l.cor, l.codigo_cor, l.tamanho].filter(Boolean).join('/'))

test('tamanhos saem na ordem da lista do tipo e os livres depois', () => {
  expect(tamanhosOrdenados(['N°16', 'Único', 'N°12', ' N°14 ', 'N°12'], ANEL)).toEqual(['N°12', 'N°14', 'N°16', 'Único'])
  expect(tamanhosOrdenados(['70cm', '40cm', '50 cm', '45cm'], modoDe('COLAR').todos)).toEqual(['40cm', '45cm', '70cm', '50 cm'])
  expect(tamanhosOrdenados(['V12 45CM', 'Sem Corrente', 'V12 40CM'], modoDe('CONJUNTO').todos)).toEqual(['Sem Corrente', 'V12 40CM', 'V12 45CM'])
})

test('cada tipo tem os botões aprovados (anel com Mais tamanhos, brinco sem 6x12/8x14, corrente e pingente com dois modos)', () => {
  const a = modoDe('ANEL')
  expect(a.destaque).toEqual(['N°14', 'N°16', 'N°18', 'N°20', 'N°22'])
  expect(a.todos.filter((t) => !a.destaque.includes(t))).toEqual(['N°10', 'N°11', 'N°12', 'N°13', 'N°15', 'N°17', 'N°19', 'N°21', 'N°23', 'N°24'])
  expect(modoDe('BRINCO').todos).toEqual(['4mm', '6mm', '8mm', '10mm', '12mm'])
  expect(modoDe('COLAR')).toMatchObject({ nome_grade: 'Tamanho', rotulo: 'Comprimento', todos: ['40cm', '45cm', '50cm', '60cm', '70cm'] })
  expect(modosDe('CORRENTE').map((m) => m.nome_grade)).toEqual(['Tamanho', 'Espessura'])
  expect(modoDe('CORRENTE', 'Espessura').todos).toEqual(['1mm', '2mm', '3mm', '4mm', '5mm', '6mm', '8mm'])
  expect(modoDe('PULSEIRA')).toMatchObject({ nome_grade: 'Espessura', todos: ['1mm', '2mm', '3mm', '4mm', '5mm', '6mm', '8mm'] })
  expect(modosDe('PINGENTE').map((m) => m.todos)).toEqual([['P', 'M', 'G'], ['Menino', 'Menina']])
  expect(modoDe('CONJUNTO')).toMatchObject({ nome_grade: 'CORRENTE', todos: ['Sem Corrente', 'V12 40CM', 'V12 45CM'] })
  expect(modoDe('TORNOZELEIRA').todos).toEqual([])
  expect(modoDe('OUTRO').todos).toEqual([])
  expect(modoDe('').todos).toEqual([]) // nenhum tipo escolhido ainda
  expect(modoDe('PINGENTE', 'nome_que_nao_existe').nome_grade).toBe('Tamanho') // cai no primeiro modo
})

test('trocar o tipo tira os botões fixos que não existem no novo e mantém os escritos à mão', () => {
  const g = { ...gradeVazia(), tamanhos: ['N°14', '40cm', '45 cm', 'Único', '4mm'] }
  expect(trocarModo(g, modoDe('COLAR')).tamanhos).toEqual(['40cm', '45 cm', 'Único']) // anel e brinco saem; livres ficam
  expect(trocarModo(g, modoDe('BRINCO')).tamanhos).toEqual(['45 cm', 'Único', '4mm'])
  expect(trocarModo({ ...gradeVazia(), tamanhos: ['3mm', '8mm'] }, modoDe('CORRENTE', 'Espessura')).tamanhos).toEqual(['3mm', '8mm']) // existe nos dois
  expect(trocarModo({ ...gradeVazia(), semTamanho: true }, modoDe('ANEL')).semTamanho).toBe(true)
})

test('conjunto: marcar uma opção com corrente marca "Sem corrente" junto; sem ela a tela avisa', () => {
  const m = modoDe('CONJUNTO')
  const a = alternarTamanho(gradeVazia(), m, 'V12 40CM')
  expect(a.tamanhos).toEqual(['Sem Corrente', 'V12 40CM'])
  expect(alternarTamanho(a, m, 'V12 45CM').tamanhos).toEqual(['Sem Corrente', 'V12 40CM', 'V12 45CM'])
  expect(alternarTamanho(gradeVazia(), m, 'Sem Corrente').tamanhos).toEqual(['Sem Corrente'])
  const sem = alternarTamanho(a, m, 'Sem Corrente') // desmarcou a base, ficou a corrente
  expect(sem.tamanhos).toEqual(['V12 40CM'])
  expect(faltaSemCorrente(sem, m)).toBe(true)
  expect(faltaSemCorrente(a, m)).toBe(false)
  expect(alternarTamanho(a, m, 'V12 40CM').tamanhos).toEqual(['Sem Corrente']) // desmarcar a corrente não mexe na base
  // Em outro tipo nada é marcado junto.
  expect(alternarTamanho(gradeVazia(), modoDe('COLAR'), '45cm').tamanhos).toEqual(['45cm'])
  expect(ehKit('CONJUNTO', 'V12 45CM')).toBe(true)
  expect(ehKit('CONJUNTO', 'Sem Corrente')).toBe(false)
  expect(ehKit('COLAR', '45cm')).toBe(false)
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
  expect(rotulos({ ...gradeVazia(), tamanhos: ['V12 45CM', 'Sem Corrente'], cores: [{ cor: 'Prata', codigo_cor: 'TS-PR' }] }, modoDe('CONJUNTO').todos)).toEqual(['Prata/TS-PR/Sem Corrente', 'Prata/TS-PR/V12 45CM'])
})

test('variação tirada some; personalizada entra no fim e não repete', () => {
  const g = { ...gradeVazia(), tamanhos: ['N°12', 'N°14'], extras: [{ cor: '', codigo_cor: '', tamanho: '45 cm' }, { cor: '', codigo_cor: '', tamanho: 'N°12' }] }
  const base = linhasDaGrade(g, ANEL)
  expect(base.map((l) => l.tamanho)).toEqual(['N°12', 'N°14', '45 cm'])
  expect(rotulos({ ...g, removidas: [base[1].chave] })).toEqual(['N°12', '45 cm'])
})

test('abrir um produto salvo reconstrói a mesma lista', () => {
  const salvas = [
    { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°12' }, { cor: 'Prata', codigo_cor: 'LR-PR', tamanho: 'N°14' },
    { cor: 'Dourado', codigo_cor: 'LR-DO', tamanho: 'N°12' }, { cor: null, codigo_cor: null, tamanho: '45 cm' },
  ]
  const g = gradeDeVariacoes(salvas, ANEL)
  expect(g.cores).toHaveLength(2)
  expect(g.removidas).toHaveLength(1) // Dourado N°14 nunca existiu
  expect(g.extras).toEqual([{ cor: '', codigo_cor: '', tamanho: '45 cm' }])
  expect(rotulos(g).sort()).toEqual(['45 cm', 'Dourado/LR-DO/N°12', 'Prata/LR-PR/N°12', 'Prata/LR-PR/N°14'].sort())
  expect(gradeDeVariacoes([{ cor: null, codigo_cor: null, tamanho: null }]).semTamanho).toBe(true)
})
