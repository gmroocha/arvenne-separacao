import assert from 'node:assert/strict'
import { test } from 'vitest'
import { db, one } from './suporte.mjs'
import { importar, payloadV2, pedidoDe, prepararEtapa, recusa, entrarComo, num, somaFixture } from './fixtures.mjs'

// Somar um pedido já pago (Shopify) a outro (20261201090000): somar_pedido / desfazer_soma, só gestor.
const GESTORA = 'gestora@arvenne.test'
const ver = (id, cols = 'status') => one(`select ${cols} from pedidos where id = $1`, [id])
const itens = async (id) => (await db.query(
  `select sku,status,adicional,ordem,ordem_origem,venda_origem_id,conferido_em is not null conferido,qtd_bipada,preco_pago
     from pedido_itens where pedido_id = $1 order by ordem`, [id])).rows

// Pedido da Shopify pago: 2 peças (L1 80 pago, L2 40 pago) + frete 20 pago pela cliente = 140 (payloadV2).
async function shopify(ordem, numero, extra = {}, etapa = 'separacao') {
  await db.exec('reset role')
  await importar(payloadV2({
    shopify_order_id: String(ordem), numero,
    itens: [
      { shopify_line_id: `L${ordem}a`, shopify_variant_id: `${ordem}1`, sku: `A${ordem}`, nome: 'Brinco', qtd: 1, preco: '100', preco_pago: '80' },
      { shopify_line_id: `L${ordem}b`, shopify_variant_id: `${ordem}2`, sku: `B${ordem}`, nome: 'Anel', qtd: 1, preco: '50', preco_pago: '40' }],
    ...extra,
  }))
  const p = await pedidoDe(ordem)
  await prepararEtapa(p.id, etapa)
  return p
}
const gestora = () => entrarComo(GESTORA)
const somar = (s, p) => one('select somar_pedido($1,$2)', [s, p])

test('soma Shopify em Shopify: peças vão como adicionais mantendo o progresso, principal recua, dinheiro fecha', async () => {
  const P = await shopify(9101, 'ARV-P1', {}, 'bipagem') // conferida, falta bipar
  const S = await shopify(9102, 'ARV-S1', {}, 'conferencia') // achadas, falta conferir
  await gestora()
  const antes = {
    p: await one('select total,total_geral,total_pago,valor_pago from v_pedidos where id=$1', [P.id]),
    s: await one('select total,valor_pecas_com_desconto,frete_na_conta,valor_pago from v_pedidos where id=$1', [S.id]),
  }
  assert.deepEqual([num(antes.p.total), num(antes.s.total), num(antes.s.valor_pecas_com_desconto), num(antes.s.frete_na_conta)], [140, 140, 120, 20])
  await somar(S.id, P.id)

  const s = await ver(S.id, 'status,somar_em,somada_em,somada_valor,somada_status_anterior,pago_em')
  assert.deepEqual([s.status, s.somar_em, num(s.somada_valor), s.somada_status_anterior], ['somada', P.id, 140, 'conferencia'])
  assert.ok(s.somada_em && s.pago_em) // pago_em fica
  const lista = await itens(P.id)
  assert.deepEqual(lista.map((i) => [i.sku, i.adicional]), [['A9101', false], ['B9101', false], ['A9102', true], ['B9102', true]])
  assert.deepEqual(lista.slice(2).map((i) => [i.ordem, i.ordem_origem, i.venda_origem_id, i.status, i.conferido]), [[3, 1, S.id, 'encontrado', false], [4, 2, S.id, 'encontrado', false]])
  assert.deepEqual(lista.slice(2).map((i) => num(i.preco_pago)), [80, 40]) // preço pago da Shopify preservado
  assert.deepEqual(lista.slice(0, 2).map((i) => i.conferido), [true, true]) // progresso do principal mantido
  assert.equal((await ver(P.id)).status, 'conferencia') // peças do somado ainda sem conferir: a mais atrasada manda

  const dep = await one('select total,total_geral,total_pago,valor_somado,valor_pago_somado,partes,qtd_pecas,qtd_adicionais from v_pedidos where id=$1', [P.id])
  assert.deepEqual([num(dep.total), num(dep.valor_somado), num(dep.total_geral), num(dep.valor_pago_somado), num(dep.total_pago)], [140, 140, 280, 140, 280])
  assert.deepEqual([dep.qtd_pecas, dep.qtd_adicionais], [4, 2])
  assert.equal(dep.partes.length, 1)
  assert.deepEqual([dep.partes[0].id, dep.partes[0].origem, dep.partes[0].pedido_somado, num(dep.partes[0].somada_valor), dep.partes[0].qtd_pecas], [S.id, 'shopify', true, 140, 2])
  assert.equal((await one('select somada_a_numero from v_pedidos where id=$1', [S.id])).somada_a_numero, 'ARV-P1')
  assert.equal((await one("select count(*)::int n from pedido_eventos where tipo='venda_somada' and pedido_id=any($1)", [[P.id, S.id]])).n, 2)
  // nada de alarme novo no vigia
  assert.deepEqual((await db.query('select regra from listar_inconsistencias() where pedido_id = any($1)', [[P.id, S.id]])).rows, [])
})

