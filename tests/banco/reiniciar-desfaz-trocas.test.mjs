import assert from 'node:assert/strict'
import { test } from 'vitest'
import { db, one } from './suporte.mjs'
import { fixture, escolher, concluir, recusa, num } from './fixtures.mjs'

// 07/12/2026 (20261207120000_reiniciar_desfaz_trocas.sql): "Reiniciar pedido" volta ao estado em que o pedido chegou,
// MESMO com trocas concluídas, desde que nenhum dinheiro tenha se movido de verdade. Caso real: ARV-1341.

const reiniciar = (id) => one('select reiniciar_pedido($1, $2, true)', [id, 'novo'])
const pedido = (id) => one('select * from v_pedidos where id=$1', [id])
const vivos = async (id) =>
  (await db.query("select sku, status, qtd, observacao from pedido_itens where pedido_id=$1 and status<>'removido' order by ordem", [id])).rows

// Registra uma ocorrência (as pessoas só escrevem nela por funções; o teste grava como dono).
async function ocorrencia(pedidoId) {
  await db.exec('reset role')
  const o = await one(`insert into ocorrencias (pedido_id, tipo, motivo, etapa) values ($1, 'falta_indevida', 'peca_encontrada', 'separacao') returning id`, [pedidoId])
  await db.exec('set local role authenticated')
  return o.id
}

// Pedido da Shopify com 2 peças originais: a 1ª troca por uma peça nova (opção), a 2ª vira crédito.
async function pedidoComTroca() {
  const f = await fixture({ shopify: true, quantidade: 2 })
  const antes = await pedido(f.pedido.id)
  await escolher(f, 0)
  await concluir(f, 0)
  await one("select troca_aprovar($1, $2, 'credito', null)", [f.troca.id, f.pecas[1].id])
  assert.equal((await one('select status from trocas where id=$1', [f.troca.id])).status, 'concluida')
  return { f, antes }
}

test('reiniciar do zero desfaz trocas concluídas, crédito, movimento e ocorrência (caso ARV-1341)', async () => {
  const { f, antes } = await pedidoComTroca()
  const id = f.pedido.id
  const cred = (await one("select registrar_credito($1,'reembolso') as id", [f.troca.id])).id
  const oc = await ocorrencia(id)
  const meio = await pedido(id)
  assert.equal(meio.acerto_pendente, false)
  assert.ok(num(meio.total_pago) < num(antes.total_pago), 'o crédito já tinha saído do total pago')
  assert.ok((await vivos(id)).some((i) => i.sku === 'NOVO'), 'a peça da troca entrou no pedido')

  await reiniciar(id)

  // Só as peças originais, todas pendentes e sem marca da troca.
  const v = await vivos(id)
  assert.deepEqual(v.map((i) => [i.sku, i.status, i.observacao]), [['ORIGINAL-0', 'pendente', null], ['ORIGINAL-1', 'pendente', null]])
  const nova = await one("select status from pedido_itens where pedido_id=$1 and sku='NOVO'", [id])
  assert.equal(nova.status, 'removido')
  // Trocas canceladas, crédito cancelado (nada apagado), movimentos compensados.
  assert.deepEqual((await db.query('select status from trocas where pedido_id=$1', [id])).rows.map((t) => t.status), ['cancelada'])
  const c = await one('select cancelado_em, reembolsado_em from creditos_cliente where id=$1', [cred])
  assert.notEqual(c.cancelado_em, null)
  assert.equal(c.reembolsado_em, null)
  const movs = (await db.query('select tipo, valor, estorna_id from movimentos_financeiros where pedido_id=$1 order by id', [id])).rows
  assert.deepEqual(movs.map((m) => m.tipo), ['troca_credito', 'estorno'])
  assert.equal(num(movs[0].valor) + num(movs[1].valor), 0)
  // Ocorrência anulada (guardada).
  const o = await one('select anulada_em from ocorrencias where id=$1', [oc])
  assert.notEqual(o.anulada_em, null)
  // O pedido volta a ser o que chegou: mesmo total, mesmo pago, sem acerto nem saldo.
  const depois = await pedido(id)
  assert.equal(depois.status, 'novo')
  assert.equal(depois.acerto_pendente, false)
  assert.equal(num(depois.total), num(antes.total))
  assert.equal(num(depois.total_pago), num(antes.total_pago))
  assert.equal(num((await one('select saldo_financeiro($1) as s', [id])).s), 0)
  assert.equal(num(depois.a_devolver), 0)
  const ev = await one("select texto from pedido_eventos where pedido_id=$1 and tipo='reiniciado'", [id])
  assert.equal(ev.texto, 'pedido inteiro; trocas desfeitas; ocorrências anuladas')
})

