import { test, expect } from "@playwright/test"
import { criarSimulacao } from "../../scripts/simulacao/banco.mjs"
import { png } from "../../scripts/simulacao/storage.mjs"
import { capturarTemas } from "./auxiliar.mjs"

// Cadastro de produtos (/cadastro): banco em memória (as funções cadastro_* e as views são as de verdade), Bling e Storage
// de mentira (scripts/simulacao/bling.mjs e storage.mjs). Preço e código de cada variação vêm do banco; a tela só mostra.
let sim
test.afterEach(async () => { await sim?.fechar(); sim = null })

const semRolagemLateral = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
// Foto de verdade (PNG válido) com 3 MB de enchimento no fim: o envio não pode comprimir nem cortar.
const foto = (n) => ({ name: `ref-${n}.png`, mimeType: "image/png", buffer: Buffer.concat([png(120, 160, [220 - n * 20, 205, 190], [140, 120 + n * 10, 100]), Buffer.alloc(n === 1 ? 3 * 1024 * 1024 : 10)]) })
const toast = (page, texto) => page.getByRole("region", { name: /Notifications/ }).getByText(texto)

async function abrir(page, context, baseURL, opcoes = {}) {
  sim = await criarSimulacao({ papel: "gestor", ...opcoes })
  sim.bling.produtos = { "AN-100": { nome: "ANEL LISO DE PRATA 925", preco: 10 } }
  await sim.instalar(context, baseURL)
  await page.goto("/cadastro")
  await expect(page.getByLabel("Código", { exact: true })).toBeFocused() // teclado já pronto ao abrir
}

// Preenche a peça AN-100: 3 fotos, tipo anel, tamanhos 12/14/16, duas cores, multiplicador 2.
async function preencher(page, { codigo = "an-100", fotos = true } = {}) {
  if (fotos) for (const n of [1, 2, 3]) await page.getByLabel(`Arquivo da foto ${n}`).setInputFiles(foto(n))
  await page.getByLabel("Código", { exact: true }).fill(codigo)
  await page.getByLabel("Nome", { exact: true }).click() // sai do código: busca no Bling
  await page.getByRole("button", { name: "Anel", exact: true }).click()
  await expect(page.getByRole("button", { name: "N°12", exact: true })).toHaveCount(0) // anel: só 14, 16, 18, 20 e 22 de cara
  await page.getByRole("button", { name: "Mais tamanhos" }).click()
  for (const t of ["N°12", "N°14", "N°16"]) await page.getByRole("button", { name: t, exact: true }).click()
  await page.getByRole("button", { name: "Cor", exact: true }).click()
  await page.getByLabel("Cor 1", { exact: true }).fill("Prata")
  await page.getByLabel("Código da cor 1").fill("lr-pr")
  await page.getByRole("button", { name: "Cor", exact: true }).click()
  await page.getByLabel("Cor 2", { exact: true }).fill("Dourado")
  await page.getByLabel("Código da cor 2").fill("lr-do")
  await page.getByLabel("Multiplicador").fill("2")
}

