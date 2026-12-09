import { test, expect } from "@playwright/test"
import { criarSimulacao } from "../../scripts/simulacao/banco.mjs"
import { capturarTemas, fotoDeTeste, umaFotoDoProduto } from "./auxiliar.mjs"

// Cadastro v3: variações em até 4 grupos (cor + personalizada salva + tamanho), cor nova escrita na hora, máscara do multiplicador,
// piercing com detalhes, pedras em grupos e guia "Como medir". Banco em memória; códigos vêm de cadastro_previa / cadastro_salvar.
// O leitor de código de barras usa a câmera falsa do Chromium (nada de câmera real).
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["camera"] })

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
  await gc.getByLabel("Código completo de Ouro velho").fill("an335-ov") // um campo só: pai-SIGLA muda a sigla
  await gc.getByRole("button", { name: "Pronto (2)" }).click()

  await personalizada(page, "Formato da pedra", [["Redondo", "rd"], ["Gota", "gt"]], info)

  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "N°14", exact: true }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "Pronto (1)" }).click()

  // 2 cores × 2 formatos × 1 tamanho; código na ordem cor, personalizada, medida.
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(4)")
  const linha = (r) => page.getByRole("button", { name: new RegExp(`^${r}`) })
  await expect(linha("Safira · Redondo · N°14")).toContainText("AN335-SF-RD-14")
  await expect(linha("Ouro velho · Gota · N°14")).toContainText("AN335-OV-GT-14")
  await linha("Safira · Redondo · N°14").scrollIntoViewIfNeeded()
  await cap(page, "revisao-3-grupos", info)

  await umaFotoDoProduto(page)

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

  // Mouse (PC): clicar e arrastar a faixa rola para o lado, e soltar depois de arrastar não marca o cartão.
  const gaveteiros = page.getByRole("radiogroup", { name: "Gaveteiro" })
  const larga = await gaveteiros.evaluate((el) => el.scrollWidth > el.clientWidth + 8)
  if (larga && !info.project.use.hasTouch) {
    await gaveteiros.scrollIntoViewIfNeeded()
    const caixa = await page.getByRole("radio", { name: "Gaveteiro C" }).boundingBox()
    await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2)
    await page.mouse.down()
    await page.mouse.move(caixa.x - 150, caixa.y + caixa.height / 2, { steps: 8 })
    await page.mouse.up()
    expect(await gaveteiros.evaluate((el) => el.scrollLeft)).toBeGreaterThan(40)
    await expect(page.getByRole("radio", { name: "Gaveteiro C" })).toHaveAttribute("aria-checked", "false")
  }

  await page.getByRole("radio", { name: "Gaveteiro O" }).click()
  await page.getByRole("radio", { name: "Gaveta 12" }).click()

  await page.getByRole("switch", { name: "Tem pedra" }).click()
  await page.getByRole("radio", { name: /^Naturais/ }).click()
  await page.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).click()
  await page.getByRole("radio", { name: /^Pérolas/ }).click()
  await page.getByRole("toolbar", { name: "Pérola" }).getByRole("button", { name: "Pérola barroca", exact: true }).click()
  await expect(page.getByRole("radio", { name: "Naturais 1" })).toBeVisible() // contadores por grupo
  await expect(page.getByRole("radio", { name: "Pérolas 1" })).toBeVisible()
  await expect(page.getByRole("toolbar", { name: "Pedra natural" })).toHaveCount(0) // só a lista do grupo escolhido
  await page.getByRole("radio", { name: /^Naturais/ }).click()
  await expect(page.getByRole("toolbar", { name: "Pérola" })).toHaveCount(0)
  // Zircônia, moissanite e vidro ficam no grupo Sintéticas; bolinha nas pedras.
  await expect(page.getByRole("radio", { name: /^Sintéticas/ })).toBeVisible()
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
  await page.getByRole("radio", { name: /^Naturais/ }).scrollIntoViewIfNeeded()
  await cap(page, "detalhes-piercing", info)

  // Piercing não tem guia "Como medir".
  await expect(page.getByRole("button", { name: "Como medir" })).toHaveCount(0)

  await umaFotoDoProduto(page)

  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "PC-1 salvo")).toBeVisible({ timeout: 15_000 })
  const p = await sim.one("select categoria, localizacao, detalhes from cadastro_produtos")
  expect(p).toMatchObject({ categoria: "PIERCING", localizacao: "O12" })
  // A peça varia por espessura (1mm): as medidas ficam na variação; pedras e tipo, no produto.
  expect(p.detalhes).toEqual({ pedras: ["Ametista", "Pérola barroca"], tipo_piercing: "Argola" })
  expect((await sim.one("select detalhes from cadastro_variacoes where excluido_em is null")).detalhes).toEqual({ diametro_interno_mm: 8, espessura_haste_mm: 1, peso_g: 0.8 }) // sem altura (tirada)

  // Lista: localização no item e na busca.
  await expect(page).toHaveURL(/\/cadastro$/)
  await expect(page.getByRole("button", { name: "Abrir PC-1" })).toContainText("O12")
  await page.getByLabel("Buscar por código ou nome").fill("o12")
  await expect(page.getByRole("button", { name: "Abrir PC-1" })).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
})

test("variação Pedra: Zircônia, moissanite e vidro aparecem no grupo Sintéticas, com bolinha nas pedras", async ({ page, context, baseURL }, info) => {
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("an337")
  await tipo(page, "Anel")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Pedra/ }).click()
  const gp = gaveta(page, "Pedras")
  await expect(gp.getByRole("radio", { name: /^Naturais/ })).toBeVisible()
  await expect(gp.getByRole("radio", { name: /^Pérolas/ })).toBeVisible()
  await expect(gp.getByRole("radio", { name: /^Sintéticas/ })).toBeVisible()
  await expect(gp.getByRole("button", { name: /^Sintética ou reconstituída/ })).toHaveCount(0) // o nome antigo saiu
  await expect(gp.getByRole("button", { name: /^Zircônia, moissanite e vidro/ })).toHaveCount(0) // não é mais um bloco à parte
  await gp.getByRole("radio", { name: /^Sintéticas/ }).click()
  const sinteticas = gp.getByRole("toolbar", { name: "Sintéticas" })
  for (const n of ["Zircônia", "Moissanite", "Vidro", "Opalina"]) await expect(sinteticas.getByRole("button", { name: n, exact: true })).toBeVisible()
  await sinteticas.getByRole("button", { name: "Zircônia", exact: true }).click()
  await expect(sinteticas.getByRole("button", { name: "Zircônia", exact: true })).toHaveAttribute("aria-pressed", "true")
  await sinteticas.getByRole("button", { name: "Zircônia", exact: true }).click() // desmarca: a variação fica só com a Ametista e a nova
  await gp.getByRole("radio", { name: /^Naturais/ }).click()
  await gp.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).click()
  await expect(gp.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).locator("[data-bolinha]")).toHaveAttribute("data-bolinha", "#7B4BA8")
  await gp.getByLabel("Nova pedra").fill("turmalina rosa")
  await gp.getByLabel("Cor da bolinha").fill("#e07aa0")
  await cap(page, "gaveta-pedras", info)
  await gp.getByRole("button", { name: "Adicionar Turmalina rosa" }).click()
  await gp.getByLabel("Código completo de Turmalina rosa").fill("an337-tur")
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
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "AN400 salvo")).toBeVisible({ timeout: 15_000 })
  const cods = (await sim.banco.query("select codigo from cadastro_variacoes where excluido_em is null order by ordem")).rows.map((r) => r.codigo)
  expect(cods).toEqual(["AN400-4MM", "AN400-6MM"])
  // Tamanho da pedra divide as medidas: o que foi digitado antes vale para as duas variações (nada se perde).
  expect((await sim.one("select detalhes from cadastro_produtos")).detalhes).toEqual({})
  expect((await sim.banco.query("select detalhes from cadastro_variacoes where excluido_em is null order by ordem")).rows.map((r) => r.detalhes)).toEqual([{ espessura_aro_mm: 1.5 }, { espessura_aro_mm: 1.5 }])
  expect(sim.bloqueadas).toEqual([])
})