test('reiniciar do zero com troca concluída e acerto ainda pendente (sem crédito registrado)', async () => {
  const { f, antes } = await pedidoComTroca()
  const id = f.pedido.id
  assert.equal((await pedido(id)).acerto_pendente, true)
  await reiniciar(id)
  const depois = await pedido(id)
  assert.equal(depois.status, 'novo')
  assert.equal(depois.acerto_pendente, false)
  assert.equal(num(depois.total), num(antes.total))
  assert.equal((await vivos(id)).length, 2)
  assert.equal((await db.query('select 1 from movimentos_financeiros where pedido_id=$1', [id])).rows.length, 0)
})

test('reiniciar do zero é recusado se o crédito já foi reembolsado, e nada muda', async () => {
  const { f } = await pedidoComTroca()
  const id = f.pedido.id
  const cred = (await one("select registrar_credito($1,'reembolso') as id", [f.troca.id])).id
  await one('select marcar_reembolsado($1)', [cred])
  await recusa(() => reiniciar(id), /crédito reembolsado ou usado/)
  assert.equal((await one('select status from trocas where id=$1', [f.troca.id])).status, 'concluida')
  assert.equal((await one('select cancelado_em from creditos_cliente where id=$1', [cred])).cancelado_em, null)
  // Desfeito o reembolso, o reinício passa.
  await one('select marcar_reembolsado($1, true)', [cred])
  await reiniciar(id)
  assert.equal((await one('select status from pedidos where id=$1', [id])).status, 'novo')
})

test('reiniciar do zero é recusado se o crédito para o próximo pedido já foi usado', async () => {
  const { f } = await pedidoComTroca()
  await db.query("update pedidos set cliente_email='ana@example.test' where id=$1", [f.pedido.id])
  const cred = (await one("select registrar_credito($1,'proximo_pedido') as id", [f.troca.id])).id
  const novo = await one("insert into pedidos (origem,status,cliente_nome,cliente_email) values ('whatsapp','em_aberto','Ana','ana@example.test') returning id")
  await one('select usar_credito($1,$2)', [cred, novo.id])
  await recusa(() => reiniciar(f.pedido.id), /crédito reembolsado ou usado/)
  // E o pedido que usou o crédito também não reinicia do zero sem desfazer o uso.
  await recusa(() => one('select reiniciar_pedido($1,$2,true)', [novo.id, 'novo']), /usou o crédito de outra compra/)
})

test('reiniciar do zero é recusado se a cliente já pagou a diferença da troca', async () => {
  const f = await fixture({ desconto: 0 })
  await escolher(f)
  await concluir(f)
  await one("select troca_acerto($1,'recebido')", [f.troca.id])
  await recusa(() => reiniciar(f.pedido.id), /já pagou uma diferença de troca/)
  assert.equal((await one('select status from trocas where id=$1', [f.troca.id])).status, 'concluida')
  assert.equal((await db.query("select 1 from movimentos_financeiros where pedido_id=$1 and tipo='estorno'", [f.pedido.id])).rows.length, 0)
})

test('reiniciar do zero é recusado se há movimento de recebimento sem estorno, mesmo com o acerto ainda pendente', async () => {
  const f = await fixture({ desconto: 0 })
  await escolher(f)
  await concluir(f)
  await db.exec('reset role')
  await db.query("insert into movimentos_financeiros (pedido_id, troca_id, tipo, valor) values ($1, $2, 'troca_recebida', 50)", [f.pedido.id, f.troca.id])
  await db.exec('set local role authenticated')
  await recusa(() => reiniciar(f.pedido.id), /já pagou uma diferença de troca/)
})

test('reiniciar do zero continua recusado com devolução já feita', async () => {
  const f = await fixture({ shopify: true })
  await db.query("update pedido_itens set devolvido_em=now() where pedido_id=$1", [f.pedido.id])
  await recusa(() => reiniciar(f.pedido.id), /devolução de dinheiro/)
})

test('só o gestor reinicia do zero um pedido com troca concluída; reiniciar a etapa continua igual', async () => {
  const { f } = await pedidoComTroca()
  const id = f.pedido.id
  await db.exec('reset role')
  const ana = await one("insert into equipe (nome, papel, user_id) values ('Ana','funcionaria','11111111-1111-4111-8111-111111111111') returning id")
  const st = (await one('select status from pedidos where id=$1', [id])).status
  await db.query("update pedidos set responsaveis=jsonb_build_object($2::text,$3::text) where id=$1", [id, st === 'novo' ? 'separacao' : st, ana.id])
  await db.exec(`select set_config('request.jwt.claims','${JSON.stringify({ role: 'authenticated', sub: '11111111-1111-4111-8111-111111111111' })}',true)`)
  await db.exec('set local role authenticated')
  await recusa(() => reiniciar(id), /Só o gestor reinicia do zero/)
  await one("select reiniciar_pedido($1, 'separacao', false)", [id])
  assert.equal((await one('select status from trocas where id=$1', [f.troca.id])).status, 'concluida')
})
