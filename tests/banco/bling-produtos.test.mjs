import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { db, one } from './suporte.mjs'
import { entrarComo, recusa } from './fixtures.mjs'

// Cópia local do Bling + `cadastro_codigo_info` (20261212090000): produto no Bling, Olist (exato + família) e irmãos da mesma base.
const dono = async (sql, args = []) => { await db.exec('reset role'); return db.query(sql, args) }
async function semearBling(linhas, sincronizadoEm = '2026-12-12 10:00:00+00') {
  await dono('update bling_sincronizacao set ultima_em = $1, total = $2', [sincronizadoEm, linhas.length])
  for (const [codigo, extra] of linhas)
    await dono(`insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling, sumiu_em) values (upper(btrim($1)), $1, $2, $3, 'A', '7', $4)`,
      [codigo, extra?.nome ?? `Produto ${codigo}`, extra?.preco ?? 10, extra?.sumiu ?? null])
}
async function semearOlist(linhas, sincronizadoEm = '2026-12-12 10:00:00+00') {
  await dono('update olist_sincronizacao set ultima_em = $1, total = $2', [sincronizadoEm, linhas.length])
  for (const [codigo, extra] of linhas)
    await dono(`insert into olist_produtos (codigo, codigo_original, nome, situacao, tipo, id_olist) values (upper(btrim($1)), $1, $2, 'A', $3, '9')`, [codigo, extra?.nome ?? '', extra?.tipo ?? 'N'])
}
const info = async (codigo) => (await one('select cadastro_codigo_info($1) r', [codigo])).r
const codigos = (lista) => lista.map((p) => p.codigo)

test('codigo_base: a mesma tabela de casos do app (tests/dados/codigoBase.json)', async () => {
  const casos = JSON.parse(readFileSync('tests/dados/codigoBase.json', 'utf8'))
  for (const [entrada, base] of casos) expect((await one('select codigo_base($1) b', [entrada])).b, entrada).toBe(base)
  expect((await one('select codigo_base(null) b')).b).toBe('')
})

test('codigo_modelo: a mesma tabela de casos do app (tests/dados/codigoModelo.json)', async () => {
  const casos = JSON.parse(readFileSync('tests/dados/codigoModelo.json', 'utf8'))
  for (const [entrada, modelo] of casos) expect((await one('select codigo_modelo($1) m', [entrada])).m, entrada).toBe(modelo)
  expect((await one('select codigo_modelo(null) m')).m).toBe('')
})

// V-cadastro 08/12/2026 (print do 32T2-07J): os do mesmo modelo vêm antes do resto do lote, mesmo passando do corte de 30.
test('irmãos: os do mesmo modelo (32T2-07, 32T2-07Q) vêm primeiro; o resto do lote (32T2-02, 32T2-03L) depois', async () => {
  await semearBling([
    ...Array.from({ length: 35 }, (_, i) => [`32T2-${String(i < 7 ? i : i + 1).padStart(2, '0')}X`]),
    ['32T2-07', { nome: 'PINGENTE GOTA' }], ['32T2-07J', { nome: 'PINGENTE GOTA JADE' }], ['32T2-07Q', { nome: 'PINGENTE GOTA QUARTZO ROSA' }],
  ])
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const r = (await info('32t2-07j')).irmaos_bling
  expect(r).toHaveLength(30)
  expect(codigos(r).slice(0, 2)).toEqual(['32T2-07', '32T2-07Q'])
  expect(codigos(r)[2]).toBe('32T2-00X')
})

test('produto no Bling: exato (maiúsculas e espaços), com nome e preço; fora da cópia ou sumido = null; sincronizado_em vem junto', async () => {
  await semearBling([['AN3543', { nome: 'ANEL 2 CORACOES', preco: 12.5 }], ['AN9', { sumiu: '2026-12-12 09:00:00+00' }]])
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const r = await info(' an3543 ')
  expect(r.bling).toEqual({ codigo: 'AN3543', nome: 'ANEL 2 CORACOES', preco: 12.5 })
  expect(r.bling_sincronizado_em).toBeTruthy()
  expect((await info('AN354')).bling).toBeNull() // parte do código não conta
  expect((await info('AN9')).bling).toBeNull() // sumiu do Bling
})

