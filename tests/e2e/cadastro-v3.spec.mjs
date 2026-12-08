import { test, expect } from "@playwright/test"
import { criarSimulacao } from "../../scripts/simulacao/banco.mjs"
import { capturarTemas } from "./auxiliar.mjs"

// Cadastro v3: variações em até 4 grupos (cor + personalizada salva + tamanho), cor nova escrita na hora, máscara do multiplicador,
// piercing com detalhes, pedras em grupos e guia "Como medir". Banco em memória; códigos vêm de cadastro_previa / cadastro_salvar.
let sim
test.afterEach(async () => { await sim?.fechar(); sim = null })

const codigo = (page) => page.getByLabel("Código", { exact: true })
const gaveta = (page, nome) => page.getByRole("dialog", { name: nome })
const toast = (page, texto) => page.getByRole("region", { name: /Notifications/ }).getByText(texto)
const cap = (page, nome, info, opcoes) => capturarTemas(page, `cadastro3-${nome}`, info, opcoes)
async function tipo(page, nome) {
  const r = page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: nome })
  await expect(async () => { if (!(await r.isChecked())) await r.click(); await expect(r).toBeChecked({ timeout: 1000 }) }).toPass()
}

async function abrirNovo(page, context, baseURL) {
  sim = await criarSimulacao({ papel: "gestor" })
  await sim.instalar(context, baseURL)
  await page.goto("/cadastro/novo")
  await expect(codigo(page)).toBeFocused()
}

async function personalizada(page, nome, valores, info) {
  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Personalizada/ }).click()
  const gp = gaveta(page, "Variação personalizada")
  if (await gp.getByRole("button", { name: /^Criar nova/ }).count()) await gp.getByRole("button", { name: /^Criar nova/ }).click()
  await gp.getByLabel("Nome da variação").fill(nome)
  for (const [v, c] of valores) {
    await gp.getByLabel("Valor", { exact: true }).fill(v)
    await gp.getByLabel("Código", { exact: true }).fill(c)
    if (info) await cap(page, "gaveta-personalizada", info)
    await gp.getByRole("button", { name: "Adicionar", exact: true }).click()
  }
  await gp.getByRole("button", { name: `Pronto (${valores.length})` }).click()
}