test('principal recua até a Separação quando o somado tem peça pendente e a nota/frete do principal saem', async () => {
  const P = await shopify(9111, 'ARV-P2', {}, 'pronto_envio')
  const S = await shopify(9112, 'ARV-S2', {}, 'separacao')
  await gestora()
  assert.ok((await ver(P.id, 'nf_emitida_em,embalado_em,frete_gerado_em')).nf_emitida_em)
  await somar(S.id, P.id)
  const p = await ver(P.id, 'status,nf_emitida_em,pedido_fornecedor_em,embalado_em,frete_gerado_em,frete_peso_g,pago_em')
  assert.equal(p.status, 'separacao')
  assert.deepEqual([p.nf_emitida_em, p.pedido_fornecedor_em, p.embalado_em, p.frete_gerado_em, p.frete_peso_g], [null, null, null, null, null])
  assert.ok(p.pago_em)
  // as peças do principal continuam feitas
  assert.deepEqual((await itens(P.id)).slice(0, 2).map((i) => [i.status, i.conferido, i.qtd_bipada]), [['encontrado', true, 1], ['encontrado', true, 1]])
})

test('somado com tudo pronto até a Nota fiscal: principal na Nota fiscal sem refazer peças', async () => {
  const P = await shopify(9115, 'ARV-P2b', {}, 'faturamento')
  const S = await shopify(9116, 'ARV-S2b', {}, 'faturamento')
  await gestora()
  await somar(S.id, P.id)
  assert.equal((await ver(P.id)).status, 'faturamento')
})

test('principal em Avisar cliente continua lá e recebe as peças; somado com falta leva o principal ao aviso', async () => {
  const P = await shopify(9121, 'ARV-P3', {}, 'bipagem')
  const S = await shopify(9122, 'ARV-S3', {}, 'separacao')
  await db.query("update pedido_itens set status='falta' where pedido_id=$1 and sku like 'A%'", [S.id])
  await db.query("update pedido_itens set status='encontrado' where pedido_id=$1 and sku like 'B%'", [S.id])
  await db.query("update pedidos set status='avisar_cliente' where id=$1", [S.id])
  await gestora()
  await somar(S.id, P.id)
  assert.equal((await ver(S.id, 'somada_status_anterior')).somada_status_anterior, 'avisar_cliente')
  assert.equal((await ver(P.id)).status, 'avisar_cliente') // peça em falta e nenhuma pendente
  // desfazer: o somado volta ao aviso (com a etapa de origem) e o principal volta a andar
  await one('select desfazer_soma($1)', [S.id])
  assert.deepEqual(await ver(S.id, 'status,etapa_antes_desvio,somada_status_anterior'), { status: 'avisar_cliente', etapa_antes_desvio: 'separacao', somada_status_anterior: null })
  assert.equal((await ver(P.id)).status, 'bipagem')
})