test("cadastra uma peça com 3 fotos, 2 cores e grade; códigos e preços vêm do banco; edita e exclui", async ({ page, context, baseURL }, info) => {
  await abrir(page, context, baseURL)
  await capturarTemas(page, "cadastro-vazio", info)
  await preencher(page)
  await expect(page.getByLabel("Código", { exact: true })).toHaveValue("AN-100")
  // O Bling achou o código: o nome vem pelo padrão (editável).
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Anel Liso de Prata 925")
  await expect(page.getByText("Nome trazido do Bling")).toBeVisible()
  // As fotos subiram inteiras para o bucket `referencias`, no caminho cadastro/<id>/<arquivo>, sem compressão.
  await expect.poll(() => sim.storage.objetos.size).toBe(3)
  const caminhos = [...sim.storage.objetos.keys()]
  expect(caminhos.every((c) => /^cadastro\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/.test(c))).toBe(true)
  expect(Math.max(...[...sim.storage.objetos.values()].map((o) => o.tamanho))).toBeGreaterThan(3 * 1024 * 1024)
  // Preço de venda e custo: respondidos pelo banco (2 x 4,75 e 2 x 4,52 / 2,1).
  await expect(page.getByLabel("Prévia do preço")).toContainText(/Venda\s+R\$\s*9,50\s*·\s*Custo\s+R\$\s*4,30/)
  await expect(page.locator("[aria-label^='Variação ']")).toHaveCount(6)
  // Preço próprio de uma variação.
  const prata14 = page.getByRole("listitem", { name: "Variação Prata · N°14" })
  await prata14.getByRole("button", { name: "Mudar preço" }).click()
  await prata14.getByLabel("Preço de Prata · N°14").fill("12,00")
  await page.getByRole("listitem", { name: "Variação Dourado · N°16" }).scrollIntoViewIfNeeded()
  await capturarTemas(page, "cadastro-variacoes", info)
  await semRolagemLateral(page)

  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(toast(page, "AN-100 salvo com 6 variações")).toBeVisible()
  // Formulário limpo, cursor de volta no código, e a peça na lista "Cadastradas hoje".
  await expect(page.getByLabel("Código", { exact: true })).toBeFocused()
  await expect(page.getByLabel("Código", { exact: true })).toHaveValue("")
  const item = page.getByRole("button", { name: "Abrir AN-100" })
  await expect(item).toContainText("Anel Liso de Prata 925")
  await expect(item).toContainText("Aguardando foto") // 3 fotos de referência
  await expect(item).toContainText("6 variações")
  await expect(item.locator("img")).toBeVisible() // miniatura por URL assinada
  await page.getByRole("region", { name: "Cadastradas hoje" }).scrollIntoViewIfNeeded()
  await capturarTemas(page, "cadastro-lista", info)

  const p = await sim.one("select id, codigo, nome, categoria, multiplicador::float m, situacao from cadastro_produtos")
  expect(p).toMatchObject({ codigo: "AN-100", categoria: "ANEL", m: 2, situacao: "aguardando_foto" })
  expect(caminhos.every((c) => c.startsWith(`cadastro/${p.id}/`))).toBe(true)
  const vars = (await sim.banco.query("select codigo, preco_venda_proprio::float pp from cadastro_variacoes where excluido_em is null order by ordem")).rows
  expect(vars.map((v) => v.codigo)).toEqual(["LR-PR-12", "LR-PR-14", "LR-PR-16", "LR-DO-12", "LR-DO-14", "LR-DO-16"])
  expect(vars.map((v) => v.pp)).toEqual([null, 12, null, null, null, null])

  // Editar: abre a peça salva, com os códigos que o banco montou.
  await item.click()
  await expect(page.getByText("Editando AN-100")).toBeVisible()
  await expect(page.getByLabel("Código", { exact: true })).toHaveValue("AN-100")
  await expect(page.getByRole("listitem", { name: "Variação Prata · N°14" })).toContainText("LR-PR-14")
  await expect(page.getByLabel("Preço de Prata · N°14")).toHaveValue("12,00")
  await expect(page.getByRole("listitem", { name: "Variação Dourado · N°16" })).toContainText("LR-DO-16")
  await expect(page.getByLabel("Arquivo da foto 1")).toBeAttached()
  await expect(page.getByAltText("Foto 3 de referência")).toBeVisible()
  await page.getByLabel("Nome", { exact: true }).fill("Anel Liso Prata")
  await page.getByRole("button", { name: "Tirar variação Dourado · N°16" }).click()
  await expect(page.locator("[aria-label^='Variação ']")).toHaveCount(5)
  await capturarTemas(page, "cadastro-editando", info)
  await page.getByRole("button", { name: "Salvar alterações" }).click()
  await expect(toast(page, "AN-100 salvo com 5 variações")).toBeVisible()
  expect((await sim.one("select nome from cadastro_produtos")).nome).toBe("Anel Liso Prata")
  expect((await sim.one("select count(*)::int n from cadastro_variacoes where excluido_em is null")).n).toBe(5)
  expect((await sim.one("select count(*)::int n from cadastro_fotos where excluido_em is null and tipo='referencia'")).n).toBe(3)

  // Excluir: some da lista, mas o banco só marca (nada é apagado).
  await page.getByRole("button", { name: "Abrir AN-100" }).click()
  await page.getByRole("button", { name: "Excluir peça" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Excluir", exact: true }).click()
  await expect(toast(page, "AN-100 excluída")).toBeVisible()
  await expect(page.getByText("Nenhuma peça cadastrada hoje ainda.")).toBeVisible()
  expect((await sim.one("select excluido_em is not null as ex from cadastro_produtos")).ex).toBe(true)
  expect((await sim.one("select count(*)::int n from cadastro_produtos")).n).toBe(1)
  expect(sim.bloqueadas).toEqual([])
})

test("refazer a foto manda um arquivo novo; sem tamanho e variação personalizada", async ({ page, context, baseURL }) => {
  await abrir(page, context, baseURL)
  await page.getByLabel("Arquivo da foto 1").setInputFiles(foto(2))
  await expect.poll(() => sim.storage.objetos.size).toBe(1)
  await page.getByRole("button", { name: "Refazer foto 1" }).click() // abre o seletor; a troca vem do campo
  await page.getByLabel("Arquivo da foto 1").setInputFiles(foto(3))
  await expect.poll(() => sim.storage.objetos.size).toBe(2) // arquivo novo, nome novo: o bucket não sobrescreve
  expect(sim.storage.chamadas.filter((c) => c.metodo === "POST" && c.tipo === "object")).toHaveLength(2)

  await page.getByLabel("Código", { exact: true }).fill("pg-7")
  await page.getByLabel("Nome", { exact: true }).fill("Pingente Coração")
  await expect(page.getByText("Este código não está no Bling")).toBeVisible()
  await page.getByRole("button", { name: "Pingente", exact: true }).click()
  await page.getByLabel("Multiplicador").fill("1,5")
  await expect(page.getByRole("button", { name: "Salvar peça" })).toBeDisabled() // falta tamanho
  await page.getByRole("button", { name: "Sem tamanho" }).click()
  await page.getByRole("button", { name: "Variação personalizada" }).click()
  await page.getByLabel("Tamanho da variação personalizada 1").fill("45 cm")
  await expect(page.locator("[aria-label^='Variação ']")).toHaveCount(2)
  await page.getByRole("region", { name: "Tamanhos" }).getByRole("button", { name: "Outro", exact: true }).click()
  await page.getByLabel("Outro tamanho").fill("Único")
  await page.getByLabel("Outro tamanho").press("Enter")
  await expect(page.locator("[aria-label^='Variação ']")).toHaveCount(2) // "Único" entrou como chip e desligou "Sem tamanho"
  await expect(page.getByRole("button", { name: "Sem tamanho" })).toHaveAttribute("aria-pressed", "false")
  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(toast(page, "PG-7 salvo com 2 variações")).toBeVisible()
  const vars = (await sim.banco.query("select codigo, tamanho from cadastro_variacoes order by ordem")).rows
  expect(vars).toEqual([{ codigo: "PG-7-UNICO", tamanho: "Único" }, { codigo: "PG-7-45-CM", tamanho: "45 cm" }])
  expect((await sim.one("select situacao from cadastro_produtos")).situacao).toBe("rascunho") // menos de 3 fotos
})

test("código repetido: avisa ao sair do campo e mostra o erro do banco ao salvar", async ({ page, context, baseURL }) => {
  await abrir(page, context, baseURL)
  await preencher(page, { fotos: false })
  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(page.getByRole("button", { name: "Abrir AN-100" })).toBeVisible()

  await page.getByLabel("Código", { exact: true }).fill("an-100")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByText(/Este código já está cadastrado no app: Anel Liso de Prata 925/)).toBeVisible()
  await page.getByRole("button", { name: "Anel", exact: true }).click()
  await page.getByRole("button", { name: "Sem tamanho" }).click()
  await page.getByLabel("Multiplicador").fill("2")
  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(page.getByRole("alert")).toContainText(/O código AN-100 já está cadastrado no produto "Anel Liso de Prata 925"/)
  expect((await sim.one("select count(*)::int n from cadastro_produtos")).n).toBe(1)
})

test("Bling fora do ar não trava o cadastro; nome editado à mão não é trocado", async ({ page, context, baseURL }) => {
  await abrir(page, context, baseURL)
  sim.bling.erro = { status: 502, mensagem: "O Bling não respondeu." }
  await page.getByLabel("Código", { exact: true }).fill("br-1")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByText("Não consegui falar com o Bling agora")).toBeVisible()
  await page.getByLabel("Nome", { exact: true }).fill("Brinco Argola")
  await page.getByRole("button", { name: "Brinco", exact: true }).click()
  await page.getByRole("button", { name: "Sem tamanho" }).click()
  await page.getByLabel("Multiplicador").fill("3")
  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(toast(page, "BR-1 salvo com 1 variação")).toBeVisible()
  // Código que o Bling conhece, mas o nome já foi escrito à mão: o nome fica como está.
  sim.bling.erro = null
  await page.getByLabel("Nome", { exact: true }).fill("Meu nome")
  await page.getByLabel("Código", { exact: true }).fill("AN-100")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByText("Nome trazido do Bling")).toBeVisible()
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Meu nome")
})