test('Olist dentro da mesma chamada: exato e família "XXX-"; BRP0091F não conta para BRP0091', async () => {
  await semearOlist([['BRP0091F'], ['BRP0091-PAI', { tipo: 'P' }], ['BRP0091-AMA'], ['BRP0094-AMA']])
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const r = await info('brp0091')
  expect(codigos(r.olist.encontrados)).toEqual(['BRP0091-AMA', 'BRP0091-PAI'])
  expect(r.olist.encontrados.every((p) => p.familia === 'BRP0091')).toBe(true)
  expect(r.olist.sincronizado_em).toBeTruthy()
  expect(codigos((await info('BRP0094-AMA')).olist.encontrados)).toEqual(['BRP0094-AMA']) // exato
  expect((await info('BRP009')).olist.encontrados).toEqual([])
})

test('irmãos: mesma base (BRP0091A, BRP0091AM, BRP0091-CR); BRP00910, BRP0091ABCD e BR10 fora; sumidos ignorados; o próprio código não entra', async () => {
  await semearBling([
    ['BRP0091'], ['BRP0091A', { nome: 'Brinco A' }], ['BRP0091AM'], ['BRP0091-CR'], ['BRP0091-CR-14'], ['BRP00910'], ['BRP0091ABCD'],
    ['BRP0091Z', { sumiu: '2026-12-12 09:00:00+00' }], ['BRP0092A'], ['BR1'], ['BR1A'], ['BR10'], ['X_'], ['XA-1'],
  ])
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const doBase = await info('BRP0091')
  expect(codigos(doBase.irmaos_bling)).toEqual(['BRP0091-CR', 'BRP0091-CR-14', 'BRP0091A', 'BRP0091AM'])
  expect(doBase.irmaos_bling.find((p) => p.codigo === 'BRP0091A').nome).toBe('Brinco A')
  // De qualquer irmão: a base é a mesma (e o pai entra na lista).
  expect(codigos((await info('BRP0091A')).irmaos_bling)).toEqual(['BRP0091', 'BRP0091-CR', 'BRP0091-CR-14', 'BRP0091AM'])
  expect(codigos((await info('brp0091-cr')).irmaos_bling)).toEqual(['BRP0091', 'BRP0091-CR-14', 'BRP0091A', 'BRP0091AM'])
  // Dígito diferente não é irmão, nos dois sentidos.
  expect(codigos((await info('BRP00910')).irmaos_bling)).toEqual([])
  expect(codigos((await info('BRP0092')).irmaos_bling)).toEqual(['BRP0092A'])
  // Código curto: BR1 acha BR1A mas não BR10.
  expect(codigos((await info('BR1')).irmaos_bling)).toEqual(['BR1A'])
  // Letras fora da regra (4 letras) ficam sozinhas; "_" e "%" não viram curinga.
  expect(codigos((await info('BRP0091ABCD')).irmaos_bling)).toEqual([])
  expect(codigos((await info('X_')).irmaos_bling)).toEqual([])
  expect(codigos((await info('X%')).irmaos_bling)).toEqual([])
  expect((await info('')).irmaos_bling).toEqual([])
})

test('irmãos: no máximo 30, em ordem de código', async () => {
  await semearBling(Array.from({ length: 40 }, (_, i) => [`AB100-C${String(i).padStart(2, '0')}`]))
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const r = (await info('AB100')).irmaos_bling
  expect(r).toHaveLength(30)
  expect(r[0].codigo).toBe('AB100-C00')
  expect(r[29].codigo).toBe('AB100-C29')
})

test('permissões: anon nada; funcionária e gestor leem; ninguém do app escreve; login fora da equipe não vê nada; service_role escreve sem DELETE', async () => {
  await semearBling([['AA1']])
  await db.exec('set local role anon')
  await recusa(() => one('select cadastro_codigo_info($1)', ['AA1']), /permission denied/)
  await recusa(() => one('select * from bling_produtos'), /permission denied/)
  await recusa(() => one('select codigo_base($1)', ['AA1']), /permission denied/)
  await recusa(() => one('select codigo_modelo($1)', ['AA1']), /permission denied/)
  for (const papel of ['funcionaria', 'gestor']) {
    await entrarComo(`${papel}@arvenne.test`, papel)
    expect((await info('AA1')).bling.codigo).toBe('AA1')
    await recusa(() => one("insert into bling_produtos (codigo, codigo_original) values ('ZZ', 'ZZ')"), /permission denied/)
    await recusa(() => one("update bling_produtos set nome = 'x'"), /permission denied/)
    await recusa(() => one('delete from bling_produtos'), /permission denied/)
    await recusa(() => one('update bling_sincronizacao set total = 1'), /permission denied/)
  }
  await db.exec('reset role')
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ email: 'fora@arvenne.test', role: 'authenticated' })}',true); set local role authenticated`)
  const fora = await info('AA1')
  expect(fora.bling).toBeNull()
  expect(fora.irmaos_bling).toEqual([])
  await db.exec('reset role')
  await db.exec('set local role service_role')
  await db.query("insert into bling_produtos (codigo, codigo_original) values ('ZZ', 'ZZ')")
  await db.query('update bling_sincronizacao set pagina_proxima = 3')
  await recusa(() => one('delete from bling_produtos'), /permission denied/)
})

