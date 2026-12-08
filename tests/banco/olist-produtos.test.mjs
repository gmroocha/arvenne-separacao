import { expect, test } from 'vitest'
import { db, one } from './suporte.mjs'
import { entrarComo, recusa } from './fixtures.mjs'

// Conferência na Olist pela tabela local (20261211100000): exato, família "XXX-", permissões e desempenho.
const dono = async (sql, args = []) => { await db.exec('reset role'); return db.query(sql, args) }
async function semear(linhas, sincronizadoEm = '2026-12-11 10:00:00+00') {
  await dono('update olist_sincronizacao set ultima_em = $1, total = $2', [sincronizadoEm, linhas.length])
  for (const [codigo, extra] of linhas)
    await dono(`insert into olist_produtos (codigo, codigo_original, nome, situacao, tipo, id_olist, sumiu_em) values (upper(btrim($1)), $1, $2, $3, $4, '9', $5)`,
      [codigo, extra?.nome ?? '', extra?.situacao ?? 'A', extra?.tipo ?? 'N', extra?.sumiu ?? null])
}
const conferir = async (codigos, familias = []) => (await one('select cadastro_olist_conferir($1::text[], $2::text[]) r', [codigos, familias])).r
const codigos = (r) => r.encontrados.map((p) => p.codigo)

test('exato: pai, variação e inativo; ignora maiúsculas e espaços; parte do código não conta', async () => {
  await semear([['AN3543', { nome: 'Anel', tipo: 'P' }], ['AN3543-14', { tipo: 'V' }], ['AN35'], ['TESTE-1', { situacao: 'I' }]])
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const r = await conferir([' an3543-14 ', 'teste-1', 'AN354', 'XYZ'])
  expect(codigos(r).sort()).toEqual(['AN3543-14', 'TESTE-1'])
  expect(r.encontrados.find((p) => p.codigo === 'TESTE-1').situacao).toBe('I')
  expect(r.encontrados.every((p) => p.familia === undefined)).toBe(true)
  expect(r.sincronizado_em).toBeTruthy()
})

test('família: código igual ou "XXX-..."; BRP0091F não conta para BRP0091; % e _ não viram curinga', async () => {
  await semear([['BRP0091F'], ['BRP0091-PAI', { tipo: 'P' }], ['BRP0091-AMA'], ['BRP0094-AMA'], ['AB-1'], ['A_-1'], ['A%-X']])
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const r = await conferir([], ['brp0091'])
  expect(codigos(r)).toEqual(['BRP0091-AMA', 'BRP0091-PAI'])
  expect(r.encontrados.every((p) => p.familia === 'BRP0091')).toBe(true)
  expect(codigos(await conferir([], ['BRP009']))).toEqual([])
  expect(codigos(await conferir([], ['A_']))).toEqual(['A_-1']) // "_" é letra, não coringa (não acha AB-1)
  expect(codigos(await conferir([], ['A%']))).toEqual(['A%-X'])
  // Exato e família juntos: o exato vem sem `familia` e não repete.
  const j = await conferir(['BRP0091-PAI'], ['BRP0091'])
  expect(j.encontrados.map((p) => [p.codigo, p.familia])).toEqual([['BRP0091-PAI', undefined], ['BRP0091-AMA', 'BRP0091']])
})

test('quem sumiu da Olist (sumiu_em) é ignorado, mas a linha continua guardada', async () => {
  await semear([['XA-1', { sumiu: '2026-12-11 09:00:00+00' }], ['XA-2'], ['XB', { sumiu: '2026-12-11 09:00:00+00' }]])
  await entrarComo('ana@arvenne.test', 'funcionaria')
  expect(codigos(await conferir(['XB'], ['XA']))).toEqual(['XA-2'])
  await db.exec('reset role')
  expect(Number((await one('select count(*) n from olist_produtos')).n)).toBe(3)
})