// Especificação técnica por medida: Tamanho, Tamanho da pedra, Espessura e Comprimento dividem os campos de medida em abas.
test("pingente P/M/G com alturas diferentes: uma aba por tamanho; as cores repetem a medida; salva e reabre certo", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("pg9")
  await page.getByLabel("Nome", { exact: true }).fill("Pingente Gota")
  await tipo(page, "Pingente")
  await page.getByLabel("Multiplicador", { exact: true }).fill("4")
  // Sem medida que divide: campos de medida soltos, sem abas.
  await expect(page.getByRole("tablist", { name: "Medida" })).toHaveCount(0)
  await page.getByLabel("Altura", { exact: true }).fill("9")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  const gc = gaveta(page, "Cores")
  for (const c of ["Safira", "Rubi"]) await gc.getByRole("button", { name: c, exact: true }).click()
  await gc.getByRole("button", { name: "Pronto (2)" }).click()
  await expect(page.getByRole("tablist", { name: "Medida" })).toHaveCount(0) // cor não divide
  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  const gt = gaveta(page, "Tamanho")
  for (const t of ["P", "M", "G"]) await gt.getByRole("button", { name: t, exact: true }).click()
  await gt.getByRole("button", { name: "Pronto (3)" }).click()
  const abas = page.getByRole("tablist", { name: "Medida" })
  await expect(abas.getByRole("tab")).toHaveText(["P", "M", "G"])
  await page.getByRole("switch", { name: "Tem pedra" }).click()
  await page.getByRole("radio", { name: /^Naturais/ }).click()
  await page.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).click()
  await expect(page.getByLabel("Altura", { exact: true })).toHaveValue("9") // a altura digitada antes vale para a aba que ninguém mexeu
  await page.getByLabel("Altura", { exact: true }).fill("10")
  await page.getByLabel("Largura", { exact: true }).fill("5")
  await abas.getByRole("tab", { name: "M" }).click()
  await page.getByLabel("Altura", { exact: true }).fill("12,5")
  await abas.getByRole("tab", { name: "G" }).click()
  await page.getByLabel("Altura", { exact: true }).fill("15")
  await page.getByLabel("Peso aproximado", { exact: true }).fill("3")
  await page.getByText("Medidas de cada variação").evaluate((el) => { el.scrollIntoView({ block: "start" }); window.scrollBy(0, -70) })
  await cap(page, "detalhes-abas-pingente", info)
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "PG9 salvo")).toBeVisible({ timeout: 15_000 })
  expect((await sim.one("select detalhes from cadastro_produtos")).detalhes).toEqual({ pedras: ["Ametista"] })
  const lido = async () => Object.fromEntries((await sim.banco.query("select codigo, detalhes from cadastro_variacoes where excluido_em is null order by ordem")).rows.map((r) => [r.codigo, r.detalhes]))
  const esperado = { P: { altura_mm: 10, largura_mm: 5 }, M: { altura_mm: 12.5 }, G: { altura_mm: 15, peso_g: 3 } }
  expect(await lido()).toEqual({
    "PG9-SF-P": esperado.P, "PG9-SF-M": esperado.M, "PG9-SF-G": esperado.G, // Safira
    "PG9-RU-P": esperado.P, "PG9-RU-M": esperado.M, "PG9-RU-G": esperado.G, // Rubi: a mesma medida do mesmo tamanho
  })

  // Reabrir: as mesmas abas com o que foi salvo; editar uma aba muda as duas cores.
  await page.getByRole("button", { name: "Abrir PG9" }).click()
  await expect(page.getByRole("heading", { name: "PG9" })).toBeVisible()
  const abas2 = page.getByRole("tablist", { name: "Medida" })
  await abas2.scrollIntoViewIfNeeded()
  await expect(abas2.getByRole("tab")).toHaveText(["P", "M", "G"])
  await expect(page.getByLabel("Altura", { exact: true })).toHaveValue("10")
  await expect(page.getByLabel("Largura", { exact: true })).toHaveValue("5")
  await abas2.getByRole("tab", { name: "M" }).click()
  await expect(page.getByLabel("Altura", { exact: true })).toHaveValue("12,5")
  await expect(page.getByLabel("Largura", { exact: true })).toHaveValue("")
  await abas2.getByRole("tab", { name: "G" }).click()
  await expect(page.getByLabel("Altura", { exact: true })).toHaveValue("15")
  await expect(page.getByLabel("Peso aproximado", { exact: true })).toHaveValue("3")
  await page.getByLabel("Altura", { exact: true }).fill("16")
  // Trocar a grade (tirar o M, pôr o GG) mantém o que já foi digitado em P e G.
  await page.getByRole("group", { name: "Variação Tamanho" }).getByRole("button").first().click()
  const gt2 = gaveta(page, "Tamanho")
  await gt2.getByRole("button", { name: "M", exact: true }).click()
  await gt2.getByRole("button", { name: "Pronto (2)" }).click()
  await expect(page.getByRole("tablist", { name: "Medida" }).getByRole("tab")).toHaveText(["P", "G"])
  await page.getByRole("button", { name: "Salvar alterações" }).click()
  await expect(toast(page, "PG9 salvo")).toBeVisible()
  expect(await lido()).toEqual({ "PG9-SF-P": esperado.P, "PG9-SF-G": { altura_mm: 16, peso_g: 3 }, "PG9-RU-P": esperado.P, "PG9-RU-G": { altura_mm: 16, peso_g: 3 } })
  expect(sim.bloqueadas).toEqual([])
})

test("anel não tem peso; variação por pedra grava a pedra em cada variação e os campos gerais ficam no produto", async ({ page, context, baseURL }) => {
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("an600")
  await page.getByLabel("Nome", { exact: true }).fill("Anel Pedras")
  await tipo(page, "Anel")
  await page.getByLabel("Multiplicador", { exact: true }).fill("5")
  await expect(page.getByLabel("Largura do aro")).toBeVisible()
  await expect(page.getByLabel("Peso aproximado", { exact: true })).toHaveCount(0) // anel não tem peso
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Pedra/ }).click()
  const gp = gaveta(page, "Pedras")
  await gp.getByRole("radio", { name: /^Naturais/ }).click()
  await gp.getByRole("toolbar", { name: "Pedra natural" }).getByRole("button", { name: "Ametista", exact: true }).click()
  await gp.getByRole("radio", { name: /^Sintéticas/ }).click()
  await gp.getByRole("toolbar", { name: "Sintéticas" }).getByRole("button", { name: "Zircônia", exact: true }).click()
  await gp.getByRole("button", { name: "Pronto (2)" }).click()
  // O campo Pedras sai do produto: a pedra vem da variação.
  await expect(page.getByText("Pedra: vem da variação.")).toBeVisible()
  await expect(page.getByRole("radio", { name: /^Naturais/ })).toHaveCount(0)
  await page.getByLabel("Largura do aro").fill("2")
  await page.getByRole("switch", { name: "Ajustável" }).click()
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "AN600 salvo")).toBeVisible({ timeout: 15_000 })
  expect((await sim.one("select detalhes from cadastro_produtos")).detalhes).toEqual({ largura_aro_mm: 2, ajustavel: true })
  expect((await sim.banco.query("select codigo, detalhes from cadastro_variacoes where excluido_em is null order by ordem")).rows).toEqual([
    { codigo: "AN600-AT", detalhes: { pedras: ["Ametista"] } }, { codigo: "AN600-ZC", detalhes: { pedras: ["Zircônia"] } }])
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
  await expect(page.getByRole("alert").filter({ hasText: "já está na Olist" })).toHaveText("AN3543 já está na Olist")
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
  const alertaFamilia = page.getByRole("alert").filter({ hasText: "já está na Olist" })
  await expect(alertaFamilia).toHaveText("BRP0094 já está na Olist") // sem nome, sem lista de códigos
  await cap(page, "olist-familia", info)
  await expect(page.getByText("BRP0094 já existe na Olist. Não cadastre de novo.")).toBeVisible()
  await expect(salvarBtn).toBeDisabled()

  // 2) Código novo, mas uma variação (AN500-SF) já existe: a família AN500 está na Olist, bloqueia dizendo qual.
  await codigo(page).fill("an500")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(alertaFamilia).toHaveText("AN500 já está na Olist")
  await expect(salvarBtn).toBeDisabled()
  // Outro código: não existe; as variações (Safira e Rubi) também são conferidas.
  await codigo(page).fill("an502")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: /^\s*(Bling\s*·\s*)?Olist\s*$/ })).toBeVisible()
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Safira", exact: true }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Rubi", exact: true }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Pronto (2)" }).click()
  await umaFotoDoProduto(page) // produto novo pede foto (aqui, uma para todas)
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })
  await page.getByRole("button", { name: "Editar Cor" }).click()
  await gaveta(page, "Cores").getByLabel("Código completo de Safira").fill("AN502-SA")
  await gaveta(page, "Cores").getByRole("button", { name: "Pronto (2)" }).click()
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })

  // 3) Olist fora do ar: não dá para conferir, não salva; voltou, "Conferir de novo" libera e salva.
  sim.olist.falhar = true
  await codigo(page).fill("an501")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByRole("button", { name: "Conferir de novo" })).toBeVisible()
  await expect(salvarBtn).toBeDisabled()
  expect((await sim.one("select count(*)::int n from cadastro_produtos")).n).toBe(0)
  // Espera a consulta dos códigos das variações (a prévia chega depois do pai) falhar também; só então a Olist "volta".
  await expect.poll(() => sim.olist.chamadas.flat().includes("AN501-SA")).toBe(true)
  await expect(page.getByRole("button", { name: "Conferir de novo" })).toBeVisible()
  sim.olist.falhar = false
  await page.getByRole("button", { name: "Conferir de novo" }).click()
  await expect(page.getByRole("status").filter({ hasText: /^\s*(Bling\s*·\s*)?Olist\s*$/ })).toBeVisible()
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })
  await salvarBtn.click()
  await expect(toast(page, "AN501 salvo")).toBeVisible({ timeout: 15_000 })
  // Tudo que foi gravado foi conferido antes: o pai e as duas variações.
  const conferidos = new Set(sim.olist.chamadas.flat())
  for (const c of ["AN501", "AN501-SA", "AN501-RU"]) expect(conferidos.has(c)).toBe(true)
  expect(sim.bloqueadas).toEqual([])
})

// Código do produto: botão Enviar e Enter conferem na hora (sem sair do campo); Bling é só ajuda (não bloqueia); aviso curto e vermelho.
test("Enviar e Enter conferem Bling e Olist sem sair do campo; Bling sem o código ou fora do ar avisa e não trava o salvar", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  sim.olist.produtos = { AN3543: { nome: "Anel 2 Corações", tipo: "P" } }
  sim.bling.produtos = { AN903: { nome: "ANEL LISO", preco: 8 } }
  const salvarBtn = page.getByRole("button", { name: "Salvar produto" })
  await umaFotoDoProduto(page)
  const avisoBling = page.getByRole("alert").filter({ hasText: "Bling" })

  // Enviar: confere sem blur; o Bling não tem o código, avisa; a Olist (sem o código) fica com o visto.
  await codigo(page).fill("an900")
  await page.getByRole("button", { name: "Enviar código" }).click()
  await expect(avisoBling).toHaveText("AN900 não existe no Bling")
  await expect(page.getByRole("status").filter({ hasText: /^\s*Olist\s*$/ })).toBeVisible()
  expect(sim.olist.chamadas.flat()).toContain("AN900")
  await cap(page, "aviso-bling", info)
  // Não bloqueia: nome, tipo e multiplicador à mão e o Salvar libera.
  await page.getByLabel("Nome", { exact: true }).fill("Anel Teste")
  await tipo(page, "Anel")
  await page.getByLabel("Multiplicador", { exact: true }).fill("3")
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })

  // Enter faz o mesmo e o foco continua no campo.
  await codigo(page).fill("an901")
  await codigo(page).press("Enter")
  await expect(avisoBling).toHaveText("AN901 não existe no Bling")
  await expect(codigo(page)).toBeFocused()
  expect(sim.olist.chamadas.flat()).toContain("AN901")

  // Código que o Bling tem: visto nos dois.
  await codigo(page).fill("an903")
  await codigo(page).press("Enter")
  await expect(page.getByRole("status").filter({ hasText: /Bling\s*·\s*Olist/ })).toBeVisible()
  await expect(avisoBling).toHaveCount(0)

  // Bling fora do ar: avisa com "Tentar de novo", não trava; voltou, tenta e some.
  sim.bling.erro = { status: 502, mensagem: "O Bling não respondeu." }
  await codigo(page).fill("an904")
  await page.getByRole("button", { name: "Enviar código" }).click()
  await expect(avisoBling).toContainText("Não consegui falar com o Bling")
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })
  sim.bling.erro = null
  sim.bling.produtos.AN904 = { nome: "ANEL FINO", preco: 5 }
  await avisoBling.getByRole("button", { name: "Tentar de novo" }).click()
  await expect(avisoBling).toHaveCount(0)
  await expect(page.getByRole("status").filter({ hasText: /Bling\s*·\s*Olist/ })).toBeVisible()

  // Olist: aviso curto, sem nome nem lista.
  await codigo(page).fill("an3543")
  await codigo(page).press("Enter")
  await expect(page.getByRole("alert").filter({ hasText: "Olist" })).toHaveText("AN3543 já está na Olist")
  await cap(page, "aviso-olist", info)
  await expect(salvarBtn).toBeDisabled()
  expect(sim.bloqueadas).toEqual([])
})