test('bloqueios: troca, nota fiscal (chave), frete gerado, cadeia, não gestor, mesmo pedido, postado, venda aberta', async () => {
  const P = await shopify(9131, 'ARV-P4')
  const S = await shopify(9132, 'ARV-S4')
  await gestora()
  await recusa(() => somar(S.id, S.id), /outro pedido/)
  await recusa(() => somar(S.id, null), /Escolha/)
  await recusa(() => somar('00000000-0000-0000-0000-000000000000', P.id), /não encontrado/)

  await db.exec('reset role')
  await db.query("update pedidos set nf_chave = repeat('1',44) where id=$1", [S.id])
  await gestora()
  await recusa(() => somar(S.id, P.id), /nota fiscal/)
  await db.exec('reset role')
  await db.query('update pedidos set nf_chave = null where id=$1', [S.id])
  await db.query("update pedidos set frete_gerado_em = now() where id=$1", [S.id])
  await gestora()
  await recusa(() => somar(S.id, P.id), /embalado ou teve o frete/)
  await db.exec('reset role')
  await db.query('update pedidos set frete_gerado_em = null where id=$1', [S.id])
  await db.query("update pedidos set rastreio = 'AA1' where id=$1", [S.id])
  await gestora()
  await recusa(() => somar(S.id, P.id), /rastreio/)
  await db.exec('reset role')
  await db.query('update pedidos set rastreio = null where id=$1', [S.id])
  // troca não cancelada no somado
  await db.query("insert into trocas (pedido_id) values ($1)", [S.id])
  await gestora()
  await recusa(() => somar(S.id, P.id), /tem troca/)
  await db.exec('reset role')
  await db.query("update trocas set status='cancelada' where pedido_id=$1", [S.id])
  // pedido do principal postado
  await db.query("update pedidos set postado_em = now() where id=$1", [P.id])
  await gestora()
  await recusa(() => somar(S.id, P.id), /já foi postado/)
  await db.exec('reset role')
  await db.query("update pedidos set postado_em = null where id=$1", [P.id])
  // venda em aberto não é pedido pago
  const V = await one(`insert into pedidos (origem,status,cliente_nome) values ('whatsapp','em_aberto','Cliente') returning id`)
  await gestora()
  await recusa(() => somar(V.id, P.id), /pago e na esteira/)

  // cadeia: S somado a P; X não pode ser somado a S, nem S somado de novo, nem P somado a X que tem...
  await somar(S.id, P.id)
  const X = await shopify(9133, 'ARV-X4')
  await gestora()
  await recusa(() => somar(X.id, S.id), /já foi somado/)
  await recusa(() => somar(S.id, X.id), /já foi somado/)
  await recusa(() => somar(P.id, X.id), /já tem pedidos somados/)
  await somar(X.id, P.id) // somar mais de um no mesmo principal é permitido
  assert.equal((await one('select jsonb_array_length(partes) n from v_pedidos where id=$1', [P.id])).n, 2)

  // não gestor
  const Y = await shopify(9134, 'ARV-Y4')
  await entrarComo('funcionaria@arvenne.test', 'funcionaria')
  await recusa(() => somar(Y.id, P.id), /Só o gestor/)
  await recusa(() => one('select desfazer_soma($1)', [S.id]), /Só o gestor/)
})

test('soma de venda do WhatsApp (fluxo antigo) não se desfaz; pedido somado só se desfaz antes da postagem', async () => {
  const { p, w } = await somaFixture()
  await one("select somar_venda($1, 'Cartão', 40, now())", [w.id])
  await gestora()
  await recusa(() => one('select desfazer_soma($1)', [w.id]), /Somar a outro pedido/)
  await recusa(() => one('select desfazer_soma($1)', [p.id]), /Somar a outro pedido/)

  const P = await shopify(9141, 'ARV-P5')
  const S = await shopify(9142, 'ARV-S5')
  await gestora()
  await somar(S.id, P.id)
  await db.exec('reset role')
  await db.query("update pedidos set postado_em = now() where id=$1", [P.id])
  await gestora()
  await recusa(() => one('select desfazer_soma($1)', [S.id]), /já foi postado/)
})

