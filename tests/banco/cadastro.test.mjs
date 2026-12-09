import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { db, one } from './suporte.mjs'
import { recusa, entrarComo } from './fixtures.mjs'
import { chaveVariacao } from '../../src/lib/cadastro.ts'

// Cadastro de produtos (/cadastro): preço e código calculados no banco, salvar/excluir pelas funções, RLS e Storage.
const gestor = () => entrarComo('gestor@arvenne.test', 'gestor')
const ana = () => entrarComo('ana@arvenne.test', 'funcionaria')
const bia = () => entrarComo('bia@arvenne.test', 'funcionaria')
const salvar = async (p) => (await one('select cadastro_salvar($1::jsonb) as id', [JSON.stringify(p)])).id
const filho = async (pai, cor, tam) => (await one('select cadastro_codigo_filho($1,$2,$3) as c', [pai, cor, tam])).c
const comoDono = async (sql, args = []) => { await db.exec('reset role'); return db.query(sql, args) }

// As referências vivem em cadastro/<id do produto>/...: a tela gera o id antes de enviar as fotos e manda junto.
const refs = (id, n = 3, base = 'a') => Array.from({ length: n }, (_, i) => `cadastro/${id}/${base}${i + 1}.jpg`)
const tamanhos = ['N°14', 'N°16', 'N°18']
const produto = (extra = {}) => {
  const id = extra.id ?? randomUUID()
  return {
    id, codigo: 'brp178', nome: 'Anel Aro Liso', categoria: 'ANEL', multiplicador: 10, referencias: refs(id),
    variacoes: [{ cor: 'Prata', codigo_cor: 'brp178r' }, { cor: 'Dourado', codigo_cor: 'brp178d' }]
      .flatMap((c) => tamanhos.map((tamanho) => ({ ...c, tamanho }))),
    ...extra,
  }
}

test('cadastro_preco: venda = m x 4,75 e custo = m x 4,52 / 2,1, arredondados ao centavo', async () => {
  await ana()
  expect(await one('select venda::text, custo::text from cadastro_preco(10)')).toEqual({ venda: '47.50', custo: '21.52' })
  expect(await one('select venda::text, custo::text from cadastro_preco(7.5)')).toEqual({ venda: '35.63', custo: '16.14' })
})

test('cadastro_codigo_filho: a regra de códigos aprovada em 01/12', async () => {
  expect(await filho('PAI', null, null)).toBe('PAI')
  expect(await filho('pai', '', '  ')).toBe('PAI')
  expect(await filho('PAI', null, 'N°14')).toBe('PAI-14')
  expect(await filho('PAI', null, 'Nº14')).toBe('PAI-14')
  expect(await filho('PAI', null, 'n 14')).toBe('PAI-14')
  expect(await filho('BRP178', 'BRP178R', 'N°16')).toBe('BRP178R-16')
  expect(await filho('BRP178', ' brp178r ', null)).toBe('BRP178R')
  expect(await filho('PAI', null, 'PEQUENO')).toBe('PAI-P')
  expect(await filho('PAI', null, 'Médio')).toBe('PAI-M')
  expect(await filho('PAI', null, 'GRANDE')).toBe('PAI-G')
  expect(await filho('PAI', null, '12 AO 14')).toBe('PAI-12-14')
  expect(await filho('PAI', null, 'único tamanho')).toBe('PAI-UNICO-TAMANHO')
})

test('salvar: a funcionária cria; 2 cores x 3 tamanhos viram 6 variações com os códigos certos', async () => {
  await ana()
  const id = await salvar(produto())
  const p = await one('select * from cadastro_produtos where id=$1', [id])
  expect(p).toMatchObject({ codigo: 'BRP178', nome: 'Anel Aro Liso', categoria: 'ANEL', situacao: 'aguardando_foto', excluido_em: null })
  expect(p.criado_por).toBe((await one("select id from equipe where email='ana@arvenne.test'")).id)
  const v = (await db.query('select codigo, cor, codigo_cor, tamanho, ordem from cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  expect(v.map((x) => x.codigo)).toEqual(['BRP178R-14', 'BRP178R-16', 'BRP178R-18', 'BRP178D-14', 'BRP178D-16', 'BRP178D-18'])
  expect(v.map((x) => x.ordem)).toEqual([0, 1, 2, 3, 4, 5])
  expect(v[0]).toMatchObject({ cor: 'Prata', codigo_cor: 'BRP178R', tamanho: 'N°14' })
  const fotos = (await db.query("select caminho, tipo, ordem from cadastro_fotos where produto_id=$1 order by ordem", [id])).rows
  expect(fotos).toEqual(refs(id).map((caminho, ordem) => ({ caminho, tipo: 'referencia', ordem })))
})

test('salvar: com 3 referências vai para aguardando_foto, com menos fica rascunho; produto sem cor nem tamanho usa o código do pai', async () => {
  await ana()
  const idB = randomUUID()
  const a = await salvar(produto({ codigo: 'A-3' }))
  const b = await salvar(produto({ id: idB, codigo: 'B-2', referencias: refs(idB, 2), variacoes: [{}] }))
  const c = await salvar(produto({ id: undefined, codigo: 'C-0', referencias: undefined, variacoes: [{}] }))
  const sit = async (id) => (await one('select situacao from cadastro_produtos where id=$1', [id])).situacao
  expect([await sit(a), await sit(b), await sit(c)]).toEqual(['aguardando_foto', 'rascunho', 'rascunho'])
  expect((await one('select codigo from cadastro_variacoes where produto_id=$1', [b])).codigo).toBe('B-2')
  // Editar acrescentando a terceira referência muda para aguardando_foto.
  await salvar(produto({ id: idB, codigo: 'B-2', variacoes: [{}] }))
  expect(await sit(b)).toBe('aguardando_foto')
})

test('salvar: código repetido (do pai, de uma variação ou dentro do próprio produto) é recusado com o código na mensagem', async () => {
  await ana()
  await salvar(produto())
  // Mesmo código do pai (sem diferenciar maiúsculas).
  await recusa(() => salvar(produto({ codigo: 'Brp178' })), /BRP178.*já está cadastrado/)
  // Variação com o mesmo código de uma variação de outro produto.
  await recusa(() => salvar(produto({ codigo: 'OUTRO', variacoes: [{ cor: 'Prata', codigo_cor: 'BRP178R', tamanho: 'N°14' }] })), /BRP178R-14.*já está cadastrado/)
  // Código do pai igual ao de uma variação de outro produto.
  await recusa(() => salvar(produto({ codigo: 'brp178d-16', variacoes: [{}] })), /BRP178D-16/)
  // Repetido dentro do produto.
  await recusa(() => salvar(produto({ codigo: 'NOVO', variacoes: [{ tamanho: 'N°14' }, { tamanho: 'Nº14' }] })), /NOVO-14.*mais de uma vez/)
  expect(Number((await one("select count(*) as n from cadastro_produtos")).n)).toBe(1)
})

test('salvar: validações em português (nome, código, categoria, multiplicador, variação, cor sem código, preço próprio)', async () => {
  await ana()
  await recusa(() => salvar(produto({ codigo: ' ' })), /Informe o código/)
  await recusa(() => salvar(produto({ nome: '' })), /Informe o nome/)
  await recusa(() => salvar(produto({ categoria: 'CHAPÉU' })), /categoria/)
  await recusa(() => salvar(produto({ multiplicador: 0 })), /multiplicador/)
  await recusa(() => salvar(produto({ multiplicador: -2 })), /multiplicador/)
  await recusa(() => salvar(produto({ multiplicador: null })), /multiplicador/)
  await recusa(() => salvar(produto({ variacoes: [] })), /pelo menos uma variação/)
  await recusa(() => salvar(produto({ variacoes: [{ cor: 'Prata' }] })), /precisa do código da cor/)
  await recusa(() => salvar(produto({ variacoes: [{ preco_venda_proprio: 0 }] })), /preço próprio/)
  await recusa(() => salvar(produto({ variacoes: [{ preco_venda_proprio: 10.999 }] })), /2 casas decimais/)
  await recusa(() => salvar(produto({ referencias: [' '] })), /referência inválida/)
  await recusa(() => salvar(produto({ id: 'não-é-uuid' })), /Produto inválido/)
  expect(Number((await one("select count(*) as n from cadastro_produtos")).n)).toBe(0)
})

test('editar: outra funcionária não edita; quem criou e o gestor editam; depois de aprovado só o gestor', async () => {
  await ana()
  const id = await salvar(produto())
  await bia()
  await recusa(() => salvar(produto({ id, nome: 'Da Bia' })), /Só quem cadastrou/)
  await ana()
  await salvar(produto({ id, nome: 'Da Ana' }))
  expect((await one('select nome from cadastro_produtos where id=$1', [id])).nome).toBe('Da Ana')
  await gestor()
  await salvar(produto({ id, nome: 'Do gestor' }))
  const p = await one('select nome, criado_por from cadastro_produtos where id=$1', [id])
  expect(p.nome).toBe('Do gestor')
  expect(p.criado_por).toBe((await one("select id from equipe where email='ana@arvenne.test'")).id) // quem criou continua sendo a Ana

  await comoDono("update cadastro_produtos set situacao='aprovado' where id=$1", [id])
  await ana()
  await recusa(() => salvar(produto({ id, nome: 'Tarde demais' })), /antes de ele ser aprovado/)
  await gestor()
  await salvar(produto({ id, nome: 'Gestor ainda pode' }))
  expect(await one('select nome, situacao from cadastro_produtos where id=$1', [id])).toEqual({ nome: 'Gestor ainda pode', situacao: 'aprovado' })
})

test('editar: a variação que continua mantém o id (atualiza cor, preço próprio e ordem); só as que sumiram são excluídas e as novas entram', async () => {
  await ana()
  const id = await salvar(produto())
  const ativas = async () => (await db.query('select id, codigo, cor, codigo_cor, preco_venda_proprio::text as preco, ordem from cadastro_variacoes where produto_id=$1 and excluido_em is null order by ordem', [id])).rows
  const antes = Object.fromEntries((await ativas()).map((v) => [v.codigo, v.id]))
  // Tira o 3º tamanho da prata, troca o nome da cor dourada, põe preço próprio e uma variação nova, tudo fora de ordem.
  await salvar(produto({
    id,
    variacoes: [
      { cor: 'Ouro', codigo_cor: 'brp178d', tamanho: 'N°14', preco_venda_proprio: 55 },
      { cor: 'Prata', codigo_cor: 'brp178r', tamanho: 'N°16' },
      { cor: 'Prata', codigo_cor: 'brp178r', tamanho: 'N°14' },
      { cor: 'Rose', codigo_cor: 'brp178s', tamanho: 'N°14' },
    ],
  }))
  const depois = await ativas()
  expect(depois.map((v) => v.codigo)).toEqual(['BRP178D-14', 'BRP178R-16', 'BRP178R-14', 'BRP178S-14'])
  expect(depois.map((v) => v.ordem)).toEqual([0, 1, 2, 3])
  expect(depois[0]).toMatchObject({ id: antes['BRP178D-14'], cor: 'Ouro', preco: '55.00' })
  expect(depois[1].id).toBe(antes['BRP178R-16'])
  expect(depois[2].id).toBe(antes['BRP178R-14'])
  expect(Object.values(antes)).not.toContain(depois[3].id) // a nova não herda id de ninguém
  // Nada foi apagado: 6 de antes + 1 nova; as 3 que sumiram ficaram marcadas.
  const todas = (await comoDono('select codigo, excluido_em is not null as excluida from cadastro_variacoes where produto_id=$1 order by codigo', [id])).rows
  expect(todas).toHaveLength(7)
  expect(todas.filter((v) => v.excluida).map((v) => v.codigo)).toEqual(['BRP178D-16', 'BRP178D-18', 'BRP178R-18'])
})

test('editar: referências que continuam mantêm a linha (só a ordem muda); as que sumiram ficam excluídas; foto pronta só vale com as mesmas', async () => {
  await ana()
  const id = await salvar(produto())
  const ativas = async () => (await db.query("select id, caminho, ordem from cadastro_fotos where produto_id=$1 and tipo='referencia' and excluido_em is null order by ordem", [id])).rows
  const antes = await ativas()
  await comoDono("insert into cadastro_fotos(produto_id,tipo,caminho,situacao) values ($1,'ia','ia/1.png','pronta')", [id])
  await comoDono("update cadastro_produtos set situacao='foto_pronta' where id=$1", [id])
  await ana()
  // Mesmas referências em outra ordem: as linhas são as mesmas, a foto pronta continua valendo.
  const [r1, r2, r3] = refs(id)
  await salvar(produto({ id, referencias: [r3, r1, r2], variacoes: [{}] }))
  const trocadas = await ativas()
  expect(trocadas.map((f) => f.caminho)).toEqual([r3, r1, r2])
  expect(trocadas.map((f) => f.id)).toEqual([antes[2].id, antes[0].id, antes[1].id])
  expect((await one('select situacao from cadastro_produtos where id=$1', [id])).situacao).toBe('foto_pronta')
  expect((await one('select count(*)::int as n from cadastro_variacoes where produto_id=$1 and excluido_em is null', [id])).n).toBe(1)
  // Uma sai e duas entram: a que continua mantém o id, a foto pronta deixa de valer e o produto volta a aguardar.
  await salvar(produto({ id, referencias: [r1, r2, ...refs(id, 2, 'nova')], variacoes: [{}] }))
  const agora = await ativas()
  expect(agora.map((f) => f.caminho)).toEqual([r1, r2, ...refs(id, 2, 'nova')])
  expect(agora[0].id).toBe(antes[0].id)
  expect((await one('select situacao from cadastro_produtos where id=$1', [id])).situacao).toBe('aguardando_foto')
  expect((await comoDono("select caminho from cadastro_fotos where produto_id=$1 and tipo='referencia' and excluido_em is not null", [id])).rows.map((x) => x.caminho)).toEqual([r3])
})

test('multiplicador: no máximo 2 casas decimais, com erro em português', async () => {
  await ana()
  await recusa(() => salvar(produto({ multiplicador: 2.555 })), /no máximo 2 casas decimais/)
  await recusa(() => salvar(produto({ multiplicador: 0.001 })), /no máximo 2 casas decimais/)
  await recusa(() => salvar(produto({ multiplicador: '0.00' })), /maior que zero/)
  const id = await salvar(produto({ multiplicador: 10.25 }))
  expect(String((await one('select multiplicador from cadastro_produtos where id=$1', [id])).multiplicador)).toBe('10.25')
  const outro = await salvar(produto({ codigo: 'OUTRO', multiplicador: 7.5, variacoes: [{}] }))
  expect(String((await one('select multiplicador from cadastro_produtos where id=$1', [outro])).multiplicador)).toBe('7.50')
})

test('referências: o caminho começa por cadastro/<id do produto>/; produto novo aceita o id que a tela gerou', async () => {
  await ana()
  const id = randomUUID()
  expect(await salvar(produto({ id }))).toBe(id)
  expect((await one('select criado_por from cadastro_produtos where id=$1', [id])).criado_por).not.toBeNull()
  const novo = randomUUID()
  const p = (referencias) => produto({ id: novo, codigo: 'NOVO', referencias })
  await recusa(() => salvar(p(['ref/a1.jpg'])), /precisa começar por cadastro/)
  await recusa(() => salvar(p([`cadastro/${id}/a1.jpg`])), /precisa começar por cadastro/) // pasta de outro produto
  await recusa(() => salvar(p([`cadastro/${novo}/../${id}/a1.jpg`])), /precisa começar por cadastro/)
  await recusa(() => salvar(p([`cadastro/${novo}/`])), /precisa começar por cadastro/)
  await recusa(() => salvar(p([`cadastro/${novo}/a.jpg`, `cadastro/${novo}/a.jpg`])), /repetida/)
  // Sem id, o banco sorteia um e nenhuma referência pode casar: quem manda foto manda o id.
  await recusa(() => salvar(produto({ id: undefined, codigo: 'SEMID', referencias: [`cadastro/${novo}/a.jpg`] })), /precisa começar por cadastro/)
  // Id que já é de um produto excluído não volta a ser usado.
  await one('select cadastro_excluir($1)', [id])
  await recusa(() => salvar(produto({ id })), /não encontrado/)
  expect(await salvar(p([`cadastro/${novo}/a.jpg`]))).toBe(novo)
})

test('Olist: produto que já está na Olist não é excluído (nem pelo gestor) e não troca de código; o gestor ainda ajusta o resto', async () => {
  await ana()
  const id = await salvar(produto())
  const outro = await salvar(produto({ codigo: 'OUTRO', variacoes: [{}] }))
  await comoDono("update cadastro_produtos set situacao='na_olist', olist_id='123' where id=$1", [id])
  await comoDono("update cadastro_produtos set olist_id='456' where id=$1", [outro]) // id da Olist com a situação ainda não atualizada
  await gestor()
  await recusa(() => one('select cadastro_excluir($1)', [id]), /já está na Olist/)
  await recusa(() => one('select cadastro_excluir($1)', [outro]), /já está na Olist/)
  await recusa(() => salvar(produto({ id, codigo: 'NOVO-CODIGO' })), /não pode mudar/)
  await recusa(() => salvar(produto({ id: outro, codigo: 'OUTRO2', variacoes: [{}] })), /não pode mudar/)
  await salvar(produto({ id, nome: 'Nome novo', multiplicador: 12 }))
  expect(await one('select nome, situacao, codigo from cadastro_produtos where id=$1', [id])).toEqual({ nome: 'Nome novo', situacao: 'na_olist', codigo: 'BRP178' })
  // A funcionária que criou também não mexe mais, nem com a situação ainda em rascunho.
  await ana()
  await recusa(() => salvar(produto({ id: outro, codigo: 'OUTRO', nome: 'Tentativa', variacoes: [{}] })), /Só quem cadastrou/)
  await recusa(() => one('select cadastro_excluir($1)', [outro]), /já está na Olist/)
  expect((await comoDono('select count(*)::int as n from cadastro_produtos where excluido_em is not null')).rows[0].n).toBe(0)
})

test('preço: vem do multiplicador do pai; preço próprio da variação aparece na view e o custo continua o do pai', async () => {
  await ana()
  const id = await salvar(produto({ variacoes: [{ cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°14' }, { cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°16', preco_venda_proprio: 55 }] }))
  const v = (await db.query('select codigo, preco_venda::text as venda, preco_custo::text as custo, preco_proprio from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  expect(v).toEqual([
    { codigo: 'PR-14', venda: '47.50', custo: '21.52', preco_proprio: false },
    { codigo: 'PR-16', venda: '55.00', custo: '21.52', preco_proprio: true },
  ])
  await comoDono("insert into cadastro_fotos(produto_id,tipo,caminho,situacao) values ($1,'ia','ia/velha.png','pronta'), ($1,'ia','ia/erro.png','erro')", [id])
  await ana()
  const p = await one('select * from v_cadastro_produtos where id=$1', [id])
  expect(p).toMatchObject({ codigo: 'BRP178', qtd_variacoes: 2, qtd_referencias: 3, foto_ia: 'ia/velha.png', criado_por_nome: 'ana' })
  expect([String(p.preco_venda), String(p.preco_custo)]).toEqual(['47.50', '21.52'])
})

test('excluir: marca excluido_em (produto, variações e fotos), some das views e libera o código; regras de quem pode', async () => {
  await ana()
  const id = await salvar(produto())
  await bia()
  await recusa(() => one('select cadastro_excluir($1)', [id]), /Só quem cadastrou/)
  await ana()
  await one('select cadastro_excluir($1)', [id])
  expect((await one('select count(*)::int as n from v_cadastro_produtos')).n).toBe(0)
  expect((await one('select count(*)::int as n from v_cadastro_variacoes')).n).toBe(0)
  expect((await one('select count(*)::int as n from cadastro_produtos')).n).toBe(0)
  const sobrou = (await comoDono(`select (select count(*) from cadastro_produtos where excluido_em is not null)::int as p,
    (select count(*) from cadastro_variacoes where excluido_em is not null)::int as v,
    (select count(*) from cadastro_fotos where excluido_em is not null)::int as f`)).rows[0]
  expect(sobrou).toEqual({ p: 1, v: 6, f: 3 })
  await ana()
  await recusa(() => one('select cadastro_excluir($1)', [id]), /não encontrado/)
  // O mesmo código volta a poder ser cadastrado.
  const outro = await salvar(produto())
  expect(outro).not.toBe(id)
  // Aprovado: a funcionária não exclui, o gestor sim.
  await comoDono("update cadastro_produtos set situacao='aprovado' where id=$1", [outro])
  await ana()
  await recusa(() => one('select cadastro_excluir($1)', [outro]), /Só quem cadastrou/)
  await gestor()
  await one('select cadastro_excluir($1)', [outro])
  expect((await one('select count(*)::int as n from v_cadastro_produtos')).n).toBe(0)
})

test('permissões: ninguém dá DELETE; funcionária não escreve direto nas tabelas; anon não lê nada', async () => {
  await ana()
  const id = await salvar(produto())
  for (const t of ['cadastro_produtos', 'cadastro_variacoes', 'cadastro_fotos', 'cadastro_config']) {
    await recusa(() => one(`delete from ${t}`), /permission denied/)
  }
  await gestor()
  for (const t of ['cadastro_produtos', 'cadastro_variacoes', 'cadastro_fotos', 'cadastro_config']) {
    await recusa(() => one(`delete from ${t}`), /permission denied/)
  }
  // Escrita direta: só o gestor (a funcionária é recusada pela RLS; o gestor passa).
  await ana()
  await recusa(() => one("insert into cadastro_produtos(codigo,nome,categoria,multiplicador) values ('X','X','ANEL',1)"), /row-level security/)
  expect((await db.query("update cadastro_produtos set nome='Hackeado' where id=$1 returning id", [id])).rows).toHaveLength(0)
  await gestor()
  expect((await db.query("update cadastro_produtos set observacao='ok' where id=$1 returning id", [id])).rows).toHaveLength(1)

  await db.exec('reset role')
  await db.exec('set local role anon')
  for (const t of ['cadastro_produtos', 'cadastro_variacoes', 'cadastro_fotos', 'cadastro_config', 'v_cadastro_produtos', 'v_cadastro_variacoes']) {
    await recusa(() => one(`select * from ${t}`), /permission denied/)
  }
  await recusa(() => one('select * from cadastro_preco(1)'), /permission denied/)
  await recusa(() => one("select cadastro_salvar('{}'::jsonb)"), /permission denied/)
  await db.exec('reset role')
})

test('permissões: login sem cadastro no Time não vê nem salva; a equipe toda vê o catálogo, de quem for', async () => {
  await ana()
  await salvar(produto())
  await bia()
  expect((await one('select count(*)::int as n from v_cadastro_produtos')).n).toBe(1)
  expect((await one('select count(*)::int as n from cadastro_fotos')).n).toBe(3)
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'estranha@fora.test', role: 'authenticated' })}',true); set local role authenticated`)
  expect((await one('select count(*)::int as n from v_cadastro_produtos')).n).toBe(0)
  await recusa(() => salvar(produto({ codigo: 'FORA' })), /Só a equipe/)
  await db.exec('reset role')
})