test('permissões: anon nada; funcionária e gestor leem; ninguém do app escreve; login fora da equipe não lê', async () => {
  await semear([['AA-1']])
  await db.exec('set local role anon')
  await recusa(() => one('select cadastro_olist_conferir($1::text[], $2::text[])', [['AA-1'], []]), /permission denied/)
  await recusa(() => one('select * from olist_produtos'), /permission denied/)
  for (const papel of ['funcionaria', 'gestor']) {
    await entrarComo(`${papel}@arvenne.test`, papel)
    expect(codigos(await conferir(['AA-1']))).toEqual(['AA-1'])
    await recusa(() => one("insert into olist_produtos (codigo, codigo_original) values ('ZZ', 'ZZ')"), /permission denied/)
    await recusa(() => one("update olist_produtos set nome = 'x'"), /permission denied/)
    await recusa(() => one('delete from olist_produtos'), /permission denied/)
    await recusa(() => one('update olist_sincronizacao set total = 1'), /permission denied/)
  }
  // Autenticado sem cadastro na equipe: a RLS esconde a tabela.
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'fora@arvenne.test', role: 'authenticated' })}',true); set local role authenticated`)
  expect(codigos(await conferir(['AA-1']))).toEqual([])
  // Quem escreve é o service_role (a função Edge); sem DELETE.
  await db.exec('reset role')
  await db.exec('set local role service_role')
  await db.query("insert into olist_produtos (codigo, codigo_original) values ('ZZ', 'ZZ')")
  await recusa(() => one('delete from olist_produtos'), /permission denied/)
})

test('agendamento: de 10 em 10 min chama a função Edge olist com o x-cron-secret do Vault; sem segredo não chama nada', async () => {
  const jobs = (await dono("select schedule, command from cron.job where jobname = 'olist-sincronizar'")).rows
  expect(jobs).toEqual([{ schedule: '*/10 * * * *', command: 'select public.sincronizar_olist_agendado();' }])
  expect((await one('select sincronizar_olist_agendado() r')).r).toBeNull()
  await dono("insert into vault.decrypted_secrets(name, decrypted_secret) values ('cron_secret', 'segredo-ficticio')")
  expect((await one('select sincronizar_olist_agendado() r')).r).not.toBeNull()
  const c = (await dono('select url, headers, body from net.chamadas')).rows
  expect(c).toHaveLength(1)
  expect(c[0].url).toMatch(/\/functions\/v1\/olist$/)
  expect(c[0].headers['x-cron-secret']).toBe('segredo-ficticio')
  expect(c[0].body).toEqual({ acao: 'sincronizar' })
  const p = await one(`select has_function_privilege('authenticated','public.sincronizar_olist_agendado()','execute') a, has_function_privilege('anon','public.sincronizar_olist_agendado()','execute') n`)
  expect(p).toEqual({ a: false, n: false })
})

test('desempenho: ~3.000 linhas, conferência de 13 códigos e uma família responde em poucos ms', async () => {
  await dono(`insert into olist_produtos (codigo, codigo_original, nome, situacao, tipo, id_olist)
    select 'P' || lpad(g::text, 5, '0') || case when g % 3 = 0 then '-PAI' else '-' || (g % 7) end, 'P' || g, 'Produto ' || g, 'A', 'N', g::text from generate_series(1, 3000) g`)
  await dono('analyze olist_produtos')
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const lista = Array.from({ length: 13 }, (_, i) => `P0000${i}-0`)
  let melhor = Infinity
  for (let i = 0; i < 5; i++) { const t0 = performance.now(); await conferir(lista, ['P00003']); melhor = Math.min(melhor, performance.now() - t0) }
  console.log(`cadastro_olist_conferir (3.000 linhas): ${melhor.toFixed(2)} ms`)
  const vazio = await (async () => { let m = Infinity; for (let i = 0; i < 5; i++) { const t0 = performance.now(); await one('select 1'); m = Math.min(m, performance.now() - t0) } return m })()
  console.log(`ida e volta vazia: ${vazio.toFixed(2)} ms`)
  expect(melhor).toBeLessThan(15) // no PGlite (WASM) até um count(*) das mesmas linhas leva ~1,5 ms; no Postgres real é bem menos
})
