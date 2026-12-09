import { test, expect } from "@playwright/test"
import { criarSimulacao } from "../../scripts/simulacao/banco.mjs"
import { png } from "../../scripts/simulacao/storage.mjs"
import { capturarTemas, umaFotoDoProduto } from "./auxiliar.mjs"

// Cadastro de produtos v2 (/cadastro): lista, formulário em 9 passos, câmera do app, variações em gaveta, revisão com multiplicador
// próprio e detalhes técnicos. Banco em memória (cadastro_salvar, cadastro_previa, as views e cadastro_cores são as de verdade),
// Bling e Storage de mentira. Código e preço vêm do banco; a tela só mostra. A câmera é a falsa do Chromium (nada de câmera real).
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["camera"] })

let sim
test.afterEach(async () => { await sim?.fechar(); sim = null })

const semRolagemLateral = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
// Foto de verdade (PNG válido) com 3 MB de enchimento no fim: o envio não pode comprimir nem cortar.
const foto = (n) => ({ name: `ref-${n}.png`, mimeType: "image/png", buffer: Buffer.concat([png(120, 160, [220 - n * 20, 205, 190], [140, 120 + n * 10, 100]), Buffer.alloc(n === 1 ? 3 * 1024 * 1024 : 10)]) })
const toast = (page, texto) => page.getByRole("region", { name: /Notifications/ }).getByText(texto)
const codigo = (page) => page.getByLabel("Código", { exact: true })
// Filtro de situação: um Select ("Situação: Todas"); cada item tem o nome e uma linha explicando.
async function situacao(page, nome) {
  await page.getByRole("combobox", { name: "Situação" }).click()
  await page.getByRole("option", { name: new RegExp(`^${nome}`) }).click()
}
const cadastrar = (page) => page.getByRole("button", { name: "Cadastrar produto" })
const cap = (page, nome, info, opcoes) => capturarTemas(page, `cadastro2-${nome}`, info, opcoes)

async function abrir(page, context, baseURL, { destino = "/cadastro", ...opcoes } = {}) {
  sim = await criarSimulacao({ papel: "gestor", ...opcoes })
  sim.bling.produtos = { "AN-100": { nome: "ANEL LISO DE PRATA 925", preco: 10 } }
  await sim.instalar(context, baseURL)
  await page.goto(destino)
}
const abrirNovo = async (page, context, baseURL, opcoes) => {
  await abrir(page, context, baseURL, { destino: "/cadastro/novo", ...opcoes })
  await expect(codigo(page)).toBeFocused() // teclado já pronto ao abrir
}

// Semeia produtos de dias e situações diferentes para a lista.
async function semear(sim, extra = {}) {
  const itens = [
    ["AN-100", "Anel Liso de Prata 925", "ANEL", "aguardando_foto", 0, 6],
    ["BR-220", "Brinco Argola Pequena Zircônia", "BRINCO", "rascunho", 0, 3],
    ["CO-31", "Colar Ponto de Luz Coração", "COLAR", "foto_pronta", 1, 5],
    ["PG-7", "Pingente Letra A Cravejado", "PINGENTE", "aprovado", 1, 1],
    ["CJ-9", "Conjunto Gota Zircônia Azul", "CONJUNTO", "na_olist", 4, 2],
  ]
  for (const [cod, nome, cat, situacao, diasAtras, nVar] of itens) {
    const p = await sim.one("insert into cadastro_produtos(codigo, nome, categoria, multiplicador, situacao, criado_em, criado_por) values ($1,$2,$3,2,$4, now() - ($5 || ' days')::interval, $6) returning id", [cod, nome, cat, situacao, String(diasAtras), extra.criadoPor ?? null])
    for (let i = 0; i < nVar; i++) await sim.banco.query("insert into cadastro_variacoes(produto_id, codigo, tamanho, ordem) values ($1,$2,$3,$4)", [p.id, `${cod}-${i + 1}`, `N°${14 + i}`, i])
    if (nVar > 1) await sim.banco.query("insert into cadastro_fotos(produto_id, tipo, caminho, ordem) values ($1,'referencia',$2,0)", [p.id, `cadastro/${p.id}/semente.png`])
  }
}

// Câmera nativa: tocar no quadro vazio abre o input com capture (aqui o arquivo entra direto).
async function tirarPelaCamera(page, n) {
  for (let i = 1; i <= n; i++) {
    const chooser = page.waitForEvent("filechooser")
    await page.getByRole("button", { name: `Foto ${i} vazia` }).click()
    await (await chooser).setFiles([foto(i + 1)])
    await expect(page.getByRole("button", { name: `Abrir foto ${i}` })).toBeVisible()
  }
}

test("foto: R2 falhando mostra Original não salva e Tentar de novo resolve; a leve não se perde", async ({ page, context, baseURL }) => {
  await abrirNovo(page, context, baseURL)
  sim.originais.falhar = 1
  await tirarPelaCamera(page, 1)
  await expect.poll(() => sim.storage.objetos.size).toBe(1) // a leve ficou
  await expect(page.getByText("Original não salva")).toBeVisible()
  expect(sim.originais.objetos.size).toBe(0)
  await page.getByRole("button", { name: "Tentar de novo" }).click()
  await expect.poll(() => sim.originais.objetos.size).toBe(1)
  await expect(page.getByText("Original não salva")).toHaveCount(0)
  expect([...sim.originais.objetos.keys()]).toEqual([...sim.storage.objetos.keys()])
})

