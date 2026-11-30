import assert from 'node:assert/strict'
import { test } from 'vitest'
import { db, one } from './suporte.mjs'
import { concluir, escolher, fixture, pedidoWhats, prepararEtapa, recusa } from './fixtures.mjs'

const valores = async (id) => (await one('select valores_nota($1) v', [id])).v
const n = (v) => Number(v)
// Os 4 campos do Bling sempre fecham: Produtos + Frete - Desconto = Total da Nota.
const fecha = (nota) => assert.equal(Math.round((n(nota.produtos) + n(nota.frete) - n(nota.desconto)) * 100), Math.round(n(nota.total) * 100))
// O caminho também fecha: pedido pago - o que saiu + o que entrou = peças do pedido (preço cheio, sem vendas somadas).
const caminho = (v) => assert.equal(Math.round((n(v.original.produtos) - n(v.saiu_total) + n(v.entrou_total)) * 100), Math.round(n(v.nota.produtos) * 100))

test('valores_nota: venda sem mudanças mostra só os campos do Bling, que fecham', async () => {
  const p = await pedidoWhats('em_aberto')
  await db.query("update pedidos set desconto_tipo='valor', desconto_valor=8, frete_pago_por='cliente', frete_cobrado=12.5 where id=$1", [p.id])
  await prepararEtapa(p.id, 'faturamento')
  const v = await valores(p.id)
  assert.equal(n(v.nota.produtos), 80)
  assert.equal(n(v.nota.frete), 12.5)
  assert.equal(n(v.nota.desconto), 8)
  assert.equal(n(v.nota.total), 84.5)
  assert.equal(v.nota.qtd_pecas, 2)
  fecha(v.nota)
  assert.equal(v.original, null)
  assert.deepEqual(v.saiu, [])
  assert.deepEqual(v.entrou, [])
  assert.deepEqual(v.suspeitas, [])
  assert.equal(n(v.diferenca), 0)
})

test('valores_nota: troca concluída mostra o pedido original, o que saiu e o que entrou', async () => {
  const f = await fixture({ desconto: 0 })
  await db.exec('reset role')
  await db.query('update pedidos set pago_em=now() where id=$1', [f.pedido.id])
  await db.exec('set local role authenticated')
  await escolher(f)
  await concluir(f)
  const v = await valores(f.pedido.id)
  assert.equal(n(v.original.produtos), 100)
  assert.equal(n(v.original.total), 100)
  assert.equal(v.saiu.length, 1)
  assert.equal(v.saiu[0].sku, 'ORIGINAL-0')
  assert.equal(v.saiu[0].motivo, 'troca')
  assert.equal(n(v.saiu_total), 100)
  assert.equal(v.entrou.length, 1)
  assert.equal(v.entrou[0].sku, 'NOVO')
  fecha(v.nota)
  caminho(v)
  assert.deepEqual(v.suspeitas, [])
})

// ARV-1308 (30/11/2026): a peça trocada voltou para o pedido (removido → pendente) e a troca continuou valendo;
// a nota não batia com as peças do pacote e nada avisava.
test('valores_nota: peça trocada que voltou ao pacote aparece como suspeita (Shopify, com diferença)', async () => {
  const f = await fixture({ shopify: true })
  await db.exec('reset role')
  await db.query('update pedidos set pago_em=now(), valor_pago=valor_total where id=$1', [f.pedido.id])
  await db.query("update pedido_itens set shopify_line_id=1, preco_pago=40, valor_pago_linha=80 where pedido_id=$1", [f.pedido.id])
  await db.exec('set local role authenticated')
  await escolher(f)
  await concluir(f)
  assert.deepEqual((await valores(f.pedido.id)).suspeitas, [])
  await db.exec('reset role')
  await db.query("update pedido_itens set status='encontrado' where id=$1", [f.itens[0].id])
  await db.exec('set local role authenticated')
  const v = await valores(f.pedido.id)
  assert.equal(v.suspeitas.length, 1)
  assert.equal(v.suspeitas[0].sku, 'ORIGINAL-0')
  assert.equal(n(v.diferenca), 80)
  fecha(v.nota)
})

test('valores_nota: peça que a cliente desistiu depois de pago sai com o motivo; anon não lê', async () => {
  const p = await pedidoWhats('faturamento')
  await db.query('update pedidos set valor_pago=(select total from v_pedidos where id=$1), pago_em=now() where id=$1', [p.id])
  await db.query("update pedido_itens set status='removido', observacao='cliente desistiu' where pedido_id=$1 and sku='C1'", [p.id])
  const v = await valores(p.id)
  assert.equal(v.saiu.length, 1)
  assert.equal(v.saiu[0].motivo, 'desistiu')
  assert.equal(n(v.original.produtos), 80)
  assert.equal(n(v.original.total), 80)
  assert.equal(n(v.nota.produtos), 50)
  assert.equal(n(v.nota.total), 50)
  assert.equal(n(v.acerto), -30)
  fecha(v.nota)
  caminho(v)
  await db.exec('set local role anon')
  await recusa(() => one('select valores_nota($1)', [p.id]), /permission denied/)
})
