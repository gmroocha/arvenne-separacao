import { test, expect } from "@playwright/test"
import { criarSimulacao } from "../../scripts/simulacao/banco.mjs"
import { capturarTemas } from "./auxiliar.mjs"

// Somar um pedido já pago (Shopify) a outro, pelo menu ⋯ do pedido (só gestor), e desfazer a soma.
let sim
test.afterEach(async () => { await sim?.fechar(); sim = null })

let contador = 0
// Pedido da Shopify pago; `achadas` peças já separadas (as outras pendentes).
async function pedido({ numero, nome = "Cátia Lima", qtd, achadas = 0 }) {
  const b = sim.banco
  contador += 1
  const p = (await b.query(
    `insert into pedidos(origem,status,cliente_nome,numero,valor_total,valor_pago,pago_em,shopify_order_id,entrega_cep,frete_cobrado,frete_pago_por)
     values ('shopify','novo',$1,$2,$3,$3,now()-interval '2 hours',$4,'01001000',0,'arvenne') returning id`, [nome, numero, qtd * 40, 7000 + contador])).rows[0]
  for (let n = 0; n < qtd; n++)
    await b.query("insert into pedido_itens(pedido_id,origem,nome,sku,qtd,preco,preco_pago,ordem) values ($1,'shopify',$2,$3,1,40,40,$4)", [p.id, `Brinco ${numero}-${n + 1}`, `${numero}-${n + 1}`, n])
  if (achadas) {
    await b.query("update pedidos set status='separacao' where id=$1", [p.id])
    await b.query("update pedido_itens set status='encontrado' where id in (select id from pedido_itens where pedido_id=$1 order by ordem limit $2)", [p.id, achadas])
  }
  return p.id
}

const abrirMais = (page) => page.getByRole("button", { name: "Mais ações" }).click()
const itemMenu = (page, nome) => page.getByRole("menuitem", { name: nome, exact: true }).or(page.getByRole("button", { name: nome, exact: true }))
const semRolagemLateral = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

test("gestor soma um pedido da Shopify a outro, vê a parte no principal e desfaz a soma", async ({ page, context, baseURL }, info) => {
  sim = await criarSimulacao({ status: "novo", papel: "gestor" })
  const principal = await pedido({ numero: "ARV-1316", qtd: 3, achadas: 3 })
  const somado = await pedido({ numero: "ARV-1327", qtd: 4, achadas: 1 })
  await sim.instalar(context, baseURL)
  await page.goto(`/pedidos/${somado}`)
  await expect(page.getByRole("heading", { name: "Cátia Lima" })).toBeVisible()
  await abrirMais(page)
  await itemMenu(page, "Somar a outro pedido").click()
  const dialogo = page.getByRole("dialog", { name: "Somar a outro pedido" })
  await expect(dialogo.getByText("ARV-1316")).toBeVisible()
  await expect(dialogo.getByText("ARV-1327")).toHaveCount(0) // o próprio pedido não é opção
  await capturarTemas(page, "somar-pedido-escolher", info)
  await dialogo.getByText("ARV-1316").click()
  const confirma = page.getByRole("dialog", { name: "Somar a este pedido?" })
  await expect(confirma).toContainText("ARV-1327")
  await expect(confirma).toContainText("ARV-1316")
  await semRolagemLateral(page)
  await capturarTemas(page, "somar-pedido-confirmar", info)
  await confirma.getByRole("button", { name: "Somar pedidos", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/pedidos/${principal}$`))
  await expect(page.getByRole("heading", { name: "Cátia Lima" })).toBeVisible()
  const s = await sim.one("select status,somar_em from pedidos where id=$1", [somado])
  expect([s.status, s.somar_em]).toEqual(["somada", principal])
  expect((await sim.one("select status from pedidos where id=$1", [principal])).status).toBe("separacao")
  // as peças do somado vêm com o que já foi feito (1 achada)
  expect((await sim.one("select count(*)::int n from pedido_itens where pedido_id=$1 and adicional and status='encontrado'", [principal])).n).toBe(1)
  await expect(page.getByText("Peças adicionais").first()).toBeVisible()
  await semRolagemLateral(page)
  await capturarTemas(page, "somar-pedido-principal", info)
  await page.getByRole("button", { name: "Sobre as peças adicionais" }).click()
  const partes = page.getByRole("dialog", { name: "Peças adicionais" })
  await expect(partes).toContainText("Pedido ARV-1327")
  await expect(partes).not.toContainText("Venda ARV-1327")
  await capturarTemas(page, "somar-pedido-partes", info)
  await partes.getByRole("button", { name: "Desfazer soma" }).click()
  const desfazer = page.getByRole("dialog", { name: "Desfazer a soma do pedido ARV-1327?" })
  await expect(desfazer).toBeVisible()
  await desfazer.getByRole("button", { name: "Desfazer soma", exact: true }).click()
  await expect.poll(async () => (await sim.one("select status from pedidos where id=$1", [somado])).status).toBe("separacao")
  expect((await sim.one("select count(*)::int n from pedido_itens where pedido_id=$1 and not adicional", [somado])).n).toBe(4)
  expect((await sim.one("select count(*)::int n from pedido_itens where pedido_id=$1", [principal])).n).toBe(3)
  expect(sim.bloqueadas).toEqual([])
})

test("Postagem do principal lembra de marcar o pedido da Shopify somado como enviado", async ({ page, context, baseURL }, info) => {
  sim = await criarSimulacao({ status: "novo", papel: "gestor" })
  const principal = await pedido({ numero: "ARV-1316", qtd: 2, achadas: 2 })
  const somado = await pedido({ numero: "ARV-1327", qtd: 2, achadas: 2 })
  await sim.one("select somar_pedido($1,$2)", [somado, principal])
  const b = sim.banco
  await b.query("update pedido_itens set status='encontrado',conferido_em=now(),etiquetado_em=now(),qtd_bipada=qtd where pedido_id=$1", [principal])
  for (const st of ["conferencia", "bipagem", "faturamento"]) await b.query("update pedidos set status=$2 where id=$1", [principal, st])
  await b.query("update pedidos set nf_emitida_em=now(),pedido_fornecedor_em=now() where id=$1", [principal])
  await b.query("update pedidos set embalado_em=now() where id=$1", [principal])
  await b.query("update pedidos set frete_gerado_em=now() where id=$1", [principal])
  expect((await sim.one("select status from pedidos where id=$1", [principal])).status).toBe("pronto_envio")
  await sim.instalar(context, baseURL)
  await page.goto(`/pedidos/${principal}`)
  await expect(page.getByText("Marque também o pedido ARV-1327 como enviado na Shopify, com o mesmo rastreio.")).toBeVisible()
  await semRolagemLateral(page)
  await capturarTemas(page, "somar-pedido-postagem", info)
  expect(sim.bloqueadas).toEqual([])
})

test("funcionária não vê 'Somar a outro pedido' no menu", async ({ page, context, baseURL }) => {
  sim = await criarSimulacao({ status: "novo", papel: "funcionaria" })
  const id = (await sim.one("select id from pedidos limit 1")).id
  await sim.instalar(context, baseURL)
  await page.goto(`/pedidos/${id}`)
  await abrirMais(page)
  await expect(page.getByText("Reiniciar etapa")).toBeVisible()
  await expect(itemMenu(page, "Somar a outro pedido")).toHaveCount(0)
  expect(sim.bloqueadas).toEqual([])
})