const gaveta = (page, nome) => page.getByRole("dialog", { name: nome })

test("lista: vazia, com busca e filtro, por dia, e o botão leva ao formulário", async ({ page, context, baseURL }, info) => {
  await abrir(page, context, baseURL)
  await expect(page.getByText("Nenhum produto ainda")).toBeVisible()
  await cap(page, "lista-vazia", info)
  await semear(sim)
  // Variações com atributos (Cor x número) e dois cadastradores, para os números do alto: o número do anel não conta como variante.
  await sim.banco.query(`update cadastro_variacoes set atributos = jsonb_build_array(jsonb_build_object('grupo','Cor','valor','Cor ' || (ordem % 3),'codigo','X'),
    jsonb_build_object('grupo','Tamanho','valor',tamanho,'codigo',''))`)
  const marina = await sim.one("insert into equipe(nome, papel) values ('Marina', 'funcionaria') returning id")
  await sim.banco.query("update cadastro_produtos set criado_por = $1 where codigo in ('BR-220','PG-7','CJ-9')", [marina.id])
  await sim.banco.query("update cadastro_produtos set criado_por = (select id from equipe where papel = 'gestor' limit 1) where criado_por is null")
  await page.reload()
  await expect(page.getByRole("button", { name: "Abrir AN-100" })).toBeVisible()
  // Números do alto (do banco): anel AN-100 = 3 cores (os 6 números não contam) + BR 3 + CO 5 + PG 1 + CJ 2 = 14 variantes.
  await expect(page.getByTestId("numero-produtos")).toContainText("5")
  await expect(page.getByTestId("numero-variantes")).toContainText("14")
  await expect(page.getByTestId("numero-variantes")).toContainText("sem contar número de anel")
  const quem = page.getByText("Quem cadastrou").locator("xpath=ancestor::*[@data-slot='card']")
  await expect(quem.getByRole("listitem")).toHaveCount(2)
  await expect(quem.getByRole("listitem").first()).toContainText("Marina")
  await expect(quem.getByRole("listitem").first()).toContainText("3 produtos · 6 variantes")
  await expect(quem.getByRole("listitem").first()).toContainText("+1 hoje")
  await expect(quem.getByRole("listitem").last()).toContainText("2 produtos · 8 variantes")
  // Filtro por tipo de peça (os chips trazem o número de produtos) combinado com a situação.
  const tipos = page.getByRole("radiogroup", { name: "Tipo de peça" })
  await expect(tipos.getByRole("radio", { name: "Todos os tipos" })).toContainText("5")
  await expect(tipos.getByRole("radio", { name: "Anel" })).toContainText("1")
  await expect(tipos.getByRole("radio")).toHaveCount(6) // Todos + as 5 categorias com produto (as vazias não aparecem)
  await tipos.getByRole("radio", { name: "Colar" }).click()
  await expect(page.getByRole("button", { name: /^Abrir / })).toHaveCount(1)
  await expect(page.getByRole("button", { name: "Abrir CO-31" })).toBeVisible()
  await expect(page.getByTestId("numero-produtos")).toContainText("5") // os números não mudam com o filtro
  await situacao(page, "Aprovado")
  await expect(page.getByText("Nada encontrado")).toBeVisible()
  await situacao(page, "Todas")
  await tipos.getByRole("radio", { name: "Todos os tipos" }).click()
  await expect(page.getByRole("button", { name: /^Abrir / })).toHaveCount(5)
  await expect(page.getByRole("region", { name: "Hoje" }).getByRole("button")).toHaveCount(2)
  await expect(page.getByRole("region", { name: "Ontem" }).getByRole("button")).toHaveCount(2)
  await expect(page.getByRole("button", { name: "Abrir AN-100" })).toContainText("Cadastrado")
  await expect(page.getByRole("button", { name: "Abrir AN-100" })).toContainText("6 variações")
  await expect(page.getByRole("button", { name: "Abrir PG-7" })).toContainText("1 variação")
  await expect(page.getByRole("button", { name: "Abrir AN-100" }).locator("img")).toBeVisible() // miniatura por URL assinada
  await semRolagemLateral(page)
  await cap(page, "lista", info, { fullPage: true })
  // Filtro de situação e busca (por código ou por nome).
  await situacao(page, "Aprovado")
  await expect(page.getByRole("button", { name: /^Abrir / })).toHaveCount(1)
  await expect(page.getByRole("button", { name: "Abrir PG-7" })).toBeVisible()
  await expect(page.getByRole("combobox", { name: "Situação" })).toContainText("Situação: Aprovado")
  await situacao(page, "Todas")
  await expect(page.getByRole("combobox", { name: "Situação" })).toContainText("Situação: Todas")
  await page.getByRole("combobox", { name: "Situação" }).click()
  await expect(page.getByRole("option", { name: /^Cadastrado/ })).toContainText("Salvo pronto; a foto de IA vem depois")
  await expect(page.getByRole("option")).toHaveCount(6)
  await cap(page, "situacao-aberto", info)
  await page.keyboard.press("Escape")
  await page.getByLabel("Buscar por código ou nome").fill("zircônia")
  await expect(page.getByRole("button", { name: /^Abrir / })).toHaveCount(2)
  await page.getByLabel("Buscar por código ou nome").fill("zzz")
  await expect(page.getByText("Nada encontrado")).toBeVisible()
  await page.getByLabel("Buscar por código ou nome").fill("")
  await cadastrar(page).click()
  await expect(page).toHaveURL(/\/cadastro\/novo$/)
  await expect(codigo(page)).toBeFocused()
})