// Conferência instantânea: com as cópias locais (bling_produtos e olist_produtos) frescas, digitar o código lê só o banco (uma chamada
// `cadastro_codigo_info`), sem acionar função Edge nenhuma; produto que não está na cópia (recém-criado) vai ao Bling ao vivo; salvar
// continua conferindo tudo ao vivo na Olist.
test("cópias frescas: conferir o código não chama o Bling nem a Olist; fora da cópia do Bling vai ao vivo; salvar confere ao vivo na Olist", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await sim.banco.query("update bling_sincronizacao set ultima_em = now(), total = 2")
  await sim.banco.query("insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling) values ('AN920', 'AN920', 'ANEL FRESCO', 9.5, 'A', '1'), ('AN920-CR', 'AN920-CR', 'ANEL FRESCO CR', 9.5, 'A', '2')")
  await sim.banco.query("update olist_sincronizacao set ultima_em = now(), total = 1")
  await sim.banco.query("insert into olist_produtos (codigo, codigo_original, nome, situacao, tipo, id_olist) values ('AN3543', 'AN3543', 'Anel 2 Corações', 'I', 'P', '5')")
  sim.bling.produtos = { AN921: { nome: "ANEL RECEM CRIADO", preco: 4 } } // só existe ao vivo
  const salvarBtn = page.getByRole("button", { name: "Salvar produto" })
  await umaFotoDoProduto(page)
  const rpcs = []
  page.on("request", (r) => { const m = r.url().match(/\/rest\/v1\/rpc\/(cadastro_codigo_info|cadastro_olist_conferir)$/); if (m) rpcs.push(m[1]) })

  // 1) Bling e Olist pela cópia: nome e multiplicador do Bling, os dois vistos, nenhuma Edge, uma só chamada ao banco para o código.
  await codigo(page).fill("an920")
  await codigo(page).press("Enter")
  await expect(page.getByRole("status").filter({ hasText: /Bling\s*·\s*Olist/ })).toBeVisible()
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Anel Fresco")
  await expect(page.getByLabel("Multiplicador", { exact: true })).toHaveValue("9,5")
  await expect.poll(() => rpcs.filter((r) => r === "cadastro_codigo_info").length).toBe(1)
  expect(rpcs.filter((r) => r === "cadastro_olist_conferir")).toEqual([]) // o pedaço da Olist veio na mesma chamada
  expect(sim.bling.chamadas).toEqual([])
  expect(sim.olist.chamadas).toEqual([])
  await cap(page, "copias-frescas", info)

  // 2) Digitando (sem Enter): a Olist responde pela cópia depois de 600 ms parado e bloqueia; ainda nenhuma Edge.
  await codigo(page).fill("an3543")
  await expect(page.getByRole("alert").filter({ hasText: "já está na Olist" })).toHaveText("AN3543 já está na Olist")
  expect(sim.olist.chamadas).toEqual([])
  expect(sim.bling.chamadas).toEqual([])

  // 3) Código que a cópia do Bling não tem (recém-criado lá): confere ao vivo no Bling (uma chamada); a Olist segue pela cópia.
  await codigo(page).fill("an921")
  await codigo(page).press("Enter")
  await expect(page.getByRole("status").filter({ hasText: /Bling\s*·\s*Olist/ })).toBeVisible()
  expect(sim.bling.chamadas.map((c) => [c.acao, c.codigo])).toEqual([["buscar_produto", "AN921"]])
  expect(sim.olist.chamadas).toEqual([])

  // 4) Salvar um produto: a conferência final não usa a cópia do app nem a memória, mas também não força tudo ao vivo (sem `ao_vivo`): a função
  // responde as variações pela tabela local fresca e só pergunta à Olist o produto.
  await codigo(page).fill("an920")
  await codigo(page).press("Enter")
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Anel Fresco")
  await tipo(page, "Anel")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Safira", exact: true }).click()
  await gaveta(page, "Cores").getByRole("button", { name: "Pronto (1)" }).click()
  await umaFotoDoProduto(page)
  await expect(salvarBtn).toBeEnabled({ timeout: 10_000 })
  expect(sim.olist.chamadas).toEqual([]) // até aqui, tudo pela cópia
  await salvarBtn.click()
  await expect(toast(page, "AN920 salvo")).toBeVisible({ timeout: 15_000 })
  expect(sim.olist.pedidos.length).toBeGreaterThan(0)
  expect(sim.olist.pedidos.every((p) => !("ao_vivo" in p))).toBe(true)
  expect(sim.olist.chamadas.flat()).toContain("AN920")
  expect(sim.bloqueadas).toEqual([])
})

// Cópia velha (sem sincronização, ou com mais de 2 h no Bling e 30 min na Olist): a tela confere ao vivo, como antes.
test("cópias velhas: a conferência volta a ir ao vivo (Bling com mais de 2 h, Olist com mais de 30 min)", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await sim.banco.query("update bling_sincronizacao set ultima_em = now() - interval '3 hours'")
  await sim.banco.query("insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling) values ('AN930', 'AN930', 'NOME DA COPIA', 1, 'A', '1')")
  await sim.banco.query("update olist_sincronizacao set ultima_em = now() - interval '45 minutes'")
  sim.bling.produtos = { AN930: { nome: "NOME AO VIVO", preco: 2 } }
  await codigo(page).fill("an930")
  await codigo(page).press("Enter")
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Nome ao Vivo")
  expect(sim.bling.chamadas.map((c) => c.acao)).toEqual(["buscar_produto"])
  await expect.poll(() => sim.olist.chamadas.flat().includes("AN930")).toBe(true)
})

// Leitor de código de barras: detector falso (o real é o do navegador ou o zxing-wasm) devolve o código no terceiro quadro.
test("leitor de código de barras: lê, mostra o código grande, Usar preenche e confere; fechar desliga a câmera", async ({ page, context, baseURL }, info) => {
  await page.addInitScript(() => {
    let quadros = 0
    window.__detectorFalso = { detect: async () => (++quadros > 2 ? [{ rawValue: "an777" }] : []) }
    window.__fluxos = []
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (c) => { const f = await original(c); window.__fluxos.push(f); window.__pedido = c; return f }
  })
  await abrirNovo(page, context, baseURL)
  sim.bling.produtos = { AN777: { nome: "ANEL TESTE", preco: 12 } }
  const parada = () => page.evaluate(() => window.__fluxos.length > 0 && window.__fluxos.every((f) => f.getTracks().every((t) => t.readyState === "ended")))

  await page.getByRole("button", { name: "Ler código de barras" }).click()
  const leitor = page.getByRole("dialog", { name: "Ler código de barras" })
  await expect(leitor.getByTestId("leitor-codigo")).toHaveText("AN777")
  expect(await page.evaluate(() => window.__pedido.video.facingMode)).toEqual({ ideal: "environment" })
  await expect.poll(parada).toBe(true) // leu: a câmera já parou
  await cap(page, "leitor-lido", info)
  await leitor.getByRole("button", { name: "Usar código" }).click()
  await expect(leitor).toBeHidden()
  await expect(codigo(page)).toHaveValue("AN777")
  await expect(page.getByRole("status").filter({ hasText: /Bling\s*·\s*Olist/ })).toBeVisible()
  expect(sim.olist.chamadas.flat()).toContain("AN777")
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Anel Teste")

  // Sem leitura: o leitor fica aberto olhando; fechar desliga a câmera.
  await page.evaluate(() => { window.__detectorFalso = { detect: async () => [] }; window.__fluxos = [] })
  await page.getByRole("button", { name: "Ler código de barras" }).click()
  await expect(leitor.getByText("Aponte para o código de barras")).toBeVisible()
  await cap(page, "leitor-aberto", info)
  await leitor.getByRole("button", { name: "Fechar leitor" }).click()
  await expect(leitor).toBeHidden()
  await expect.poll(parada).toBe(true)
  expect(sim.bloqueadas).toEqual([])
})