test("anel em 3 grupos: cor com cor nova, personalizada com código e tamanho; a personalizada fica salva para a próxima peça", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("an335")
  await page.getByLabel("Nome", { exact: true }).fill("Anel Gota")
  await tipo(page, "Anel")

  // Multiplicador com máscara: "302" vira "30,2"; letras não entram.
  const mult = page.getByLabel("Multiplicador", { exact: true })
  await mult.pressSequentially("302")
  await expect(mult).toHaveValue("30,2")
  await mult.fill("")
  await mult.pressSequentially("2a,55")
  await expect(mult).toHaveValue("2,5")

  // Cor: Safira da lista + cor nova escrita (prévia tracejada com sigla sugerida).
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  const gc = gaveta(page, "Cores")
  await gc.getByRole("button", { name: "Safira", exact: true }).click()
  // Bolinha de 16 px com a cor da lista antes do nome.
  const bolinhaSafira = gc.getByRole("button", { name: "Safira", exact: true }).locator("[data-bolinha]")
  await expect(bolinhaSafira).toHaveAttribute("data-bolinha", "#1F4FA3")
  await expect(bolinhaSafira).toHaveCSS("width", "16px")
  await expect(gc.getByRole("button", { name: "Furta-cor", exact: true }).locator("[data-bolinha]")).toHaveAttribute("data-bolinha", "furta_cor")
  await cap(page, "gaveta-cores", info)
  await gc.getByLabel("Nova cor").fill("ouro velho")
  await expect(gc.getByRole("button", { name: "Adicionar Ouro velho" })).toBeVisible()
  await gc.getByLabel("Cor da bolinha").fill("#b8860b")
  await expect(gc.getByRole("button", { name: "Adicionar Ouro velho" }).locator("[data-bolinha]")).toHaveAttribute("data-bolinha", "#B8860B")
  await cap(page, "gaveta-cor-nova", info)
  await gc.getByRole("button", { name: "Adicionar Ouro velho" }).click()
  await gc.getByLabel("Código de Ouro velho").fill("ov")
  await gc.getByRole("button", { name: "Pronto (2)" }).click()

  await personalizada(page, "Formato da pedra", [["Redondo", "rd"], ["Gota", "gt"]], info)

  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "N°14", exact: true }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "Pronto (1)" }).click()

  // 2 cores × 2 formatos × 1 tamanho; código na ordem cor, personalizada, medida.
  await expect(page.getByRole("heading", { name: /Confira as variações/ })).toContainText("(4)")
  const linha = (r) => page.getByRole("button", { name: new RegExp(`^${r}`) })
  await expect(linha("Safira · Redondo · N°14")).toContainText("AN335-SF-RD-14")
  await expect(linha("Ouro velho · Gota · N°14")).toContainText("AN335-OV-GT-14")
  await linha("Safira · Redondo · N°14").scrollIntoViewIfNeeded()
  await cap(page, "revisao-3-grupos", info)

  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "AN335 salvo")).toBeVisible({ timeout: 15_000 })
  const cods = (await sim.banco.query("select codigo from cadastro_variacoes where excluido_em is null order by ordem")).rows.map((r) => r.codigo)
  expect(cods).toEqual(["AN335-SF-RD-14", "AN335-SF-GT-14", "AN335-OV-RD-14", "AN335-OV-GT-14"])
  expect(await sim.one("select sigla, hex from cadastro_cores where nome = 'Ouro velho' and ativo")).toEqual({ sigla: "OV", hex: "#B8860B" }) // cor nova entrou na lista, com a bolinha

  // Próxima peça: a personalizada salva aparece com os valores e os códigos.
  await page.goto("/cadastro/novo")
  await codigo(page).fill("an336")
  await tipo(page, "Anel")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Personalizada/ }).click()
  const gs = gaveta(page, "Variação personalizada")
  await expect(gs.getByRole("button", { name: /^Formato da pedra/ })).toContainText("Redondo · Gota")
  await cap(page, "gaveta-personalizadas-salvas", info)
  await gs.getByRole("button", { name: /^Formato da pedra/ }).click()
  await gs.getByRole("button", { name: "Gota", exact: true }).click()
  await gs.getByRole("button", { name: "Pronto (1)" }).click()
  await expect(page.getByRole("button", { name: /^Gota/ })).toContainText("AN336-GT")
  expect(sim.bloqueadas).toEqual([])
})

