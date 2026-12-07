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

const REFS = ['ref/a1.jpg', 'ref/a2.jpg', 'ref/a3.jpg']
const tamanhos = ['N°14', 'N°16', 'N°18']
const produto = (extra = {}) => ({
  codigo: 'brp178', nome: 'Anel Aro Liso', categoria: 'ANEL', multiplicador: 10, referencias: REFS,
  variacoes: [{ cor: 'Prata', codigo_cor: 'brp178r' }, { cor: 'Dourado', codigo_cor: 'brp178d' }]
    .flatMap((c) => tamanhos.map((tamanho) => ({ ...c, tamanho }))),
  ...extra,
})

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
  expect(fotos).toEqual(REFS.map((caminho, ordem) => ({ caminho, tipo: 'referencia', ordem })))
})

test('salvar: com 3 referências vai para aguardando_foto, com menos fica rascunho; produto sem cor nem tamanho usa o código do pai', async () => {
  await ana()
  const a = await salvar(produto({ codigo: 'A-3' }))
  const b = await salvar(produto({ codigo: 'B-2', referencias: REFS.slice(0, 2), variacoes: [{}] }))
  const c = await salvar(produto({ codigo: 'C-0', referencias: undefined, variacoes: [{}] }))
  const sit = async (id) => (await one('select situacao from cadastro_produtos where id=$1', [id])).situacao
  expect([await sit(a), await sit(b), await sit(c)]).toEqual(['aguardando_foto', 'rascunho', 'rascunho'])
  expect((await one('select codigo from cadastro_variacoes where produto_id=$1', [b])).codigo).toBe('B-2')
  // Editar acrescentando a terceira referência muda para aguardando_foto.
  await salvar({ ...produto({ codigo: 'B-2', referencias: REFS, variacoes: [{}] }), id: b })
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
  await recusa(() => salvar(produto({ referencias: ['ok.jpg', ' '] })), /referência inválida/)
  await recusa(() => salvar(produto({ id: '00000000-0000-4000-8000-000000000000' })), /não encontrado/)
  expect(Number((await one("select count(*) as n from cadastro_produtos")).n)).toBe(0)
})

test('editar: outra funcionária não edita; quem criou e o gestor editam; depois de aprovado só o gestor', async () => {
  await ana()
  const id = await salvar(produto())
  await bia()
  await recusa(() => salvar({ ...produto({ nome: 'Da Bia' }), id }), /Só quem cadastrou/)
  await ana()
  await salvar({ ...produto({ nome: 'Da Ana' }), id })
  expect((await one('select nome from cadastro_produtos where id=$1', [id])).nome).toBe('Da Ana')
  await gestor()
  await salvar({ ...produto({ nome: 'Do gestor' }), id })
  const p = await one('select nome, criado_por from cadastro_produtos where id=$1', [id])
  expect(p.nome).toBe('Do gestor')
  expect(p.criado_por).toBe((await one("select id from equipe where email='ana@arvenne.test'")).id) // quem criou continua sendo a Ana

  await comoDono("update cadastro_produtos set situacao='aprovado' where id=$1", [id])
  await ana()
  await recusa(() => salvar({ ...produto({ nome: 'Tarde demais' }), id }), /antes de ele ser aprovado/)
  await gestor()
  await salvar({ ...produto({ nome: 'Gestor ainda pode' }), id })
  expect(await one('select nome, situacao from cadastro_produtos where id=$1', [id])).toEqual({ nome: 'Gestor ainda pode', situacao: 'aprovado' })
})

test('editar: troca as variações (as antigas ficam excluídas, sem apagar) e só mexe nas referências se mudaram', async () => {
  await ana()
  const id = await salvar(produto())
  const refs = async () => (await db.query("select id from cadastro_fotos where produto_id=$1 and tipo='referencia' and excluido_em is null order by ordem", [id])).rows.map((x) => x.id)
  const antes = await refs()
  await comoDono("insert into cadastro_fotos(produto_id,tipo,caminho,situacao) values ($1,'ia','ia/1.png','pronta')", [id])
  await comoDono("update cadastro_produtos set situacao='foto_pronta' where id=$1", [id])
  await ana()
  // Mesmas referências: foto pronta e as fotos de referência continuam como estavam.
  await salvar({ ...produto({ variacoes: [{ cor: 'Prata', codigo_cor: 'brp178r', tamanho: 'N°14' }] }), id })
  expect(await refs()).toEqual(antes)
  expect((await one('select situacao from cadastro_produtos where id=$1', [id])).situacao).toBe('foto_pronta')
  expect((await one('select count(*)::int as n from cadastro_variacoes where produto_id=$1 and excluido_em is null', [id])).n).toBe(1)
  expect((await comoDono('select count(*)::int as n from cadastro_variacoes where produto_id=$1', [id])).rows[0].n).toBe(7)
  // Referências diferentes: as antigas são marcadas, a foto pronta deixa de valer e volta a aguardar.
  await ana()
  await salvar({ ...produto({ referencias: ['novo/1.jpg', 'novo/2.jpg', 'novo/3.jpg', 'novo/4.jpg'] }), id })
  expect((await refs()).length).toBe(4)
  expect((await one('select situacao from cadastro_produtos where id=$1', [id])).situacao).toBe('aguardando_foto')
  expect((await comoDono("select count(*)::int as n from cadastro_fotos where produto_id=$1 and tipo='referencia' and excluido_em is not null", [id])).rows[0].n).toBe(3)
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