// Fornecedor sem variante no Bling: cada cor é um código (BRP0091 pai, BRP0091A, BRP0091C, BRP0091R). O código digitado de uma cor mostra o card
// dos irmãos; "Usar BRP0091" troca o pai e "Criar as cores" monta uma variação por irmão com o código dele como código próprio.
test("irmãos no Bling: card, usar a base, criar as cores com o código de cada irmão, editar um código na Confira e salvar", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await sim.banco.query("update bling_sincronizacao set ultima_em = now(), total = 4")
  await sim.banco.query(`insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling) values
    ('BRP0091', 'BRP0091', 'BRINCO GOTA', 10, 'A', '1'), ('BRP0091A', 'BRP0091A', 'BRINCO GOTA - SAFIRA', 10, 'A', '2'),
    ('BRP0091C', 'BRP0091C', 'BRINCO GOTA - CITRINO', 10, 'A', '3'), ('BRP0091R', 'BRP0091R', 'BRINCO GOTA - RUBI', 10, 'A', '4')`)
  const card = page.getByRole("group", { name: "O Bling tem outros códigos deste modelo" })
  await tipo(page, "Brinco")

  // 1) Código de uma cor: o card lista os códigos da peça no Bling e oferece as duas saídas. Código sem irmão e sem base diferente não mostra nada.
  await codigo(page).fill("an920")
  await codigo(page).press("Enter")
  await expect(page.getByRole("status").filter({ hasText: /Conferindo/ })).toHaveCount(0)
  await expect(card).toHaveCount(0)
  await codigo(page).fill("brp0091a")
  await codigo(page).press("Enter")
  await expect(card).toBeVisible()
  await expect(card).toContainText("Marque os que são variações de BRP0091.")
  await expect(card.getByRole("list", { name: "Desta peça" }).locator("li")).toHaveText([/BRP0091A\s*BRINCO GOTA - SAFIRA · digitado/, /BRP0091\s*BRINCO GOTA/, /BRP0091C\s*BRINCO GOTA - CITRINO/, /BRP0091R\s*BRINCO GOTA - RUBI/])
  for (const c of ["BRP0091A", "BRP0091", "BRP0091C", "BRP0091R"]) await expect(card.getByRole("checkbox", { name: `${c} é desta peça` })).toBeChecked()
  await expect(card.getByRole("button", { name: "Criar 3 variações de Cor" })).toBeVisible()
  await card.evaluate((el) => el.scrollIntoView({ block: "center" }))
  await cap(page, "irmaos-card", info)

  // 2) Usar BRP0091: o código do produto vira a base e confere de novo; o card passa a oferecer só as cores (os irmãos agora são A, C e R).
  await card.getByRole("button", { name: /Só usar BRP0091 como código/ }).click()
  await expect(codigo(page)).toHaveValue("BRP0091")
  const card2 = card
  await expect(card2).toBeVisible()
  await expect(card2.getByRole("list", { name: "Desta peça" }).locator("li")).toHaveCount(4)
  await expect(card2.getByRole("button", { name: /Só usar/ })).toHaveCount(0)

  // 3) Criar as cores: a variação Cor nasce com Safira, Citrino e Rubi (o nome do Bling dá a cor) e cada uma com o código do irmão.
  await card2.getByRole("button", { name: "Criar 3 variações de Cor" }).click()
  await expect(card2).toHaveCount(0)
  const grupoCor = page.getByRole("group", { name: "Variação Cor" })
  await expect(grupoCor).toContainText("Cor (3)")
  for (const c of ["Safira", "Citrino", "Rubi"]) await expect(grupoCor.getByText(c, { exact: true })).toBeVisible()
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Brinco Gota")
  await expect(page.getByLabel("Multiplicador", { exact: true })).toHaveValue("10")
  const linha = (cor) => page.getByRole("button", { name: new RegExp(`^${cor}`) })
  await expect(linha("Safira")).toContainText("BRP0091A")
  await expect(linha("Citrino")).toContainText("BRP0091C")
  await expect(linha("Rubi")).toContainText("BRP0091R")

  // 4) Editar o código de uma variação na Confira (com "Voltar ao sugerido"); um repetido ou o do produto não deixa fechar.
  await linha("Citrino").click()
  const g = page.getByRole("dialog")
  await expect(g.getByLabel("Código completo desta variação")).toHaveValue("BRP0091C")
  await g.getByLabel("Código completo desta variação").fill("brp0091a")
  await expect(g.getByText("Este código já é de outra variação.")).toBeVisible()
  await expect(g.getByRole("button", { name: "Pronto" })).toBeDisabled()
  await g.getByLabel("Código completo desta variação").fill("brp0091")
  await expect(g.getByText("Não pode ser igual ao código do produto.")).toBeVisible()
  await g.getByLabel("Código completo desta variação").fill("brp0091-c")
  await expect(g.getByRole("button", { name: "Voltar ao sugerido" })).toBeVisible()
  await expect(g.getByText("Código próprio. O sugerido era BRP0091-CT.")).toBeVisible()
  await cap(page, "confira-codigo", info)
  await g.getByRole("button", { name: "Pronto" }).click()
  await expect(linha("Citrino")).toContainText("BRP0091-C")
  await linha("Rubi").click()
  await page.getByRole("dialog").getByLabel("Código completo desta variação").fill("")
  await page.getByRole("dialog").getByRole("button", { name: "Pronto" }).click() // vazio = volta ao montado
  await expect(linha("Rubi")).toContainText("BRP0091-RU")

  // 5) Salvar: o banco guarda os códigos próprios com a marca; Rubi voltou ao montado (pai-SIGLA) e fica sem a marca.
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "BRP0091 salvo")).toBeVisible({ timeout: 15_000 })
  const lidas = (await sim.banco.query("select codigo, codigo_proprio, cor from cadastro_variacoes where excluido_em is null order by ordem")).rows
  expect(lidas).toEqual([
    { codigo: "BRP0091A", codigo_proprio: true, cor: "Safira" },
    { codigo: "BRP0091-C", codigo_proprio: true, cor: "Citrino" },
    { codigo: "BRP0091-RU", codigo_proprio: false, cor: "Rubi" },
  ])
  expect(sim.bloqueadas).toEqual([])

  // 6) Reabrir: o código próprio volta marcado.
  await page.getByRole("button", { name: "Abrir BRP0091" }).click()
  await expect(page.getByRole("heading", { name: "BRP0091" })).toBeVisible()
  await expect(card).toHaveCount(0)
  await expect(linha("Safira")).toContainText("BRP0091A")
  await expect(linha("Safira").getByLabel("Código próprio")).toBeVisible()
  await expect(linha("Rubi").getByLabel("Código próprio")).toHaveCount(0)
})

// Opção A (08/12/2026): a base também é uma cor no Bling (BRP0093 = Cristal). "Criar as cores" põe a base como variação com o próprio código
// e o produto passa a BRP0093-PAI (padrão da Olist), sem aviso de "não existe no Bling".
test("irmãos no Bling: base que é uma cor entra como variação e o produto fica BASE-PAI", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await sim.banco.query("update bling_sincronizacao set ultima_em = now(), total = 3")
  await sim.banco.query(`insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling) values
    ('BRP0093', 'BRP0093', 'BRINCO GOTA - CRISTAL', 10, 'A', '11'), ('BRP0093A', 'BRP0093A', 'BRINCO GOTA - SAFIRA', 10, 'A', '12'),
    ('BRP0093R', 'BRP0093R', 'BRINCO GOTA - RUBI', 10, 'A', '13')`)
  await tipo(page, "Brinco")
  await codigo(page).fill("brp0093a")
  await codigo(page).press("Enter")
  const card = page.getByRole("group", { name: "O Bling tem outros códigos deste modelo" })
  await expect(card).toBeVisible()
  await expect(card).toContainText("BRP0093 entra como variação e o produto fica com o código BRP0093-PAI")
  await card.evaluate((el) => el.scrollIntoView({ block: "center" }))
  await cap(page, "irmaos-card-pai", info)
  await card.getByRole("button", { name: "Criar 3 variações de Cor" }).click()
  await expect(codigo(page)).toHaveValue("BRP0093-PAI")
  await expect(page.getByRole("status").filter({ hasText: /Conferindo/ })).toHaveCount(0)
  await expect(page.getByText(/não existe no Bling/)).toHaveCount(0)
  await expect(card).toHaveCount(0)
  const linha = (cor) => page.getByRole("button", { name: new RegExp(`^${cor}`) })
  await expect(linha("Safira")).toContainText("BRP0093A")
  await expect(linha("Cristal")).toContainText("BRP0093")
  await expect(linha("Rubi")).toContainText("BRP0093R")
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "BRP0093-PAI salvo")).toBeVisible({ timeout: 15_000 })
  const lidas = (await sim.banco.query("select codigo, cor from cadastro_variacoes where excluido_em is null order by codigo")).rows
  expect(lidas).toEqual([{ codigo: "BRP0093", cor: "Cristal" }, { codigo: "BRP0093A", cor: "Safira" }, { codigo: "BRP0093R", cor: "Rubi" }])
  expect(sim.bloqueadas).toEqual([])
})

// V-cadastro 08/12/2026 (print do Gustavo): 32T2-07J é o pingente 32T2-07 na pedra J. O lote 32T2 tem outros produtos (32T2-02, 32T2-03L);
// o card mostra primeiro o mesmo modelo, marca os de mesmo nome, recolhe o resto do lote e cria só os marcados (as pedras viram a variação Pedra).
test("irmãos no Bling: modelo 32T2-07 (lote 32T2), marcar quais são da peça e criar só esses", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await sim.banco.query("update bling_sincronizacao set ultima_em = now(), total = 6")
  await sim.banco.query(`insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling) values
    ('32T2-02', '32T2-02', 'pingente coração cristal m', 5, 'A', '21'), ('32T2-03L', '32T2-03L', 'PINGENTE MEIA LUA P', 5, 'A', '22'),
    ('32T2-07J', '32T2-07J', 'PINGENTE GOTA JADE', 6, 'A', '23'), ('32T2-07Q', '32T2-07Q', 'PINGENTE GOTA QUARTZO ROSA', 6, 'A', '24'),
    ('32T2-07O', '32T2-07O', 'PINGENTE GOTA ONIX', 6, 'A', '25'), ('32T2-07X', '32T2-07X', 'BRINCO ARGOLA', 6, 'A', '26')`)
  await tipo(page, "Pingente")
  await codigo(page).fill("32t2-07j")
  await codigo(page).press("Enter")
  const card = page.getByRole("group", { name: "O Bling tem outros códigos deste modelo" })
  await expect(card).toBeVisible()
  await expect(card.getByRole("button", { name: /Só usar 32T2-07 como código/ })).toBeVisible()
  const desta = card.getByRole("list", { name: "Desta peça" })
  await expect(desta.locator("li")).toHaveCount(4)
  const marca = (c) => card.getByRole("checkbox", { name: `${c} é desta peça` })
  for (const c of ["32T2-07J", "32T2-07O", "32T2-07Q"]) await expect(marca(c)).toBeChecked()
  await expect(marca("32T2-07X")).not.toBeChecked() // mesmo modelo, outro nome
  await expect(card.getByRole("list", { name: "Outros que começam igual" })).toHaveCount(0) // recolhido
  await card.getByRole("button", { name: "Outros que começam igual (2)" }).click()
  await expect(marca("32T2-02")).not.toBeChecked()
  await expect(marca("32T2-03L")).not.toBeChecked()
  await marca("32T2-07O").click() // a pessoa tira um
  await expect(card.getByRole("button", { name: "Criar 2 variações de Pedra" })).toBeVisible()
  await card.evaluate((el) => el.scrollIntoView({ block: "center" }))
  await cap(page, "irmaos-modelo", info)
  await card.getByRole("button", { name: "Criar 2 variações de Pedra" }).click()
  await expect(codigo(page)).toHaveValue("32T2-07")
  const grupo = page.getByRole("group", { name: "Variação Pedra" })
  await expect(grupo).toContainText("Pedra (2)")
  const linha = (n) => page.getByRole("button", { name: new RegExp(`^${n}(?! ·)`) })
  await expect(linha("Jade")).toContainText("32T2-07J")
  await expect(linha("Quartzo rosa")).toContainText("32T2-07Q")
  expect(sim.bloqueadas).toEqual([])
})