test("cadastra um anel: câmera + galeria, Bling, cor e tamanho pela gaveta, multiplicador próprio, detalhes; salva, edita e tira variação", async ({ page, context, baseURL }, info) => {
  test.setTimeout(120_000)
  await abrirNovo(page, context, baseURL)
  await expect(page.getByRole("heading", { name: "Novo produto" })).toBeVisible()
  await cap(page, "form-vazio", info, { fullPage: true })

  // 1 Fotos: 2 pela câmera nativa e 1 da galeria.
  await tirarPelaCamera(page, 2)
  await expect.poll(() => sim.storage.objetos.size).toBe(2)
  await page.getByLabel("Escolher fotos da galeria").setInputFiles([foto(1)])
  await expect.poll(() => sim.storage.objetos.size).toBe(3)
  await expect(page.getByRole("button", { name: /Foto \d vazia/ })).toHaveCount(0) // as 3 vagas estão cheias
  const caminhos = [...sim.storage.objetos.keys()]
  expect(caminhos.every((c) => /^cadastro\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpe?g|png)$/.test(c))).toBe(true)
  expect(Math.max(...[...sim.storage.objetos.values()].map((o) => o.tamanho))).toBeLessThan(800 * 1024) // a leve foi reduzida (a de 3 MB vira JPEG pequeno)
  await expect.poll(() => sim.originais.objetos.size).toBe(3) // as originais foram para o R2 simulado
  expect(Math.max(...[...sim.originais.objetos.values()].map((o) => o.tamanho))).toBeGreaterThan(3 * 1024 * 1024) // intactas
  expect([...sim.originais.objetos.keys()].sort()).toEqual([...caminhos].sort()) // mesmo caminho da leve

  // 2 Código: o Bling achou, o nome vem pelo padrão e o multiplicador é o preço do Bling.
  await codigo(page).fill("an-100")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: /^\s*Bling/ })).toBeVisible()
  await expect(codigo(page)).toHaveValue("AN-100")
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Anel Liso de Prata 925")
  await expect(page.getByText("Veio do Bling e pode ter o nome de uma cor ou tamanho. Confira.")).toBeVisible()
  await expect(page.getByLabel("Multiplicador", { exact: true })).toHaveValue("10")

  // 3 Tipo de peça; 4 Variações (peça única até adicionar).
  await expect(page.getByText("Peça única, sem variação.")).toBeVisible()
  // O nome do Bling ("Anel Liso...") já escolhe o tipo de peça sozinho.
  await expect(page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: "Anel" })).toBeChecked()
  await expect(page.getByRole("button", { name: "Adicionar variação" })).toBeEnabled()
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  const g1 = gaveta(page, "Que variação?")
  for (const t of ["Cor", "Pedra", "Tamanho Medida", "Tamanho da pedra", "Personalizada"]) await expect(g1.getByRole("button", { name: new RegExp(`^${t} `) })).toBeVisible()
  await expect(g1.getByRole("button", { name: /^Espessura/ })).toHaveCount(0) // anel não varia por espessura
  await cap(page, "gaveta-passo1", info)
  await g1.getByRole("button", { name: /^Cor/ }).click()
  const g2 = gaveta(page, "Cores")
  await g2.getByRole("button", { name: "Safira", exact: true }).click()
  await g2.getByRole("button", { name: "Rubi", exact: true }).click()
  await expect(g2.getByLabel("Código completo de Safira")).toHaveValue("AN-100-SF") // pai + a sigla que o banco sugere, num campo só
  await expect(g2.getByLabel("Código completo de Rubi")).toHaveValue("AN-100-RU")
  await expect(g2.getByLabel("Código de Safira")).toHaveCount(0) // sem o segundo campo da sigla
  await cap(page, "gaveta-passo2-cor", info)
  await g2.getByRole("button", { name: "Pronto (2)" }).click()
  await expect(g2).toBeHidden()
  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  const g3 = gaveta(page, "Que variação?")
  await expect(g3.getByRole("button", { name: /^Cor/ })).toHaveCount(0) // Cor já está na peça
  await expect(g3.getByRole("button", { name: /^Pedra/ })).toBeVisible() // pedra é outro grupo
  await g3.getByRole("button", { name: /^Tamanho Medida/ }).click()
  const g4 = gaveta(page, "Tamanho")
  await expect(g4.getByRole("button", { name: "N°12", exact: true })).toHaveCount(0) // anel: só 14 a 22 de cara
  await g4.getByRole("button", { name: "Mais tamanhos" }).click()
  for (const t of ["N°12", "N°14", "N°16"]) await g4.getByRole("button", { name: t, exact: true }).click()
  await cap(page, "gaveta-passo2-tamanho", info)
  await g4.getByRole("button", { name: "Pronto (3)" }).click()
  await expect(page.getByRole("group", { name: "Variação Cor" })).toContainText("Safira")
  await expect(page.getByRole("group", { name: "Variação Tamanho" })).toContainText("N°12")
  await expect(page.getByRole("button", { name: "Adicionar outra variação" })).toBeVisible() // cabem até 4 grupos
  await page.getByRole("group", { name: "Variação Cor" }).scrollIntoViewIfNeeded()
  await cap(page, "cards-variacao", info)

  // 7 Confira as variações: 6 linhas com o código vindo do banco, todas × 10.
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(6)")
  const linha = (rotulo) => page.getByRole("button", { name: new RegExp(`^${rotulo}`) })
  await expect(linha("Safira · N°14")).toContainText("AN-100-SF-14")
  await expect(linha("Rubi · N°16")).toContainText("AN-100-RU-16")
  await expect(linha("Safira · N°14")).not.toContainText("×") // sem multiplicador próprio: o do produto (× 10) fica no cabeçalho da cor
  await expect(page.getByRole("button", { name: /^Safira(?! ·)/ })).toContainText("× 10")
  // Multiplicador próprio de uma variação.
  await linha("Safira · N°16").click()
  const gv = gaveta(page, "AN-100-SF-16")
  await gv.getByLabel("Multiplicador desta variação").fill("12,5")
  await cap(page, "gaveta-multiplicador", info)
  await gv.getByRole("button", { name: "Pronto", exact: true }).click()
  await expect(linha("Safira · N°16")).toContainText("× 12,5")
  await expect(linha("Safira · N°14")).not.toContainText("×")
  // Tirar uma variação: sai da lista e fica riscada no cartão da cor, com "Voltar".
  await linha("Rubi · N°12").click()
  await gaveta(page, "AN-100-RU-12").getByRole("button", { name: "Tirar esta variação" }).click()
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(5)")
  await expect(page.getByRole("button", { name: "Voltar Rubi · N°12" })).toBeVisible()
  await page.getByRole("button", { name: "Voltar Rubi · N°12" }).click()
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(6)")
  await linha("Rubi · N°12").scrollIntoViewIfNeeded()
  await cap(page, "revisao", info)

  // 8 Detalhes técnicos do anel.
  // 8 Localização.
  await expect(page.getByTestId("localizacao-valor")).toHaveText("Sem localização")
  await cap(page, "localizacao-vazia", info)
  // Cartões com todas as letras e todos os números, rolando para o lado; a gaveta só abre depois do gaveteiro.
  const gaveteiros = page.getByRole("radiogroup", { name: "Gaveteiro" })
  await expect(gaveteiros.getByRole("radio")).toHaveCount(15)
  await expect(page.getByRole("radiogroup", { name: "Gaveta" }).getByRole("radio")).toHaveCount(12)
  await expect(page.getByRole("radio", { name: "Gaveta 7" })).toBeDisabled()
  await page.getByRole("radio", { name: "Gaveteiro C" }).click()
  await expect(page.getByTestId("localizacao-valor")).toHaveText("C–")
  await page.getByRole("radio", { name: "Gaveta 7" }).click()
  await expect(page.getByTestId("localizacao-valor")).toHaveText("C7")
  await page.getByRole("button", { name: "Limpar" }).click()
  await expect(page.getByTestId("localizacao-valor")).toHaveText("Sem localização")
  await page.getByRole("radio", { name: "Gaveteiro O" }).click() // o último: a fileira rola para o lado
  await page.getByRole("radio", { name: "Gaveta 12" }).click()
  await expect(page.getByTestId("localizacao-valor")).toHaveText("O12")
  await page.getByRole("radio", { name: "Gaveteiro C" }).click() // trocar o gaveteiro mantém a gaveta
  await page.getByRole("radio", { name: "Gaveta 7" }).click()
  await expect(page.getByTestId("localizacao-valor")).toHaveText("C7")
  await cap(page, "localizacao", info)
  await page.getByRole("switch", { name: "Tem pedra" }).click()
  await page.getByRole("radio", { name: /^Sintéticas/ }).click() // abre o grupo das pedras nos detalhes
  await page.getByRole("toolbar", { name: "Sintéticas" }).getByRole("button", { name: "Zircônia", exact: true }).click()
  await page.getByRole("switch", { name: "Ajustável" }).click()
  // O anel varia por tamanho: as medidas ficam numa aba por tamanho (N°12, N°14, N°16); anel não tem peso.
  const abas = page.getByRole("tablist", { name: "Medida" })
  await expect(abas.getByRole("tab")).toHaveText(["N°12", "N°14", "N°16"])
  await expect(page.getByLabel("Peso aproximado", { exact: true })).toHaveCount(0)
  await page.getByLabel("Largura do aro").fill("3,5")
  await abas.getByRole("tab", { name: "N°14" }).click()
  await expect(page.getByLabel("Largura do aro")).toHaveValue("") // cada aba tem a sua
  await page.getByLabel("Largura do aro").fill("3")
  await abas.getByRole("tab", { name: "N°12" }).click()
  await expect(page.getByLabel("Largura do aro")).toHaveValue("3,5")
  await page.getByRole("switch", { name: "Ajustável" }).scrollIntoViewIfNeeded()
  await cap(page, "detalhes-anel", info)
  await semRolagemLateral(page)

  await umaFotoDoProduto(page)

  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "AN-100 salvo")).toBeVisible({ timeout: 15_000 })
  await expect(page).toHaveURL(/\/cadastro$/)
  const item = page.getByRole("button", { name: "Abrir AN-100" })
  await expect(item).toContainText("Anel Liso de Prata 925")
  await expect(item).toContainText("Cadastrado") // 3 fotos de referência
  await expect(item).toContainText("6 variações")

  const p = await sim.one("select id, codigo, nome, categoria, multiplicador::float m, situacao, nome_grade, grade_cor, detalhes from cadastro_produtos")
  expect(p).toMatchObject({ codigo: "AN-100", categoria: "ANEL", m: 10, situacao: "aguardando_foto", nome_grade: "Tamanho", grade_cor: "Cor" })
  expect(p.detalhes).toEqual({ pedras: ["Zircônia"], ajustavel: true }) // as medidas ficam nas variações
  const porVariacao = (await sim.banco.query("select codigo, detalhes from cadastro_variacoes where excluido_em is null order by ordem")).rows
  expect(porVariacao.map((v) => v.detalhes.largura_aro_mm ?? null)).toEqual([3.5, 3, null, 3.5, 3, null]) // as duas cores de um tamanho levam o mesmo
  expect((await sim.one("select localizacao from cadastro_produtos")).localizacao).toBe("C7")
  expect(caminhos.every((c) => c.startsWith(`cadastro/${p.id}/`))).toBe(true)
  const vars = (await sim.banco.query("select codigo, codigo_cor, tamanho, multiplicador_proprio::float mp from cadastro_variacoes where excluido_em is null order by ordem")).rows
  expect(vars.map((v) => v.codigo)).toEqual(["AN-100-SF-12", "AN-100-SF-14", "AN-100-SF-16", "AN-100-RU-12", "AN-100-RU-14", "AN-100-RU-16"])
  expect(vars.map((v) => v.mp)).toEqual([null, null, 12.5, null, null, null])
  expect(vars[0].codigo_cor).toBe("SF")
  // O banco calcula venda e custo com o multiplicador efetivo (a tela não calcula).
  const v16 = await sim.one("select preco_venda::float venda from v_cadastro_variacoes where codigo = 'AN-100-SF-16'")
  const v14 = await sim.one("select preco_venda::float venda from v_cadastro_variacoes where codigo = 'AN-100-SF-14'")
  expect(v16.venda).toBeGreaterThan(v14.venda)

  // Editar: abre o produto salvo com os dois grupos, o multiplicador próprio e os detalhes.
  await item.click()
  await expect(page.getByRole("heading", { name: "AN-100" })).toBeVisible()
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Anel Liso de Prata 925")
  await expect(page.getByLabel("Multiplicador", { exact: true })).toHaveValue("10")
  await expect(page.getByRole("group", { name: "Variação Cor" })).toContainText("Rubi")
  await expect(page.getByRole("group", { name: "Variação Tamanho" })).toContainText("N°16")
  await expect(page.getByRole("button", { name: /^Safira · N°16/ })).toContainText("× 12,5")
  await expect(page.getByRole("button", { name: /^Safira · N°16/ })).toContainText("AN-100-SF-16")
  await expect(page.getByRole("toolbar", { name: "Sintéticas" }).getByRole("button", { name: "Zircônia", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByTestId("localizacao-valor")).toHaveText("C7")
  await expect(page.getByLabel("Largura do aro")).toHaveValue("3,5") // aba N°12
  await page.getByRole("tablist", { name: "Medida" }).getByRole("tab", { name: "N°14" }).click()
  await expect(page.getByLabel("Largura do aro")).toHaveValue("3")
  await expect(page.getByAltText("Foto 3 de referência")).toBeVisible()
  await page.getByRole("button", { name: /^Rubi · N°16/ }).click()
  await gaveta(page, "AN-100-RU-16").getByRole("button", { name: "Tirar esta variação" }).click()
  await page.getByRole("button", { name: "Salvar alterações" }).click()
  await expect(toast(page, "AN-100 salvo").first()).toBeVisible() // o aviso do primeiro salvar ainda pode estar na tela
  await expect.poll(async () => (await sim.one("select count(*)::int n from cadastro_variacoes where excluido_em is null")).n).toBe(5)
  expect((await sim.one("select multiplicador_proprio::float mp from cadastro_variacoes where codigo = 'AN-100-SF-16' and excluido_em is null")).mp).toBe(12.5)
  expect((await sim.one("select count(*)::int n from cadastro_fotos where excluido_em is null and tipo='referencia'")).n).toBe(3)

  // Excluir: some da lista, mas o banco só marca (nada é apagado).
  await page.getByRole("button", { name: "Abrir AN-100" }).click()
  await page.getByRole("button", { name: "Excluir peça" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Excluir", exact: true }).click()
  await expect(toast(page, "AN-100 excluída")).toBeVisible()
  await expect(page.getByText("Nenhum produto ainda")).toBeVisible()
  expect((await sim.one("select excluido_em is not null as ex from cadastro_produtos")).ex).toBe(true)
  expect(sim.bloqueadas).toEqual([])
})

test("brinco por pedra com variação personalizada; pedra some dos detalhes; fecho; o toast oferece cadastrar outro", async ({ page, context, baseURL }) => {
  await abrirNovo(page, context, baseURL)
  await codigo(page).fill("br-1")
  await page.getByLabel("Nome", { exact: true }).fill("Brinco Gota")
  await page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: "Brinco" }).click()
  await page.getByLabel("Multiplicador", { exact: true }).fill("3")
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Pedra/ }).click()
  const g = gaveta(page, "Pedras")
  await expect(g.getByRole("button", { name: "Safira", exact: true })).toHaveCount(0) // só pedras, sem cores
  await g.getByRole("radio", { name: /^Naturais/ }).click()
  await g.getByRole("button", { name: "Ônix", exact: true }).click()
  await expect(g.getByRole("radio", { name: "Naturais 1" })).toBeVisible() // contador do grupo
  await g.getByRole("radio", { name: /^Pérolas/ }).click()
  await g.getByRole("button", { name: "Pérola natural", exact: true }).click()
  await expect(g.getByLabel("Código completo de Ônix")).toHaveValue("BR-1-ON")
  await g.getByLabel("Código completo de Pérola natural").fill("br-1-px") // a etiqueta tem sigla própria
  await g.getByRole("button", { name: "Pronto (2)" }).click()
  await page.getByRole("button", { name: "Adicionar outra variação" }).click()
  const g1 = gaveta(page, "Que variação?")
  await expect(g1.getByRole("button", { name: /^Pedra/ })).toHaveCount(0) // já escolhida
  await expect(g1.getByRole("button", { name: /^Cor/ })).toBeVisible() // a cor é outro grupo
  await g1.getByRole("button", { name: /^Personalizada/ }).click()
  const gp = gaveta(page, "Variação personalizada")
  await expect(gp.getByRole("button", { name: /^Pronto/ })).toBeDisabled() // sem nome nem valor
  await gp.getByLabel("Nome da variação").fill("Formato")
  await gp.getByLabel("Valor", { exact: true }).fill("Redondo")
  await expect(gp.getByRole("button", { name: "Adicionar", exact: true })).toBeDisabled() // falta o código
  for (const [v, c] of [["Redondo", "rd"], ["Gota", "gt"]]) {
    await gp.getByLabel("Valor", { exact: true }).fill(v)
    await gp.getByLabel("Código", { exact: true }).fill(c)
    await gp.getByRole("button", { name: "Adicionar", exact: true }).click()
  }
  await gp.getByRole("button", { name: "Pronto (2)" }).click()
  await expect(page.getByRole("group", { name: "Variação Formato" })).toContainText("Gota")
  // Detalhes: como varia por pedra, o campo Pedras não aparece; brinco não tem fecho.
  await expect(page.getByRole("radio", { name: /^Naturais/ })).toHaveCount(0)
  await expect(page.getByRole("radiogroup", { name: "Fecho" })).toHaveCount(0)
  await expect(page.getByText("Pedra: vem da variação.")).toBeVisible()
  await expect(page.getByRole("tablist", { name: "Medida" })).toHaveCount(0) // pedra e personalizada não dividem as medidas
  await page.getByLabel("Altura", { exact: true }).fill("12")
  await umaFotoDoProduto(page)
  await expect(page.getByRole("button", { name: "Salvar produto" })).toBeEnabled()
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "BR-1 salvo")).toBeVisible()
  await expect(page.getByRole("region", { name: /Notifications/ }).getByRole("button", { name: "Cadastrar outro" })).toBeVisible()
  await page.getByRole("region", { name: /Notifications/ }).getByRole("button", { name: "Cadastrar outro" }).click()
  await expect(page).toHaveURL(/\/cadastro\/novo$/)
  const p = await sim.one("select nome_grade, grade_cor, detalhes from cadastro_produtos")
  expect(p).toMatchObject({ nome_grade: "Formato", grade_cor: "Pedra", detalhes: { altura_mm: 12 } })
  // Cada variação grava a pedra dela (o produto não tem pedras).
  expect((await sim.banco.query("select detalhes from cadastro_variacoes order by ordem")).rows.map((v) => v.detalhes.pedras)).toEqual([["Ônix"], ["Ônix"], ["Pérola natural"], ["Pérola natural"]])
  const vars = (await sim.banco.query("select codigo, codigo_cor, tamanho from cadastro_variacoes order by ordem")).rows
  expect(vars).toEqual([
    { codigo: "BR-1-ON-RD", codigo_cor: "ON", tamanho: "Redondo" }, { codigo: "BR-1-ON-GT", codigo_cor: "ON", tamanho: "Gota" },
    { codigo: "BR-1-PX-RD", codigo_cor: "PX", tamanho: "Redondo" }, { codigo: "BR-1-PX-GT", codigo_cor: "PX", tamanho: "Gota" },
  ])
  // A personalizada ficou salva para a próxima peça, com os códigos.
  const salvos = (await sim.banco.query("select v.valor, v.codigo from cadastro_valores_personalizados v join cadastro_grupos_personalizados g on g.id = v.grupo_id where g.nome = 'Formato' order by v.ordem")).rows
  expect(salvos).toEqual([{ valor: "Redondo", codigo: "RD" }, { valor: "Gota", codigo: "GT" }])
  expect(sim.bloqueadas).toEqual([])
})