test("piercing: medidas próprias, detalhes, pedras em grupos, localização na lista e guia de medidas", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("pc-1")
  await page.getByLabel("Nome", { exact: true }).fill("Piercing Argola")
  await tipo(page, "Piercing")
  await page.getByLabel("Multiplicador", { exact: true }).fill("4")

  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Espessura/ }).click()
  await gaveta(page, "Espessura").getByRole("button", { name: "1mm", exact: true }).click()
  await gaveta(page, "Espessura").getByRole("button", { name: "Pronto (1)" }).click()

  await page.getByRole("radiogroup", { name: "Gaveteiro" }).getByRole("radio", { name: "O", exact: true }).click()
  await page.getByRole("radiogroup", { name: "Gaveta" }).getByRole("radio", { name: "12", exact: true }).click()

  await page.getByRole("button", { name: /^Pedra natural/ }).click()
  await page.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).click()
  await page.getByRole("button", { name: /^Pérola/ }).click()
  await page.getByRole("toolbar", { name: "Pérola" }).getByRole("button", { name: "Pérola barroca", exact: true }).click()
  // Zircônia, moissanite e vidro continuam nos detalhes técnicos; bolinha nas pedras.
  await expect(page.getByRole("button", { name: /^Zircônia, moissanite e vidro/ })).toBeVisible()
  await expect(page.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).locator("[data-bolinha]")).toHaveAttribute("data-bolinha", "#7B4BA8")
  const tipos = page.getByRole("radiogroup", { name: "Tipo de piercing" })
  await expect(tipos.getByRole("radio")).toHaveText(["Nostril", "Argola", "Fake"])
  await tipos.getByRole("radio", { name: "Argola" }).click()
  // Medidas só aparecem quando adicionadas.
  await expect(page.getByLabel("Diâmetro interno", { exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "Adicionar medida" }).click()
  const med = gaveta(page, "Adicionar medida")
  await expect(med.getByRole("button").filter({ hasNotText: /^(Close|Fechar)$/ })).toHaveText(["Espessura da haste", "Comprimento da haste", "Diâmetro interno", "Altura", "Largura", "Tamanho da pedra"])
  await cap(page, "piercing-adicionar-medida", info)
  await med.getByRole("button", { name: "Diâmetro interno" }).click()
  await page.getByRole("button", { name: "Adicionar medida" }).click()
  await expect(gaveta(page, "Adicionar medida").getByRole("button", { name: "Diâmetro interno" })).toHaveCount(0) // já adicionada: some da lista
  await gaveta(page, "Adicionar medida").getByRole("button", { name: "Altura" }).click()
  await page.getByLabel("Altura", { exact: true }).fill("5")
  await page.getByRole("button", { name: "Remover Altura" }).click() // tirada: não vai ao banco
  await expect(page.getByLabel("Altura", { exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "Adicionar medida" }).click()
  await gaveta(page, "Adicionar medida").getByRole("button", { name: "Espessura da haste" }).click()
  await page.getByLabel("Diâmetro interno", { exact: true }).fill("8")
  await page.getByLabel("Espessura da haste", { exact: true }).fill("1")
  await page.getByLabel("Peso aproximado", { exact: true }).fill("0,8")
  await page.getByRole("toolbar", { name: "Pedra natural" }).scrollIntoViewIfNeeded()
  await cap(page, "detalhes-piercing", info)

  // Piercing não tem guia "Como medir".
  await expect(page.getByRole("button", { name: "Como medir" })).toHaveCount(0)

  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "PC-1 salvo")).toBeVisible({ timeout: 15_000 })
  const p = await sim.one("select categoria, localizacao, detalhes from cadastro_produtos")
  expect(p).toMatchObject({ categoria: "PIERCING", localizacao: "O12" })
  expect(p.detalhes).toMatchObject({ pedras: ["Ametista", "Pérola barroca"], tipo_piercing: "Argola", diametro_interno_mm: 8, espessura_haste_mm: 1, peso_g: 0.8 })
  expect(p.detalhes.altura_mm).toBeUndefined()

  // Lista: localização no item e na busca.
  await expect(page).toHaveURL(/\/cadastro$/)
  await expect(page.getByRole("button", { name: "Abrir PC-1" })).toContainText("O12")
  await page.getByLabel("Buscar por código ou nome").fill("o12")
  await expect(page.getByRole("button", { name: "Abrir PC-1" })).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
})