test('desfazer soma: peças e ordem voltam, status volta, dinheiro volta, retrato some', async () => {
  const P = await shopify(9151, 'ARV-P6', {}, 'bipagem')
  const S = await shopify(9152, 'ARV-S6', {}, 'conferencia')
  await gestora()
  const antes = {
    p: await one('select total,total_geral,total_pago,qtd_pecas,status from v_pedidos where id=$1', [P.id]),
    s: await one('select total,total_geral,qtd_pecas,status,subtotal,desconto,frete_na_conta from v_pedidos where id=$1', [S.id]),
    itensS: await itens(S.id), itensP: await itens(P.id),
  }
  await somar(S.id, P.id)
  await db.query("update pedido_itens set conferido_em=now(), etiquetado_em=now() where pedido_id=$1 and adicional", [P.id]) // trabalho feito já como parte
  await one('select desfazer_soma($1)', [S.id])

  const s = await ver(S.id, 'status,somar_em,somada_em,somada_valor,somada_retrato,somada_status_anterior,pago_em')
  assert.deepEqual([s.status, s.somar_em, s.somada_em, s.somada_valor, s.somada_retrato, s.somada_status_anterior], ['bipagem', null, null, null, null, null])
  const sd = await itens(S.id)
  assert.deepEqual(sd.map((i) => [i.sku, i.adicional, i.ordem, i.ordem_origem, i.venda_origem_id]), antes.itensS.map((i) => [i.sku, false, i.ordem, null, null]))
  assert.deepEqual(sd.map((i) => i.conferido), [true, true]) // o trabalho feito enquanto era parte vai junto
  assert.deepEqual((await itens(P.id)).map((i) => [i.sku, i.adicional, i.ordem]), antes.itensP.map((i) => [i.sku, false, i.ordem]))
  const p = await one('select total,total_geral,total_pago,qtd_pecas,status,partes from v_pedidos where id=$1', [P.id])
  assert.deepEqual([num(p.total), num(p.total_geral), num(p.total_pago), p.qtd_pecas, p.status, p.partes.length],
    [num(antes.p.total), num(antes.p.total_geral), num(antes.p.total_pago), antes.p.qtd_pecas, 'bipagem', 0])
  const s2 = await one('select total,total_geral,qtd_pecas,subtotal,desconto,frete_na_conta from v_pedidos where id=$1', [S.id])
  assert.deepEqual([num(s2.total), num(s2.total_geral), s2.qtd_pecas, num(s2.subtotal), num(s2.desconto), num(s2.frete_na_conta)],
    [num(antes.s.total), num(antes.s.total_geral), antes.s.qtd_pecas, num(antes.s.subtotal), num(antes.s.desconto), num(antes.s.frete_na_conta)])
  assert.equal((await one("select count(*)::int n from pedido_eventos where tipo='nota' and texto like 'Soma desfeita%' and pedido_id=any($1)", [[P.id, S.id]])).n, 2)
  // pode somar de novo depois de desfazer
  await somar(S.id, P.id)
  assert.equal((await ver(S.id)).status, 'somada')
})

test('desfazer soma: troca nas peças do somado, depois de somado, impede', async () => {
  const P = await shopify(9161, 'ARV-P7')
  const S = await shopify(9162, 'ARV-S7')
  await gestora()
  await somar(S.id, P.id)
  const item = await one('select id from pedido_itens where pedido_id=$1 and adicional limit 1', [P.id])
  await db.query("update pedido_itens set status='falta' where id=$1", [item.id])
  const t = await one('insert into trocas (pedido_id) values ($1) returning id', [P.id])
  await db.query('insert into troca_pecas (troca_id,item_id) values ($1,$2)', [t.id, item.id])
  await recusa(() => one('select desfazer_soma($1)', [S.id]), /troca/)
})