test("detalhes do pingente e das outras categorias; trocar o tipo limpa o que não vale", async ({ page, context, baseURL }, info) => {
  await abrirNovo(page, context, baseURL)
  const tipo = (n) => page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: n })
  await tipo("Anel").click()
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await gaveta(page, "Que variação?").getByRole("button", { name: /^Tamanho Medida/ }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "N°14", exact: true }).click()
  await gaveta(page, "Tamanho").getByRole("button", { name: "Pronto (1)" }).click()
  await expect(page.getByRole("group", { name: "Variação Tamanho" })).toContainText("N°14")
  await tipo("Colar").click() // colar não tem "Tamanho": a variação sai
  await expect(page.getByRole("group", { name: "Variação Tamanho" })).toHaveCount(0)
  await expect(page.getByLabel("Extensor")).toBeVisible()
  await expect(page.getByLabel("Pingente: espessura")).toBeVisible()
  await tipo("Corrente").click()
  await expect(page.getByRole("radiogroup", { name: "Modelo" })).toHaveCount(0) // o modelo já vai no nome
  await expect(page.getByLabel("Espessura", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Adicionar variação" }).click()
  await expect(gaveta(page, "Que variação?").getByRole("button", { name: /^Cor|^Pedra/ })).toHaveCount(0) // corrente não varia por cor
  await page.keyboard.press("Escape")
  await tipo("Pingente").click()
  for (const n of ["Altura", "Largura", "Espessura", "Passante"]) await expect(page.getByLabel(n, { exact: true })).toBeVisible()
  await page.getByLabel("Altura", { exact: true }).fill("18")
  await page.getByLabel("Passante", { exact: true }).fill("0,8")
  await page.getByLabel("Passante", { exact: true }).scrollIntoViewIfNeeded()
  await cap(page, "detalhes-pingente", info)
  await codigo(page).fill("pg-2")
  await page.getByLabel("Nome", { exact: true }).fill("Pingente")
  await page.getByLabel("Multiplicador", { exact: true }).fill("2")
  await page.getByLabel("Peso aproximado", { exact: true }).fill("1,234") // três casas: o app não adivinha
  await expect(page.getByText(/Confira peso aproximado/)).toBeVisible()
  await expect(page.getByRole("button", { name: "Salvar produto" })).toBeDisabled()
})