// 08/12/2026 (32T2-07J no celular): o nome do Bling termina em tamanho "p" e a pedra fica no meio. Antes: grupo "Cores" com o nome inteiro,
// código do produto vazio, multiplicador perdido e sem a conferência. Agora: Pedra sugerida, Jaspe/Amazonita/Sodalita, código 32T2-07 no campo,
// multiplicadores do Bling, tipo Pingente pelo nome e a conferência com as fotos por variação dentro da seção Variações.
test("irmãos no Bling: pedra no meio do nome com tamanho no fim vira o grupo Pedra, com código, multiplicadores, tipo e conferência", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await sim.banco.query("update bling_sincronizacao set ultima_em = now(), total = 9")
  await sim.banco.query(`insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling) values
    ('32T2-06A', '32T2-06A', 'Pingente meia lua pedra natural ametista p', 5, 'A', '31'), ('32T2-08', '32T2-08', 'Brinco argola pedra p', 5, 'A', '32'),
    ('32T2-07A', '32T2-07A', 'Pingente ponta pedra natural apatite p', 9.4, 'A', '33'), ('32T2-07AM', '32T2-07AM', 'Pingente ponta pedra natural amazonita p', 9.4, 'A', '34'),
    ('32T2-07J', '32T2-07J', 'Pingente ponta pedra natural jaspe p', 9.4, 'A', '35'), ('32T2-07QV', '32T2-07QV', 'Pingente ponta pedra natural quartzo ver', 9.4, 'A', '36'),
    ('32T2-07S', '32T2-07S', 'Pingente ponta pedra natural sodalita p', 7, 'A', '37'), ('32T2-07T', '32T2-07T', 'Pingente ponta pedra natural turmalina p', 9.4, 'A', '38'),
    ('32T2-07TQ', '32T2-07TQ', 'PINGENTE PONTA DE PEDRA NATURAL TURQUESA', 9.4, 'A', '39')`)
  await codigo(page).fill("32t2-07j")
  await codigo(page).press("Enter")
  // O nome do Bling começa por "Pingente": o tipo de peça vem sozinho.
  await expect(page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: "Pingente" })).toBeChecked()
  const card = page.getByRole("group", { name: "O Bling tem outros códigos deste modelo" })
  await expect(card).toBeVisible()
  const marca = (c) => card.getByRole("checkbox", { name: `${c} é desta peça` })
  for (const c of ["32T2-07A", "32T2-07QV", "32T2-07T", "32T2-07TQ"]) if (await marca(c).isChecked()) await marca(c).click()
  for (const c of ["32T2-07J", "32T2-07AM", "32T2-07S"]) { if (!(await marca(c).isChecked())) await marca(c).click(); await expect(marca(c)).toBeChecked() }
  // A linha mostra o nome inteiro (quebra de linha, sem cortar) e a pedra reconhecida.
  await expect(card.getByRole("list", { name: "Desta peça" }).locator("li").filter({ hasText: "32T2-07J" })).toContainText("Pingente ponta pedra natural jaspe p · digitado")
  await expect(card.getByRole("list", { name: "Desta peça" }).locator("li").filter({ hasText: "32T2-07J" })).toContainText("Jaspe")
  const tipoDaVariacao = card.getByRole("combobox", { name: "Essas variações são de" })
  await expect(tipoDaVariacao).toHaveText("Pedra") // sugerido
  // Nada fica desabilitado: todos os tipos, em qualquer peça (Cor, Pedra, as medidas e Outra), cada um com o ícone.
  await tipoDaVariacao.click()
  for (const t of ["Cor", "Pedra", "Tamanho", "Comprimento", "Espessura", "Tamanho da pedra", "Criança", "Outra (modelo)"]) await expect(page.getByRole("option", { name: t, exact: true })).not.toHaveAttribute("aria-disabled", "true")
  await expect(page.getByRole("option", { name: "Espessura", exact: true }).locator("svg")).toBeVisible()
  await cap(page, "irmaos-tipos-aberto", info)
  await page.keyboard.press("Escape")
  // "apatite" (Bling) é a Apatita da lista: reconhecida, com o selo da pedra.
  await marca("32T2-07A").click()
  await expect(card.getByRole("list", { name: "Desta peça" }).locator("li").filter({ hasText: /32T2-07A(?!M)/ })).toContainText("Apatita")
  await expect(tipoDaVariacao).toHaveText("Pedra")
  await marca("32T2-07A").click()
  // Marcar o quartzo "ver" (cortado no Bling, não está na lista): a Pedra continua, o valor fica "novo" e criar pergunta; cancelar não cria nada.
  await marca("32T2-07QV").click()
  await expect(tipoDaVariacao).toHaveText("Pedra")
  await expect(card.getByText(/1 valor não está na lista de pedras/)).toBeVisible()
  await card.getByRole("button", { name: "Criar 4 variações de Pedra" }).click()
  const novo = page.getByRole("dialog", { name: "Quartzo ver não está na lista de pedras. Adicionar como pedra nova?" })
  await expect(novo).toBeVisible()
  await cap(page, "irmaos-pedra-nova", info)
  await novo.getByRole("button", { name: "Cancelar" }).click()
  await expect(novo).toHaveCount(0)
  await expect(page.getByRole("group", { name: "Variação Pedra" })).toHaveCount(0)
  await marca("32T2-07QV").click()
  await expect(tipoDaVariacao).toHaveText("Pedra")
  await card.evaluate((el) => el.scrollIntoView({ block: "center" }))
  await cap(page, "irmaos-lote", info)
  await card.getByRole("button", { name: "Criar 3 variações de Pedra" }).click()

  await expect(codigo(page)).toHaveValue("32T2-07") // o campo não fica vazio
  await expect(page.getByText(/não existe no Bling/)).toHaveCount(0) // o modelo montado pelas variações não é um produto do Bling
  const grupo = page.getByRole("group", { name: "Variação Pedra" })
  await expect(grupo).toContainText("Pedra (3)")
  for (const c of ["Jaspe", "Amazonita", "Sodalita"]) await expect(grupo.getByText(c, { exact: true })).toBeVisible()
  await expect(page.getByRole("group", { name: /Variação Cores|Variação Modelo/ })).toHaveCount(0)
  await expect(page.getByText("Informe o código.")).toHaveCount(0)
  // Multiplicador do Bling: 9,4 no produto e 7 na Sodalita (preço diferente).
  await expect(page.getByLabel("Multiplicador", { exact: true })).toHaveValue("9,4")
  const linha = (n) => page.getByRole("button", { name: new RegExp(`^${n}(?! ·)`) })
  await expect(linha("Jaspe")).toContainText("32T2-07J")
  await expect(linha("Sodalita")).toContainText("× 7")
  await expect(linha("Amazonita")).toContainText("× 9,4")
  // Conferência e fotos por variação dentro de "Variações" (seção 3), com a ordem fixa das seções.
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(3)")
  await expect(page.getByRole("switch", { name: "Uma foto serve para todas" })).toBeVisible()
  await expect(linha("Jaspe")).toContainText("0/3")
  // O nome veio do Bling de uma variação (pedra no nome): aviso amarelo até tirar a pedra do nome.
  const nomeCampo = page.getByLabel("Nome", { exact: true })
  const avisoNome = page.getByText(/^O nome tem ".+", que é variação\. Tire do nome/)
  await expect(avisoNome).toBeVisible()
  await nomeCampo.scrollIntoViewIfNeeded()
  await cap(page, "nome-com-variacao", info)
  await nomeCampo.fill("Pingente Ponta Pedra Natural")
  await expect(avisoNome).toHaveCount(0)
  await expect(page.getByText(/Veio do Bling e pode ter/)).toHaveCount(0)
  const secoes = await page.getByRole("heading", { level: 3 }).allTextContents()
  expect(secoes.map((t) => t.replace(/\(\d+\)/, "").replace(/^\d+/, "").trim())).toEqual(["Código", "Tipo de peça", "Variações", "Nome", "Multiplicador", "Localização", "Detalhes técnicos", "Fotos do produto", "Observação"])
  await page.getByRole("heading", { name: /Variações \(\d+\)/ }).scrollIntoViewIfNeeded()
  await cap(page, "irmaos-lote-criado", info, { fullPage: true })
  expect(sim.bloqueadas).toEqual([])
})