test('cadastro_config: uma linha com os padrões; só o gestor lê e edita', async () => {
  await gestor()
  expect(await one('select modelo, prompt, resolucao, formato, lote_noite from cadastro_config')).toEqual({
    modelo: 'imagen-nano-banana-2-1', prompt: '', resolucao: '2k', formato: '3:4', lote_noite: 100 })
  expect((await db.query("update cadastro_config set lote_noite=50, prompt='Foto de joia' returning id")).rows).toHaveLength(1)
  await recusa(() => one('insert into cadastro_config(id) values (false)'), /check/)
  await ana()
  expect((await db.query('select * from cadastro_config')).rows).toHaveLength(0)
  expect((await db.query('update cadastro_config set lote_noite=1 returning id')).rows).toHaveLength(0)
  expect((await comoDono('select lote_noite from cadastro_config')).rows[0].lote_noite).toBe(50)
})

test('Storage: bucket "referencias" privado, 20 MB, só imagem; a equipe envia e lê, sem atualizar nem apagar', async () => {
  await db.exec('reset role')
  expect(await one("select public, file_size_limit::int as limite, allowed_mime_types from storage.buckets where id='referencias'"))
    .toEqual({ public: false, limite: 20971520, allowed_mime_types: ['image/*'] })
  const pol = (await db.query("select policyname, cmd, roles::text as roles from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'referencias%' order by cmd")).rows
  expect(pol.map((p) => p.cmd)).toEqual(['INSERT', 'SELECT'])
  expect(pol.every((p) => p.roles.includes('authenticated') && !p.roles.includes('anon'))).toBe(true)
})

test('volume: as duas views com 2.000 produtos e 10.000 variações respondem rápido (lista, ficha e filtro por produto)', async () => {
  await db.exec('reset role')
  await db.exec(`insert into equipe (nome, email, papel) values ('Vol', 'vol@arvenne.test', 'funcionaria')`)
  await db.exec(`insert into cadastro_produtos (codigo, nome, categoria, multiplicador, situacao, criado_por, criado_em)
    select 'P' || n, 'Produto ' || n, 'ANEL', 5 + (n % 20), (array['rascunho','aguardando_foto','foto_pronta','aprovado'])[1 + n % 4],
           (select id from equipe where email='vol@arvenne.test'), now() - (n || ' minutes')::interval
      from generate_series(1, 2000) n`)
  await db.exec(`insert into cadastro_variacoes (produto_id, codigo, cor, codigo_cor, tamanho, ordem, preco_venda_proprio)
    select p.id, p.codigo || '-' || k, 'Cor', 'C', 'N°' || k, k, case when k = 1 then 60 end
      from cadastro_produtos p cross join generate_series(1, 5) k`)
  await db.exec(`insert into cadastro_fotos (produto_id, tipo, caminho, ordem, situacao)
    select p.id, 'referencia', 'cadastro/' || p.id || '/' || k, k, 'pronta' from cadastro_produtos p cross join generate_series(1, 3) k`)
  await db.exec(`insert into cadastro_fotos (produto_id, tipo, caminho, situacao) select id, 'ia', 'ia/' || id, 'pronta' from cadastro_produtos`)
  await db.exec('analyze cadastro_produtos; analyze cadastro_variacoes; analyze cadastro_fotos')
  const alvo = (await db.query("select id from cadastro_produtos where codigo='P777'")).rows[0].id
  await entrarComo('vol@arvenne.test', 'funcionaria')
  const medir = async (sql, args = []) => { const t = performance.now(); const r = await db.query(sql, args); return { ms: performance.now() - t, linhas: r.rows.length, r } }
  const lista = await medir('select * from v_cadastro_produtos order by criado_em desc limit 50')
  const tudo = await medir('select * from v_cadastro_produtos')
  const ficha = await medir('select * from v_cadastro_produtos where id=$1', [alvo])
  const filhas = await medir('select * from v_cadastro_variacoes where produto_id=$1 order by ordem', [alvo])
  const todas = await medir('select * from v_cadastro_variacoes')
  expect([lista.linhas, tudo.linhas, ficha.linhas, filhas.linhas, todas.linhas]).toEqual([50, 2000, 1, 5, 10000])
  expect(ficha.r.rows[0]).toMatchObject({ qtd_variacoes: 5, qtd_referencias: 3, foto_ia: `ia/${alvo}` })
  expect(filhas.r.rows[0]).toMatchObject({ preco_proprio: true })
  // Folga larga (PGlite divide a CPU com a suíte): só pega regressão de ordem de grandeza.
  for (const m of [lista, ficha, filhas]) expect(m.ms).toBeLessThan(1000)
  for (const m of [tudo, todas]) expect(m.ms).toBeLessThan(5000)
})

