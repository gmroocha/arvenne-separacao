import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { db, one } from './suporte.mjs'
import { recusa, entrarComo } from './fixtures.mjs'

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