test("sair com mudanças pergunta; código repetido e Bling fora do ar não travam", async ({ page, context, baseURL }) => {
  await abrirNovo(page, context, baseURL)
  await page.getByRole("button", { name: "Voltar para a lista" }).click() // nada digitado: sai direto
  await expect(page).toHaveURL(/\/cadastro$/)
  await expect(page.getByText("Nenhum produto ainda")).toBeVisible() // a lista terminou de carregar
  await cadastrar(page).click()
  sim.bling.erro = { status: 502, mensagem: "O Bling não respondeu." } // fora do ar enquanto ela digita o código
  await codigo(page).fill("zz-1")
  await page.getByRole("button", { name: "Voltar para a lista" }).click() // o clique tira o foco do código: busca no Bling
  await expect(page.getByRole("dialog", { name: "Sair sem salvar?" })).toBeVisible()
  await page.getByRole("button", { name: "Continuar editando" }).click()
  await expect(codigo(page)).toHaveValue("ZZ-1")
  // Bling fora do ar: avisa e segue; nome editado à mão não é trocado depois.
  await expect(page.getByText("Não consegui falar com o Bling")).toBeVisible()
  await page.getByLabel("Nome", { exact: true }).fill("Meu nome")
  sim.bling.erro = null
  await codigo(page).fill("an-100")
  await page.getByLabel("Nome", { exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: /^\s*Bling/ })).toBeVisible()
  await expect(page.getByLabel("Nome", { exact: true })).toHaveValue("Meu nome")
  await expect(page.getByLabel("Multiplicador", { exact: true })).toHaveValue("10") // este ainda não tinha sido mexido
  await expect(page.getByText("Veio do Bling")).toHaveCount(0)
  // Salva uma peça única e tenta o mesmo código de novo.
  await page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: "Anel" }).click()
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(toast(page, "AN-100 salvo")).toBeVisible()
  await cadastrar(page).click()
  await codigo(page).fill("an-100")
  await page.getByLabel("Nome", { exact: true }).fill("Outro anel")
  await expect(page.getByText(/Este código já está cadastrado no app: Meu nome/)).toBeVisible()
  await page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: "Anel" }).click()
  await page.getByLabel("Multiplicador", { exact: true }).fill("2")
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(page.getByRole("alert")).toContainText(/O código AN-100 já está cadastrado no produto "Meu nome"/)
  expect((await sim.one("select count(*)::int n from cadastro_produtos")).n).toBe(1)
})