test("código completo na gaveta de cores: prévia pai-SIGLA editável quando a cor é a única variação; com mais de uma variação aponta para a Confira", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("brp0092")
  await codigo(page).press("Enter")
  await page.getByLabel("Nome", { exact: true }).fill("Brinco Gota")
  await page.getByLabel("Multiplicador", { exact: true }).fill("10")
  await tipo(page, "Brinco")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  const gc = gaveta(page, "Cores")
  for (const c of ["Cristal", "Safira"]) await gc.getByRole("button", { name: c, exact: true }).click()
  await expect(gc.getByLabel("Código completo de Cristal")).toHaveValue("BRP0092-CR")
  await expect(gc.getByLabel("Código completo de Safira")).toHaveValue("BRP0092-SF")
  await gc.getByLabel("Código completo de Safira").fill("brp0092s")
  await expect(gc.getByText("Código próprio desta cor.")).toBeVisible()
  await expect(gc.getByRole("button", { name: "Voltar ao código sugerido de Safira" })).toBeVisible()
  await gc.getByText("Código próprio desta cor.").scrollIntoViewIfNeeded()
  await cap(page, "gaveta-codigo-completo", info)
  await gc.getByRole("button", { name: "Pronto (2)" }).click()
  await expect(page.getByRole("button", { name: /^Safira/ })).toContainText("BRP0092S")
  await expect(page.getByRole("button", { name: /^Cristal/ })).toContainText("BRP0092-CR")

  // Com um segundo grupo, a gaveta não mostra o código completo (a combinação só com o valor deixa de existir) e avisa onde editar.
  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "4mm", exact: true }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "Pronto (1)" }).click()
  await page.getByRole("group", { name: "Variação Cor" }).getByRole("button", { name: "Editar Cor" }).click()
  await expect(gaveta(page, "Cores").getByLabel("Código completo de Safira")).toHaveCount(0)
  await expect(gaveta(page, "Cores").getByText("O código completo de cada combinação se muda em “Variações”.")).toBeVisible()
})

// 09/12/2026 (32T2-07J): pedra do Bling fora da lista (Turmalina) entra como pedra nova depois de confirmar no diálogo; o código do irmão
// continua valendo quando a peça ganha Tamanho (32T2-07J-P, não 32T2-07-J-P); salvar cria a pedra na lista.
test("irmãos no Bling: pedra fora da lista vira pedra nova no diálogo e o código do irmão sobrevive ao somar Tamanho", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await sim.banco.query("update bling_sincronizacao set ultima_em = now(), total = 4")
  await sim.banco.query(`insert into bling_produtos (codigo, codigo_original, nome, preco, situacao, id_bling) values
    ('32T2-07J', '32T2-07J', 'Pingente ponta pedra natural jaspe p', 9.4, 'A', '35'),
    ('32T2-07S', '32T2-07S', 'Pingente ponta pedra natural sodalita p', 9.4, 'A', '37'),
    ('32T2-07T', '32T2-07T', 'Pingente ponta pedra natural cianita p', 9.4, 'A', '38'),
    ('32T2-07TQ', '32T2-07TQ', 'PINGENTE PONTA DE PEDRA NATURAL TURQUESA', 9.4, 'A', '39')`)
  await codigo(page).fill("32t2-07j")
  await codigo(page).press("Enter")
  const card = page.getByRole("group", { name: "O Bling tem outros códigos deste modelo" })
  await expect(card).toBeVisible()
  // "de pedra" no nome da Turquesa não atrapalha: os três vêm marcados. Tirar a Turquesa (também fora da lista) deixa só a Cianita a confirmar (a Turmalina já está na lista desde 09/12/2026).
  for (const c of ["32T2-07J", "32T2-07S", "32T2-07T", "32T2-07TQ"]) await expect(card.getByRole("checkbox", { name: `${c} é desta peça` })).toBeChecked()
  await card.getByRole("checkbox", { name: "32T2-07TQ é desta peça" }).click()
  await expect(card.getByRole("combobox", { name: "Essas variações são de" })).toHaveText("Pedra") // a maioria é da lista: Pedra já vem sugerida
  await card.getByRole("button", { name: "Criar 3 variações de Pedra" }).click()
  const novo = page.getByRole("dialog", { name: "Cianita não está na lista de pedras. Adicionar como pedra nova?" })
  await expect(novo).toBeVisible()
  await expect(novo.getByRole("textbox").first()).toHaveValue("Cianita")
  await cap(page, "irmaos-pedra-nova", info)
  await novo.getByRole("button", { name: "Adicionar e criar" }).click()
  const grupo = page.getByRole("group", { name: "Variação Pedra" })
  await expect(grupo).toContainText("Pedra (3)")
  const linha = (n) => page.getByRole("button", { name: new RegExp(`^${n}(?! ·)`) })
  await expect(linha("Cianita")).toContainText("32T2-07T")
  await expect(linha("Jaspe")).toContainText("32T2-07J")

  // Somar Tamanho: o código do irmão continua na frente (32T2-07J-P), não o montado 32T2-07-J-P.
  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "P", exact: true }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "Pronto (1)" }).click()
  // Com Tamanho, a Confira vira um cartão por pedra com o chip de cada tamanho (o código final fica no chip).
  const chip = (n) => page.getByRole("button", { name: `${n} · P`, exact: true })
  await expect(chip("Jaspe")).toContainText("32T2-07J-P")
  await expect(chip("Cianita")).toContainText("32T2-07T-P")
  await expect(chip("Sodalita")).toContainText("32T2-07S-P")
  await expect(chip("Jaspe")).not.toContainText("32T2-07-J-P")
  await page.getByLabel("Nome", { exact: true }).fill("Pingente Ponta")
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "32T2-07 salvo")).toBeVisible({ timeout: 15_000 })
  const lidas = (await sim.banco.query("select codigo, codigo_proprio from cadastro_variacoes where excluido_em is null order by codigo")).rows
  expect(lidas).toEqual([{ codigo: "32T2-07J-P", codigo_proprio: true }, { codigo: "32T2-07S-P", codigo_proprio: true }, { codigo: "32T2-07T-P", codigo_proprio: true }])
  const pedra = (await sim.banco.query("select nome, pedra from cadastro_cores where nome = 'Cianita'")).rows
  expect(pedra).toEqual([{ nome: "Cianita", pedra: true }]) // entrou na lista ao salvar
  expect(sim.bloqueadas).toEqual([])
})

// Fotos por variação (08/12/2026): o Código é o primeiro campo; peça com variações pede as 3 fotos de cada uma (na gaveta da Confira);
// "Uma foto serve para todas" volta para a foto do produto, no fim do formulário.
test("fotos por variação: Código vem primeiro; Salvar espera as 3 fotos de cada variação; o interruptor pede só 1 foto do produto", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  const secoes = await page.getByRole("heading", { level: 3 }).allTextContents()
  expect(secoes[0]).toMatch(/Código/)
  expect(secoes.at(-1)).toMatch(/Observação/) // por último
  expect(secoes.at(-2)).toMatch(/Fotos do produto/)
  await codigo(page).fill("fv-1")
  await page.getByLabel("Nome", { exact: true }).fill("Anel Fotos")
  await page.getByLabel("Multiplicador", { exact: true }).fill("2")
  await tipo(page, "Anel")
  const salvarBtn = page.getByRole("button", { name: "Salvar produto" })
  // Sem variação: vale a foto do produto (1 basta).
  await expect(salvarBtn).toBeDisabled()
  await expect(page.getByText("Tire ao menos uma foto.")).toBeVisible()

  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  const g = gaveta(page, "Cores")
  await g.getByRole("button", { name: "Safira", exact: true }).click()
  await g.getByRole("button", { name: "Rubi", exact: true }).click()
  await g.getByRole("button", { name: "Pronto (2)" }).click()
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(2)")
  const chave = page.getByRole("switch", { name: "Uma foto serve para todas" })
  await expect(chave).not.toBeChecked() // por variação é o padrão
  await expect(page.getByText(/As fotos estão em cada variação/)).toBeVisible() // a seção Fotos do produto só avisa
  await expect(page.getByLabel("Escolher fotos da galeria")).toHaveCount(0)
  const linha = (r) => page.getByRole("button", { name: new RegExp(`^${r}`) })
  await expect(linha("Safira")).toContainText("0/3")
  await expect(page.getByText("Faltam fotos de Safira (0/3).")).toBeVisible()
  await expect(salvarBtn).toBeDisabled()

  // Gaveta de Safira: as 3 fotos daquela variação (câmera nativa e galeria, o mesmo componente do produto).
  await linha("Safira").click()
  const gv = gaveta(page, "FV-1-SF")
  const chooser = page.waitForEvent("filechooser")
  await gv.getByRole("button", { name: "Foto 1 vazia" }).click()
  await (await chooser).setFiles([fotoDeTeste(1)])
  await expect(gv.getByRole("button", { name: "Abrir foto 1" })).toBeVisible()
  await expect(gv.getByText("Fotos desta variação (1/3)")).toBeVisible()
  await cap(page, "variacao-gaveta-1de3", info)
  await gv.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(2), fotoDeTeste(3)])
  await expect(gv.getByText("Fotos desta variação (3/3)")).toBeVisible()
  await expect(gv.getByRole("status", { name: /Enviando/ })).toHaveCount(0)
  await cap(page, "variacao-gaveta-3de3", info)
  await gv.getByRole("button", { name: "Pronto", exact: true }).click()
  await expect(linha("Safira")).toContainText("3/3")
  await expect(page.getByText("Faltam fotos de Rubi (0/3).")).toBeVisible()
  await expect(salvarBtn).toBeDisabled()

  await linha("Rubi").click()
  const gr = gaveta(page, "FV-1-RU")
  await gr.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(4), fotoDeTeste(5)])
  await expect(gr.getByText("Fotos desta variação (2/3)")).toBeVisible()
  await gr.getByRole("button", { name: "Pronto", exact: true }).click()
  await expect(linha("Rubi")).toContainText("2/3")
  await expect(page.getByText("Faltam fotos de Rubi (2/3).")).toBeVisible()
  await page.getByRole("switch", { name: "Uma foto serve para todas" }).scrollIntoViewIfNeeded()
  await cap(page, "variacao-confira", info)
  await expect(salvarBtn).toBeDisabled()
  await linha("Rubi").click()
  await gr.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(6)])
  await expect(gr.getByText("Fotos desta variação (3/3)")).toBeVisible()
  await gr.getByRole("button", { name: "Pronto", exact: true }).click()
  await expect(salvarBtn).toBeEnabled()

  // Interruptor: uma foto do produto serve; as variações não pedem fotos e a seção do produto volta a pedir 1.
  await chave.click()
  await expect(linha("Safira")).not.toContainText("/3")
  await expect(page.getByText("Tire ao menos uma foto.")).toBeVisible()
  await expect(salvarBtn).toBeDisabled()
  await page.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(7)])
  await expect(salvarBtn).toBeEnabled()
  await chave.click() // volta por variação: as fotos de cada uma continuam lá
  await expect(linha("Safira")).toContainText("3/3")
  await expect(salvarBtn).toBeEnabled()
  await salvarBtn.click()
  await expect(toast(page, "FV-1 salvo")).toBeVisible({ timeout: 15_000 })
  const vars = (await sim.banco.query("select codigo, cardinality(referencias)::int n, referencias from cadastro_variacoes where excluido_em is null order by ordem")).rows
  expect(vars.map((v) => [v.codigo, v.n])).toEqual([["FV-1-SF", 3], ["FV-1-RU", 3]])
  const pid = (await sim.one("select id from cadastro_produtos")).id
  expect(vars.every((v) => v.referencias.every((c) => c.startsWith(`cadastro/${pid}/`)))).toBe(true)

  // Reabre: alguma variação tem fotos, então volta por variação e mostra n/3.
  await page.getByRole("button", { name: "Abrir FV-1" }).click()
  await expect(page.getByRole("switch", { name: "Uma foto serve para todas" })).not.toBeChecked()
  await expect(page.getByRole("button", { name: /^Safira/ })).toContainText("3/3")
})