test("funcionária edita o que cadastrou, mas só vê as peças dos outros", async ({ page, context, baseURL }, info) => {
  await abrir(page, context, baseURL, { papel: "funcionaria" })
  await page.getByLabel("Código", { exact: true }).fill("co-1")
  await page.getByLabel("Nome", { exact: true }).fill("Colar Ponto de Luz")
  await page.getByRole("button", { name: "Colar", exact: true }).click()
  await page.getByRole("button", { name: "Sem tamanho" }).click()
  await page.getByLabel("Multiplicador").fill("2")
  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(page.getByRole("button", { name: "Abrir CO-1" })).toBeVisible()
  // Peça de outra pessoa: aparece na lista, sem abrir para edição.
  const outra = (await sim.one("insert into equipe(nome, papel) values ('Outra pessoa','funcionaria') returning id")).id
  await sim.banco.query("insert into cadastro_produtos(codigo, nome, categoria, multiplicador, criado_por) values ('BR-9','Brinco da outra','BRINCO',2,$1)", [outra])
  await page.reload()
  await expect(page.getByText("Brinco da outra")).toBeVisible()
  await expect(page.getByText("Outra pessoa")).toBeVisible()
  await expect(page.getByRole("button", { name: "Abrir BR-9" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Abrir CO-1" })).toBeVisible()
  await semRolagemLateral(page)
  await capturarTemas(page, "cadastro-funcionaria", info)
  // Menu: o item Cadastro existe para quem não é gestor.
  if (info.project.name === "pc") await expect(page.getByRole("link", { name: "Cadastro" })).toBeVisible()
})

const salvarSimples = async (page, { codigo, nome, tipo, mult = "2" }) => {
  await page.getByLabel("Código", { exact: true }).fill(codigo)
  await page.getByLabel("Nome", { exact: true }).fill(nome)
  await page.getByRole("button", { name: tipo, exact: true }).click()
  await page.getByLabel("Multiplicador").fill(mult)
}

test("cada tipo mostra os seus botões; trocar de tipo limpa os fixos e mantém os livres; colar fala em cm", async ({ page, context, baseURL }, info) => {
  await abrir(page, context, baseURL)
  const tam = page.getByRole("region", { name: "Tamanhos" })
  const botao = (n) => tam.getByRole("button", { name: n, exact: true })
  await page.getByRole("button", { name: "Anel", exact: true }).click()
  await expect(botao("N°14")).toBeVisible()
  await capturarTemas(page, "cadastro-anel", info)
  await botao("N°14").click()
  await tam.getByRole("button", { name: "Outro", exact: true }).click()
  await page.getByLabel("Outro tamanho").fill("12 ao 14")
  await page.getByLabel("Outro tamanho").press("Enter")
  await expect(page.locator("[aria-label^='Variação ']")).toHaveCount(2)
  // Colar: botões em cm; o N°14 sai e o "12 ao 14" escrito à mão continua.
  await page.getByRole("button", { name: "Colar", exact: true }).click()
  for (const t of ["40cm", "45cm", "50cm", "60cm", "70cm"]) await expect(botao(t)).toBeVisible()
  await expect(botao("N°14")).toHaveCount(0)
  await expect(tam.getByRole("heading", { name: "Comprimento" })).toBeVisible()
  await expect(page.locator("[aria-label^='Variação ']")).toHaveCount(1)
  await botao("45cm").click()
  await capturarTemas(page, "cadastro-colar", info)
  // Corrente tem dois modos: comprimento e espessura.
  await page.getByRole("button", { name: "Corrente", exact: true }).click()
  await expect(tam.getByRole("button", { name: "Comprimento", exact: true })).toHaveAttribute("aria-pressed", "true")
  await tam.getByRole("button", { name: "Espessura", exact: true }).click()
  await expect(botao("45cm")).toHaveCount(0)
  await expect(botao("8mm")).toBeVisible()
  await botao("2mm").click()
  await page.getByRole("button", { name: "Pingente", exact: true }).click() // mm sai; Pingente volta ao primeiro modo
  await expect(botao("P")).toBeVisible()
  await tam.getByRole("button", { name: "Criança", exact: true }).click()
  await botao("Menina").click()
  await semRolagemLateral(page)
  await salvarSimples(page, { codigo: "pg-9", nome: "Pingente Menina", tipo: "Pingente" })
  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(toast(page, "PG-9 salvo com 2 variações")).toBeVisible()
  const p = await sim.one("select nome_grade from cadastro_produtos")
  expect(p.nome_grade).toBe("Criança")
  const vars = (await sim.banco.query("select codigo, tamanho from cadastro_variacoes order by ordem")).rows
  expect(vars).toEqual([{ codigo: "PG-9-MENINA", tamanho: "Menina" }, { codigo: "PG-9-12-14", tamanho: "12 ao 14" }])
  // Reabrir recupera o modo Criança.
  await page.getByRole("button", { name: "Abrir PG-9" }).click()
  await expect(tam.getByRole("button", { name: "Criança", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(botao("Menina")).toHaveAttribute("aria-pressed", "true")
  expect(sim.bloqueadas).toEqual([])
})

test("conjunto com corrente vira kit: marcar corrente marca Sem corrente; o preço do kit vem somado do banco", async ({ page, context, baseURL }, info) => {
  await abrir(page, context, baseURL)
  const tam = page.getByRole("region", { name: "Tamanhos" })
  await salvarSimples(page, { codigo: "ts2659", nome: "Conjunto Coração", tipo: "Conjunto", mult: "30,23" })
  await expect(tam.getByRole("heading", { name: "Corrente" })).toBeVisible()
  await expect(tam.getByRole("button", { name: "Sem corrente", exact: true })).toBeVisible()
  await tam.getByRole("button", { name: "Com V12 40 cm", exact: true }).click()
  await expect(tam.getByRole("button", { name: "Sem corrente", exact: true })).toHaveAttribute("aria-pressed", "true")
  await tam.getByRole("button", { name: "Com V12 45 cm", exact: true }).click()
  await expect(page.locator("[aria-label^='Variação ']")).toHaveCount(3)
  await expect(page.getByRole("listitem", { name: "Variação V12 40CM" })).toContainText("Kit: soma ao salvar") // a conta é do banco, só depois de salvar
  await expect(page.getByLabel("Prévia do preço")).toContainText(/Venda\s+R\$\s*143,59/)
  await capturarTemas(page, "cadastro-conjunto", info)
  // Tirar "Sem corrente" e deixar a corrente: a tela avisa antes de salvar.
  await tam.getByRole("button", { name: "Sem corrente", exact: true }).click()
  await expect(page.getByText("Para vender com corrente, marque também")).toBeVisible()
  await expect(page.getByRole("button", { name: "Salvar peça" })).toBeDisabled()
  await tam.getByRole("button", { name: "Sem corrente", exact: true }).click()
  await page.getByRole("button", { name: "Salvar peça" }).click()
  await expect(toast(page, "TS2659 salvo com 3 variações")).toBeVisible()
  const p = await sim.one("select nome_grade from cadastro_produtos")
  expect(p.nome_grade).toBe("CORRENTE")
  const vars = (await sim.banco.query("select codigo, tamanho from cadastro_variacoes order by ordem")).rows
  expect(vars.map((v) => v.codigo)).toEqual(["TS2659-S", "TS2659-40", "TS2659-45"])

  // Reabrir: 143,59 + 36,90 = 180,49 e 143,59 + 37,75 = 181,34, somados pelo banco.
  await page.getByRole("button", { name: "Abrir TS2659" }).click()
  await expect(page.getByText("Editando TS2659")).toBeVisible()
  await expect(tam.getByRole("button", { name: "Com V12 40 cm", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByRole("listitem", { name: "Variação Sem Corrente" })).toContainText("143,59")
  await expect(page.getByRole("listitem", { name: "Variação V12 40CM" })).toContainText(/180,49/)
  await expect(page.getByRole("listitem", { name: "Variação V12 40CM" })).toContainText("kit")
  await expect(page.getByRole("listitem", { name: "Variação V12 45CM" })).toContainText(/181,34/)
  await page.getByRole("listitem", { name: "Variação V12 45CM" }).scrollIntoViewIfNeeded()
  await capturarTemas(page, "cadastro-conjunto-salvo", info)
  await semRolagemLateral(page)
  // Mudar o multiplicador deixa o preço salvo do kit velho: a tela não mostra a soma antiga.
  await page.getByLabel("Multiplicador").fill("20")
  await expect(page.getByRole("listitem", { name: "Variação V12 40CM" })).toContainText("Kit: soma ao salvar")
  expect(sim.bloqueadas).toEqual([])
})