// ---------------------------------------------------------------------------
// Grade por tipo e conjunto com corrente como kit (migration 20261208100000)
// ---------------------------------------------------------------------------
const conjunto = (extra = {}) => {
  const id = extra.id ?? randomUUID()
  return {
    id, codigo: 'ts2659', nome: 'Conjunto Coração', categoria: 'CONJUNTO', multiplicador: 10, referencias: refs(id),
    variacoes: [{ tamanho: 'Sem Corrente' }, { tamanho: 'V12 40CM' }, { tamanho: 'V12 45CM' }],
    ...extra,
  }
}
const precos = async (id) => (await db.query('select codigo, tamanho, kit, corrente_codigo, preco_venda::text as venda, preco_custo::text as custo, preco_proprio from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows

test('nome_grade: sem ele o banco deduz pela categoria (conjunto = CORRENTE, pulseira = Espessura, o resto = Tamanho); com ele guarda o modo', async () => {
  await ana()
  const nome = async (id) => (await one('select nome_grade from v_cadastro_produtos where id=$1', [id])).nome_grade
  expect(await nome(await salvar(produto({ codigo: 'A1', variacoes: [{}] })))).toBe('Tamanho')
  expect(await nome(await salvar(conjunto({ codigo: 'C1' })))).toBe('CORRENTE')
  expect(await nome(await salvar(produto({ codigo: 'P1', categoria: 'PULSEIRA', variacoes: [{}] })))).toBe('Espessura')
  const id = await salvar(produto({ codigo: 'K1', categoria: 'CORRENTE', nome_grade: 'Espessura', variacoes: [{ tamanho: '2mm' }] }))
  expect(await nome(id)).toBe('Espessura')
  await salvar(produto({ id, codigo: 'K1', categoria: 'CORRENTE', nome_grade: 'Tamanho', variacoes: [{ tamanho: '45cm' }] })) // editar troca o modo
  expect(await nome(id)).toBe('Tamanho')
  const pg = await salvar(produto({ codigo: 'PG1', categoria: 'PINGENTE', nome_grade: 'Criança', variacoes: [{ tamanho: 'Menino' }, { tamanho: 'Menina' }] }))
  expect(await nome(pg)).toBe('Criança')
  // Desde a v2 o nome da variação é livre (Comprimento, o nome da personalizada...), de 1 a 30 caracteres.
  const livre = await salvar(produto({ codigo: 'L1', categoria: 'COLAR', nome_grade: 'Comprimento', variacoes: [{ tamanho: '45cm' }] }))
  expect(await nome(livre)).toBe('Comprimento')
  await recusa(() => salvar(produto({ codigo: 'X1', nome_grade: 'x'.repeat(31), variacoes: [{}] })), /no máximo 30 caracteres/)
})

test('conjunto: Sem Corrente, V12 40CM e V12 45CM saem com -S, -40 e -45; os outros tipos continuam como eram', async () => {
  const cod4 = async (pai, cor, tam, cat) => (await one('select cadastro_codigo_variacao($1,$2,$3,$4) as c', [pai, cor, tam, cat])).c
  expect(await cod4('TS2659', null, 'Sem Corrente', 'CONJUNTO')).toBe('TS2659-S')
  expect(await cod4('TS2659', 'ts2659r', 'sem  corrente', 'CONJUNTO')).toBe('TS2659R-S')
  expect(await cod4('TS2659', null, 'V12 40CM', 'CONJUNTO')).toBe('TS2659-40')
  expect(await cod4('TS2659', 'TS2659D', 'v12 45cm', 'CONJUNTO')).toBe('TS2659D-45')
  expect(await cod4('TS2659', null, 'N°14', 'CONJUNTO')).toBe('TS2659-14')
  expect(await cod4('PAI', null, 'Sem Corrente', 'COLAR')).toBe('PAI-SEM-CORRENTE')
  expect(await cod4('PAI', null, 'V12 40CM', 'COLAR')).toBe('PAI-V12-40CM')
  expect(await cod4('PAI', null, 'N°14', 'ANEL')).toBe('PAI-14')
  expect(await cod4('PAI', null, '45cm', 'COLAR')).toBe('PAI-45CM')
  expect(await cod4('PAI', null, null, null)).toBe('PAI')
  expect(await filho('PAI', null, 'V12 40CM')).toBe('PAI-V12-40CM') // a de 3 argumentos não mudou
})

test('conjunto: a corrente do kit recebe corrente_kit_id; o resto não; os códigos são -S/-40/-45', async () => {
  await ana()
  const id = await salvar(conjunto())
  const v = (await db.query('select x.codigo, x.tamanho, k.codigo as corrente from cadastro_variacoes x left join cadastro_correntes_kit k on k.id = x.corrente_kit_id where x.produto_id=$1 order by x.ordem', [id])).rows
  expect(v).toEqual([
    { codigo: 'TS2659-S', tamanho: 'Sem Corrente', corrente: null },
    { codigo: 'TS2659-40', tamanho: 'V12 40CM', corrente: 'COR-V12-40cm' },
    { codigo: 'TS2659-45', tamanho: 'V12 45CM', corrente: 'COR-V12-45cm' },
  ])
  // Maiúsculas e minúsculas não importam; em outro tipo de peça "V12 40CM" é só um tamanho, sem kit.
  const o = await salvar(produto({ codigo: 'OUT', categoria: 'COLAR', variacoes: [{ tamanho: 'v12 40cm' }] }))
  expect((await one('select corrente_kit_id from cadastro_variacoes where produto_id=$1', [o])).corrente_kit_id).toBeNull()
  const m = await salvar(conjunto({ codigo: 'TS2', variacoes: [{ tamanho: 'sem corrente' }, { tamanho: 'v12 40cm' }] }))
  expect((await precos(m)).map((x) => [x.codigo, x.kit])).toEqual([['TS2-S', false], ['TS2-40', true]])
})

test('conjunto: o preço do kit é o da Sem Corrente + a corrente (143,59 + 36,90 = 180,49), e o custo soma o da corrente', async () => {
  await ana()
  // multiplicador 30,23: venda 143,59 e custo 65,07 (30,23 x 4,75 e 30,23 x 4,52 / 2,1)
  const id = await salvar(conjunto({ multiplicador: 30.23 }))
  expect(await precos(id)).toEqual([
    { codigo: 'TS2659-S', tamanho: 'Sem Corrente', kit: false, corrente_codigo: null, venda: '143.59', custo: '65.07', preco_proprio: false },
    { codigo: 'TS2659-40', tamanho: 'V12 40CM', kit: true, corrente_codigo: 'COR-V12-40cm', venda: '180.49', custo: '88.13', preco_proprio: false },
    { codigo: 'TS2659-45', tamanho: 'V12 45CM', kit: true, corrente_codigo: 'COR-V12-45cm', venda: '181.34', custo: '88.66', preco_proprio: false },
  ])
  // Preço próprio na Sem Corrente vale para o kit (a soma parte dele); preço próprio no kit vale por cima de tudo.
  await salvar(conjunto({ id, multiplicador: 30.23, variacoes: [{ tamanho: 'Sem Corrente', preco_venda_proprio: 150 }, { tamanho: 'V12 40CM' }, { tamanho: 'V12 45CM', preco_venda_proprio: 200 }] }))
  expect((await precos(id)).map((x) => [x.venda, x.preco_proprio])).toEqual([['150.00', true], ['186.90', false], ['200.00', true]])
  // Com duas cores, cada kit soma a Sem Corrente da própria cor.
  const c = await salvar(conjunto({
    codigo: 'TS3', multiplicador: 10,
    variacoes: [{ cor: 'Prata', codigo_cor: 'TS3R', tamanho: 'Sem Corrente' }, { cor: 'Prata', codigo_cor: 'TS3R', tamanho: 'V12 40CM' },
                { cor: 'Dourado', codigo_cor: 'TS3D', tamanho: 'Sem Corrente', preco_venda_proprio: 60 }, { cor: 'Dourado', codigo_cor: 'TS3D', tamanho: 'V12 40CM' }],
  }))
  expect((await precos(c)).map((x) => [x.codigo, x.venda])).toEqual([['TS3R-S', '47.50'], ['TS3R-40', '84.40'], ['TS3D-S', '60.00'], ['TS3D-40', '96.90']])
})

test('conjunto: kit sem a "Sem Corrente" da mesma cor é recusado; sem kit, só a Sem Corrente passa', async () => {
  await ana()
  const msg = /Para vender com corrente, marque também “Sem corrente”\./
  await recusa(() => salvar(conjunto({ variacoes: [{ tamanho: 'V12 40CM' }] })), msg)
  await recusa(() => salvar(conjunto({ variacoes: [{ tamanho: 'Sem Corrente' }, { tamanho: 'V12 40CM' }, { cor: 'Dourado', codigo_cor: 'TS2659D', tamanho: 'V12 45CM' }] })), msg)
  expect(Number((await one('select count(*) as n from cadastro_produtos')).n)).toBe(0)
  const id = await salvar(conjunto({ variacoes: [{ tamanho: 'Sem Corrente' }] }))
  expect((await precos(id)).map((x) => x.kit)).toEqual([false])
  // Editar: tirar a Sem Corrente e deixar o kit também é recusado.
  await recusa(() => salvar(conjunto({ id, variacoes: [{ tamanho: 'V12 45CM' }] })), msg)
})

test('correntes do kit: a equipe lê, só o gestor escreve, ninguém apaga; anon não lê; as duas de partida têm os ids e preços da Olist', async () => {
  await ana()
  expect((await db.query('select tamanho, codigo, olist_id, preco_venda::text as venda, preco_custo::text as custo, ativo from cadastro_correntes_kit order by tamanho')).rows).toEqual([
    { tamanho: 'V12 40CM', codigo: 'COR-V12-40cm', olist_id: '352363335', venda: '36.90', custo: '23.06', ativo: true },
    { tamanho: 'V12 45CM', codigo: 'COR-V12-45cm', olist_id: '352363338', venda: '37.75', custo: '23.59', ativo: true },
  ])
  await recusa(() => one("insert into cadastro_correntes_kit(tamanho,codigo,olist_id,preco_venda,preco_custo) values ('V12 50CM','X','1',1,1)"), /row-level security/)
  expect((await db.query('update cadastro_correntes_kit set preco_venda=1 returning id')).rows).toHaveLength(0)
  await recusa(() => one('delete from cadastro_correntes_kit'), /permission denied/)
  await gestor()
  expect((await db.query("update cadastro_correntes_kit set preco_venda=40 where tamanho='V12 40CM' returning id")).rows).toHaveLength(1)
  await recusa(() => one('delete from cadastro_correntes_kit'), /permission denied/)
  await recusa(() => one("insert into cadastro_correntes_kit(tamanho,codigo,olist_id,preco_venda,preco_custo) values ('v12 40cm','Y','2',1,1)"), /duplicate key/)
  await db.exec('reset role')
  await db.exec('set local role anon')
  await recusa(() => one('select * from cadastro_correntes_kit'), /permission denied/)
  await recusa(() => one("select cadastro_codigo_variacao('A',null,'B','COLAR')"), /permission denied/)
  await db.exec('reset role')
})

test('corrente desativada: salvar recusa com aviso, em vez de mudar o preço do kit sem avisar', async () => {
  await ana()
  const id = await salvar(conjunto())
  await comoDono("update cadastro_correntes_kit set ativo=false where tamanho='V12 45CM'")
  await ana()
  await recusa(() => salvar(conjunto({ id })), /corrente V12 45CM está desativada/)
  expect((await precos(id)).map((x) => x.kit)).toEqual([false, true, true])
})

test('correntes do kit: código e id da Olist não se repetem', async () => {
  await comoDono("select 1")
  await recusa(() => one("insert into cadastro_correntes_kit(tamanho,codigo,olist_id,preco_venda,preco_custo) values ('V12 50CM','cor-v12-40cm','9',1,1)"), /duplicate key/)
  await recusa(() => one("insert into cadastro_correntes_kit(tamanho,codigo,olist_id,preco_venda,preco_custo) values ('V12 50CM','Z','352363335',1,1)"), /duplicate key/)
  await db.exec('reset role')
})


// ---------------------------------------------------------------------------
// Cadastro v2 (migration 20261209090000): multiplicador por variação, cores com sigla, prévia dos códigos, detalhes técnicos
// ---------------------------------------------------------------------------
const previa = async (dados) => (await one('select cadastro_previa($1::jsonb) as p', [JSON.stringify(dados)])).p
const vendas = async (id) => (await db.query('select codigo, multiplicador::text as m, multiplicador_proprio::text as mp, preco_venda::text as venda, preco_custo::text as custo, preco_proprio from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows

test('multiplicador próprio: a variação com o dela muda venda e custo; as outras seguem o do produto; o preço próprio antigo ainda vale por cima', async () => {
  await ana()
  const id = await salvar(produto({ multiplicador: 10, variacoes: [
    { cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°14' },
    { cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°16', multiplicador_proprio: 9.41 },
    { cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°18', multiplicador_proprio: '12', preco_venda_proprio: 99 },
  ] }))
  expect(await vendas(id)).toEqual([
    { codigo: 'PR-14', m: '10.00', mp: null, venda: '47.50', custo: '21.52', preco_proprio: false },
    { codigo: 'PR-16', m: '9.41', mp: '9.41', venda: '44.70', custo: '20.25', preco_proprio: false },   // 9,41 x 4,75 e 9,41 x 4,52 / 2,1
    { codigo: 'PR-18', m: '12.00', mp: '12.00', venda: '99.00', custo: '25.83', preco_proprio: true },  // legado vence na venda; o custo usa o multiplicador
  ])
  // Editar tirando o multiplicador próprio volta ao do produto; mudar o do produto acompanha quem não tem próprio.
  await salvar(produto({ id, multiplicador: 8, variacoes: [{ cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°14' }, { cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°16' }] }))
  expect((await vendas(id)).map((x) => [x.codigo, x.m, x.mp, x.venda])).toEqual([['PR-14', '8.00', null, '38.00'], ['PR-16', '8.00', null, '38.00']])
  await recusa(() => salvar(produto({ id, variacoes: [{ multiplicador_proprio: 0 }] })), /multiplicador da variação 1/)
  await recusa(() => salvar(produto({ id, variacoes: [{ multiplicador_proprio: -1 }] })), /multiplicador da variação 1/)
  await recusa(() => salvar(produto({ id, variacoes: [{ multiplicador_proprio: 'abc' }] })), /multiplicador da variação 1/)
  await recusa(() => salvar(produto({ id, variacoes: [{}, { multiplicador_proprio: 9.999 }] })), /multiplicador da variação 2.*2 casas/)
})

test('editar pela tela nova (sem mandar preco_venda_proprio) não apaga o preço próprio antigo da variação', async () => {
  await ana()
  const id = await salvar(produto({ multiplicador: 10, variacoes: [{ cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°14', preco_venda_proprio: 99 }] }))
  await salvar(produto({ id, multiplicador: 10, variacoes: [{ cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°14' }] }))
  expect((await vendas(id)).map((x) => [x.codigo, x.venda, x.preco_proprio])).toEqual([['PR-14', '99.00', true]])
  await salvar(produto({ id, multiplicador: 10, variacoes: [{ cor: 'Prata', codigo_cor: 'PR', tamanho: 'N°14', preco_venda_proprio: null }] }))
  expect((await vendas(id)).map((x) => [x.codigo, x.venda, x.preco_proprio])).toEqual([['PR-14', '47.50', false]])
})

test('multiplicador próprio no kit: a Sem Corrente com multiplicador próprio é a base do preço do kit da mesma cor', async () => {
  await ana()
  const id = await salvar(conjunto({ multiplicador: 10, variacoes: [{ tamanho: 'Sem Corrente', multiplicador_proprio: 20 }, { tamanho: 'V12 40CM' }] }))
  // 20 x 4,75 = 95,00 + 36,90 = 131,90; custo 20 x 4,52 / 2,1 = 43,05 + 23,06 = 66,11
  expect((await vendas(id)).map((x) => [x.codigo, x.venda, x.custo])).toEqual([['TS2659-S', '95.00', '43.05'], ['TS2659-40', '131.90', '66.11']])
})

test('v2: as views ganham as colunas novas no fim e o produto salvo antes continua abrindo (cor, sem detalhes, multiplicador do produto)', async () => {
  await ana()
  // Um produto "da época da v1": sem grade_cor, detalhes nem multiplicador_proprio.
  const id = await salvar(produto())
  const p = await one('select nome_grade, grade_cor, detalhes from v_cadastro_produtos where id=$1', [id])
  expect(p).toEqual({ nome_grade: 'Tamanho', grade_cor: 'Cor', detalhes: {} })
  const v = await vendas(id)
  expect(v).toHaveLength(6)
  expect(v.every((x) => x.mp === null && x.m === '10.00' && x.venda === '47.50')).toBe(true)
  // Editar sem mandar grade_cor/detalhes mantém o que está salvo; mandar troca.
  await salvar(produto({ id, grade_cor: 'Pedra', detalhes: { pedras: ['Zircônia'], peso_g: 2.5 } }))
  await salvar(produto({ id, nome: 'Só o nome mudou' }))
  expect(await one('select grade_cor, detalhes from v_cadastro_produtos where id=$1', [id])).toEqual({ grade_cor: 'Pedra', detalhes: { pedras: ['Zircônia'], peso_g: 2.5 } })
  await salvar(produto({ id, grade_cor: 'Cor', detalhes: {} }))
  expect(await one('select grade_cor, detalhes from v_cadastro_produtos where id=$1', [id])).toEqual({ grade_cor: 'Cor', detalhes: {} })
  await recusa(() => salvar(produto({ id, grade_cor: 'Material' })), /por cor ou por pedra/)
  // As duas views terminam com as colunas novas (create or replace não reordena as antigas).
  const cols = async (v) => (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position", [v])).rows.map((r) => r.column_name)
  expect((await cols('v_cadastro_produtos')).slice(-4)).toEqual(['nome_grade', 'grade_cor', 'detalhes', 'localizacao'])
  expect((await cols('v_cadastro_variacoes')).slice(-6)).toEqual(['multiplicador', 'multiplicador_proprio', 'atributos', 'detalhes', 'codigo_proprio', 'referencias'])
})

test('detalhes técnicos: aceita os válidos (limpa vazios, vírgula e espaços) e recusa chave estranha, número ruim e texto grande', async () => {
  await ana()
  const com = (detalhes) => salvar(produto({ codigo: 'D' + randomUUID().slice(0, 6), detalhes, variacoes: [{}] }))
  const lido = async (id) => (await one('select detalhes from v_cadastro_produtos where id=$1', [id])).detalhes
  const id = await com({
    pedra: ' Zircônia ', fecho: 'Tarraxa', modelo: '', peso_g: 3.25, tamanho_pedra_mm: '4,5', largura_aro_mm: 2, altura_mm: null,
    comprimento_cm: '', ajustavel: true, pingente_altura_mm: 12, pingente_largura_mm: 8, brinco_altura_mm: 20, brinco_largura_mm: 10,
    extensor_cm: 5, espessura_mm: 1.5, passante_mm: 3, largura_mm: 7,
  })
  expect(await lido(id)).toEqual({
    pedras: ['Zircônia'], fecho: 'Tarraxa', peso_g: 3.25, tamanho_pedra_mm: 4.5, largura_aro_mm: 2, ajustavel: true,
    pingente_altura_mm: 12, pingente_largura_mm: 8, brinco_altura_mm: 20, brinco_largura_mm: 10, extensor_cm: 5, espessura_mm: 1.5, passante_mm: 3, largura_mm: 7,
  })
  expect(await lido(await com(null))).toEqual({})
  expect(await lido(await com({}))).toEqual({})
  await recusa(() => com({ cor_do_aro: 'ouro' }), /Detalhe técnico desconhecido: cor_do_aro/)
  await recusa(() => com({ peso_g: -1 }), /"peso_g" precisa ser um número maior que zero/)
  await recusa(() => com({ peso_g: 0 }), /"peso_g"/)
  await recusa(() => com({ peso_g: 1.234 }), /"peso_g".*2 casas/)
  await recusa(() => com({ altura_mm: 'alto' }), /"altura_mm"/)
  await recusa(() => com({ altura_mm: true }), /"altura_mm"/)
  await recusa(() => com({ pedra: 'x'.repeat(61) }), /"pedra" aceita no máximo 60/)
  await recusa(() => com({ fecho: 5 }), /"fecho" precisa ser um texto/)
  await recusa(() => com({ ajustavel: 'sim' }), /"ajustavel"/)
  await recusa(() => com([1, 2]), /precisam ser um objeto/)
  await recusa(() => com('texto'), /precisam ser um objeto/)
  // Nada foi gravado pelas recusadas: só os 3 produtos bons.
  expect((await one('select count(*)::int as n from cadastro_produtos')).n).toBe(3)
})

test('cadastro_cores: lista nova (17 cores e 28 pedras ativas), as antigas ficam inativas (nada apagado), siglas e nomes únicos entre as ativas; a equipe lê, só o gestor escreve, ninguém apaga', async () => {
  await ana()
  const t = await one('select count(*) filter (where ativo and not pedra)::int as cores, count(*) filter (where ativo and pedra)::int as pedras, count(distinct sigla) filter (where ativo)::int as siglas, count(*) filter (where not ativo)::int as inativas, count(*)::int as total from cadastro_cores')
  expect(t).toEqual({ cores: 17, pedras: 28, siglas: 45, inativas: 15, total: 60 })
  const lista = async (...nomes) => (await db.query('select nome, sigla, pedra, grupo, ativo from cadastro_cores where nome = any($1) order by nome', [nomes])).rows
  expect(await lista('Safira', 'Quartzo rosa', 'Azul', 'Pérola', 'Pérola natural', 'Zircônia', 'Turquesa', 'Citrino')).toEqual([
    { nome: 'Azul', sigla: 'AZ', pedra: false, grupo: null, ativo: false },                  // saiu da lista: fica inativa, não some
    { nome: 'Citrino', sigla: 'CT', pedra: false, grupo: null, ativo: true },               // era pedra, virou cor
    { nome: 'Pérola', sigla: 'PE', pedra: true, grupo: null, ativo: false },
    { nome: 'Pérola natural', sigla: 'PE', pedra: true, grupo: 'Pérola', ativo: true },     // a sigla PE passou para a nova
    { nome: 'Quartzo rosa', sigla: 'QR', pedra: true, grupo: 'Pedra natural', ativo: true },
    { nome: 'Safira', sigla: 'SF', pedra: false, grupo: null, ativo: true },                // era pedra, virou cor
    { nome: 'Turquesa', sigla: 'TQ', pedra: true, grupo: 'Sintéticas', ativo: true },
    { nome: 'Zircônia', sigla: 'ZC', pedra: true, grupo: 'Sintéticas', ativo: true }])
  // As ordens seguem as listas do plano (cores 1..17; pedras 1..27 por grupo).
  expect((await db.query("select nome from cadastro_cores where ativo and not pedra order by ordem")).rows.map((r) => r.nome).slice(0, 4)).toEqual(['Cristal', 'Furta-cor', 'Safira', 'Água-marinha'])
  expect((await db.query("select grupo, count(*)::int as n from cadastro_cores where ativo and pedra group by grupo order by grupo")).rows).toEqual([
    { grupo: 'Pedra natural', n: 17 }, { grupo: 'Pérola', n: 4 }, { grupo: 'Sintéticas', n: 7 }]) // Zircônia, Moissanite e Vidro entraram em Sintéticas
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Ouro', 'OU')"), /row-level security/)
  expect((await db.query("update cadastro_cores set ativo=false where sigla='SF' returning id")).rows).toHaveLength(0)
  await recusa(() => one('delete from cadastro_cores'), /permission denied/)
  await gestor()
  await one("insert into cadastro_cores(nome, sigla) values ('Ouro', 'OU')")
  expect((await db.query("update cadastro_cores set ordem=99 where sigla='OU' returning id")).rows).toHaveLength(1)
  await recusa(() => one('delete from cadastro_cores'), /permission denied/)
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('ouro', 'OO')"), /duplicate key/)        // nome igual
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Ourô', 'OU')"), /duplicate key/)        // sigla igual
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Cobre', 'cb')"), /check/)               // sigla em minúscula
  await one("insert into cadastro_cores(nome, sigla) values ('Cobre', 'COB')")                                     // 3 letras valem
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Cobre2', 'COBR')"), /check/)           // 4 letras não
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Rose', 'XX')"), /duplicate key/)        // sem diferenciar acento nem maiúscula
  await recusa(() => one("insert into cadastro_cores(nome, sigla, pedra, grupo) values ('Cor com grupo', 'CG', false, 'Vidro')"), /check/) // grupo só em pedra
  await one("insert into cadastro_cores(nome, sigla) values ('Verde', 'VD')")                                       // as inativas liberam nome e sigla
  await db.exec('reset role')
  await db.exec('set local role anon')
  await recusa(() => one('select * from cadastro_cores'), /permission denied/)
  await recusa(() => one("select cadastro_previa('{}'::jsonb)"), /permission denied/)
  await recusa(() => one("select cadastro_sem_acento('a')"), /permission denied/)
  await recusa(() => one("select cadastro_detalhes_limpar('{}'::jsonb)"), /permission denied/)
  await recusa(() => one("select cadastro_sigla_sugerida('Roxo')"), /permission denied/)
  await db.exec('reset role')
})

test('cadastro_previa: sugere pai + "-" + sigla (AN3543-SF, AN3543-SF-14); cor fora da lista fica sem sugestão; a chave é a de chaveVariacao', async () => {
  await ana()
  const p = await previa({ codigo: 'an3543', categoria: 'ANEL', variacoes: [
    { cor: 'Safira', codigo_cor: 'AN3543-SF', tamanho: 'N°14' },
    { cor: ' safira ', codigo_cor: 'AN3543-SF', tamanho: 'N°16' },
    { cor: 'ROSA OPALA', codigo_cor: '', tamanho: 'N°14' },
    { cor: 'Dourado', codigo_cor: '', tamanho: 'N°14' },
    { cor: 'Dourado', codigo_cor: 'AN3543-OU', tamanho: '' },
    { tamanho: 'Nº 18' },
  ] })
  expect(p.cores).toEqual([
    { cor: 'Safira', codigo_sugerido: 'AN3543-SF' },
    { cor: 'ROSA OPALA', codigo_sugerido: 'AN3543-RO' },
    { cor: 'Dourado', codigo_sugerido: null },
  ])
  expect(p.variacoes).toEqual([
    { chave: 'safira|an3543-sf|n°14', codigo: 'AN3543-SF-14' },
    { chave: 'safira|an3543-sf|n°16', codigo: 'AN3543-SF-16' },
    { chave: 'rosa opala||n°14', codigo: 'AN3543-RO-14' },        // código da cor vazio: usa o sugerido
    { chave: 'dourado||n°14', codigo: null },                    // cor fora da lista e sem código: sem código
    { chave: 'dourado|an3543-ou|', codigo: 'AN3543-OU' },        // a moça escreveu o código da cor: vale o dela
    { chave: '||nº 18', codigo: 'AN3543-18' },
  ])
  // A prévia usa a mesma regra do salvar: salvando o que ela mostrou, os códigos gravados são os mesmos.
  const id = await salvar({ id: randomUUID(), codigo: 'an3543', nome: 'Anel', categoria: 'ANEL', multiplicador: 10, variacoes: [
    { cor: 'Safira', codigo_cor: p.cores[0].codigo_sugerido, tamanho: 'N°14' }, { cor: 'Rosa opala', codigo_cor: 'AN3543-RO', tamanho: 'N°14' }] })
  expect((await vendas(id)).map((x) => x.codigo)).toEqual(['AN3543-SF-14', 'AN3543-RO-14'])
  // Sem tamanho: o código é só o da cor; conjunto usa -S/-40/-45.
  expect((await previa({ codigo: 'ts1', categoria: 'CONJUNTO', variacoes: [{ cor: 'Cristal', tamanho: 'Sem Corrente' }, { cor: 'Cristal', tamanho: 'V12 40CM' }, { cor: 'Cristal' }] })).variacoes.map((x) => x.codigo))
    .toEqual(['TS1-CR-S', 'TS1-CR-40', 'TS1-CR'])
})

test('cadastro_previa: casos de borda (sem código do pai, entrada torta, cor desativada) e não grava nada', async () => {
  await ana()
  expect(await previa({ codigo: '', categoria: 'ANEL', variacoes: [{ cor: 'Safira', tamanho: 'N°14' }, { tamanho: 'N°14' }, { cor: 'Safira', codigo_cor: 'X1', tamanho: 'N°16' }] }))
    .toEqual({ cores: [{ cor: 'Safira', codigo_sugerido: null }], variacoes: [
      { chave: 'safira||n°14', codigo: null }, { chave: '||n°14', codigo: null }, { chave: 'safira|x1|n°16', codigo: 'X1-16' }] })
  expect(await previa({})).toEqual({ cores: [], variacoes: [] })
  expect(await previa({ codigo: 'A', variacoes: 'não é lista' })).toEqual({ cores: [], variacoes: [] })
  expect(await previa({ codigo: 'A', variacoes: [1, null, 'x', { cor: 'Safira' }] })).toEqual({ cores: [{ cor: 'Safira', codigo_sugerido: 'A-SF' }], variacoes: [{ chave: 'safira||', codigo: 'A-SF' }] })
  expect((await one("select cadastro_previa('[]'::jsonb) as p")).p).toEqual({ cores: [], variacoes: [] })
  expect((await one("select cadastro_previa('null'::jsonb) as p")).p).toEqual({ cores: [], variacoes: [] })
  // Cor desativada pelo gestor deixa de ser sugerida.
  await comoDono("update cadastro_cores set ativo=false where sigla='SF'")
  await ana()
  expect((await previa({ codigo: 'A', variacoes: [{ cor: 'Safira' }] })).cores).toEqual([{ cor: 'Safira', codigo_sugerido: null }])
  expect((await one('select count(*)::int as n from cadastro_produtos')).n).toBe(0)
  const f = await one("select provolatile, prosecdef from pg_proc where proname='cadastro_previa'")
  expect(f).toEqual({ provolatile: 's', prosecdef: false }) // stable e security invoker
})

test('cadastro_previa: só para quem é da equipe (login sem cadastro no Time é recusado)', async () => {
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'estranha@fora.test', role: 'authenticated' })}',true); set local role authenticated`)
  await recusa(() => previa({ codigo: 'A', variacoes: [{ cor: 'Safira' }] }), /Só a equipe/)
  await db.exec('reset role')
  await bia()
  expect((await previa({ codigo: 'A', variacoes: [{ cor: 'Safira' }] })).cores).toEqual([{ cor: 'Safira', codigo_sugerido: 'A-SF' }])
})

test('v2: cadastro_salvar aceita cor, pedra e personalizada juntas e a funcionária que não é dona continua recusada', async () => {
  await ana()
  const id = await salvar(produto({ codigo: 'BR9', categoria: 'BRINCO', nome_grade: 'Formato', grade_cor: 'Pedra', variacoes: [
    { cor: 'Zircônia', codigo_cor: 'BR9-ZC', tamanho: 'Gota' }, { cor: 'Zircônia', codigo_cor: 'BR9-ZC', tamanho: 'Redondo', multiplicador_proprio: 7 }] }))
  expect(await one('select nome_grade, grade_cor from v_cadastro_produtos where id=$1', [id])).toEqual({ nome_grade: 'Formato', grade_cor: 'Pedra' })
  expect((await vendas(id)).map((x) => [x.codigo, x.m])).toEqual([['BR9-ZC-GOTA', '10.00'], ['BR9-ZC-REDONDO', '7.00']])
  await bia()
  await recusa(() => salvar(produto({ id, codigo: 'BR9', categoria: 'BRINCO', variacoes: [{}] })), /Só quem cadastrou/)
})

test('volume v2: cadastro_previa (30 variações) e as views com 2.000 produtos / 10.000 variações respondem rápido; tempos no log', async () => {
  await db.exec('reset role')
  await db.exec(`insert into equipe (nome, email, papel) values ('Vol2', 'vol2@arvenne.test', 'funcionaria')`)
  await db.exec(`insert into cadastro_produtos (codigo, nome, categoria, multiplicador, situacao, criado_por, criado_em, grade_cor, detalhes)
    select 'P' || n, 'Produto ' || n, 'ANEL', 5 + (n % 20), (array['rascunho','aguardando_foto','foto_pronta','aprovado'])[1 + n % 4],
           (select id from equipe where email='vol2@arvenne.test'), now() - (n || ' minutes')::interval,
           case when n % 3 = 0 then 'Pedra' else 'Cor' end, jsonb_build_object('peso_g', 2.5, 'pedra', 'Zircônia')
      from generate_series(1, 2000) n`)
  await db.exec(`insert into cadastro_variacoes (produto_id, codigo, cor, codigo_cor, tamanho, ordem, multiplicador_proprio)
    select p.id, p.codigo || '-' || k, 'Cor', 'C', 'N°' || k, k, case when k = 1 then 9.41 end
      from cadastro_produtos p cross join generate_series(1, 5) k`)
  await db.exec(`insert into cadastro_fotos (produto_id, tipo, caminho, ordem, situacao)
    select p.id, 'referencia', 'cadastro/' || p.id || '/' || k, k, 'pronta' from cadastro_produtos p cross join generate_series(1, 3) k`)
  await db.exec(`insert into cadastro_fotos (produto_id, tipo, caminho, situacao) select id, 'ia', 'ia/' || id, 'pronta' from cadastro_produtos`)
  await db.exec('analyze cadastro_produtos; analyze cadastro_variacoes; analyze cadastro_fotos; analyze cadastro_cores')
  const alvo = (await db.query("select id from cadastro_produtos where codigo='P777'")).rows[0].id
  await entrarComo('vol2@arvenne.test', 'funcionaria')
  const medir = async (sql, args = []) => { const t = performance.now(); const r = await db.query(sql, args); return { ms: performance.now() - t, r } }
  const dados = { codigo: 'an3543', categoria: 'ANEL', variacoes: ['Vermelho', 'Azul', 'Rosa bebê', 'Dourado', 'Prata', 'Verde'].flatMap((cor) => ['N°14', 'N°16', 'N°18', 'N°20', 'N°22'].map((tamanho) => ({ cor, codigo_cor: '', tamanho }))) }
  await medir('select cadastro_previa($1::jsonb)', [JSON.stringify(dados)]) // aquece
  const pv = []
  for (let i = 0; i < 5; i++) pv.push((await medir('select cadastro_previa($1::jsonb) as p', [JSON.stringify(dados)])).ms)
  const r = (await medir('select cadastro_previa($1::jsonb) as p', [JSON.stringify(dados)])).r.rows[0].p
  expect(r.variacoes).toHaveLength(30)
  expect(r.cores).toHaveLength(6)
  // Formato novo (v3): 30 variações com 3 atributos (cor, personalizada, medida), a chamada de cada digitação.
  const novoFormato = { codigo: 'an3543', categoria: 'ANEL', variacoes: ['Safira', 'Rubi', 'Rosé', 'Cristal', 'Prata', 'Verde musgo'].flatMap((cor) =>
    ['N°14', 'N°16', 'N°18', 'N°20', 'N°22'].map((tamanho) => ({ atributos: [{ grupo: 'Cor', valor: cor }, { grupo: 'Formato da pedra', valor: 'Redondo', codigo: 'RD' }, { grupo: 'Tamanho', valor: tamanho }] }))) }
  await medir('select cadastro_previa($1::jsonb)', [JSON.stringify(novoFormato)]) // aquece
  const pv3 = []
  for (let i = 0; i < 5; i++) pv3.push((await medir('select cadastro_previa($1::jsonb) as p', [JSON.stringify(novoFormato)])).ms)
  const r3 = (await medir('select cadastro_previa($1::jsonb) as p', [JSON.stringify(novoFormato)])).r.rows[0].p
  expect(r3.variacoes).toHaveLength(30)
  expect(r3.variacoes[0]).toEqual({ chave: 'cor=safira|formato da pedra=redondo|tamanho=n°14', codigo: 'AN3543-SF-RD-14' })
  expect(r3.cores).toHaveLength(6)
  console.log(`[volume v3] cadastro_previa(30 var x 3 atributos) ms: ${pv3.map((x) => x.toFixed(1)).join(' ')}`)
  for (const ms of pv3) expect(ms).toBeLessThan(1000)
  const lista = await medir('select * from v_cadastro_produtos order by criado_em desc limit 50')
  const tudo = await medir('select * from v_cadastro_produtos')
  const ficha = await medir('select * from v_cadastro_produtos where id=$1', [alvo])
  const filhas = await medir('select * from v_cadastro_variacoes where produto_id=$1 order by ordem', [alvo])
  const todas = await medir('select * from v_cadastro_variacoes')
  expect([lista.r.rows.length, tudo.r.rows.length, ficha.r.rows.length, filhas.r.rows.length, todas.r.rows.length]).toEqual([50, 2000, 1, 5, 10000])
  expect(filhas.r.rows[0]).toMatchObject({ multiplicador_proprio: '9.41', multiplicador: '9.41' })
  console.log(`[volume v2] cadastro_previa(30 var) ms: ${pv.map((x) => x.toFixed(1)).join(' ')} | v_cadastro_produtos lista50 ${lista.ms.toFixed(1)} tudo2000 ${tudo.ms.toFixed(1)} ficha ${ficha.ms.toFixed(1)} | v_cadastro_variacoes por produto ${filhas.ms.toFixed(1)} todas10000 ${todas.ms.toFixed(1)}`)
  for (const ms of [...pv, lista.ms, ficha.ms, filhas.ms]) expect(ms).toBeLessThan(1000)
  for (const ms of [tudo.ms, todas.ms]) expect(ms).toBeLessThan(5000)
})

// ---------------------------------------------------------------------------------------------------------------------
// v3 (10/12/2026): variações em até 4 grupos, personalizadas salvas, cor e pedra novas, localização, piercing, detalhes novos.
const at = (grupo, valor, codigo) => ({ grupo, valor, ...(codigo ? { codigo } : {}) })
const comAtributos = (variacoes, extra = {}) => produto({ codigo: 'AN335', variacoes, ...extra })
const codigosDe = async (id) => (await vendas(id)).map((x) => x.codigo)
const limpar = async (d) => (await one('select cadastro_detalhes_limpar($1::jsonb) as d', [JSON.stringify(d)])).d
const personalizadas = async () => (await db.query(`select g.nome as grupo, v.valor, v.codigo from cadastro_valores_personalizados v
  join cadastro_grupos_personalizados g on g.id = v.grupo_id order by g.nome, v.ordem`)).rows

test('v3: 3 grupos (cor, personalizada e medida) viram o cruzamento; o código é pai + Pedra, Cor, personalizadas e medidas (AN335-SF-RD-14)', async () => {
  await ana()
  const variacoes = ['Safira', 'Rubi'].flatMap((cor) => [['Redondo', 'RD'], ['Gota', 'GT']].flatMap(([forma, c]) =>
    ['N°14', 'N°16'].map((t) => ({ atributos: [at('Cor', cor), at('Formato da pedra', forma, c), at('Tamanho', t)] }))))
  const id = await salvar(comAtributos(variacoes))
  expect(await codigosDe(id)).toEqual([
    'AN335-SF-RD-14', 'AN335-SF-RD-16', 'AN335-SF-GT-14', 'AN335-SF-GT-16', 'AN335-RU-RD-14', 'AN335-RU-RD-16', 'AN335-RU-GT-14', 'AN335-RU-GT-16'])
  const v = await one('select cor, codigo_cor, tamanho, atributos from cadastro_variacoes where produto_id=$1 order by ordem limit 1', [id])
  expect(v.cor).toBe('Safira')
  expect(v.codigo_cor).toBe('SF')
  expect(v.tamanho).toBe('Redondo / N°14') // os demais valores, na ordem do código
  expect(v.atributos).toEqual([ // na ordem enviada, com o código que cada valor usou
    { grupo: 'Cor', valor: 'Safira', codigo: 'SF' }, { grupo: 'Formato da pedra', valor: 'Redondo', codigo: 'RD' }, { grupo: 'Tamanho', valor: 'N°14', codigo: '14' }])
  expect(await one('select atributos, preco_venda::text as venda from v_cadastro_variacoes where produto_id=$1 order by ordem limit 1', [id])).toEqual({ atributos: v.atributos, venda: '47.50' })
  expect((await one('select grade_cor from cadastro_produtos where id=$1', [id])).grade_cor).toBe('Cor')
  // O código não depende da ordem em que os grupos foram enviados: sempre Pedra, Cor, personalizadas e medidas.
  const embaralhado = await salvar(comAtributos([{ atributos: [at('Tamanho', 'N°14'), at('Formato da pedra', 'Redondo'), at('Pedra', 'Ágata'), at('Cor', 'Rubi')] }], { codigo: 'AN336' }))
  expect(await codigosDe(embaralhado)).toEqual(['AN336-AG-RU-RD-14'])
  // Peça sem atributos: o código do pai. Cor e medida, só os dois.
  expect(await codigosDe(await salvar(comAtributos([{ atributos: [] }], { codigo: 'AN337' })))).toEqual(['AN337'])
  expect(await codigosDe(await salvar(comAtributos([{ atributos: [at('Tamanho', 'PEQUENO'), at('Cor', 'Cristal')] }], { codigo: 'AN338' })))).toEqual(['AN338-CR-P'])
})

test('v3: grupos repetidos, mais de 4 grupos e valor ou código ruim são recusados em português, sem gravar nada', async () => {
  await ana()
  const um = (atributos) => salvar(comAtributos([{ atributos }]))
  await recusa(() => um([at('Cor', 'Safira'), at('cor', 'Rubi')]), /"cor" aparece mais de uma vez/)
  await recusa(() => um([at('Formato', 'A', 'A1'), at('FORMATO', 'B', 'B1')]), /"FORMATO" aparece mais de uma vez/)
  await recusa(() => um([at('Cor', 'Safira'), at('Pedra', 'Ágata'), at('Tamanho', 'N°14'), at('Formato', 'A', 'A1'), at('Outro', 'B', 'B1')]), /no máximo 4/)
  await recusa(() => um([at('Cor', 'Safira'), at('Formato', '', 'A1')]), /Escolha ao menos um valor em "Formato"/)
  await recusa(() => um([at('', 'A', 'A1')]), /Dê um nome à variação personalizada/)
  await recusa(() => um([at('Formato', 'A')]), /Dê um código a "A" em Formato/)
  await recusa(() => um([at('Formato', 'A', 'a-1')]), /só aceita letras e números/)
  await recusa(() => um([at('Formato', 'A', 'ABCDEFG')]), /só aceita letras e números/)
  await recusa(() => um('não é lista'), /formato inválido/)
  await recusa(() => um([1]), /Variação inválida/)
  await recusa(() => salvar(comAtributos([{ atributos: [at('Cor', 'Safira'), at('Tamanho', 'N°14')] }, { atributos: [at('Cor', 'safira'), at('Tamanho', 'Nº14')] }])), /AN335-SF-14.*mais de uma vez/)
  expect((await one('select count(*)::int as n from cadastro_produtos')).n).toBe(0)
  expect((await one('select count(*)::int as n from cadastro_grupos_personalizados')).n).toBe(0) // nada ficou gravado pelas recusadas
})

test('v3: personalizada salva na primeira vez e reusada por outro produto (sem digitar o código; nome e valor sem diferenciar maiúscula nem acento)', async () => {
  await ana()
  await salvar(comAtributos([{ atributos: [at('Formato da pedra', 'Redondo', 'rd')] }, { atributos: [at('Formato da pedra', 'Gota', 'GT')] }]))
  expect(await personalizadas()).toEqual([{ grupo: 'Formato da pedra', valor: 'Redondo', codigo: 'RD' }, { grupo: 'Formato da pedra', valor: 'Gota', codigo: 'GT' }])
  // A prévia já mostra o código salvo.
  const p = await previa({ codigo: 'x1', variacoes: [{ atributos: [at('formato DA pedra', 'REDONDO')] }, { atributos: [at('Formato da pedra', 'Oval')] }] })
  expect(p.personalizadas).toEqual([{ grupo: 'formato DA pedra', valor: 'REDONDO', codigo_salvo: 'RD' }, { grupo: 'Formato da pedra', valor: 'Oval', codigo_salvo: null }])
  expect(p.variacoes.map((x) => x.codigo)).toEqual(['X1-RD', null])
  // Outro produto (de outra pessoa) reusa Redondo sem código, junta Oval novo, e o grupo continua um só.
  await bia()
  const id = await salvar(comAtributos([{ atributos: [at('formato da pedra', 'redondo'), at('Tamanho', 'N°14')] }, { atributos: [at('Formato da pedra', 'Oval', 'ov'), at('Tamanho', 'N°14')] }], { codigo: 'BR20', categoria: 'BRINCO' }))
  expect(await codigosDe(id)).toEqual(['BR20-RD-14', 'BR20-OV-14'])
  expect((await one('select atributos from cadastro_variacoes where produto_id=$1 order by ordem limit 1', [id])).atributos[0]).toEqual({ grupo: 'Formato da pedra', valor: 'Redondo', codigo: 'RD' }) // nome e valor como estão salvos
  expect(await personalizadas()).toHaveLength(3)
  expect((await one('select count(*)::int as n from cadastro_grupos_personalizados')).n).toBe(1)
  // A equipe lê; ninguém escreve direto nem apaga; quem não é da equipe não vê.
  await recusa(() => one("insert into cadastro_grupos_personalizados(nome) values ('Meu')"), /permission denied/)
  await recusa(() => one("update cadastro_valores_personalizados set codigo='ZZ'"), /permission denied/)
  await recusa(() => one('delete from cadastro_valores_personalizados'), /permission denied/)
  await recusa(() => one('delete from cadastro_grupos_personalizados'), /permission denied/)
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'estranha@fora.test', role: 'authenticated' })}',true); set local role authenticated`)
  expect((await one('select count(*)::int as n from cadastro_valores_personalizados')).n).toBe(0)
  await db.exec('reset role')
  await db.exec('set local role anon')
  await recusa(() => one('select * from cadastro_grupos_personalizados'), /permission denied/)
  await recusa(() => one('select * from cadastro_valores_personalizados'), /permission denied/)
  await db.exec('reset role')
})

test('v3: código de personalizada em conflito é recusado dizendo de quem é, e a recusa não deixa nada gravado', async () => {
  await ana()
  await salvar(comAtributos([{ atributos: [at('Formato da pedra', 'Redondo', 'RD')] }]))
  const um = (valor, codigo, codigoPai = 'AN400') => salvar(comAtributos([{ atributos: [at('Formato da pedra', valor, codigo)] }], { codigo: codigoPai }))
  await recusa(() => um('Redondo', 'XX'), /Redondo já usa o código RD em Formato da pedra\./) // o valor já existe com outro código
  await recusa(() => um('redondo', 'rx'), /Redondo já usa o código RD em Formato da pedra\./)
  await recusa(() => um('Rodado', 'RD'), /O código RD já é de Redondo em Formato da pedra\./) // o código já é de outro valor do grupo
  await recusa(() => salvar(comAtributos([{ atributos: [at('Formato da pedra', 'Oval', 'OV')] }, { atributos: [at('Formato da pedra', 'Ovo', 'OV')] }], { codigo: 'AN401' })), /O código OV já é de Oval em Formato da pedra\./) // dentro do mesmo envio
  expect(await personalizadas()).toEqual([{ grupo: 'Formato da pedra', valor: 'Redondo', codigo: 'RD' }])
  // Em outro grupo o mesmo código vale; o mesmo valor com o mesmo código também.
  await salvar(comAtributos([{ atributos: [at('Lapidação', 'Rosa', 'RD')] }], { codigo: 'AN402' }))
  await um('Redondo', 'RD', 'AN403')
  expect(await personalizadas()).toEqual([{ grupo: 'Formato da pedra', valor: 'Redondo', codigo: 'RD' }, { grupo: 'Lapidação', valor: 'Rosa', codigo: 'RD' }])
  // Nome do grupo igual ao de um grupo fixo vira o grupo fixo (aqui, Cor): a "personalizada" Cor não existe.
  expect(await codigosDe(await salvar(comAtributos([{ atributos: [at('COR', 'Safira')] }], { codigo: 'AN404' })))).toEqual(['AN404-SF'])
})

test('v3: cor nova escrita na tela entra na lista ao salvar (qualquer pessoa da equipe); sigla repetida, nome da outra lista e sigla ruim são recusados', async () => {
  await ana()
  const antes = (await one('select count(*)::int as n from cadastro_cores where ativo and not pedra')).n
  const um = (atributos, codigo = 'AN500') => salvar(comAtributos([{ atributos }], { codigo }))
  const id = await um([at('Cor', 'verde musgo', 'vm')])
  expect(await codigosDe(id)).toEqual(['AN500-VM'])
  expect(await one("select nome, sigla, pedra, grupo, ativo, ordem from cadastro_cores where nome='Verde musgo'")).toEqual({ nome: 'Verde musgo', sigla: 'VM', pedra: false, grupo: null, ativo: true, ordem: 18 })
  expect((await one('select count(*)::int as n from cadastro_cores where ativo and not pedra')).n).toBe(antes + 1)
  // Já na lista: outro produto usa sem digitar o código (e a prévia sugere a sigla com na_lista).
  expect(await codigosDe(await um([at('Cor', 'VERDE MUSGO')], 'AN501'))).toEqual(['AN501-VM'])
  expect((await previa({ codigo: 'x', variacoes: [{ atributos: [at('Cor', 'Verde musgo')] }] })).cores).toEqual([{ grupo: 'Cor', valor: 'Verde musgo', codigo_sugerido: 'VM', na_lista: true }])
  // Sigla de outra cor ativa; sigla fora do formato; nome sem sigla; nome que já é da outra lista.
  await recusa(() => um([at('Cor', 'Roxo', 'SF')], 'AN502'), /A sigla SF já é da cor Safira\./)
  await recusa(() => um([at('Cor', 'Roxo', 'vm')], 'AN502'), /A sigla VM já é da cor Verde musgo\./)
  await recusa(() => um([at('Pedra', 'Roxa', 'at')], 'AN502'), /A sigla AT já é da cor Ametista\./)
  await recusa(() => um([at('Cor', 'Roxo', 'R')], 'AN502'), /2 ou 3 letras/)
  await recusa(() => um([at('Cor', 'Roxo', 'R2')], 'AN502'), /2 ou 3 letras/)
  await recusa(() => um([at('Cor', 'Roxo', 'ROXO')], 'AN502'), /só aceita letras e números, de 1 a 6|2 ou 3 letras/)
  await recusa(() => um([at('Cor', 'Roxo')], 'AN502'), /Dê um código à cor "Roxo"/)
  await recusa(() => um([at('Pedra', 'Roxa')], 'AN502'), /Dê um código à pedra "Roxa"/)
  await recusa(() => um([at('Cor', 'Ametista', 'AMT')], 'AN502'), /"Ametista" já existe na lista de pedras/)
  await recusa(() => um([at('Pedra', 'Safira', 'SAF')], 'AN502'), /"Safira" já existe na lista de cores/)
  expect(await one("select count(*)::int as n from cadastro_cores where nome in ('Roxo','Roxa')")).toEqual({ n: 0 })
  await um([at('Cor', 'Roxo', 'ROX')], 'AN502') // 3 letras valem
  // O código digitado de uma cor que já está na lista vale só para este produto: a lista não muda.
  expect(await codigosDe(await um([at('Cor', 'Safira', 'SFX')], 'AN503'))).toEqual(['AN503-SFX'])
  expect((await one("select sigla from cadastro_cores where nome='Safira'")).sigla).toBe('SF')
  // Pedra nova vai para 'Pedra natural' se não vier o grupo; com grupo, vai nele; grupo desconhecido é recusado.
  await um([at('Pedra', 'Quartzo fumê', 'QF')], 'AN504')
  await um([{ ...at('Pedra', 'Vidro fosco', 'VF'), grupo_pedra: 'Vidro' }], 'AN505')
  await recusa(() => um([{ ...at('Pedra', 'Quartzo azul', 'QA'), grupo_pedra: 'Xis' }], 'AN506'), /Grupo de pedra desconhecido: Xis\./)
  expect((await db.query("select nome, pedra, grupo from cadastro_cores where sigla in ('QF','VF') order by sigla")).rows).toEqual([
    { nome: 'Quartzo fumê', pedra: true, grupo: 'Pedra natural' }, { nome: 'Vidro fosco', pedra: true, grupo: 'Sintéticas' }]) // o grupo antigo 'Vidro' vira Sintéticas
  // Sigla que era de uma cor antiga (Azul/AZ saiu da lista) hoje é de outra ativa: vale a ativa.
  await recusa(() => um([at('Cor', 'Nova', 'AZ')], 'AN507'), /A sigla AZ já é da cor Amazonita\./)
})

test('v3: cadastro_sigla_sugerida propõe as primeiras letras livres (2 letras, depois 3), sem acento e sem repetir as já usadas', async () => {
  await ana()
  const sug = async (nome, usadas = []) => (await one('select cadastro_sigla_sugerida($1, $2::text[]) as s', [nome, `{${usadas.join(',')}}`])).s
  expect(await sug('Verde')).toBe('VE')
  expect(await sug('Roxo')).toBe('RX') // RO é da Rosa opala
  expect(await sug('Água clara')).toBe('AU') // AG é da Ágata, sem acento
  expect(await sug('Verde', ['VE'])).toBe('VR') // já reservada para outro nome novo da peça
  expect(await sug('Verde', ['VE', 'VR'])).toBe('VD')
  expect(await sug('Ab')).toBeNull() // AB é da Abalone e só há uma combinação de 2 letras
  expect(await sug('Abc')).toBe('AC') // AB tomada: AC
  expect(await sug('X')).toBeNull()
  expect(await sug('  ')).toBeNull()
  expect(await sug('12')).toBeNull()
  // Quando as de 2 letras acabam, vem a de 3 letras.
  expect(await sug('Aab', ['AA', 'AB'])).toBe('AAB')
  expect(await one("select cadastro_sigla_sugerida('Roxo') as s")).toEqual({ s: 'RX' }) // a forma de uma só entrada, como a tela chama
  const f = await one("select provolatile, prosecdef from pg_proc where proname='cadastro_sigla_sugerida'")
  expect(f).toEqual({ provolatile: 's', prosecdef: false })
})

test('v3: localização A1 a O12 (opcional, uma por produto): válida grava em maiúscula, vazia limpa, fora do padrão é recusada, sem o campo mantém', async () => {
  await ana()
  const id = await salvar(produto({ localizacao: ' c7 ' }))
  const loc = async () => (await one('select localizacao from v_cadastro_produtos where id=$1', [id])).localizacao
  expect(await loc()).toBe('C7')
  await salvar(produto({ id, nome: 'Só o nome' })) // sem o campo: mantém
  expect(await loc()).toBe('C7')
  for (const ok of ['A1', 'O12', 'b10', 'H9']) { await salvar(produto({ id, localizacao: ok })); expect(await loc()).toBe(ok.toUpperCase()) }
  await salvar(produto({ id, localizacao: '' })) // vazio limpa
  expect(await loc()).toBeNull()
  await salvar(produto({ id, localizacao: 'D4' }))
  await salvar(produto({ id, localizacao: null }))
  expect(await loc()).toBeNull()
  for (const ruim of ['P1', 'A0', 'A13', 'AA', 'C 7', '7C', 'C07', 'O120', '1']) {
    await recusa(() => salvar(produto({ id, localizacao: ruim })), /Localização vai de A1 a O12\./)
  }
  expect(await loc()).toBeNull() // as recusadas não gravaram
  // Produto novo sem localização fica sem.
  expect((await one('select localizacao from v_cadastro_produtos where id=$1', [await salvar(produto({ codigo: 'SEM-LOC', id: undefined, referencias: undefined, variacoes: [{}] }))])).localizacao).toBeNull()
  // A tabela também protege (o dono escrevendo direto).
  await db.exec('reset role')
  await recusa(() => one("update cadastro_produtos set localizacao='P1' where id=$1", [id]), /check/)
})

test('v3: piercing é uma categoria (espessura e tamanho em mm, decimal com ponto no código) e tem detalhes próprios', async () => {
  await ana()
  const id = await salvar(produto({ codigo: 'PI10', categoria: 'PIERCING', nome: 'Piercing Nostril', variacoes: [
    { atributos: [at('Espessura', '0,8mm'), at('Tamanho', '6mm')] }, { atributos: [at('Espessura', '1,2mm'), at('Tamanho', '10mm')] }, { atributos: [at('Cor', 'Cristal'), at('Espessura', '1mm')] }],
  detalhes: { tipo_piercing: 'nostril', espessura_haste_mm: '1,2', comprimento_haste_mm: 8, diametro_interno_mm: 10, peso_g: 0.5 } }))
  expect(await codigosDe(id)).toEqual(['PI10-0.8MM-6MM', 'PI10-1.2MM-10MM', 'PI10-CR-1MM'])
  expect(await one('select categoria, detalhes from v_cadastro_produtos where id=$1', [id])).toEqual({
    categoria: 'PIERCING', detalhes: { tipo_piercing: 'Nostril', espessura_haste_mm: 1.2, comprimento_haste_mm: 8, diametro_interno_mm: 10, peso_g: 0.5 } })
  for (const t of ['Argola', 'Nostril', 'Fake']) expect(await limpar({ tipo_piercing: t })).toEqual({ tipo_piercing: t })
  expect(await limpar({ tipo_piercing: 'fake' })).toEqual({ tipo_piercing: 'Fake' })
  await recusa(() => limpar({ tipo_piercing: 'Labret' }), /Tipo de piercing desconhecido: Labret\. Use Nostril, Argola ou Fake/)
  await recusa(() => limpar({ tipo_piercing: 'Septo' }), /Tipo de piercing desconhecido/)
  // Medidas opcionais do piercing: todas aceitas.
  expect(await limpar({ altura_mm: 5, largura_mm: '4,5', tamanho_pedra_mm: 2, espessura_haste_mm: 1, comprimento_haste_mm: 8, diametro_interno_mm: 10 }))
    .toEqual({ altura_mm: 5, largura_mm: 4.5, tamanho_pedra_mm: 2, espessura_haste_mm: 1, comprimento_haste_mm: 8, diametro_interno_mm: 10 })
  await recusa(() => limpar({ tipo_piercing: 'Orelha' }), /Tipo de piercing desconhecido: Orelha/)
  await recusa(() => limpar({ tipo_piercing: 3 }), /"tipo_piercing" precisa ser um texto/)
  await recusa(() => limpar({ espessura_haste_mm: 0 }), /"espessura_haste_mm"/)
  await recusa(() => limpar({ diametro_interno_mm: 1.234 }), /"diametro_interno_mm".*2 casas/)
  // O resto das categorias não mudou.
  await recusa(() => salvar(produto({ codigo: 'PI11', categoria: 'ARGOLA' })), /categoria/)
  expect(await filho('PAI', null, '1,5mm')).toBe('PAI-1.5MM')
  expect(await filho('PAI', null, '12 AO 14')).toBe('PAI-12-14')
})

test('berloque é uma categoria (como o pingente: tamanho P/M/G e cor no código)', async () => {
  await ana()
  const id = await salvar(produto({ codigo: 'BE10', categoria: 'berloque', nome: 'Berloque Coração', variacoes: [
    { atributos: [at('Cor', 'Cristal'), at('Tamanho', 'P')] }, { atributos: [at('Cor', 'Cristal'), at('Tamanho', 'G')] }],
  detalhes: { altura_mm: 12, passante_mm: 4 } }))
  expect(await codigosDe(id)).toEqual(['BE10-CR-P', 'BE10-CR-G'])
  expect(await one('select categoria, detalhes from v_cadastro_produtos where id=$1', [id])).toEqual({ categoria: 'BERLOQUE', detalhes: { altura_mm: 12, passante_mm: 4 } })
})

test('v3: detalhes com várias pedras da lista (nome sem diferenciar acento, sem repetir), tipo de corrente, e o texto antigo "pedra" só é lido', async () => {
  await ana()
  expect(await limpar({ pedras: ['zirconia', 'Ágata', 'Ágata', ' Ônix ', ''], peso_g: '2,5' })).toEqual({ pedras: ['Zircônia', 'Ágata', 'Ônix'], peso_g: 2.5 })
  expect(await limpar({ pedras: [] })).toEqual({})
  expect(await limpar({ pedras: null })).toEqual({})
  expect(await limpar({ pedra: 'Zircônia' })).toEqual({ pedras: ['Zircônia'] }) // texto antigo vira lista
  expect(await limpar({ pedra: 'Zircônia', pedras: ['zirconia', 'Vidro'] })).toEqual({ pedras: ['Zircônia', 'Vidro'] })
  expect(await limpar({ pedra: '  ' })).toEqual({})
  await recusa(() => limpar({ pedras: ['Zircônia', 'Rubi'] }), /Pedra desconhecida: Rubi\./) // Rubi virou cor
  await recusa(() => limpar({ pedras: ['Pedra natural'] }), /Pedra desconhecida: Pedra natural\./) // o nome do grupo antigo saiu da lista
  await recusa(() => limpar({ pedra: 'Sem pedra' }), /Pedra desconhecida: Sem pedra\./)
  await recusa(() => limpar({ pedras: 'Zircônia' }), /precisa ser uma lista de pedras/)
  await recusa(() => limpar({ pedras: [3] }), /lista de nomes/)
  await recusa(() => limpar({ pedras: ['x'.repeat(61)] }), /aceita no máximo 60/)
  await recusa(() => limpar({ pedra: 7 }), /"pedra" precisa ser um texto/)
  expect(await limpar({ tipo_corrente: ' Veneziana ' })).toEqual({ tipo_corrente: 'Veneziana' })
  await recusa(() => limpar({ tipo_corrente: 'x'.repeat(61) }), /"tipo_corrente" aceita no máximo 60/)
  await recusa(() => limpar({ tipo_corrente: 1 }), /"tipo_corrente" precisa ser um texto/)
  // Uma pedra desativada pelo gestor deixa de valer.
  await comoDono("update cadastro_cores set ativo=false where nome='Jade'")
  await ana()
  await recusa(() => limpar({ pedras: ['Jade'] }), /Pedra desconhecida: Jade\./)
  // Pelo salvar: as pedras vão para o produto.
  const id = await salvar(produto({ codigo: 'COL1', categoria: 'COLAR', variacoes: [{}], detalhes: { pedras: ['Zircônia', 'Ágata'], tipo_corrente: 'Cartier' } }))
  expect((await one('select detalhes from v_cadastro_produtos where id=$1', [id])).detalhes).toEqual({ pedras: ['Zircônia', 'Ágata'], tipo_corrente: 'Cartier' })
  const f = await one("select provolatile from pg_proc where proname='cadastro_detalhes_limpar'")
  expect(f.provolatile).toBe('s') // lê a lista de pedras: deixou de ser immutable
})

test('v3: o formato antigo (cor, codigo_cor e tamanho, sem atributos) ainda salva, com os códigos de sempre, e o banco guarda os atributos equivalentes', async () => {
  await ana()
  const id = await salvar(produto({ nome_grade: 'Formato', variacoes: [
    { cor: 'Prata', codigo_cor: 'brp178r', tamanho: 'N°14' }, { cor: 'Prata', codigo_cor: 'brp178r' }, { tamanho: 'Gota' }, {}] }))
  expect(await codigosDe(id)).toEqual(['BRP178R-14', 'BRP178R', 'BRP178-GOTA', 'BRP178'])
  const v = (await db.query('select cor, codigo_cor, tamanho, atributos from cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  expect(v[0]).toEqual({ cor: 'Prata', codigo_cor: 'BRP178R', tamanho: 'N°14', atributos: [{ grupo: 'Cor', valor: 'Prata', codigo: 'BRP178R' }, { grupo: 'Formato', valor: 'N°14', codigo: '14' }] })
  expect(v[3].atributos).toEqual([])
  // Os dois formatos convivem na mesma peça (cada variação vale pelo seu formato).
  const misto = await salvar(produto({ codigo: 'MIS1', variacoes: [{ cor: 'Prata', codigo_cor: 'MIS1P', tamanho: 'N°14' }, { atributos: [at('Cor', 'Safira'), at('Tamanho', 'N°14')] }] }))
  expect(await codigosDe(misto)).toEqual(['MIS1P-14', 'MIS1-SF-14'])
  // Com `atributos` presente, as colunas antigas mandadas junto são ignoradas.
  expect(await codigosDe(await salvar(produto({ codigo: 'IGN1', variacoes: [{ cor: 'Prata', codigo_cor: 'XXX', atributos: [at('Tamanho', 'N°16')] }] })))).toEqual(['IGN1-16'])
})

test('v3: grade_cor sai dos atributos quando não vem no envio (só Pedra = Pedra; com Cor = Cor); o que vier explícito vale', async () => {
  await ana()
  const gc = async (id) => (await one('select grade_cor from cadastro_produtos where id=$1', [id])).grade_cor
  expect(await gc(await salvar(comAtributos([{ atributos: [at('Pedra', 'Ágata')] }], { codigo: 'G1' })))).toBe('Pedra')
  expect(await gc(await salvar(comAtributos([{ atributos: [at('Pedra', 'Ágata'), at('Cor', 'Safira')] }], { codigo: 'G2' })))).toBe('Cor')
  expect(await gc(await salvar(comAtributos([{ atributos: [at('Tamanho', 'N°14')] }], { codigo: 'G3' })))).toBe('Cor')
  expect(await gc(await salvar(comAtributos([{ atributos: [at('Pedra', 'Ágata')] }], { codigo: 'G4', grade_cor: 'Cor' })))).toBe('Cor')
  expect(await one("select cor, codigo_cor, tamanho from cadastro_variacoes where codigo = 'G1-AG'")).toEqual({ cor: 'Ágata', codigo_cor: 'AG', tamanho: null }) // a pedra ocupa as colunas antigas da cor
  expect(await one("select cor, codigo_cor, tamanho from cadastro_variacoes where codigo = 'G2-AG-SF'")).toEqual({ cor: 'Safira', codigo_cor: 'SF', tamanho: 'Ágata' })
})

test('v3: conjunto continua com o kit (Sem Corrente e V12 40CM como personalizada "Corrente") e a corrente do kit recebe o preço somado', async () => {
  await ana()
  const id = await salvar(produto({ codigo: 'TS9', categoria: 'CONJUNTO', variacoes: [
    { atributos: [at('Cor', 'Cristal'), at('CORRENTE', 'Sem Corrente', 'S')] }, { atributos: [at('Cor', 'Cristal'), at('CORRENTE', 'V12 40CM', '40')] }] }))
  expect(await codigosDe(id)).toEqual(['TS9-CR-S', 'TS9-CR-40'])
  const kit = (await db.query('select codigo, kit, corrente_codigo, preco_venda::text as venda from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  expect(kit.map((x) => x.kit)).toEqual([false, true])
  expect(kit[1].corrente_codigo).toBe('COR-V12-40cm')
  expect(Number(kit[1].venda)).toBeCloseTo(Number(kit[0].venda) + 36.9, 2)
  await recusa(() => salvar(produto({ codigo: 'TS8', categoria: 'CONJUNTO', variacoes: [{ atributos: [at('Cor', 'Cristal'), at('CORRENTE', 'V12 40CM', '40')] }] })), /marque também “Sem corrente”/)
})

test('v3: cadastro_previa no formato novo devolve a chave "grupo=valor" (a mesma de chaveVariacao), sigla sugerida por cor ou pedra e o código final de cada variação', async () => {
  await ana()
  const entrada = [
    [at('Cor', 'Safira'), at('Formato da pedra', 'Redondo', 'RD'), at('Tamanho', 'N°14')],
    [at('Cor', ' safira '), at('Formato da pedra', 'Gota'), at('Tamanho', 'N°16')], // Gota sem código e ainda não salva
    [at('Cor', 'Verde musgo'), at('Tamanho', 'N°14')], // cor fora da lista e sem código
    [at('Pedra', 'Ágata'), at('Cor', 'Rubi')], // Pedra vem antes de Cor no código
    [],
    [at('Cor', 'Safira', 'sfx')], // código digitado vale
    [at('Cor', 'Safira', 'S-F')], // código fora do formato: sem código
    [at('Espessura', '0,8mm'), at('Criança', 'Menina')],
    [at('Tamanho', 'N°14'), at('Cor', 'Verde mar')],
  ]
  const p = await previa({ codigo: ' an335 ', categoria: 'ANEL', variacoes: [...entrada.map((atributos) => ({ atributos })), 1, null, 'x'] })
  expect(p.variacoes.map((v) => v.chave)).toEqual(entrada.map(chaveVariacao)) // o banco e o app calculam a mesma chave
  expect(p.variacoes).toEqual([
    { chave: 'cor=safira|formato da pedra=redondo|tamanho=n°14', codigo: 'AN335-SF-RD-14' },
    { chave: 'cor=safira|formato da pedra=gota|tamanho=n°16', codigo: null },
    { chave: 'cor=verde musgo|tamanho=n°14', codigo: null },
    { chave: 'pedra=ágata|cor=rubi', codigo: 'AN335-AG-RU' },
    { chave: '', codigo: 'AN335' },
    { chave: 'cor=safira', codigo: 'AN335-SFX' },
    { chave: 'cor=safira', codigo: null },
    { chave: 'espessura=0,8mm|criança=menina', codigo: 'AN335-0.8MM-MENINA' },
    { chave: 'tamanho=n°14|cor=verde mar', codigo: null },
  ])
  expect(p.cores).toEqual([
    { grupo: 'Cor', valor: 'Safira', codigo_sugerido: 'SF', na_lista: true },
    { grupo: 'Cor', valor: 'Verde musgo', codigo_sugerido: 'VE', na_lista: false }, // sigla livre para uma cor nova
    { grupo: 'Pedra', valor: 'Ágata', codigo_sugerido: 'AG', na_lista: true },
    { grupo: 'Cor', valor: 'Rubi', codigo_sugerido: 'RU', na_lista: true },
    { grupo: 'Cor', valor: 'Verde mar', codigo_sugerido: 'VR', na_lista: false }, // VE já foi para a outra nova desta chamada
  ])
  expect(p.personalizadas).toEqual([
    { grupo: 'Formato da pedra', valor: 'Redondo', codigo_salvo: null }, { grupo: 'Formato da pedra', valor: 'Gota', codigo_salvo: null }])
  // Sem código do pai, nenhuma variação tem código; peça sem atributos tem chave vazia e o código do pai.
  expect((await previa({ codigo: '', variacoes: [{ atributos: [at('Cor', 'Safira')] }, { atributos: [] }] })).variacoes.map((v) => v.codigo)).toEqual([null, null])
  expect(await previa({ codigo: 'A', variacoes: [{ atributos: [] }] })).toEqual({ cores: [], personalizadas: [], variacoes: [{ chave: '', codigo: 'A' }] })
  // A prévia é a do salvar: salvando com os códigos que ela sugeriu (a cor nova com a sigla dela), os códigos gravados são os mesmos.
  const dados = [[at('Cor', 'Verde musgo', 'VE'), at('Formato da pedra', 'Redondo', 'RD'), at('Tamanho', 'N°14')], [at('Pedra', 'Ágata'), at('Cor', 'Rubi')], [at('Tamanho', 'N°16'), at('Cor', 'Verde mar', 'VR')]]
  const pv = await previa({ codigo: 'an335', variacoes: dados.map((atributos) => ({ atributos })) })
  const id = await salvar(comAtributos(dados.map((atributos) => ({ atributos }))))
  expect(await codigosDe(id)).toEqual(pv.variacoes.map((v) => v.codigo))
  expect(await codigosDe(id)).toEqual(['AN335-VE-RD-14', 'AN335-AG-RU', 'AN335-VR-16'])
  // Depois de salvar, a prévia já mostra a sigla e o código salvos.
  const depois = await previa({ codigo: 'x', variacoes: [{ atributos: [at('Cor', 'Verde musgo'), at('Formato da pedra', 'Redondo')] }] })
  expect(depois.cores[0]).toEqual({ grupo: 'Cor', valor: 'Verde musgo', codigo_sugerido: 'VE', na_lista: true })
  expect(depois.personalizadas[0].codigo_salvo).toBe('RD')
  expect(depois.variacoes[0].codigo).toBe('X-VE-RD')
  expect((await one('select count(*)::int as n from cadastro_produtos')).n).toBe(1) // a prévia não gravou nada
})

test('v3: as funções de apoio só abrem para a equipe; a função que monta a variação não é chamada de fora', async () => {
  await ana()
  await recusa(() => one("select cadastro_variacao_montar('A', '[]'::jsonb)"), /permission denied/)
  expect(await one("select cadastro_tipo_grupo('crianca') as t, cadastro_codigo_medida('Nº 14') as m, cadastro_chave_texto(' ÔNIX ') as c, cadastro_ordem_grupo('Cor') as o"))
    .toEqual({ t: 'Criança', m: '14', c: 'ônix', o: 2 })
  expect((await one("select cadastro_previa_legado('{}'::jsonb) as p")).p).toEqual({ cores: [], variacoes: [] })
  await db.exec('reset role')
  await db.exec('set local role anon')
  for (const f of ["cadastro_previa_legado('{}'::jsonb)", "cadastro_sigla_sugerida('Roxo')", "cadastro_tipo_grupo('cor')", "cadastro_codigo_medida('N°14')", "cadastro_chave_texto('a')"]) {
    await recusa(() => one(`select ${f}`), /permission denied/)
  }
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'estranha@fora.test', role: 'authenticated' })}',true); set local role authenticated`)
  await recusa(() => previa({ codigo: 'A', variacoes: [{ atributos: [at('Cor', 'Safira')] }] }), /Só a equipe/)
  await recusa(() => salvar(comAtributos([{ atributos: [at('Cor', 'Safira')] }])), /Só a equipe/)
  await db.exec('reset role')
})

// Ajustes de 08/12/2026 (migration 20261210100000): variação Tamanho da pedra, detalhes novos e a cor Cereja.
test('ajustes: "Tamanho da pedra" é medida (código pela regra das medidas, no fim); espessura do aro e do pingente; Cereja', async () => {
  await ana()
  const id = await salvar(comAtributos(['4mm', '6mm'].map((t) => ({ atributos: [at('Tamanho da pedra', t), at('Cor', 'Safira'), at('Tamanho', 'N°14')] })), { codigo: 'AN340' }))
  const cods = await codigosDe(id)
  expect(new Set(cods)).toEqual(new Set(['AN340-SF-4MM-14', 'AN340-SF-6MM-14']))
  expect(await personalizadas()).toEqual([]) // não virou personalizada
  expect(await limpar({ espessura_aro_mm: '1,8', pingente_espessura_mm: 2 })).toEqual({ espessura_aro_mm: 1.8, pingente_espessura_mm: 2 })
  const cereja = await one("select nome, sigla from cadastro_cores where ativo and not pedra and nome in ('Cereja', 'Granada')")
  expect(cereja).toEqual({ nome: 'Cereja', sigla: 'CE' })
})

test('cores com bolinha: toda cor e pedra ativa tem hex válido; furta-cor tem efeito; hex mal formado é recusado; cor nova grava o hex', async () => {
  await ana()
  expect(await one("select count(*)::int as n from cadastro_cores where ativo and hex is null")).toEqual({ n: 0 })
  expect(await one("select count(*)::int as n from cadastro_cores where ativo and hex !~ '^#[0-9A-F]{6}$'")).toEqual({ n: 0 })
  expect(await one("select nome, efeito from cadastro_cores where efeito is not null and ativo")).toEqual({ nome: 'Furta-cor', efeito: 'furta_cor' })
  expect(await one("select hex from cadastro_cores where nome='Safira'")).toEqual({ hex: '#1F4FA3' })
  // A tabela protege o formato (o dono escrevendo direto).
  await recusa(() => comoDono("update cadastro_cores set hex='azul' where sigla='SF'"), /check/)
  await recusa(() => comoDono("update cadastro_cores set hex='#1f4fa3' where sigla='SF'"), /check/)
  await recusa(() => comoDono("update cadastro_cores set efeito='brilho' where sigla='SF'"), /check/)
  await ana()
  const um = (atributos, codigo) => salvar(produto({ codigo, variacoes: [{ atributos }] }))
  const at = (grupo, valor, codigo, extra = {}) => ({ grupo, valor, codigo, ...extra })
  await recusa(() => um([at('Cor', 'Ouro velho', 'OVE', { hex: 'dourado' })], 'HX1'), /formato #RRGGBB/)
  await recusa(() => um([at('Cor', 'Ouro velho', 'OVE', { hex: '#12345' })], 'HX1'), /formato #RRGGBB/)
  expect(await one("select count(*)::int as n from cadastro_cores where nome='Ouro velho'")).toEqual({ n: 0 })
  await um([at('Cor', 'Ouro velho', 'OVE', { hex: '#b8860b' })], 'HX2')
  await um([at('Pedra', 'Quartzo fumê', 'QFU')], 'HX3') // sem hex: continua valendo
  expect((await db.query("select nome, hex from cadastro_cores where nome in ('Ouro velho','Quartzo fumê') order by nome")).rows)
    .toEqual([{ nome: 'Ouro velho', hex: '#B8860B' }, { nome: 'Quartzo fumê', hex: null }])
  // Cor que já está na lista: o hex mandado não muda a lista.
  await um([at('Cor', 'Safira', null, { hex: '#000000' })], 'HX4')
  expect(await one("select hex from cadastro_cores where nome='Safira'")).toEqual({ hex: '#1F4FA3' })
})

test('pedras: o grupo Sintéticas tem Zircônia, Moissanite e Vidro; grupos antigos não existem mais na tabela nem entram por cadastro_salvar', async () => {
  await ana()
  const grupo = async (nome) => (await one('select grupo from cadastro_cores where ativo and nome=$1', [nome])).grupo
  expect([await grupo('Zircônia'), await grupo('Moissanite'), await grupo('Vidro'), await grupo('Opalina')]).toEqual(['Sintéticas', 'Sintéticas', 'Sintéticas', 'Sintéticas'])
  expect((await one("select count(*)::int as n from cadastro_cores where grupo in ('Zircônia','Moissanite','Vidro','Sintética ou reconstituída')")).n).toBe(0)
  await recusa(() => comoDono("update cadastro_cores set grupo='Vidro' where nome='Vidro'"), /check/)
  const um = (grupo_pedra, valor, sigla, codigo) => salvar(produto({ codigo, variacoes: [{ atributos: [{ grupo: 'Pedra', valor, codigo: sigla, grupo_pedra }] }] }))
  await um('Sintéticas', 'Cristal sintético', 'CSI', 'SN1')
  await um('Sintética ou reconstituída', 'Opala sintética', 'OSI', 'SN2') // nome antigo vira Sintéticas
  await recusa(() => um('Zircônias', 'Zirconia azul', 'ZAZ', 'SN3'), /Grupo de pedra desconhecido: Zircônias\./)
  expect((await db.query("select nome, grupo from cadastro_cores where sigla in ('CSI','OSI') order by sigla")).rows).toEqual([
    { nome: 'Cristal sintético', grupo: 'Sintéticas' }, { nome: 'Opala sintética', grupo: 'Sintéticas' }])
})

test('detalhes por variação: gravados e conferidos como os do produto; aparecem na view; editar sem o campo mantém; chave inválida é recusada', async () => {
  await ana()
  const at = (grupo, valor, codigo) => ({ grupo, valor, codigo })
  const vars = (detalhes) => ['P', 'M', 'G'].map((t, i) => ({ atributos: [at('Cor', 'Safira'), at('Tamanho', t)], ...(detalhes ? { detalhes: detalhes[i] } : {}) }))
  const id = randomUUID()
  const dados = (extra = {}) => produto({ id, codigo: 'PG1', categoria: 'PINGENTE', detalhes: { tipo_corrente: undefined, pedras: ['Zircônia'] }, ...extra })
  await salvar(dados({ variacoes: vars([{ altura_mm: '10', largura_mm: 5, pedras: ['zirconia'] }, { altura_mm: 12.5 }, {}]) }))
  const ler = async () => (await db.query('select codigo, detalhes from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  // Conferidas pela mesma função do produto: número normalizado, pedra com o nome da lista, vazio vira {}.
  expect(await ler()).toEqual([
    { codigo: 'PG1-SF-P', detalhes: { altura_mm: 10, largura_mm: 5, pedras: ['Zircônia'] } },
    { codigo: 'PG1-SF-M', detalhes: { altura_mm: 12.5 } },
    { codigo: 'PG1-SF-G', detalhes: {} }])
  // Editar sem o campo `detalhes`: mantém o que está salvo (o produto e as variações).
  await salvar(dados({ variacoes: vars(null) }))
  expect((await ler()).map((x) => x.detalhes)).toEqual([{ altura_mm: 10, largura_mm: 5, pedras: ['Zircônia'] }, { altura_mm: 12.5 }, {}])
  // Com o campo, troca (e `{}` limpa).
  await salvar(dados({ variacoes: vars([{ altura_mm: 11 }, {}, { peso_g: 3 }]) }))
  expect((await ler()).map((x) => x.detalhes)).toEqual([{ altura_mm: 11 }, {}, { peso_g: 3 }])
  // Variação nova sem o campo nasce com {}.
  await salvar(dados({ variacoes: [...vars(null), { atributos: [at('Cor', 'Safira'), at('Tamanho', 'GG')] }] }))
  expect((await ler()).map((x) => x.detalhes)).toEqual([{ altura_mm: 11 }, {}, { peso_g: 3 }, {}])
  // Chave desconhecida, número ruim, pedra desconhecida e formato errado: recusados, e nada muda.
  await recusa(() => salvar(dados({ variacoes: vars([{ cor_do_fio: 'azul' }, {}, {}]) })), /Detalhe técnico desconhecido: cor_do_fio/)
  await recusa(() => salvar(dados({ variacoes: vars([{ altura_mm: 0 }, {}, {}]) })), /"altura_mm" precisa ser um número maior que zero/)
  await recusa(() => salvar(dados({ variacoes: vars([{ pedras: ['Rubi'] }, {}, {}]) })), /Pedra desconhecida: Rubi/)
  await recusa(() => salvar(dados({ variacoes: vars([[1], {}, {}]) })), /precisam ser um objeto/)
  expect((await ler()).map((x) => x.detalhes)).toEqual([{ altura_mm: 11 }, {}, { peso_g: 3 }, {}])
  // `detalhes` é a última coluna da view e a coluna só aceita objeto.
  const cols = (await db.query("select column_name from information_schema.columns where table_name='v_cadastro_variacoes' order by ordinal_position")).rows.map((c) => c.column_name)
  expect(cols.at(-3)).toBe('detalhes')
  expect(cols.at(-4)).toBe('atributos')
  await recusa(() => comoDono("update cadastro_variacoes set detalhes='[]'::jsonb where produto_id=$1", [id]), /check/)
})

test('detalhes por variação na peça por pedra: cada variação grava a pedra dela (nova pedra da mesma peça vale)', async () => {
  await ana()
  const id = randomUUID()
  const at = (grupo, valor, codigo) => ({ grupo, valor, codigo })
  await salvar(produto({ id, codigo: 'PD1', variacoes: [
    { atributos: [at('Pedra', 'Ametista'), at('Tamanho', 'N°14')], detalhes: { pedras: ['Ametista'], largura_aro_mm: 2 } },
    { atributos: [at('Pedra', 'Zircônia'), at('Tamanho', 'N°14')], detalhes: { pedras: ['Zircônia'], largura_aro_mm: 2 } },
    { atributos: [at('Pedra', 'Turmalina rosa', 'TUR'), at('Tamanho', 'N°14')], detalhes: { pedras: ['Turmalina rosa'], largura_aro_mm: 2 } }] }))
  const v = (await db.query('select codigo, detalhes from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  expect(v.map((x) => x.detalhes.pedras)).toEqual([['Ametista'], ['Zircônia'], ['Turmalina rosa']])
  expect(v.map((x) => x.detalhes.largura_aro_mm)).toEqual([2, 2, 2])
})

test('código próprio por variação: vale no lugar do montado, fica marcado, é único, tem formato e não é o do pai; sem o campo, a regra de antes', async () => {
  await ana()
  const id = randomUUID()
  const at = (grupo, valor) => ({ grupo, valor })
  const cores = (...codigos) => ['Cristal', 'Citrino', 'Rubi'].map((cor, i) => ({ atributos: [at('Cor', cor)], ...(codigos[i] ? { codigo: codigos[i] } : {}) }))
  const ler = async () => (await db.query('select codigo, codigo_proprio, cor, codigo_cor from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  // Cada cor com o código que o fornecedor deu (minúsculas e espaços são ajustados; o pai fica como está).
  await salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('BRP0091C', ' brp0091a ', 'brp0091r') }))
  expect(await ler()).toEqual([
    { codigo: 'BRP0091C', codigo_proprio: true, cor: 'Cristal', codigo_cor: 'CR' },
    { codigo: 'BRP0091A', codigo_proprio: true, cor: 'Citrino', codigo_cor: 'CT' },
    { codigo: 'BRP0091R', codigo_proprio: true, cor: 'Rubi', codigo_cor: 'RU' }])
  // Só uma com código próprio: as outras mantêm o montado (pai-SIGLA) e ficam sem a marca. Editar o mesmo produto troca o código.
  await salvar(produto({ id, codigo: 'BRP0091', variacoes: cores(null, 'BRP0091A', null) }))
  expect((await ler()).map((x) => [x.codigo, x.codigo_proprio])).toEqual([['BRP0091-CR', false], ['BRP0091A', true], ['BRP0091-RU', false]])
  // Sem o campo em nenhuma: tudo como antes.
  await salvar(produto({ id, codigo: 'BRP0091', variacoes: cores() }))
  expect((await ler()).map((x) => [x.codigo, x.codigo_proprio])).toEqual([['BRP0091-CR', false], ['BRP0091-CT', false], ['BRP0091-RU', false]])
  // Recusas (nada muda): formato, curto, longo, igual ao pai, repetido entre variações, igual ao montado de outra, e de outro produto.
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('BRP 0091A') })), /só aceita letras, números e hífen, de 2 a 40/)
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('A') })), /de 2 a 40 caracteres/)
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('B'.repeat(41)) })), /de 2 a 40 caracteres/)
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('brp0091') })), /não pode ser igual ao do produto \(BRP0091\)/)
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('BRP0091A', 'BRP0091A') })), /BRP0091A foi usado em mais de uma variação/)
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('BRP0091-CT') })), /BRP0091-CT aparece mais de uma vez/)
  expect((await ler()).map((x) => x.codigo)).toEqual(['BRP0091-CR', 'BRP0091-CT', 'BRP0091-RU'])
  await salvar(produto({ codigo: 'OUTRO1', variacoes: [{ atributos: [at('Cor', 'Safira')], codigo: 'OUTRO1B' }] }))
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('OUTRO1B') })), /OUTRO1B já está cadastrado no produto/)
  await recusa(() => salvar(produto({ id, codigo: 'BRP0091', variacoes: cores('OUTRO1') })), /OUTRO1 já é de outro produto/)
  expect((await ler()).map((x) => x.codigo)).toEqual(['BRP0091-CR', 'BRP0091-CT', 'BRP0091-RU'])
})