test('Shopify reimportando pedido somado: não cancela nem muda o status, avisa o principal uma vez', async () => {
  const P = await shopify(9171, 'ARV-P8')
  const S = await shopify(9172, 'ARV-S8')
  await gestora()
  await somar(S.id, P.id)
  await db.exec('reset role')
  const reimportar = (extra) => importar(payloadV2({
    shopify_order_id: '9172', numero: 'ARV-S8',
    itens: [
      { shopify_line_id: 'L9172a', shopify_variant_id: '91721', sku: 'A9172', nome: 'Brinco', qtd: 1, preco: '100', preco_pago: '80' },
      { shopify_line_id: 'L9172b', shopify_variant_id: '91722', sku: 'B9172', nome: 'Anel', qtd: 1, preco: '50', preco_pago: '40' }], ...extra }))
  await reimportar({ cancelado: true })
  await reimportar({ cancelado: true })
  await reimportar({ reembolsado: true })
  await reimportar({ despachado: true })
  const s = await ver(S.id, 'status,somar_em,somada_valor')
  assert.deepEqual([s.status, s.somar_em, num(s.somada_valor)], ['somada', P.id, 140])
  const avisos = (await db.query("select texto from pedido_eventos where pedido_id=$1 and tipo='shopify_alerta' order by texto", [P.id])).rows.map((r) => r.texto)
  assert.equal(avisos.length, 3)
  assert.ok(avisos.every((t) => t.includes('ARV-S8') && t.includes('somado a este')))
  assert.equal((await one("select count(*)::int n from pedido_eventos where pedido_id=$1 and tipo='shopify_alerta'", [S.id])).n, 0)
  // sem alarme falso de "as peças mudaram na Shopify"
  assert.equal((await one("select count(*)::int n from pedido_eventos where pedido_id=any($1) and tipo='shopify_alterado'", [[P.id, S.id]])).n, 0)
  // preço pago por linha: a Shopify corrige o valor de uma peça que já está no principal
  await reimportar({ itens: [
    { shopify_line_id: 'L9172a', shopify_variant_id: '91721', sku: 'A9172', nome: 'Brinco', qtd: 1, preco: '100', preco_pago: '70' },
    { shopify_line_id: 'L9172b', shopify_variant_id: '91722', sku: 'B9172', nome: 'Anel', qtd: 1, preco: '50', preco_pago: '40' }] })
  assert.equal(num((await one("select preco_pago from pedido_itens where pedido_id=$1 and sku='A9172'", [P.id])).preco_pago), 70)
  // e o principal (que não foi cancelado) continua na esteira
  assert.notEqual((await ver(P.id)).status, 'cancelado')
  // reembolso de peça removida depois da soma: a linha volta com quantidade 0
  await db.query("update pedido_itens set status='removido', observacao='cliente desistiu' where pedido_id=$1 and sku='B9172'", [P.id])
  await reimportar({ itens: [
    { shopify_line_id: 'L9172a', shopify_variant_id: '91721', sku: 'A9172', nome: 'Brinco', qtd: 1, preco: '100', preco_pago: '70' },
    { shopify_line_id: 'L9172b', shopify_variant_id: '91722', sku: 'B9172', nome: 'Anel', qtd: 0, preco: '50', preco_pago: '40' }] })
  assert.ok((await one("select reembolsado_shopify_em from pedido_itens where pedido_id=$1 and sku='B9172'", [P.id])).reembolsado_shopify_em)
})

test('pedido não somado continua cancelando normalmente quando a Shopify cancela', async () => {
  const P = await shopify(9181, 'ARV-P9')
  await db.exec('reset role')
  await importar(payloadV2({ shopify_order_id: '9181', numero: 'ARV-P9', cancelado: true,
    itens: [{ shopify_line_id: 'L9181a', shopify_variant_id: '91811', sku: 'A9181', nome: 'Brinco', qtd: 1, preco: '100', preco_pago: '80' }] }))
  assert.equal((await ver(P.id)).status, 'cancelado')
})

test('remover peça do somado depois da soma retira o valor da parte (dinheiro continua fechando)', async () => {
  const P = await shopify(9191, 'ARV-P10', {}, 'separacao')
  const S = await shopify(9192, 'ARV-S10', {}, 'separacao')
  await gestora()
  await somar(S.id, P.id)
  await db.query("update pedido_itens set status='removido', observacao='cliente desistiu' where pedido_id=$1 and sku='B9192'", [P.id])
  const d = await one('select valor_somado,total_geral,total_pago,a_devolver,partes from v_pedidos where id=$1', [P.id])
  assert.equal(num(d.valor_somado), 100) // 140 - 40 da peça retirada
  assert.equal(num(d.total_geral), 240)
  assert.equal(num(d.total_pago), 280)
  assert.equal(num(d.a_devolver), 40)
})