test("uma foto serve para todas: o produto salvo assim reabre com o interruptor ligado e a foto do produto", async ({ page, context, baseURL }) => {
  test.setTimeout(90_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("fv-2")
  await page.getByLabel("Nome", { exact: true }).fill("Anel Uma Foto")
  await page.getByLabel("Multiplicador", { exact: true }).fill("2")
  await tipo(page, "Anel")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Cor/ }).click()
  const g = gaveta(page, "Cores")
  await g.getByRole("button", { name: "Safira", exact: true }).click()
  await g.getByRole("button", { name: "Rubi", exact: true }).click()
  await g.getByRole("button", { name: "Pronto (2)" }).click()
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "FV-2 salvo")).toBeVisible({ timeout: 15_000 })
  expect((await sim.banco.query("select referencias from cadastro_variacoes where excluido_em is null")).rows.every((v) => v.referencias.length === 0)).toBe(true)
  expect((await sim.one("select count(*)::int n from cadastro_fotos where tipo = 'referencia'")).n).toBe(1)
  await page.getByRole("button", { name: "Abrir FV-2" }).click()
  await expect(page.getByRole("switch", { name: "Uma foto serve para todas" })).toBeChecked()
  await expect(page.getByRole("button", { name: "Abrir foto 1" })).toBeVisible()
})

// Fotos por aparência (09/12/2026): Tamanho não muda a aparência. Pingente com 7 pedras x P/M/G pede 7 grupos de fotos (não 21) e cada variação
// salva as fotos da sua pedra (ou as próprias, se a medida tiver); anel só com números usa as fotos do produto.
test("pingente 7 pedras x P/M/G: 7 grupos de fotos, salvas repetidas por tamanho; Jaspe · P com fotos próprias", async ({ page, context, baseURL }, info) => {
  test.setTimeout(300_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("pg-7")
  await page.getByLabel("Nome", { exact: true }).fill("Pingente Sete Pedras")
  await page.getByLabel("Multiplicador", { exact: true }).fill("6,4")
  await tipo(page, "Pingente")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Pedra/ }).click()
  const gp = gaveta(page, "Pedras")
  const pedras = ["Jaspe", "Apatita", "Quartzo rosa", "Ônix", "Ametista", "Jade", "Sodalita"]
  for (const n of pedras) await gp.getByRole("button", { name: n, exact: true }).click()
  await gp.getByRole("button", { name: `Pronto (${pedras.length})` }).click()
  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  const gt = gaveta(page, "Tamanho")
  for (const t of ["P", "M", "G"]) await gt.getByRole("button", { name: t, exact: true }).click()
  await gt.getByRole("button", { name: "Pronto (3)" }).click()
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(21)")
  const salvarBtn = page.getByRole("button", { name: "Salvar produto" })
  // Um cabeçalho de fotos por pedra (7), não por variação (21).
  const cab = (n) => page.getByRole("button", { name: new RegExp(`^${n}(?! ·)`) })
  await expect(page.getByLabel("0 de 3 fotos")).toHaveCount(7)
  await expect(page.getByText("Faltam fotos de Jaspe (0/3).")).toBeVisible()
  await page.getByRole("heading", { name: /Variações \(\d+\)/ }).scrollIntoViewIfNeeded()
  await cap(page, "confira-7-pedras", info, { fullPage: true })

  for (const [i, n] of pedras.entries()) {
    await cab(n).click()
    const g = gaveta(page, n)
    await g.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(i * 3 + 1), fotoDeTeste(i * 3 + 2), fotoDeTeste(i * 3 + 3)])
    await expect(g.getByText(`Fotos de ${n} (3/3)`)).toBeVisible({ timeout: 15_000 })
    await expect(g.getByRole("status", { name: /Enviando/ })).toHaveCount(0, { timeout: 60_000 })
    await g.getByRole("button", { name: "Pronto", exact: true }).click()
    if (i < pedras.length - 1) await expect(salvarBtn).toBeDisabled()
  }
  await expect(page.getByLabel("3 de 3 fotos")).toHaveCount(7)
  await expect(salvarBtn).toBeEnabled()
  await page.getByRole("heading", { name: /Variações \(\d+\)/ }).scrollIntoViewIfNeeded()
  await cap(page, "confira-7-pedras-prontas", info, { fullPage: true })

  // A gaveta de uma medida pode ter fotos só dela (vazio = as da pedra). Jaspe · P ganha 3 fotos próprias; M e G seguem com as de Jaspe.
  await page.getByRole("button", { name: "Jaspe · P", exact: true }).click()
  const gp1 = page.getByRole("dialog")
  // Sem foto própria, a gaveta mostra as 3 fotos de Jaspe em uso (não quadros vazios); "Usar fotos diferentes" abre os quadros só do P.
  await expect(gp1.getByText("Usando as fotos de Jaspe.")).toBeVisible()
  await expect(gp1.getByLabel("Fotos de Jaspe").locator("img")).toHaveCount(3)
  await cap(page, "gaveta-medida-sem-fotos", info)
  await gp1.getByRole("button", { name: "Usar fotos diferentes para P" }).click()
  await expect(gp1.getByText("Fotos só de Jaspe · P (0/3)")).toBeVisible()
  await gp1.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(30), fotoDeTeste(31)])
  await expect(gp1.getByText("Fotos só de Jaspe · P (2/3)")).toBeVisible({ timeout: 15_000 })
  await expect(gp1.getByRole("status", { name: /Enviando/ })).toHaveCount(0, { timeout: 60_000 })
  await gp1.getByRole("button", { name: "Pronto", exact: true }).click()
  await expect(page.getByText("Faltam fotos de Jaspe · P (2/3).")).toBeVisible() // foto própria começada vai até 3
  await page.getByRole("button", { name: "Jaspe · P", exact: true }).click()
  await gp1.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(32)])
  await expect(gp1.getByText("Fotos só de Jaspe · P (3/3)")).toBeVisible({ timeout: 15_000 })
  await expect(gp1.getByRole("status", { name: /Enviando/ })).toHaveCount(0, { timeout: 60_000 })
  await cap(page, "gaveta-medida-com-fotos", info)
  await gp1.getByRole("button", { name: "Pronto", exact: true }).click()
  await expect(page.getByRole("button", { name: "Jaspe · P", exact: true }).getByLabel("Fotos próprias")).toBeVisible()

  await salvarBtn.click()
  await expect(toast(page, "PG-7 salvo")).toBeVisible({ timeout: 15_000 })
  const vars = (await sim.banco.query("select codigo, atributos, referencias from cadastro_variacoes where excluido_em is null order by ordem")).rows
  expect(vars).toHaveLength(21)
  expect(vars.every((v) => v.referencias.length === 3)).toBe(true)
  const porPedra = new Map()
  for (const v of vars) { const k = JSON.stringify(v.referencias); porPedra.set(k, (porPedra.get(k) ?? 0) + 1) }
  expect([...porPedra.values()]).toEqual([1, 2, 3, 3, 3, 3, 3, 3]) // Jaspe · P com as próprias, Jaspe M e G com as de Jaspe; as outras repetem nos 3 tamanhos
  expect((await sim.one("select count(*)::int n from cadastro_fotos where excluido_em is null and tipo='referencia'")).n).toBe(3) // o produto fica com as da 1ª pedra

  // Reabre: cada pedra mostra 3/3 (as mais repetidas nela) e Jaspe · P volta com as próprias, mesmo sendo a 1ª variação.
  await page.getByRole("button", { name: "Abrir PG-7" }).click()
  await expect(page.getByLabel("3 de 3 fotos")).toHaveCount(7)
  await page.getByRole("button", { name: "Jaspe · P", exact: true }).click()
  await expect(page.getByRole("dialog").getByText("Fotos só de Jaspe · P (3/3)")).toBeVisible()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Jaspe · M", exact: true }).click()
  await expect(page.getByRole("dialog").getByText("Usando as fotos de Jaspe.")).toBeVisible()
  expect(sim.bloqueadas).toEqual([])
})