test('agendamento: de 30 em 30 min chama a função Edge bling com o x-cron-secret do Vault; sem segredo não chama nada', async () => {
  const jobs = (await dono("select schedule, command from cron.job where jobname = 'bling-sincronizar'")).rows
  expect(jobs).toEqual([{ schedule: '*/30 * * * *', command: 'select public.sincronizar_bling_agendado();' }])
  expect((await one('select sincronizar_bling_agendado() r')).r).toBeNull()
  await dono("insert into vault.decrypted_secrets(name, decrypted_secret) values ('cron_secret', 'segredo-ficticio')")
  expect((await one('select sincronizar_bling_agendado() r')).r).not.toBeNull()
  const c = (await dono('select url, headers, body, timeout_milliseconds from net.chamadas')).rows
  expect(c).toHaveLength(1)
  expect(c[0].url).toMatch(/\/functions\/v1\/bling$/)
  expect(c[0].headers['x-cron-secret']).toBe('segredo-ficticio')
  expect(c[0].body).toEqual({ acao: 'sincronizar' })
  expect(c[0].timeout_milliseconds).toBe(150000)
  const p = await one(`select has_function_privilege('authenticated','public.sincronizar_bling_agendado()','execute') a, has_function_privilege('anon','public.sincronizar_bling_agendado()','execute') n`)
  expect(p).toEqual({ a: false, n: false })
})

test('desempenho: 5.000 linhas no Bling e 5.000 na Olist, uma chamada com exato, família e irmãos responde em poucos ms', async () => {
  await dono(`insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling)
    select 'BR' || lpad(g::text, 5, '0') || case when g % 4 = 0 then '' when g % 4 = 1 then 'A' when g % 4 = 2 then 'AM' else '-CR' end,
           'BR' || g, 'Produto ' || g, 10, 'A', g::text from generate_series(1, 5000) g`)
  await dono(`insert into bling_produtos (codigo, codigo_original, nome) select 'BRP0091-' || g, 'BRP0091-' || g, 'Irmão ' || g from generate_series(1, 12) g`)
  await dono(`insert into olist_produtos (codigo, codigo_original, nome, situacao, tipo, id_olist)
    select 'P' || lpad(g::text, 5, '0') || case when g % 3 = 0 then '-PAI' else '-' || (g % 7) end, 'P' || g, 'Produto ' || g, 'A', 'N', g::text from generate_series(1, 5000) g`)
  await dono('update bling_sincronizacao set ultima_em = now()')
  await dono('update olist_sincronizacao set ultima_em = now()')
  await dono('analyze bling_produtos')
  await dono('analyze olist_produtos')
  await entrarComo('ana@arvenne.test', 'funcionaria')
  const medir = async (codigo) => { let melhor = Infinity; for (let i = 0; i < 8; i++) { const t0 = performance.now(); await info(codigo); melhor = Math.min(melhor, performance.now() - t0) } return melhor }
  const comIrmaos = await medir('BRP0091')
  const semIrmaos = await medir('BR04321')
  const vazio = await (async () => { let m = Infinity; for (let i = 0; i < 8; i++) { const t0 = performance.now(); await one('select 1'); m = Math.min(m, performance.now() - t0) } return m })()
  console.log(`cadastro_codigo_info (5.000 linhas em cada tabela): irmãos ${comIrmaos.toFixed(2)} ms; código sem irmãos ${semIrmaos.toFixed(2)} ms; ida e volta vazia ${vazio.toFixed(2)} ms`)
  expect((await info('BRP0091')).irmaos_bling).toHaveLength(12)
  expect(comIrmaos).toBeLessThan(10)
  expect(semIrmaos).toBeLessThan(10)
})