// Caso real (01/12/2026): a mesma cliente com um pedido em "Avisar cliente" (10 peças, 2 em falta) e outro na Separação
// (15 peças), os dois da Shopify, frete grátis, sem troca. Qualquer um dos dois pode ser o principal.
async function pedidoCatia(ordem, numero, qtd) {
  await db.exec('reset role')
  await importar(payloadV2({
    shopify_order_id: String(ordem), numero, valor_total: String(qtd * 10), valor_pago: String(qtd * 10),
    frete_original: '0', frete_cobrado: '0', desconto_valor: '0',
    itens: Array.from({ length: qtd }, (_, n) => ({ shopify_line_id: `C${ordem}-${n}`, shopify_variant_id: `${ordem}${n}`, sku: `K${ordem}-${n}`, nome: 'Peça', qtd: 1, preco: '10', preco_pago: '10' })),
  }))
  return pedidoDe(ordem)
}

test.each([['avisar cliente é o principal', true], ['avisar cliente é o somado', false]])('caso da Cátia: 10 peças em Avisar cliente + 15 na Separação, frete 0 (%s)', async (_, avisarPrincipal) => {
  const A = await pedidoCatia(9201, 'ARV-1316', 10)
  const B = await pedidoCatia(9202, 'ARV-1327', 15)
  await prepararEtapa(A.id, 'separacao')
  await prepararEtapa(B.id, 'separacao')
  // ARV-1316: 8 achadas e 2 em falta, nenhuma pendente => Avisar cliente
  await db.query("update pedido_itens set status='encontrado' where id in (select id from pedido_itens where pedido_id=$1 order by sku limit 8)", [A.id])
  await db.query("update pedido_itens set status='falta' where pedido_id=$1 and status='pendente'", [A.id])
  await db.query("update pedidos set status='avisar_cliente' where id=$1", [A.id])
  await gestora()
  const [principal, somado] = avisarPrincipal ? [A, B] : [B, A]
  const antes = await one('select (select total from v_pedidos where id=$1) a, (select total from v_pedidos where id=$2) b', [principal.id, somado.id])
  await somar(somado.id, principal.id)
  const d = await one('select status,qtd_pecas,qtd_adicionais,total,total_geral,total_pago from v_pedidos where id=$1', [principal.id])
  assert.deepEqual([d.qtd_pecas, d.qtd_adicionais], [25, avisarPrincipal ? 15 : 10])
  assert.deepEqual([num(d.total), num(d.total_geral), num(d.total_pago)], [num(antes.a), 250, 250])
  // principal em Avisar cliente continua lá; principal na Separação recebe as 2 faltas e fica com as 15 peças pendentes a separar
  assert.equal(d.status, avisarPrincipal ? 'avisar_cliente' : 'separacao')
  const sd = await ver(somado.id, 'status,somada_status_anterior')
  assert.deepEqual([sd.status, sd.somada_status_anterior], ['somada', avisarPrincipal ? 'separacao' : 'avisar_cliente'])
  assert.deepEqual((await db.query('select regra from listar_inconsistencias() where pedido_id = any($1)', [[principal.id, somado.id]])).rows, [])
  await one('select desfazer_soma($1)', [somado.id])
  assert.equal((await ver(A.id)).status, 'avisar_cliente')
  assert.equal((await ver(B.id)).status, 'separacao')
  assert.deepEqual([(await itens(A.id)).length, (await itens(B.id)).length], [10, 15])
})

test('desfazer soma também tira a nota e o frete do principal', async () => {
  const P = await shopify(9211, 'ARV-P11', {}, 'separacao')
  const S = await shopify(9212, 'ARV-S11', {}, 'separacao')
  await gestora()
  await somar(S.id, P.id)
  // feito tudo (peças do principal e do somado) e documentos novos para as peças juntas
  await db.exec('reset role')
  await db.query("update pedido_itens set status='encontrado', conferido_em=now(), etiquetado_em=now(), qtd_bipada=qtd, bipado_em=now() where pedido_id=$1", [P.id])
  await prepararEtapa(P.id, 'pronto_envio')
  await gestora()
  assert.ok((await ver(P.id, 'nf_emitida_em')).nf_emitida_em)
  await one('select desfazer_soma($1)', [S.id])
  const p = await ver(P.id, 'status,nf_emitida_em,embalado_em,frete_gerado_em,pedido_fornecedor_em')
  assert.deepEqual([p.nf_emitida_em, p.embalado_em, p.frete_gerado_em, p.pedido_fornecedor_em], [null, null, null, null])
  assert.equal(p.status, 'faturamento')
})
