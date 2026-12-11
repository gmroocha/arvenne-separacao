import { test, expect } from "@playwright/test"
import { mkdirSync } from "node:fs"
import { criarSimulacao, SUPABASE_FICTICIO } from "../../scripts/simulacao/banco.mjs"
import { continuarAviso } from "./auxiliar.mjs"

let sim
test.afterEach(async () => { await sim?.fechar(); sim = null })
async function iniciar(context, baseURL, opcoes) {
  sim = await criarSimulacao(opcoes)
  await sim.instalar(context, baseURL, { logado: !opcoes?.troca && !opcoes?.somada })
  return sim
}
async function semQuebra(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
}

test("venda paga entra na expedição com o valor calculado pelo banco", async ({ page, context, baseURL }) => {
  await iniciar(context, baseURL, { status: "em_aberto" })
  await sim.banco.query(`update pedidos set cliente_telefone='11987654321',cliente_cpf='12345678909',
    entrega_cep='01001000',entrega_logradouro='Rua de teste',entrega_numero='10',entrega_bairro='Centro',
    entrega_cidade='São Paulo',entrega_uf='SP' where id=$1`, [sim.pedido.id])
  await page.goto(`/vendas/${sim.pedido.id}`)
  await expect(page.getByRole("textbox", { name: "Nome", exact: true })).toHaveValue("Cliente de teste")
  if ((page.viewportSize()?.width ?? 0) < 1024) await page.getByRole("button", { name: "Resumo", exact: true }).click()
  await page.getByRole("button", { name: "Pago", exact: true }).filter({ visible: true }).click()
  const dialog = page.getByRole("dialog", { name: "Marcar como pago", exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Confirmar pagamento" }).click()
  // V105: a venda paga continua em Vendas; o pedido abre só pelo aviso.
  await expect(page).toHaveURL(/\/vendas$/)
  await expect(page.getByText("Pedido entrou na expedição")).toBeVisible()
  await page.getByRole("button", { name: "Abrir pedido", exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/pedidos/${sim.pedido.id}$`))
  await expect(page.getByRole("button", { name: "Achei", exact: true })).toBeVisible()
  const p = await sim.one("select status,valor_pago from pedidos where id=$1", [sim.pedido.id])
  expect(p.status).toBe("novo")
  expect(Number(p.valor_pago)).toBe(100)
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("clique direito no cartão da venda abre as ações e marca como perdida", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL, { status: "em_aberto" })
  await page.goto("/vendas")
  const cartao = page.getByRole("link", { name: /Cliente de teste/ })
  await cartao.click({ button: "right" })
  const menu = page.getByRole("menu")
  await expect(menu.getByRole("menuitem", { name: "Abrir venda", exact: true })).toBeVisible()
  await expect(menu.getByRole("menuitem", { name: "Abrir em nova aba", exact: true })).toBeVisible()
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/venda-menu-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  await menu.getByRole("menuitem", { name: "Marcar como perdida", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Marcar como perdida?", exact: true })
  await dialog.getByRole("button", { name: "Marcar como perdida", exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await sim.one("select status from pedidos where id=$1", [sim.pedido.id])).status).toBe("perdida")
  await expect(page.getByText("Nenhuma venda aqui")).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("separação, conferência e bipagem preservam as duas unidades e o pedido segue sozinho", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL, { status: "novo" })
  await page.goto(`/pedidos/${sim.pedido.id}`)
  // Mover de etapa fica sempre à vista; quem decide se pode é o banco, e o diálogo explica o que será marcado.
  await page.getByRole("button", { name: "Mais ações", exact: true }).click()
  const menu = page.getByRole("dialog", { name: "Ações do pedido", exact: true }).or(page.getByRole("menu"))
  const concluido = menu.getByRole("button", { name: "Concluído", exact: true }).or(menu.getByRole("menuitem", { name: "Concluído", exact: true }))
  await expect(concluido).toBeEnabled()
  await concluido.scrollIntoViewIfNeeded()
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/etapas-menu-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  await page.keyboard.press("Escape")
  await expect(concluido).toBeHidden()
  await page.getByRole("button", { name: "Achei", exact: true }).click()
  await continuarAviso(page, "Separação", "Conferência")
  await page.getByRole("button", { name: "Conferida", exact: true }).click()
  await continuarAviso(page, "Conferência", "Bipagem")
  const campo = page.getByRole("textbox", { name: "Código da peça" })
  await campo.fill("FORA-DO-PEDIDO"); await campo.press("Enter")
  await expect(page.getByText("SKU FORA-DO-PEDIDO não é deste pedido.")).toBeVisible()
  await campo.fill("AN-1"); await campo.press("Enter")
  await expect.poll(async () => Number((await sim.one("select qtd_bipada from pedido_itens where id=$1", [sim.item.id])).qtd_bipada)).toBe(1)
  await campo.fill("AN-1"); await campo.press("Enter")
  await continuarAviso(page, "Bipagem", "Nota fiscal")
  await expect(page.getByRole("button", { name: /^Nota fiscal: / })).toBeVisible()
  expect(Number((await sim.one("select qtd_bipada from pedido_itens where id=$1", [sim.item.id])).qtd_bipada)).toBe(2)
  expect((await sim.one("select status from pedidos where id=$1", [sim.pedido.id])).status).toBe("faturamento")
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("cliente escolhe troca, recupera falha e muda para crédito", async ({ page, context, baseURL }) => {
  await iniciar(context, baseURL, { troca: true })
  sim.falharProximaEscolha()
  await page.goto(`/t/${sim.troca.token}`)
  await page.getByRole("button", { name: "Quero esta", exact: true }).click()
  await expect(page.getByText("Falha simulada. Tente novamente.")).toBeVisible()
  await page.getByRole("button", { name: "Quero esta", exact: true }).click()
  await expect(page.getByText(/Você escolheu R\$\s*120,00 de R\$\s*80,00/)).toBeVisible()
  await page.getByRole("button", { name: "Diminuir NOVO-1" }).click()
  await expect(page.getByText(/Você escolheu R\$\s*60,00 de R\$\s*80,00/)).toBeVisible()
  await page.getByRole("button", { name: /Prefiro crédito/ }).click()
  // Barra fixa: diferença em verde (crédito) e "Concluir" liberado com todas as peças escolhidas.
  await expect(page.getByRole("status", { name: "Diferença" })).toContainText(/80,00/)
  await expect(page.getByRole("status", { name: "Diferença" })).toContainText("fica de crédito para você")
  expect((await sim.one("select escolha_tipo from troca_pecas where troca_id=$1", [sim.troca.id])).escolha_tipo).toBe("credito")
  // Com crédito escolhido, o "Quero esta" fica em segundo plano para não parecer igual ao crédito.
  await expect(page.getByRole("button", { name: "Quero esta", exact: true })).toHaveAttribute("data-variant", "secondary")
  // No fim, ela conclui e vê a confirmação; mudar volta às opções.
  await page.screenshot({ path: `capturas/troca-concluir-${test.info().project.name}.png`, fullPage: true, animations: "disabled" })
  await page.getByRole("button", { name: /^Concluir/ }).click()
  const pronto = page.getByRole("region", { name: "Escolhas concluídas" })
  await expect(pronto.getByText("Pronto! Recebemos suas escolhas.")).toBeVisible()
  await expect(pronto.getByText(/Crédito R\$\s*80,00/)).toBeVisible()
  await page.screenshot({ path: `capturas/troca-concluida-${test.info().project.name}.png`, fullPage: true, animations: "disabled" })
  await pronto.getByRole("button", { name: "Mudar minhas escolhas" }).click()
  await expect(page.getByText(/Crédito de R\$\s*80,00 escolhido/)).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("V06/V08: atalho Trocar cria diferença e o recebimento atualiza o saldo", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL)
  await sim.banco.query(`insert into catalogo_site(variant_id,produto_id,sku,produto,preco,status)
    select n,n,'CAT-'||n,case when n=1 then 'Nova de teste' else 'Outra peça '||n end,150,'ACTIVE'
    from generate_series(1,20) n`)
  // Catálogo em dia (V23): sem isso o app dispararia a sincronização automática, que a barreira bloqueia.
  await sim.banco.query("insert into catalogo_sincronizacao(modo,iniciado_em) values ('completo',now())")
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await page.getByRole("button", { name: "Mais opções", exact: true }).click()
  await page.getByText("Trocar", { exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Adicionar peça", exact: true })
  await dialog.getByPlaceholder("Buscar por nome ou código").fill("Nova de teste")
  await dialog.getByRole("button", { name: "Adicionar", exact: true }).click()
  await dialog.getByRole("button", { name: /^Salvar/ }).click()
  await expect.poll(async () => Number((await sim.one("select total from v_pedidos where id=$1", [sim.pedido.id])).total)).toBe(150)
  expect(Number((await sim.one("select saldo from v_pedido_acerto where pedido_id=$1", [sim.pedido.id])).saldo)).toBe(50)
  expect(sim.requisicoes.filter((r) => r.path.endsWith("/rpc/substituir_item"))).toHaveLength(1)
  expect(sim.requisicoes.some((r) => r.path.endsWith("/rpc/adicionar_itens"))).toBe(false)
  await sim.ocioso()
  await sim.banco.query("update pedido_itens set status='encontrado',conferido_em=now(),etiquetado_em=now(),qtd_bipada=qtd,bipado_em=now() where pedido_id=$1 and status<>'removido'", [sim.pedido.id])
  await sim.banco.query("update pedidos set status='faturamento' where id=$1", [sim.pedido.id])
  await page.reload()
  await page.getByRole("button", { name: "Diferença recebida", exact: true }).click()
  await expect.poll(async () => Number((await sim.one("select total_pago from v_pedidos where id=$1", [sim.pedido.id])).total_pago)).toBe(150)
  await expect(page.getByText("Saldo acertado", { exact: true })).toBeVisible()
  await page.getByText("Acerto do pedido", { exact: true }).scrollIntoViewIfNeeded()
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/acerto-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("V37: falta na Conferência mantém o pedido na Conferência e resolver volta para ela", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL, { status: "novo" })
  await sim.banco.query("insert into pedido_itens(pedido_id,origem,nome,sku,qtd,preco,ordem) values ($1,'avulso','Brinco de teste','BR-2',1,30,2)", [sim.pedido.id])
  await sim.banco.query("update pedido_itens set status='encontrado' where pedido_id=$1", [sim.pedido.id])
  await sim.banco.query("update pedidos set status='conferencia' where id=$1", [sim.pedido.id])
  // A falta nasce na Conferência: o banco leva o pedido ao desvio e guarda de onde ele veio.
  await sim.banco.query("update pedido_itens set status='falta' where id=$1", [sim.item.id])
  expect(await sim.one("select status,etapa_antes_desvio from pedidos where id=$1", [sim.pedido.id])).toEqual({ status: "avisar_cliente", etapa_antes_desvio: "conferencia" })
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await expect(page.getByText("Avise a cliente", { exact: true })).toBeVisible()
  // A etapa atual da tela é a Conferência (e não a Separação), com o selo do desvio.
  if ((page.viewportSize()?.width ?? 0) < 1024) await expect(page.getByRole("button", { name: /Etapa 2 de 8 · Conferência/ })).toBeVisible()
  else await expect(page.getByRole("listitem").filter({ hasText: "Conferência" }).getByText("(etapa atual)")).toBeAttached()
  await expect(page.getByRole("heading", { name: /A conferir/ })).toBeVisible()
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/desvio-conferencia-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  // Resolver a falta (peça removida) devolve o pedido à Conferência, não à Separação.
  await page.getByRole("button", { name: "Resolver", exact: true }).click()
  await page.getByText("Remover", { exact: true }).click()
  await expect.poll(async () => (await sim.one("select status from pedidos where id=$1", [sim.pedido.id])).status).toBe("conferencia")
  // V57: a mesma requisição conclui peça e etapa; não depende mais de uma segunda RPC.
  expect(sim.requisicoes.filter((r) => r.metodo === "POST" && r.path.endsWith("/rpc/alterar_item"))).toHaveLength(1)
  expect(sim.requisicoes.filter((r) => r.path.endsWith("/rpc/sair_do_desvio"))).toHaveLength(0)
  await expect(page.getByText("Avise a cliente", { exact: true })).toBeHidden()
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("V01: cliente continua vendo a compra no romaneio da venda somada", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL, { somada: true })
  await page.goto(`/r/${sim.vendaSomada.token_publico}`)
  await expect(page.getByText("Brinco somado", { exact: true })).toBeVisible()
  await expect(page.getByText("Colar somado", { exact: true })).toBeVisible()
  await expect(page.getByText(/Estas peças foram somadas ao pedido/)).toBeVisible()
  await expect(page.getByText(/60,00/, { exact: false })).toBeVisible()
  expect(Number((await sim.one("select total_geral from v_pedidos where id=$1", [sim.pedido.id])).total_geral)).toBe(160)
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/romaneio-somada-${info.project.name}.png`, fullPage: true, animations: "disabled" })
})

test("vigia avisa sem alterar o pedido e mostra o detalhe", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL, { aviso: true })
  await page.goto("/")
  await expect(page.getByText(/aviso.*para conferir nos pedidos/)).toBeVisible()
  await page.getByRole("button", { name: "Ver avisos", exact: true }).click()
  await expect(page.getByRole("dialog").getByText("Há peças pendentes, em falta ou com trabalho incompleto nesta etapa.")).toBeVisible()
  expect((await sim.one("select status from pedidos where id=$1", [sim.pedido.id])).status).toBe("faturamento")
  await expect(page.getByRole("dialog").getByText("A verificação só avisa. Nenhum pedido é alterado por ela.")).toBeInViewport({ ratio: 1 })
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/vigia-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  await semQuebra(page)
  // A barra de avisos fica só na Expedição; nas outras listas o foco é o trabalho daquela página.
  for (const [caminho, titulo] of [["/vendas", "Vendas"], ["/arquivo", "Arquivo"], ["/clube", "Clube"]]) {
    await page.goto(caminho)
    await expect(page.getByRole("heading", { level: 1, name: titulo, exact: true })).toBeVisible()
    await expect(page.getByText(/aviso.*para conferir nos pedidos/)).toHaveCount(0)
  }
})