test('fotos por variação: até 3 caminhos do próprio produto; sem o campo mantém; recusa de outro produto, repetida e a quarta', async () => {
  await ana()
  const id = randomUUID()
  const at = (grupo, valor) => ({ grupo, valor })
  const cor = (valor, referencias) => ({ atributos: [at('Cor', valor)], ...(referencias ? { referencias } : {}) })
  const ler = async () => (await db.query('select codigo, referencias from v_cadastro_variacoes where produto_id=$1 order by ordem', [id])).rows
  await salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal', refs(id, 3, 'c')), cor('Rubi', refs(id, 2, 'r')), cor('Safira')] }))
  expect((await ler()).map((x) => x.referencias)).toEqual([refs(id, 3, 'c'), refs(id, 2, 'r'), []])
  // Sem o campo, a variação que já existe mantém as fotos; com [] ela perde.
  await salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal'), cor('Rubi', []), cor('Safira')] }))
  expect((await ler()).map((x) => x.referencias)).toEqual([refs(id, 3, 'c'), [], []])
  // Recusas: pasta de outro produto, subir de pasta, vazia, repetida, quarta foto, formato errado.
  await recusa(() => salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal', refs(randomUUID(), 1))] })), /foto da variação 1 precisa começar por cadastro/)
  await recusa(() => salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal', [`cadastro/${id}/../x.jpg`])] })), /precisa começar por cadastro/)
  await recusa(() => salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal'), cor('Rubi', [' '])] })), /foto da variação 2 precisa começar/)
  await recusa(() => salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal', [`cadastro/${id}/a.jpg`, `cadastro/${id}/a.jpg`])] })), /Foto repetida na variação 1/)
  await recusa(() => salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal', refs(id, 4))] })), /no máximo 3 fotos/)
  await recusa(() => salvar(produto({ id, codigo: 'FV1', referencias: [], variacoes: [cor('Cristal', 'x')] })), /Fotos da variação 1 inválidas/)
  expect((await ler()).map((x) => x.referencias)).toEqual([refs(id, 3, 'c'), [], []])
})

// ---------------------------------------------------------------------------
// Números da lista: cadastro_resumo (migration 20261213120000)
// ---------------------------------------------------------------------------
const pedra = (nome) => at('Pedra', nome)
const resumo = async () => (await one('select cadastro_resumo() as r')).r
const salvarGrade = (codigo, categoria, linhas, extra = {}) => salvar(produto({ codigo, categoria, nome: `Peça ${codigo}`, variacoes: linhas.map((atributos) => ({ atributos })), ...extra }))
const porCategoria = (r, c) => r.por_categoria.find((x) => x.categoria === c)

test('resumo: anel com 3 pedras x 5 números = 3 variantes; anel só com números = 1; pingente com 3 pedras = 3; peça sem variação = 1', async () => {
  await gestor()
  const pedras = ['Jaspe', 'Apatita', 'Malaquita']
  const numeros = ['N°14', 'N°16', 'N°18', 'N°20', 'N°22']
  await salvarGrade('RS1', 'ANEL', pedras.flatMap((p) => numeros.map((n) => [pedra(p), at('Tamanho', n)])))
  await salvarGrade('RS2', 'ANEL', numeros.map((n) => [at('Tamanho', n)]))
  await salvarGrade('RS3', 'PINGENTE', pedras.map((p) => [pedra(p)]))
  await salvarGrade('RS4', 'BRINCO', [[]])
  const r = await resumo()
  expect(r.produtos).toBe(4)
  expect(r.variantes).toBe(3 + 1 + 3 + 1)
  expect(porCategoria(r, 'ANEL')).toEqual({ categoria: 'ANEL', produtos: 2, variantes: 4 })
  expect(porCategoria(r, 'PINGENTE')).toEqual({ categoria: 'PINGENTE', produtos: 1, variantes: 3 })
  expect(porCategoria(r, 'BRINCO')).toEqual({ categoria: 'BRINCO', produtos: 1, variantes: 1 })
  expect(r.por_categoria.map((c) => c.categoria)).toEqual(['ANEL', 'BRINCO', 'PINGENTE']) // só as que têm produto
})

test('resumo: Tamanho só é ignorado no anel (em outra peça conta); produto excluído e variação tirada não contam', async () => {
  await gestor()
  await salvarGrade('RT1', 'COLAR', ['40cm', '45cm', '50cm'].map((t) => [at('Tamanho', t)]))
  const id = await salvarGrade('RT2', 'PINGENTE', ['Jaspe', 'Apatita'].map((p) => [pedra(p)]))
  const morto = await salvarGrade('RT3', 'ANEL', ['Jaspe', 'Apatita'].map((p) => [pedra(p)]))
  expect(await resumo()).toMatchObject({ produtos: 3, variantes: 3 + 2 + 2 })
  await one('select cadastro_excluir($1)', [morto])
  expect(await resumo()).toMatchObject({ produtos: 2, variantes: 3 + 2 })
  // Tira a variação Rubi do pingente (salvar de novo só com Jaspe): a excluída não conta.
  await salvarGrade('RT2', 'PINGENTE', [[pedra('Jaspe')]], { id })
  expect(await resumo()).toMatchObject({ produtos: 2, variantes: 3 + 1 })
})

test('resumo: toda a equipe vê por_pessoa (ordem decrescente, hoje no fuso de São Paulo)', async () => {
  await ana()
  await salvarGrade('RP1', 'ANEL', [[pedra('Jaspe'), at('Tamanho', 'N°14')], [pedra('Apatita'), at('Tamanho', 'N°14')]])
  await salvarGrade('RP2', 'BRINCO', [[]])
  await bia()
  await salvarGrade('RP3', 'COLAR', [[]])
  await db.exec('reset role')
  // Um dos produtos da Ana é antigo (3 dias atrás, em qualquer fuso): não conta em "hoje".
  await db.exec(`update cadastro_produtos set criado_em = now() - interval '3 days' where codigo = 'RP2'`)
  await ana()
  const comoFunc = await resumo()
  expect(comoFunc.por_pessoa.map((x) => [x.nome, x.produtos])).toEqual([['ana', 2], ['bia', 1]])
  expect(comoFunc).toMatchObject({ produtos: 3, variantes: 2 + 1 + 1 })
  await gestor()
  const r = await resumo()
  expect(r.por_pessoa.map((x) => [x.nome, x.produtos, x.variantes, x.hoje])).toEqual([['ana', 2, 3, 1], ['bia', 1, 1, 1]])
  expect(r.por_pessoa[0].membro_id).toBe((await one("select id from equipe where email='ana@arvenne.test'")).id)
})

test('resumo: anônimo não executa; sem produto devolve zeros e listas vazias', async () => {
  await db.exec('reset role')
  await db.exec('set local role anon')
  await recusa(() => one('select cadastro_resumo()'), /permission denied/)
  await db.exec('reset role')
  await gestor()
  expect(await resumo()).toEqual({ produtos: 0, variantes: 0, por_categoria: [], por_pessoa: [] })
})

test('volume: cadastro_resumo com 2.000 produtos e 10.000 variações responde em poucos ms (tempo no log)', async () => {
  await db.exec('reset role')
  await db.exec(`insert into equipe (nome, email, papel) values ('Vol3', 'vol3@arvenne.test', 'funcionaria'), ('Vol4', 'vol4@arvenne.test', 'funcionaria')`)
  await db.exec(`insert into cadastro_produtos (codigo, nome, categoria, multiplicador, situacao, criado_por, criado_em)
    select 'P' || n, 'Produto ' || n, (array['ANEL','BRINCO','COLAR','PINGENTE'])[1 + n % 4], 10, 'rascunho',
           (select id from equipe where email = case when n % 3 = 0 then 'vol3@arvenne.test' else 'vol4@arvenne.test' end), now() - (n || ' minutes')::interval
      from generate_series(1, 2000) n`)
  await db.exec(`insert into cadastro_variacoes (produto_id, codigo, ordem, atributos)
    select p.id, p.codigo || '-' || k, k, jsonb_build_array(jsonb_build_object('grupo', 'Pedra', 'valor', 'P' || (k % 2), 'codigo', 'X'),
                                                           jsonb_build_object('grupo', 'Tamanho', 'valor', 'N°' || k, 'codigo', ''))
      from cadastro_produtos p cross join generate_series(1, 5) k`)
  await db.exec('analyze cadastro_produtos; analyze cadastro_variacoes')
  await gestor()
  await resumo() // aquece
  const tempos = []
  for (let i = 0; i < 5; i++) { const t = performance.now(); await resumo(); tempos.push(performance.now() - t) }
  const r = await resumo()
  console.log(`cadastro_resumo (2.000 produtos, 10.000 variações): ${tempos.map((x) => x.toFixed(0)).join(', ')} ms`)
  expect(r.produtos).toBe(2000)
  // 500 anéis: tamanho ignorado, sobram 2 pedras = 2 cada; os outros 1.500 contam as 5 variações (pedra x tamanho) = 5 cada.
  expect(r.variantes).toBe(500 * 2 + 1500 * 5)
  expect(Math.min(...tempos)).toBeLessThan(150)
})

// ---------------------------------------------------------------------------
// Rascunhos do cadastro (migration 20261213130000): "Rascunho" guarda o formulário sem exigir nada
// ---------------------------------------------------------------------------
const rascunhar = (id, dados = {}) => one('select cadastro_rascunho_salvar($1, $2::jsonb)', [id, JSON.stringify({ codigo: 'rx1', nome: 'Anel em obra', ...dados })])
const rascunhos = async () => (await db.query('select id, codigo, nome, criado_por from cadastro_rascunhos order by criado_em')).rows
const eu = async (email) => (await one('select id from equipe where email=$1', [email])).id

test('rascunho: grava só com o que tiver (código em maiúscula, nome), atualiza no mesmo id e guarda o JSON inteiro', async () => {
  await ana()
  const id = randomUUID()
  await one('select cadastro_rascunho_salvar($1, $2::jsonb)', [id, JSON.stringify({ codigo: ' bx9 ', fotos: ['cadastro/x/a.jpg', null, null] })])
  expect(await rascunhos()).toEqual([{ id, codigo: 'BX9', nome: null, criado_por: await eu('ana@arvenne.test') }])
  await rascunhar(id, { codigo: 'bx9', nome: 'Brinco', grade: { grupos: [], removidas: [] } })
  const r = await one('select * from cadastro_rascunhos where id=$1', [id])
  expect(r).toMatchObject({ codigo: 'BX9', nome: 'Brinco', excluido_em: null })
  expect(r.dados.grade).toEqual({ grupos: [], removidas: [] })
  expect((await rascunhos())).toHaveLength(1)
  await recusa(() => one("select cadastro_rascunho_salvar($1, '[]'::jsonb)", [randomUUID()]), /formato inválido/)
})

test('rascunho: a funcionária só vê e mexe nos próprios; o gestor vê todos (e edita sem trocar o dono); descartar só esconde', async () => {
  await ana()
  const daAna = randomUUID()
  await rascunhar(daAna, { codigo: 'a1' })
  await bia()
  const daBia = randomUUID()
  await rascunhar(daBia, { codigo: 'b1' })
  expect((await rascunhos()).map((r) => r.codigo)).toEqual(['B1'])
  // Bia não grava por cima, não descarta e não muda direto o rascunho da Ana.
  await recusa(() => rascunhar(daAna, { codigo: 'hack' }), /row-level security|já foi salvo|violates/)
  await recusa(() => one('select cadastro_rascunho_descartar($1)', [daAna]), /não encontrado/)
  expect((await db.query("update cadastro_rascunhos set nome='Hack' where id=$1 returning id", [daAna])).rows).toHaveLength(0)
  await gestor()
  expect((await rascunhos()).map((r) => r.codigo).sort()).toEqual(['A1', 'B1'])
  await rascunhar(daAna, { codigo: 'a1', nome: 'Ajustado pelo gestor' })
  expect(await one('select nome, criado_por from cadastro_rascunhos where id=$1', [daAna])).toEqual({ nome: 'Ajustado pelo gestor', criado_por: await eu('ana@arvenne.test') })
  await one('select cadastro_rascunho_descartar($1)', [daBia])
  expect((await rascunhos()).map((r) => r.codigo)).toEqual(['A1'])
  await db.exec('reset role')
  expect((await one('select excluido_em is not null as ok from cadastro_rascunhos where id=$1', [daBia])).ok).toBe(true) // some, mas fica no banco
  await ana()
  await one('select cadastro_rascunho_descartar($1)', [daAna]) // a dona descarta o dela
  expect(await rascunhos()).toEqual([])
  await recusa(() => one('select cadastro_rascunho_descartar($1)', [daAna]), /não encontrado/)
})

test('rascunho: anon nada; sem DELETE nem para o gestor; login sem cadastro no Time não vê nem grava', async () => {
  await ana()
  await rascunhar(randomUUID())
  await gestor()
  await recusa(() => one('delete from cadastro_rascunhos'), /permission denied/)
  await ana()
  await recusa(() => one('delete from cadastro_rascunhos'), /permission denied/)
  await db.exec('reset role')
  await db.exec('set local role anon')
  await recusa(() => one('select * from cadastro_rascunhos'), /permission denied/)
  await recusa(() => one("select cadastro_rascunho_salvar(gen_random_uuid(), '{}'::jsonb)"), /permission denied/)
  await recusa(() => one("select cadastro_rascunho_descartar(gen_random_uuid())"), /permission denied/)
  await recusa(() => one("select cadastro_codigo_em_rascunho('X')"), /permission denied/)
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'estranha@fora.test', role: 'authenticated' })}',true); set local role authenticated`)
  expect((await one('select count(*)::int as n from cadastro_rascunhos')).n).toBe(0)
  await recusa(() => rascunhar(randomUUID()), /Só a equipe/)
  expect(await one("select cadastro_codigo_em_rascunho('RX1') as n")).toEqual({ n: null })
  await db.exec('reset role')
})

test('rascunho: salvar o produto pronto com o mesmo id esconde o rascunho (na mesma transação); com outro id não mexe', async () => {
  await ana()
  const id = randomUUID()
  const outro = randomUUID()
  await rascunhar(id, { codigo: 'brp178' })
  await rascunhar(outro, { codigo: 'zz1' })
  expect(await rascunhos()).toHaveLength(2)
  await salvar(produto({ id }))
  expect((await rascunhos()).map((r) => r.id)).toEqual([outro])
  await db.exec('reset role')
  expect((await one('select excluido_em is not null as ok from cadastro_rascunhos where id=$1', [id])).ok).toBe(true)
  await ana()
  // O produto já existe: o rascunho com esse id não volta.
  await recusa(() => rascunhar(id), /já foi salvo/)
  expect((await rascunhos()).map((r) => r.id)).toEqual([outro])
})

test('rascunho: não entra em cadastro_resumo nem nas views do catálogo e não reserva o código', async () => {
  await gestor()
  await rascunhar(randomUUID(), { codigo: 'brp178' })
  expect(await resumo()).toEqual({ produtos: 0, variantes: 0, por_categoria: [], por_pessoa: [] })
  expect((await one('select count(*)::int as n from v_cadastro_produtos')).n).toBe(0)
  await salvar(produto()) // o mesmo código sai como produto: o rascunho não trava
  expect(await resumo()).toMatchObject({ produtos: 1 })
})

test('cadastro_codigo_em_rascunho: devolve o nome de quem tem o código no rascunho (igual sem maiúscula), ignora o próprio id e os descartados', async () => {
  await ana()
  const id = randomUUID()
  await rascunhar(id, { codigo: 'brp178' })
  await bia()
  const nome = async (c, ignorar = null) => (await one('select cadastro_codigo_em_rascunho($1, $2) as n', [c, ignorar])).n
  expect(await nome('BRP178')).toBe('ana') // a Bia não vê o rascunho da Ana, mas é avisada de quem é
  expect(await nome(' brp178 ')).toBe('ana')
  expect(await nome('BRP179')).toBeNull()
  expect(await nome('')).toBeNull()
  expect((await rascunhos())).toEqual([])
  await ana()
  expect(await nome('BRP178', id)).toBeNull() // o próprio rascunho não conta
  await one('select cadastro_rascunho_descartar($1)', [id])
  await bia()
  expect(await nome('BRP178')).toBeNull()
})