test("produto salvo na versão anterior continua abrindo e salvando", async ({ page, context, baseURL }) => {
  await abrir(page, context, baseURL)
  const p = await sim.one("insert into cadastro_produtos(codigo, nome, categoria, multiplicador, nome_grade) values ('CO-5','Colar Antigo','COLAR',2,'Tamanho') returning id")
  const v = (cor, cc, tam, cod, o) => sim.banco.query("insert into cadastro_variacoes(produto_id, cor, codigo_cor, tamanho, codigo, ordem, preco_venda_proprio) values ($1,$2,$3,$4,$5,$6,$7)", [p.id, cor, cc, tam, cod, o, o === 1 ? 20 : null])
  await v("Safira", "SF", "45cm", "CO-5-SF-45", 0)
  await v("Safira", "SF", "50cm", "CO-5-SF-50", 1)
  await v("Rubi", "RU", "45cm", "LR-DO-45", 2)
  await page.reload()
  await page.getByRole("button", { name: "Abrir CO-5" }).click()
  await expect(page.getByRole("heading", { name: "CO-5" })).toBeVisible()
  await expect(page.getByRole("group", { name: "Variação Cor" })).toContainText("Rubi")
  await expect(page.getByRole("group", { name: "Variação Tamanho" })).toContainText("50cm")
  await expect(page.getByRole("button", { name: /^Safira · 50cm/ })).toContainText("CO-5-SF-50")
  await expect(page.getByRole("heading", { name: /Variações \(\d+\)/ })).toContainText("(3)") // Rubi 50cm nunca existiu
  await page.getByLabel("Observação (opcional)").fill("revisado")
  await page.getByRole("button", { name: "Salvar alterações" }).click()
  await expect(toast(page, "CO-5 salvo")).toBeVisible()
  expect((await sim.one("select count(*)::int n from cadastro_variacoes where excluido_em is null")).n).toBe(3)
})