test("V31: Edge, Storage e RPC de escrita nunca chegam à rede real", async ({ page, context, baseURL }) => {
  await iniciar(context, baseURL)
  await page.goto("/")
  const paths = ["/functions/v1/catalogo-sync", "/storage/v1/object/fotos/arquivo.webp", "/rest/v1/rpc/funcao_nao_permitida"]
  const resultados = await page.evaluate(async ({ sb, paths }) => Promise.all(paths.map(async (path) => (await fetch(sb + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status)), { sb: SUPABASE_FICTICIO, paths })
  expect(resultados).toEqual([403, 403, 400]) // a RPC desconhecida é recusada pelo banco fictício
  expect(sim.bloqueadas).toHaveLength(2)
})

test("foto ampliada tem moldura com espaço e o X fica dentro da foto", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL)
  // Foto retrangular de propósito: o X deve ficar dentro da imagem visível, não no canto do diálogo.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#eee"/></svg>`
  await sim.banco.query("insert into pecas_clube(codigo,nome,preco,foto_url) values ('CL-FOTO','Anel corações',10,$1)", [`data:image/svg+xml,${encodeURIComponent(svg)}`])
  await page.goto("/clube")
  await page.getByRole("button").filter({ has: page.getByRole("img", { name: "Anel corações" }) }).click()
  const dialog = page.getByRole("dialog", { name: "Anel corações" })
  const foto = dialog.getByRole("img", { name: "Anel corações" })
  await expect(foto).toBeVisible()
  await expect.poll(() => foto.evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true)
  // O diálogo abre crescendo de 95% a 100%: medir antes do fim da animação dava 0,94998 (falha intermitente no GitHub).
  await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  const [d, f, x] = await Promise.all([dialog.boundingBox(), foto.boundingBox(), dialog.getByRole("button", { name: "Fechar" }).boundingBox()])
  // Moldura: a foto não encosta na borda do diálogo.
  expect(f.x - d.x).toBeGreaterThanOrEqual(6)
  expect(d.x + d.width - (f.x + f.width)).toBeGreaterThanOrEqual(6)
  expect(f.y - d.y).toBeGreaterThanOrEqual(6)
  expect(d.y + d.height - (f.y + f.height)).toBeGreaterThanOrEqual(6)
  // X inteiro dentro da área da foto.
  expect(x.x).toBeGreaterThanOrEqual(f.x)
  expect(x.y).toBeGreaterThanOrEqual(f.y)
  expect(x.x + x.width).toBeLessThanOrEqual(f.x + f.width)
  expect(x.y + x.height).toBeLessThanOrEqual(f.y + f.height)
  // A foto ocupa o espaço disponível (limitada pela largura ou pela altura da tela), sem encolher.
  const { width: vw, height: vh } = page.viewportSize()
  expect(Math.max(f.width / Math.min(vw - 56, 648), f.height / (vh * 0.85 - 24))).toBeGreaterThan(0.95)
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/foto-ampliada-${info.project.name}.png`, animations: "disabled" })
  await semQuebra(page)
})

test("peças repetidas: seleciona os pedidos do dia e mostra o prazo de cada pedido", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL, { status: "novo" })
  // Três pedidos com o anel AN-1; o brinco BR-9 só nos pedidos da Bruna e da Carla. A Carla está atrasada.
  for (const [nome, pago] of [["Bruna Teste", "now() - interval '1 hour'"], ["Carla Atrasada", "now() - interval '10 days'"]]) {
    const p = await sim.one(`insert into pedidos(origem,status,cliente_nome,pago_em) values ('whatsapp','novo',$1,${pago}) returning id`, [nome])
    await sim.banco.query(`insert into pedido_itens(pedido_id,origem,nome,sku,qtd,preco,status,ordem)
      values ($1,'avulso','Anel de teste','AN-1',1,50,'pendente',0),($1,'avulso','Brinco','BR-9',1,30,'pendente',1)`, [p.id])
  }
  await page.goto("/repetidas")
  const anel = page.getByText("AN-1", { exact: true })
  const brinco = page.getByText("BR-9", { exact: true })
  await expect(anel).toBeVisible()
  await expect(brinco).toBeVisible()
  // Prazo em cada pedido: o da Carla aparece como atrasado.
  await expect(page.getByRole("link", { name: /Carla Atrasada/ }).first().getByText(/atrasado/)).toBeVisible()

  await page.getByRole("button", { name: /Selecionar pedidos/ }).click()
  const escolha = page.getByRole("dialog", { name: "Pedidos para separar" })
  await expect(escolha.getByText("Carla Atrasada")).toBeVisible()
  await escolha.getByRole("checkbox").nth(0).waitFor()
  await escolha.locator("label").filter({ hasText: "Cliente de teste" }).getByRole("checkbox").click()
  await escolha.locator("label").filter({ hasText: "Bruna Teste" }).getByRole("checkbox").click()
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/repetidas-selecao-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  await escolha.getByRole("button", { name: "Pronto", exact: true }).click()
  await expect(escolha).toBeHidden()

  await expect(page.getByText("Repetidas entre 2 de 3 pedidos.")).toBeVisible()
  await expect(anel).toBeVisible()
  await expect(brinco).toHaveCount(0) // só a Bruna tem o brinco entre os escolhidos
  await expect(page.getByText("2 pedidos", { exact: false })).toBeVisible()
  await page.screenshot({ path: `capturas/repetidas-${info.project.name}.png`, fullPage: true, animations: "disabled" })

  // A seleção do dia continua depois de recarregar; "Ver todos" volta a mostrar tudo.
  await page.reload()
  await expect(page.getByText("Repetidas entre 2 de 3 pedidos.")).toBeVisible()
  await page.getByRole("button", { name: "Ver todos", exact: true }).click()
  await expect(brinco).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("peças repetidas: opção inclui pedidos em etapas avançadas, menos os concluídos", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL, { status: "novo" })
  // Mesmo anel AN-1 num pedido já na Conferência (peça encontrada) e num concluído; o pedido semeado segue em Novo.
  await sim.banco.exec("set session_replication_role = replica")
  for (const [nome, status] of [["Daniela Conferindo", "conferencia"], ["Elisa Concluida", "enviado"]]) {
    const p = await sim.one(`insert into pedidos(origem,status,cliente_nome,numero,pago_em) values ('whatsapp',$1,$2,$3,now() - interval '1 hour') returning id`, [status, nome, `W09${nome.length}`])
    await sim.banco.query(`insert into pedido_itens(pedido_id,origem,nome,sku,qtd,preco,status,ordem)
      values ($1,'avulso','Anel de teste','AN-1',1,50,'encontrado',0)`, [p.id])
  }
  await sim.banco.exec("set session_replication_role = origin")
  await page.goto("/repetidas")
  const anel = page.getByText("AN-1", { exact: true })
  await expect(page.getByText("Nenhuma peça repetida")).toBeVisible()

  const opcao = page.getByRole("checkbox", { name: "Incluir pedidos em etapas avançadas" })
  await opcao.click()
  await expect(anel).toBeVisible()
  const daniela = page.getByRole("link", { name: /Daniela Conferindo/ })
  await expect(daniela.getByText("Conferência", { exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: /Elisa Concluida/ })).toHaveCount(0)
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/repetidas-avancadas-${info.project.name}.png`, fullPage: true, animations: "disabled" })

  // A escolha fica guardada neste aparelho; desmarcar volta à regra da separação.
  await page.reload()
  await expect(opcao).toBeChecked()
  await expect(anel).toBeVisible()
  await opcao.click()
  await expect(anel).toHaveCount(0)
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("V33: Clube carrega mais peças além das 30 primeiras", async ({ page, context, baseURL }, info) => {
  await iniciar(context, baseURL)
  await sim.banco.query(`insert into pecas_clube(codigo,nome,preco,created_at)
    select 'CL-'||lpad(n::text,2,'0'),'Peça '||n,10,now()-n*interval '1 minute' from generate_series(1,31) n`)
  await page.goto("/clube")
  await expect(page.getByText("CL-30", { exact: true })).toBeVisible()
  await expect(page.getByText("CL-31", { exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "Carregar mais", exact: true }).click()
  await expect(page.getByText("CL-31", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Carregar mais", exact: true })).toHaveCount(0)
  await page.screenshot({ path: `capturas/clube-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("V34: busca de vendas acha pedido além dos primeiros da lista", async ({ page, context, baseURL }) => {
  await iniciar(context, baseURL)
  await sim.banco.query(`insert into pedidos(origem,status,cliente_nome,numero,pedido_em)
    select 'whatsapp','em_aberto','Cliente '||n,'W9'||lpad(n::text,3,'0'),now()-n*interval '1 minute' from generate_series(1,301) n`)
  await page.goto("/vendas")
  await expect(page.getByRole("link", { name: /#W9001 · Cliente 1 / })).toBeVisible()
  await expect(page.getByRole("link", { name: /#W9301/ })).toHaveCount(0)
  await page.getByPlaceholder("Número, cliente ou telefone").fill("W9301")
  await expect(page.getByRole("link", { name: /#W9301 · Cliente 301/ })).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
})

test("troca enviada: sem botão Reenviar e botões de copiar com contorno único no meio", async ({ page, context, baseURL }, info) => {
  sim = await criarSimulacao({ troca: true })
  await sim.instalar(context, baseURL, { logado: true })
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await expect(page.getByText(/aguardando escolha desta peça/)).toBeVisible()
  await expect(page.getByRole("button", { name: "Reenviar" })).toHaveCount(0)
  // Contorno cinza é a borda de 1 px do shadcn: na junção só a borda do primeiro (o segundo fica sem a esquerda).
  const msg = await page.getByRole("button", { name: "Copiar mensagem" }).boundingBox()
  const link = await page.getByRole("button", { name: "Copiar link" }).boundingBox()
  const bordaDireita = await page.getByRole("button", { name: "Copiar mensagem" }).evaluate((b) => getComputedStyle(b).borderRightWidth)
  const bordaEsquerda = await page.getByRole("button", { name: "Copiar link" }).evaluate((b) => getComputedStyle(b).borderLeftWidth)
  expect([bordaDireita, bordaEsquerda]).toEqual(["1px", "0px"])
  expect(Math.abs(msg.x + msg.width - link.x)).toBeLessThan(0.5)
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/copiar-grupo-${info.project.name}.png`, clip: { x: msg.x - 4, y: msg.y - 4, width: msg.width + link.width + 8, height: msg.height + 8 } })
  await page.screenshot({ path: `capturas/troca-enviada-${info.project.name}.png`, animations: "disabled" })
  expect(sim.bloqueadas).toEqual([])
})

// Troca concluída como crédito: saldo a favor da cliente, acerto pendente, pedido em Nota fiscal.
async function trocaComCredito(context, baseURL) {
  sim = await criarSimulacao({ troca: true })
  await sim.instalar(context, baseURL, { logado: true })
  // Uma segunda peça continua no pedido (só o anel vira crédito), para ele poder seguir para Nota fiscal.
  await sim.banco.query("insert into pedido_itens(pedido_id,origem,nome,sku,qtd,preco,status,ordem) values ($1,'avulso','Colar','CO-9',1,10,'pendente',5)", [sim.pedido.id])
  const tp = (await sim.banco.query("select id from troca_pecas limit 1")).rows[0].id
  await sim.banco.query("select troca_aprovar($1,$2,'credito',null)", [sim.troca.id, tp])
  await sim.banco.query("update pedido_itens set status='encontrado',conferido_em=now(),etiquetado_em=now(),qtd_bipada=qtd,bipado_em=now() where pedido_id=$1 and status in ('pendente','falta')", [sim.pedido.id])
  await sim.banco.query("update pedidos set status='faturamento', cliente_email='ana@example.test' where id=$1", [sim.pedido.id])
}
const mostrarDados = async (page) => { if ((page.viewportSize()?.width ?? 0) < 1024) await page.getByRole("button", { name: "Mostrar ou esconder" }).click() }

test("crédito da troca: reembolso fica pendente com selo até marcar Reembolsado", async ({ page, context, baseURL }, info) => {
  await trocaComCredito(context, baseURL)
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await expect(page.getByText("Pergunte à cliente se prefere o reembolso")).toBeVisible()
  await mostrarDados(page)
  await expect(page.getByText("A definir")).toBeVisible()
  await page.getByRole("button", { name: "Reembolsar", exact: true }).click()
  await expect(page.getByRole("button", { name: "Reembolsado", exact: true })).toBeVisible()
  await expect(page.getByText("Reembolso pendente").first()).toBeVisible()
  expect((await sim.one("select situacao from v_creditos_cliente where pedido_id=$1", [sim.pedido.id])).situacao).toBe("reembolso_pendente")
  mkdirSync("capturas", { recursive: true })
  await page.screenshot({ path: `capturas/credito-reembolso-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  // Selo no cartão da Expedição para cobrar a equipe.
  await page.goto("/")
  const cartao = page.getByRole("link", { name: /Cliente de teste/ }).first()
  await cartao.scrollIntoViewIfNeeded()
  await expect(cartao.getByText("Reembolso pendente")).toBeVisible()
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await page.getByRole("button", { name: "Reembolsado", exact: true }).click()
  await expect(page.getByRole("button", { name: "Desfazer reembolso" })).toBeVisible()
  expect((await sim.one("select situacao from v_creditos_cliente where pedido_id=$1", [sim.pedido.id])).situacao).toBe("reembolsado")
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("crédito guardado aparece na próxima venda da mesma cliente e é marcado como usado", async ({ page, context, baseURL }, info) => {
  await trocaComCredito(context, baseURL)
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await page.getByRole("button", { name: "Guardar para o próximo pedido" }).click()
  await expect(page.getByText("Fica na ficha da cliente")).toBeVisible()
  await mostrarDados(page)
  await expect(page.getByText("Crédito guardado").first()).toBeVisible()
  const venda = await sim.one("insert into pedidos(origem,status,cliente_nome,cliente_email) values ('whatsapp','em_aberto','Ana','ana@example.test') returning id")
  await page.goto(`/vendas/${venda.id}`)
  const aviso = page.getByRole("alert").filter({ hasText: "de crédito" })
  await expect(aviso).toBeVisible()
  await page.screenshot({ path: `capturas/credito-proximo-${info.project.name}.png`, fullPage: true, animations: "disabled" })
  await aviso.getByRole("button", { name: "Usar neste pedido" }).click()
  await page.getByRole("dialog", { name: "Usar o crédito neste pedido?" }).getByRole("button", { name: "Usar crédito" }).click()
  await expect(page.getByText(/usado neste pedido/)).toBeVisible()
  const c = await sim.one("select situacao, usado_pedido_id from v_creditos_cliente where pedido_id=$1", [sim.pedido.id])
  expect([c.situacao, c.usado_pedido_id]).toEqual(["credito_usado", venda.id])
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

test("peças trocadas: selo, diálogo com valores do banco e histórico por filtros", async ({ page, context, baseURL }, info) => {
  sim = await criarSimulacao({ troca: true })
  await sim.instalar(context, baseURL, { logado: true })
  const q = (s, a) => sim.banco.query(s, a)
  const tp = (await q("select id from troca_pecas limit 1")).rows[0].id
  const op = (await q("select id from troca_opcoes limit 1")).rows[0].id
  await q("update trocas set cobrir_ate=10 where id=$1", [sim.troca.id])
  await q("select troca_aprovar($1,$2,'opcao',$3)", [sim.troca.id, tp, op])
  await q("update pedido_itens set status='encontrado',conferido_em=now(),etiquetado_em=now(),qtd_bipada=qtd,bipado_em=now() where pedido_id=$1", [sim.pedido.id])
  await q("update pedidos set status='faturamento' where id=$1", [sim.pedido.id])
  await q("insert into pedido_eventos(pedido_id,tipo,texto,usuario_email) values ($1,'nota','Embalar para presente','gustavo@arvenne.com.br')", [sim.pedido.id])
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await page.getByRole("button", { name: /Peças trocadas/ }).first().click()
  const alteracoes = page.getByRole("dialog", { name: "Peças trocadas e removidas" })
  await expect(alteracoes.getByText("Sai do pedido")).toBeVisible()
  await expect(alteracoes.getByText("Entra no lugar")).toBeVisible()
  await expect(alteracoes.getByText("Arvenne cobriu")).toBeVisible()
  await expect(alteracoes.getByText("Cliente paga")).toBeVisible()
  await page.screenshot({ path: `capturas/alteracoes-${info.project.name}.png`, animations: "disabled" })
  await page.keyboard.press("Escape")
  await expect(alteracoes).toBeHidden()
  // Dados do pedido: a cobertura da loja aparece à parte e a linha das peças trocadas abre o mesmo diálogo.
  if ((page.viewportSize()?.width ?? 0) < 1024) await page.getByRole("button", { name: "Mostrar ou esconder" }).click()
  await expect(page.getByText("Arvenne cobriu na troca")).toBeVisible()
  await page.getByRole("button", { name: "Peças trocadas (1)" }).click()
  await expect(alteracoes).toBeVisible()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Histórico", exact: true }).click()
  const historico = page.getByRole("dialog", { name: "Histórico do pedido" })
  await expect(historico.getByText("Embalar para presente")).toBeVisible()
  await expect(historico.getByText("Hoje", { exact: true })).toBeVisible()
  await historico.getByRole("radio", { name: "Notas" }).click()
  await expect(historico.getByText("Troca concluída")).toHaveCount(0)
  await expect(historico.getByText("Embalar para presente")).toBeVisible()
  // O conteúdo começa na mesma margem do título (antes ficava centralizado longe do título no PC).
  const [titulo, campo] = await Promise.all([historico.getByRole("heading", { name: "Histórico do pedido" }).boundingBox(), historico.getByRole("textbox", { name: "Nova nota" }).boundingBox()])
  expect(Math.abs(titulo.x - campo.x)).toBeLessThanOrEqual(2)
  await page.screenshot({ path: `capturas/historico-${info.project.name}.png`, animations: "disabled" })
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

// Esteira: Nota fiscal → Embalagem e frete → Postagem → Concluído. Sem peso; um botão por passo e o pedido avança sozinho.
test("etapa Embalagem e frete: sem peso; \"Frete gerado\" (com a embalagem feita) leva o pedido para a Postagem e \"Postado\" para Concluídos", async ({ page, context, baseURL }) => {
  await iniciar(context, baseURL, { status: "novo" })
  await sim.banco.query("update pedido_itens set status='encontrado',conferido_em=now(),etiquetado_em=now(),qtd_bipada=qtd,bipado_em=now() where pedido_id=$1", [sim.pedido.id])
  await sim.banco.query("update pedidos set nf_emitida_em=now(),pedido_fornecedor_em=now(),embalado_em=now(),status='embalagem',entrega_cep='01001000',entrega_logradouro='Rua A',entrega_numero='1',entrega_bairro='Centro',entrega_cidade='São Paulo',entrega_uf='SP',cliente_cpf='12345678909' where id=$1", [sim.pedido.id])
  await page.goto(`/pedidos/${sim.pedido.id}`)
  await expect(page.getByText("Peso da caixa fechada")).toHaveCount(0)
  await expect(page.getByRole("textbox", { name: /Peso da caixa/ })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Concluir frete" })).toHaveCount(0)
  await page.getByRole("button", { name: "Frete gerado", exact: true }).click()
  await expect.poll(async () => (await sim.one("select status from pedidos where id=$1", [sim.pedido.id])).status).toBe("pronto_envio")
  await continuarAviso(page, "Embalagem e frete", "Postagem")
  await expect(page.getByRole("button", { name: "Postado", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Postado", exact: true }).click()
  // V107: pedido do WhatsApp passa por "Enviar rastreio" antes de Concluído.
  await expect.poll(async () => (await sim.one("select status from pedidos where id=$1", [sim.pedido.id])).status).toBe("enviar_rastreio")
  await continuarAviso(page, "Postagem", "Enviar rastreio")
  await page.getByRole("button", { name: "Mensagem enviada", exact: true }).click()
  await expect.poll(async () => (await sim.one("select status from pedidos where id=$1", [sim.pedido.id])).status).toBe("enviado")
  await continuarAviso(page, "Enviar rastreio", "Concluído")
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})

// Time Arvenne: cadastrar pessoas, designar por etapa, ver o avatar no cartão e filtrar na Expedição.
test("time: cadastrar pessoa, designar a etapa do pedido e filtrar a Expedição", async ({ page, context, baseURL }) => {
  await iniciar(context, baseURL, { status: "novo" })
  // V109: só o gestor mexe no Time. O login de teste é o da "Ana Paula", já cadastrada como gestora (no app real o
  // Gustavo marca o próprio registro como gestor uma vez e promove a segunda pessoa pela tela).
  await sim.banco.query("insert into equipe(nome,email,papel) values ('Ana Paula','teste@example.test','gestor')")
  await page.goto("/time")
  await expect(page.getByText("teste@example.test")).toBeVisible()
  expect((await sim.one("select email, ativo, papel from equipe where nome='Ana Paula'"))).toEqual({ email: "teste@example.test", ativo: true, papel: "gestor" })
  await page.getByRole("button", { name: "Adicionar pessoa" }).click()
  await page.getByRole("textbox", { name: "Nome" }).fill("Bia")
  await page.getByRole("button", { name: "Salvar", exact: true }).click()
  await expect(page.getByText("Bia", { exact: true })).toBeVisible()
  const ana = (await sim.one("select id from equipe where nome='Ana Paula'")).id
  // Designar pela tela do pedido.
  await page.goto(`/pedidos/${sim.pedido.id}`)
  // O responsável mora ao lado da busca: menu rápido da etapa atual e "Todas as etapas…" (uma pessoa por etapa).
  const itemMenu = (nome) => page.getByRole("menuitem", { name: nome }).or(page.getByRole("button", { name: nome, exact: true }))
  await page.getByRole("button", { name: /Mudar responsável/ }).click()
  await itemMenu("Ana Paula").click()
  await expect.poll(async () => (await sim.one("select responsaveis from pedidos where id=$1", [sim.pedido.id])).responsaveis).toEqual({ separacao: ana })
  expect(Number((await sim.one("select count(*) n from pedido_eventos where tipo='designado' and pedido_id=$1", [sim.pedido.id])).n)).toBe(1)
  await page.getByRole("button", { name: /Mudar responsável/ }).click()
  await itemMenu("Todas as etapas…").click()
  await page.getByRole("combobox", { name: "Responsável por Conferência" }).click()
  await page.getByRole("option", { name: "Ana Paula" }).click()
  await expect.poll(async () => (await sim.one("select responsaveis from pedidos where id=$1", [sim.pedido.id])).responsaveis).toEqual({ separacao: ana, conferencia: ana })
  await page.keyboard.press("Escape")
  // Expedição: avatar no cartão e filtro.
  await page.goto("/")
  await expect(page.getByRole("link", { name: /Cliente de teste/ }).first().getByRole("img", { name: "Ana Paula" })).toBeVisible()
  await page.getByRole("combobox", { name: "Filtrar por pessoa" }).click()
  await page.getByRole("option", { name: "Bia" }).click()
  await expect(page.getByRole("link", { name: /Cliente de teste/ })).toHaveCount(0)
  await page.getByRole("combobox", { name: "Filtrar por pessoa" }).click()
  await page.getByRole("option", { name: /^Comigo/ }).click()
  await expect(page.getByRole("link", { name: /Cliente de teste/ }).first()).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
  await semQuebra(page)
})