test("variação Pedra: sem o bloco Zircônia, moissanite e vidro, com bolinha nas pedras", async ({ page, context, baseURL }, info) => {
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("an337")
  await tipo(page, "Anel")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Pedra/ }).click()
  const gp = gaveta(page, "Pedras")
  await expect(gp.getByRole("button", { name: /^Pedra natural/ })).toBeVisible()
  await expect(gp.getByRole("button", { name: /^Pérola/ })).toBeVisible()
  await expect(gp.getByRole("button", { name: /^Sintética/ })).toBeVisible()
  await expect(gp.getByRole("button", { name: /Zircônia/ })).toHaveCount(0)
  await gp.getByRole("button", { name: /^Pedra natural/ }).click()
  await gp.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).click()
  await expect(gp.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).locator("[data-bolinha]")).toHaveAttribute("data-bolinha", "#7B4BA8")
  await gp.getByLabel("Nova pedra").fill("turmalina rosa")
  await gp.getByLabel("Cor da bolinha").fill("#e07aa0")
  await cap(page, "gaveta-pedras", info)
  await gp.getByRole("button", { name: "Adicionar Turmalina rosa" }).click()
  await gp.getByLabel("Código de Turmalina rosa").fill("tur")
  await gp.getByRole("button", { name: "Pronto (2)" }).click()
  // O cartão do grupo também mostra a bolinha.
  await expect(page.getByRole("group", { name: "Variação Pedra" }).locator("[data-bolinha]")).toHaveCount(2)
  expect(sim.bloqueadas).toEqual([])
})

test("guia de medidas de cada tipo (desenhos novos); piercing não tem o botão", async ({ page, context, baseURL }, info) => {
  await abrirNovo(page, context, baseURL)
  for (const [t, nome] of [["Anel", "anel"], ["Brinco", "brinco"], ["Pingente", "pingente"], ["Corrente", "corrente"], ["Pulseira", "pulseira"], ["Colar", "colar"], ["Conjunto", "conjunto"], ["Outro", "outro"]]) {
    await tipo(page, t)
    await page.getByRole("button", { name: "Como medir" }).click()
    await expect(gaveta(page, `Como medir: ${t}`).getByRole("img")).toBeVisible()
    await cap(page, `guia-${nome}`, info)
    await page.keyboard.press("Escape")
    await expect(gaveta(page, `Como medir: ${t}`)).toBeHidden()
  }
  await tipo(page, "Piercing")
  await expect(page.getByRole("button", { name: "Como medir" })).toHaveCount(0)
})

test("variação por tamanho da pedra: código no fim e o detalhe some; anel tem espessura do aro", async ({ page, context, baseURL }) => {
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("an400")
  await page.getByLabel("Nome", { exact: true }).fill("Anel Solitário")
  await tipo(page, "Anel")
  await page.getByLabel("Multiplicador", { exact: true }).fill("5")
  await expect(page.getByLabel("Tamanho da pedra", { exact: true })).toBeVisible() // detalhe, antes de variar
  await page.getByLabel("Espessura do aro").fill("1,5")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho da pedra/ }).click()
  const g = gaveta(page, "Tamanho da pedra")
  for (const t of ["4mm", "6mm"]) await g.getByRole("button", { name: t, exact: true }).click()
  await g.getByRole("button", { name: "Pronto (2)" }).click()
  await expect(page.getByLabel("Tamanho da pedra", { exact: true })).toHaveCount(0) // cada variação já diz o seu
  await expect(page.getByRole("button", { name: /^6mm/ })).toContainText("AN400-6MM")
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "AN400 salvo")).toBeVisible({ timeout: 15_000 })
  const cods = (await sim.banco.query("select codigo from cadastro_variacoes where excluido_em is null order by ordem")).rows.map((r) => r.codigo)
  expect(cods).toEqual(["AN400-4MM", "AN400-6MM"])
  expect((await sim.one("select detalhes from cadastro_produtos")).detalhes).toEqual({ espessura_aro_mm: 1.5 })
  expect(sim.bloqueadas).toEqual([])
})