test("anel só com números: sem fotos por variação, vale a foto do produto", async ({ page, context, baseURL }, info) => {
  test.setTimeout(90_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("an-so")
  await page.getByLabel("Nome", { exact: true }).fill("Anel Só Números")
  await page.getByLabel("Multiplicador", { exact: true }).fill("2")
  await tipo(page, "Anel")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  const gt = gaveta(page, "Tamanho")
  for (const t of ["N°14", "N°16", "N°18"]) await gt.getByRole("button", { name: t, exact: true }).click()
  await gt.getByRole("button", { name: "Pronto (3)" }).click()
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(3)")
  await expect(page.getByRole("switch", { name: "Uma foto serve para todas" })).toHaveCount(0)
  await expect(page.getByLabel(/de 3 fotos/)).toHaveCount(0)
  await page.getByRole("heading", { name: /Variações \(\d+\)/ }).scrollIntoViewIfNeeded()
  await cap(page, "confira-anel-so-numeros", info, { fullPage: true })
  const salvarBtn = page.getByRole("button", { name: "Salvar produto" })
  await expect(page.getByText("Tire ao menos uma foto.")).toBeVisible()
  await expect(salvarBtn).toBeDisabled()
  await page.getByLabel("Escolher fotos da galeria").setInputFiles([fotoDeTeste(1)])
  await expect(salvarBtn).toBeEnabled()
  await salvarBtn.click()
  await expect(toast(page, "AN-SO salvo")).toBeVisible({ timeout: 15_000 })
  expect((await sim.banco.query("select referencias from cadastro_variacoes where excluido_em is null")).rows.every((v) => v.referencias.length === 0)).toBe(true)
  expect((await sim.one("select count(*)::int n from cadastro_fotos where tipo = 'referencia'")).n).toBe(1)
})

// Rascunho (botão "Rascunho" ao lado de "Salvar produto"): guarda o formulário como está, sem exigir nada; reabre de onde parou; some quando
// o produto pronto é salvo; aparece na lista (bloco "Rascunhos") e o gestor vê de quem é. Rascunho não conta nos números nem reserva o código.
const blocoRascunhos = (page) => page.getByRole("region", { name: "Rascunhos" })

test("rascunho: só código e uma foto -> Rascunho; aparece na lista; reabre com tudo; completa e Salvar produto some dos rascunhos e vira produto", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("rs-1")
  await umaFotoDoProduto(page)
  const botaoRascunho = page.getByRole("button", { name: "Rascunho", exact: true })
  const salvarBtn = page.getByRole("button", { name: "Salvar produto" })
  await expect(salvarBtn).toBeDisabled() // o produto pronto continua exigindo tudo
  await expect(botaoRascunho).toBeEnabled()
  await cap(page, "rascunho-rodape", info)
  await botaoRascunho.click()
  await expect(toast(page, "Rascunho salvo")).toBeVisible({ timeout: 15_000 })
  await expect(page).toHaveURL(/\/cadastro$/)

  // Na lista: o bloco com o código, o nome ("Sem nome") e a miniatura; não é produto (os números seguem em zero).
  await expect(blocoRascunhos(page).getByRole("heading", { name: "Rascunhos (1)" })).toBeVisible()
  const linha = blocoRascunhos(page).getByRole("button", { name: "Continuar rascunho RS-1" })
  await expect(linha).toContainText("Sem nome")
  await expect(linha.locator("img")).toBeVisible()
  await expect(page.getByTestId("numero-produtos")).toContainText("0")
  await cap(page, "rascunho-lista", info)
  const salvo = await sim.one("select codigo, nome, dados from cadastro_rascunhos")
  expect(salvo).toMatchObject({ codigo: "RS-1", nome: null })
  expect(salvo.dados.fotos[0]).toMatch(/^cadastro\/[0-9a-f-]{36}\//)
  expect((await sim.one("select count(*)::int n from cadastro_produtos")).n).toBe(0)

  // Reabre com o que tinha: código e foto; completa e salva o produto pronto.
  await linha.click()
  await expect(page.getByRole("heading", { name: "Rascunho", level: 2 })).toBeVisible()
  await expect(codigo(page)).toHaveValue("RS-1")
  await expect(page.getByRole("button", { name: "Abrir foto 1" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Descartar rascunho" })).toBeVisible()
  await page.getByLabel("Nome", { exact: true }).fill("Anel Rascunho")
  await page.getByLabel("Multiplicador", { exact: true }).fill("2")
  await tipo(page, "Anel")
  await expect(salvarBtn).toBeEnabled({ timeout: 15_000 })
  await salvarBtn.click()
  await expect(toast(page, "RS-1 salvo")).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole("button", { name: "Abrir RS-1" })).toBeVisible()
  await expect(blocoRascunhos(page)).toHaveCount(0) // o rascunho sumiu sozinho
  expect((await sim.one("select count(*)::int n from cadastro_rascunhos where excluido_em is null")).n).toBe(0)
  const produto = await sim.one("select id, codigo from cadastro_produtos")
  expect(produto.codigo).toBe("RS-1")
  expect((await sim.one("select id from cadastro_rascunhos")).id).toBe(produto.id) // era o mesmo id, com as mesmas fotos
  expect((await sim.one("select count(*)::int n from cadastro_fotos where produto_id = $1 and tipo = 'referencia'", [produto.id])).n).toBe(1)
  expect(sim.bloqueadas).toEqual([])
})

test("rascunho: sair com mudanças oferece Salvar rascunho; sem mudanças sai direto; rascunho reaberto sem mexer também", async ({ page, context, baseURL }, info) => {
  test.setTimeout(90_000)
  await abrirNovo(page, context, baseURL)
  await page.getByRole("button", { name: "Voltar para a lista" }).click() // nada preenchido: sai direto
  await expect(page).toHaveURL(/\/cadastro$/)
  await page.goto("/cadastro/novo")
  await codigo(page).fill("rs-2")
  await page.getByLabel("Nome", { exact: true }).fill("Brinco Sair")
  await page.getByRole("button", { name: "Voltar para a lista" }).click()
  const dialogo = page.getByRole("dialog", { name: "Sair sem salvar?" })
  await expect(dialogo).toBeVisible()
  await expect(dialogo.getByRole("button", { name: "Salvar rascunho" })).toBeVisible()
  await cap(page, "rascunho-sair", info)
  await dialogo.getByRole("button", { name: "Salvar rascunho" }).click()
  await expect(toast(page, "Rascunho salvo")).toBeVisible({ timeout: 15_000 })
  await expect(blocoRascunhos(page).getByRole("button", { name: "Continuar rascunho RS-2" })).toContainText("Brinco Sair")
  expect(await sim.one("select codigo, nome from cadastro_rascunhos")).toEqual({ codigo: "RS-2", nome: "Brinco Sair" })

  // Reabre e sai sem mexer: não pergunta. Mexe e sai: pergunta; "Sair sem salvar" mantém o rascunho como estava.
  await blocoRascunhos(page).getByRole("button", { name: "Continuar rascunho RS-2" }).click()
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Brinco Sair")
  await page.getByRole("button", { name: "Voltar para a lista" }).click()
  await expect(page).toHaveURL(/\/cadastro$/)
  await blocoRascunhos(page).getByRole("button", { name: "Continuar rascunho RS-2" }).click()
  await page.getByLabel("Nome", { exact: true }).fill("Brinco Mudou")
  await page.getByRole("button", { name: "Voltar para a lista" }).click()
  await dialogo.getByRole("button", { name: "Sair sem salvar" }).click()
  await expect(page).toHaveURL(/\/cadastro$/)
  expect((await sim.one("select nome from cadastro_rascunhos")).nome).toBe("Brinco Sair")
})

test("rascunho: descartar pede confirmação, esconde da lista e não apaga do banco", async ({ page, context, baseURL }, info) => {
  test.setTimeout(90_000)
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("rs-3")
  await page.getByRole("button", { name: "Rascunho", exact: true }).click()
  await expect(toast(page, "Rascunho salvo")).toBeVisible({ timeout: 15_000 })
  await blocoRascunhos(page).getByRole("button", { name: "Continuar rascunho RS-3" }).click()
  await page.getByRole("button", { name: "Descartar rascunho" }).click()
  const dialogo = page.getByRole("dialog", { name: "Descartar o rascunho?" })
  await cap(page, "rascunho-descartar", info)
  await dialogo.getByRole("button", { name: "Voltar" }).click()
  await expect(dialogo).toBeHidden()
  expect((await sim.one("select count(*)::int n from cadastro_rascunhos where excluido_em is null")).n).toBe(1)
  await page.getByRole("button", { name: "Descartar rascunho" }).click()
  await dialogo.getByRole("button", { name: "Descartar", exact: true }).click()
  await expect(toast(page, "Rascunho descartado")).toBeVisible({ timeout: 15_000 })
  await expect(page).toHaveURL(/\/cadastro$/)
  await expect(blocoRascunhos(page)).toHaveCount(0)
  expect((await sim.one("select excluido_em is not null as ok from cadastro_rascunhos")).ok).toBe(true) // fica no banco, só escondido
})

test("rascunho: o gestor vê o rascunho de outra pessoa com o nome dela; o código dele avisa em amarelo e não fica reservado", async ({ page, context, baseURL }, info) => {
  test.setTimeout(90_000)
  sim = await criarSimulacao({ papel: "gestor" })
  const marina = (await sim.one("insert into equipe(nome, papel) values ('Marina Souza', 'funcionaria') returning id")).id
  await sim.banco.query("insert into cadastro_rascunhos(id, codigo, nome, criado_por, dados) values (gen_random_uuid(), 'ZZ-9', 'Colar da Marina', $1, '{\"codigo\":\"ZZ-9\",\"nome\":\"Colar da Marina\"}'::jsonb)", [marina])
  await sim.instalar(context, baseURL)
  await page.goto("/cadastro")
  const linha = blocoRascunhos(page).getByRole("button", { name: "Continuar rascunho ZZ-9" })
  await expect(linha).toContainText("Colar da Marina")
  await expect(linha).toContainText("Marina Souza")
  await cap(page, "rascunho-gestor", info)
  // Busca ou filtro: a lista fala só dos produtos.
  await page.getByPlaceholder("Buscar por código ou nome").fill("zz")
  await expect(blocoRascunhos(page)).toHaveCount(0)
  await page.getByPlaceholder("Buscar por código ou nome").fill("")
  await expect(linha).toBeVisible()
  await page.getByRole("button", { name: "Cadastrar produto" }).first().click()
  await codigo(page).fill("zz-9")
  await codigo(page).blur()
  const aviso = page.getByText("Este código está no rascunho de Marina Souza.")
  await expect(aviso).toBeVisible()
  await cap(page, "rascunho-aviso-codigo", info)
  await page.getByRole("button", { name: "Rascunho", exact: true }).click() // não reserva: o gestor guarda o dele com o mesmo código
  await expect(toast(page, "Rascunho salvo")).toBeVisible({ timeout: 15_000 })
  expect((await sim.one("select count(*)::int n from cadastro_rascunhos where excluido_em is null")).n).toBe(2)
})