test("funcionária cadastra e edita o que criou; peça de outra pessoa abre só para ver", async ({ page, context, baseURL }, info) => {
  await abrirNovo(page, context, baseURL, { papel: "funcionaria" })
  await codigo(page).fill("co-1")
  await page.getByLabel("Nome", { exact: true }).fill("Colar Ponto de Luz")
  await page.getByRole("radiogroup", { name: "Tipo de peça" }).getByRole("radio", { name: "Colar" }).click()
  await page.getByLabel("Multiplicador", { exact: true }).fill("2")
  await umaFotoDoProduto(page)
  await page.getByRole("button", { name: "Salvar produto" }).click()
  await expect(page.getByRole("button", { name: "Abrir CO-1" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Abrir CO-1" })).toContainText("Sem fotos") // só 1 foto: o selo antigo, agora com este nome
  await expect(page.getByRole("combobox", { name: "Situação" })).toHaveCount(0) // o filtro de situação é só do gestor
  await expect(page.getByRole("radiogroup", { name: "Tipo de peça" })).toBeVisible()
  await cap(page, "lista-funcionaria", info, { fullPage: true })
  const outra = (await sim.one("insert into equipe(nome, papel) values ('Outra pessoa','funcionaria') returning id")).id
  await semear(sim, { criadoPor: outra })
  await page.reload()
  await page.getByRole("button", { name: "Abrir CJ-9" }).click()
  await expect(page.getByText("Você está só vendo")).toBeVisible()
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toHaveCount(0)
  await expect(page.getByLabel("Nome", { exact: true })).toBeDisabled()
  await expect(page.getByRole("button", { name: "Excluir peça" })).toHaveCount(0)
  await semRolagemLateral(page)
  await cap(page, "somente-ver", info)
  await page.getByRole("button", { name: "Voltar para a lista" }).click()
  await page.getByRole("button", { name: "Abrir CO-1" }).click()
  await expect(page.getByLabel("Nome", { exact: true })).toBeEnabled()
  await expect(page.getByRole("button", { name: "Salvar alterações" })).toBeVisible()
  if (info.project.name === "pc") await expect(page.getByRole("link", { name: "Cadastro" })).toBeVisible()
})