// Estoque: código que já existe na Olist (pai ou variação, ativo ou inativo) nunca é cadastrado de novo; sem conseguir conferir,
// também não salva.
test("Olist: código do produto, da família (XXX-PAI, XXX-COR) ou de variação que já existe bloqueia o salvar; Olist fora do ar também bloqueia", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  sim.olist.produtos = { AN3543: { nome: "Anel 2 Corações", situacao: "I", tipo: "P" }, "AN500-SF": { nome: "Anel Safira", tipo: "V" } }
  const salvarBtn = page.getByRole("button", { name: "Salvar produto" })

  // 1) O código do produto já existe (inativo): aviso vermelho e nada salva.
  await codigo(page).fill("an3543")
  await page.getByLabel("Nome", { exact: true }).fill("Anel Teste")
  await expect(page.getByRole("alert").filter({ hasText: "já existe na Olist" })).toContainText("AN3543")
  await expect(page.getByRole("alert").filter({ hasText: "já existe na Olist" })).toContainText("(inativo)")
  await cap(page, "olist-ja-existe", info)
  await tipo(page, "Anel")
  await page.getByLabel("Multiplicador", { exact: true }).fill("3")
  await expect(page.getByText("AN3543 já existe na Olist. Não cadastre de novo.")).toBeVisible()
  await expect(salvarBtn).toBeDisabled()

  // 1b) Bug de 08/12/2026 (BRP0094): na Olist só existem o pai XXX-PAI e as variações XXX-COR; o código sozinho também bloqueia.
  sim.olist.produtos["BRP0094-PAI"] = { nome: "Brinco Pedra Dupla", tipo: "P" }
  sim.olist.produtos["BRP0094-AMA"] = { nome: "Brinco Pedra Dupla - Amarelo", tipo: "V" }
  await codigo(page).fill("brp0094")
  await page.getByLabel("Nome", { exact: true }).click()
  const alertaFamilia = page.getByRole("alert").filter({ hasText: "já existe na Olist" })
  await expect(alertaFamilia).toContainText("BRP0094 já existe na Olist: Brinco Pedra Dupla")
  await expect(alertaFamilia).toContainText("BRP0094-PAI, BRP0094-AMA")
  await cap(page, "olist-familia", info)
  await expect(page.getByText("BRP0094 já existe na Olist. Não cadastre de novo.")).toBeVisible()
  await expect(salvarBtn).toBeDisabled()

  // 2) Código novo, mas uma variação (AN500-SF) já existe: a família AN500 está na Olist, bloqueia dizendo qual.
  await codigo(page).fill("an500")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(alertaFamilia).toContainText("AN500 já existe na Olist: Anel Safira")
  await expect(alertaFamilia).toContainText("AN500-SF")
  await expect(salvarBtn).toBeDisabled()
  // Outro código: não existe; as variações (Safira e Rubi) também são conferidas.
  await codigo(page).fill("an502")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByText("Não existe na Olist")).toBeVisible()
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Safira", exact: true }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Rubi", exact: true }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Pronto (2)" }).click()
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })
  await page.getByRole("button", { name: "Editar Cor" }).click()
  await gaveta(page, "Cores").getByLabel("Código de Safira").fill("SA")
  await gaveta(page, "Cores").getByRole("button", { name: "Pronto (2)" }).click()
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })

  // 3) Olist fora do ar: não dá para conferir, não salva; voltou, "Conferir de novo" libera e salva.
  sim.olist.falhar = true
  await codigo(page).fill("an501")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByRole("button", { name: "Conferir de novo" })).toBeVisible()
  await expect(salvarBtn).toBeDisabled()
  expect((await sim.one("select count(*)::int n from cadastro_produtos")).n).toBe(0)
  sim.olist.falhar = false
  await page.getByRole("button", { name: "Conferir de novo" }).click()
  await expect(page.getByText("Não existe na Olist")).toBeVisible()
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })
  await salvarBtn.click()
  await expect(toast(page, "AN501 salvo")).toBeVisible({ timeout: 15_000 })
  // Tudo que foi gravado foi conferido antes: o pai e as duas variações.
  const conferidos = new Set(sim.olist.chamadas.flat())
  for (const c of ["AN501", "AN501-SA", "AN501-RU"]) expect(conferidos.has(c)).toBe(true)
  expect(sim.bloqueadas).toEqual([])
})
