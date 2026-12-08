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
  await salvar(produto({ id, grade_cor: 'Pedra', detalhes: { pedra: 'Zircônia', peso_g: 2.5 } }))
  await salvar(produto({ id, nome: 'Só o nome mudou' }))
  expect(await one('select grade_cor, detalhes from v_cadastro_produtos where id=$1', [id])).toEqual({ grade_cor: 'Pedra', detalhes: { pedra: 'Zircônia', peso_g: 2.5 } })
  await salvar(produto({ id, grade_cor: 'Cor', detalhes: {} }))
  expect(await one('select grade_cor, detalhes from v_cadastro_produtos where id=$1', [id])).toEqual({ grade_cor: 'Cor', detalhes: {} })
  await recusa(() => salvar(produto({ id, grade_cor: 'Material' })), /por cor ou por pedra/)
  // As duas views terminam com as colunas novas (create or replace não reordena as antigas).
  const cols = async (v) => (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position", [v])).rows.map((r) => r.column_name)
  expect((await cols('v_cadastro_produtos')).slice(-3)).toEqual(['nome_grade', 'grade_cor', 'detalhes'])
  expect((await cols('v_cadastro_variacoes')).slice(-2)).toEqual(['multiplicador', 'multiplicador_proprio'])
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
    pedra: 'Zircônia', fecho: 'Tarraxa', peso_g: 3.25, tamanho_pedra_mm: 4.5, largura_aro_mm: 2, ajustavel: true,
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

test('cadastro_cores: 31 de partida (16 pedras e 15 cores), siglas e nomes únicos; a equipe lê, só o gestor escreve, ninguém apaga', async () => {
  await ana()
  const t = await one('select count(*)::int as n, count(*) filter (where pedra)::int as pedras, count(distinct sigla)::int as siglas from cadastro_cores')
  expect(t).toEqual({ n: 31, pedras: 16, siglas: 31 })
  expect((await db.query("select nome, sigla, pedra from cadastro_cores where nome in ('Rosa bebê','Quartzo rosa','Vermelho') order by nome")).rows).toEqual([
    { nome: 'Quartzo rosa', sigla: 'QR', pedra: true }, { nome: 'Rosa bebê', sigla: 'RB', pedra: false }, { nome: 'Vermelho', sigla: 'VM', pedra: false }])
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Ouro', 'OU')"), /row-level security/)
  expect((await db.query("update cadastro_cores set ativo=false where sigla='AZ' returning id")).rows).toHaveLength(0)
  await recusa(() => one('delete from cadastro_cores'), /permission denied/)
  await gestor()
  await one("insert into cadastro_cores(nome, sigla) values ('Ouro', 'OU')")
  expect((await db.query("update cadastro_cores set ordem=99 where sigla='OU' returning id")).rows).toHaveLength(1)
  await recusa(() => one('delete from cadastro_cores'), /permission denied/)
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('ouro', 'OO')"), /duplicate key/)        // nome igual
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Ourô', 'OU')"), /duplicate key/)        // sigla igual
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Cobre', 'cb')"), /check/)               // sigla em minúscula
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Cobre', 'COB')"), /check/)              // 3 letras
  await recusa(() => one("insert into cadastro_cores(nome, sigla) values ('Rosa Bebe', 'XX')"), /duplicate key/)   // sem diferenciar acento nem maiúscula
  await db.exec('reset role')
  await db.exec('set local role anon')
  await recusa(() => one('select * from cadastro_cores'), /permission denied/)
  await recusa(() => one("select cadastro_previa('{}'::jsonb)"), /permission denied/)
  await recusa(() => one("select cadastro_sem_acento('a')"), /permission denied/)
  await recusa(() => one("select cadastro_detalhes_limpar('{}'::jsonb)"), /permission denied/)
  await db.exec('reset role')
})

test('cadastro_previa: sugere pai + "-" + sigla (AN3543-VM, AN3543-VM-14); cor fora da lista fica sem sugestão; a chave é a de chaveVariacao', async () => {
  await ana()
  const p = await previa({ codigo: 'an3543', categoria: 'ANEL', variacoes: [
    { cor: 'Vermelho', codigo_cor: 'AN3543-VM', tamanho: 'N°14' },
    { cor: ' vermelho ', codigo_cor: 'AN3543-VM', tamanho: 'N°16' },
    { cor: 'ROSA BEBE', codigo_cor: '', tamanho: 'N°14' },
    { cor: 'Dourado', codigo_cor: '', tamanho: 'N°14' },
    { cor: 'Dourado', codigo_cor: 'AN3543-OU', tamanho: '' },
    { tamanho: 'Nº 18' },
  ] })
  expect(p.cores).toEqual([
    { cor: 'Vermelho', codigo_sugerido: 'AN3543-VM' },
    { cor: 'ROSA BEBE', codigo_sugerido: 'AN3543-RB' },
    { cor: 'Dourado', codigo_sugerido: null },
  ])
  expect(p.variacoes).toEqual([
    { chave: 'vermelho|an3543-vm|n°14', codigo: 'AN3543-VM-14' },
    { chave: 'vermelho|an3543-vm|n°16', codigo: 'AN3543-VM-16' },
    { chave: 'rosa bebe||n°14', codigo: 'AN3543-RB-14' },        // código da cor vazio: usa o sugerido
    { chave: 'dourado||n°14', codigo: null },                    // cor fora da lista e sem código: sem código
    { chave: 'dourado|an3543-ou|', codigo: 'AN3543-OU' },        // a moça escreveu o código da cor: vale o dela
    { chave: '||nº 18', codigo: 'AN3543-18' },
  ])
  // A prévia usa a mesma regra do salvar: salvando o que ela mostrou, os códigos gravados são os mesmos.
  const id = await salvar({ id: randomUUID(), codigo: 'an3543', nome: 'Anel', categoria: 'ANEL', multiplicador: 10, variacoes: [
    { cor: 'Vermelho', codigo_cor: p.cores[0].codigo_sugerido, tamanho: 'N°14' }, { cor: 'Rosa bebê', codigo_cor: 'AN3543-RB', tamanho: 'N°14' }] })
  expect((await vendas(id)).map((x) => x.codigo)).toEqual(['AN3543-VM-14', 'AN3543-RB-14'])
  // Sem tamanho: o código é só o da cor; conjunto usa -S/-40/-45.
  expect((await previa({ codigo: 'ts1', categoria: 'CONJUNTO', variacoes: [{ cor: 'Prata', tamanho: 'Sem Corrente' }, { cor: 'Prata', tamanho: 'V12 40CM' }, { cor: 'Prata' }] })).variacoes.map((x) => x.codigo))
    .toEqual(['TS1-PR-S', 'TS1-PR-40', 'TS1-PR'])
})

test('cadastro_previa: casos de borda (sem código do pai, entrada torta, cor desativada) e não grava nada', async () => {
  await ana()
  expect(await previa({ codigo: '', categoria: 'ANEL', variacoes: [{ cor: 'Azul', tamanho: 'N°14' }, { tamanho: 'N°14' }, { cor: 'Azul', codigo_cor: 'X1', tamanho: 'N°16' }] }))
    .toEqual({ cores: [{ cor: 'Azul', codigo_sugerido: null }], variacoes: [
      { chave: 'azul||n°14', codigo: null }, { chave: '||n°14', codigo: null }, { chave: 'azul|x1|n°16', codigo: 'X1-16' }] })
  expect(await previa({})).toEqual({ cores: [], variacoes: [] })
  expect(await previa({ codigo: 'A', variacoes: 'não é lista' })).toEqual({ cores: [], variacoes: [] })
  expect(await previa({ codigo: 'A', variacoes: [1, null, 'x', { cor: 'Azul' }] })).toEqual({ cores: [{ cor: 'Azul', codigo_sugerido: 'A-AZ' }], variacoes: [{ chave: 'azul||', codigo: 'A-AZ' }] })
  expect((await one("select cadastro_previa('[]'::jsonb) as p")).p).toEqual({ cores: [], variacoes: [] })
  expect((await one("select cadastro_previa('null'::jsonb) as p")).p).toEqual({ cores: [], variacoes: [] })
  // Cor desativada pelo gestor deixa de ser sugerida.
  await comoDono("update cadastro_cores set ativo=false where sigla='AZ'")
  await ana()
  expect((await previa({ codigo: 'A', variacoes: [{ cor: 'Azul' }] })).cores).toEqual([{ cor: 'Azul', codigo_sugerido: null }])
  expect((await one('select count(*)::int as n from cadastro_produtos')).n).toBe(0)
  const f = await one("select provolatile, prosecdef from pg_proc where proname='cadastro_previa'")
  expect(f).toEqual({ provolatile: 's', prosecdef: false }) // stable e security invoker
})

test('cadastro_previa: só para quem é da equipe (login sem cadastro no Time é recusado)', async () => {
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'estranha@fora.test', role: 'authenticated' })}',true); set local role authenticated`)
  await recusa(() => previa({ codigo: 'A', variacoes: [{ cor: 'Azul' }] }), /Só a equipe/)
  await db.exec('reset role')
  await bia()
  expect((await previa({ codigo: 'A', variacoes: [{ cor: 'Azul' }] })).cores).toEqual([{ cor: 'Azul', codigo_sugerido: 'A-AZ' }])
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
