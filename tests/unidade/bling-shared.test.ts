import { describe, expect, test } from "vitest"
import {
  alterarItens, aplicarCodigos, basicAuth, buscarContatos, buscarPedido, buscarPedidoPorNumero, buscarProdutos, corpoAtualizacao, corpoPedido, criarPedido,
  dataHoje, juntarItens, LIMITE_GRAVAR_MS, limparCodigo, observacaoPedido, podeAlterar, precisaRenovar, renovarToken, totalDasLinhas, totalDoJunto, traduzirErro,
  trocarCodigo, urlAutorizar, type FetchFn,
} from "../../supabase/functions/_shared/bling.ts"

// `fetch` falso: nada de rede, de segredo nem de Bling de verdade.
type Chamada = { url: string; init?: RequestInit }
function falso(respostas: ((c: Chamada) => unknown)[]) {
  const chamadas: Chamada[] = []
  const f: FetchFn = async (url, init) => {
    const c = { url, init }
    chamadas.push(c)
    const r = respostas[chamadas.length - 1]?.(c) as { status?: number; corpo?: unknown } | undefined
    if (!r) throw new Error(`chamada inesperada ${chamadas.length}: ${url}`)
    return new Response(JSON.stringify(r.corpo ?? null), { status: r.status ?? 200 })
  }
  return { f, chamadas }
}
const AGORA = Date.parse("2026-11-26T12:00:00Z")

describe("autorização e token", () => {
  test("a URL de autorizar leva response_type=code, client_id e state", () => {
    const u = new URL(urlAutorizar("meu-id", "estado-123"))
    expect(u.origin + u.pathname).toBe("https://www.bling.com.br/Api/v3/oauth/authorize")
    expect(Object.fromEntries(u.searchParams)).toEqual({ response_type: "code", client_id: "meu-id", state: "estado-123" })
  })

  test("trocar o code: POST /oauth/token, Basic id:segredo, corpo form com grant_type=authorization_code", async () => {
    const { f, chamadas } = falso([() => ({ corpo: { access_token: "A", refresh_token: "R", expires_in: 21600 } })])
    const t = await trocarCodigo(f, "id", "segredo", "codigo-1", AGORA)
    expect(t).toEqual({ access_token: "A", refresh_token: "R", expira_em: new Date(AGORA + 21600 * 1000).toISOString() })
    const { url, init } = chamadas[0]
    expect(url).toBe("https://api.bling.com.br/Api/v3/oauth/token")
    expect(init?.method).toBe("POST")
    const h = init?.headers as Record<string, string>
    expect(h.Authorization).toBe(`Basic ${btoa("id:segredo")}`)
    expect(h.Authorization).toBe(basicAuth("id", "segredo"))
    expect(h["Content-Type"]).toBe("application/x-www-form-urlencoded")
    expect(Object.fromEntries(new URLSearchParams(init?.body as string))).toEqual({ grant_type: "authorization_code", code: "codigo-1" })
  })

  test("renovar: grant_type=refresh_token com o refresh guardado", async () => {
    const { f, chamadas } = falso([() => ({ corpo: { access_token: "A2", refresh_token: "R2", expires_in: 21600 } })])
    await renovarToken(f, "id", "segredo", "R1", AGORA)
    expect(Object.fromEntries(new URLSearchParams(chamadas[0].init?.body as string))).toEqual({ grant_type: "refresh_token", refresh_token: "R1" })
  })

  test("refresh vencido (invalid_grant) pede para conectar de novo; credencial errada diz qual segredo conferir", async () => {
    const vencido = falso([() => ({ status: 400, corpo: { error: { type: "invalid_grant", message: "invalid_grant" } } })])
    await expect(renovarToken(vencido.f, "id", "s", "R", AGORA)).rejects.toMatchObject({ reconectar: true, message: expect.stringMatching(/Conectar ao Bling/) })
    const cliente = falso([() => ({ status: 401, corpo: { error: { type: "invalid_client" } } })])
    await expect(trocarCodigo(cliente.f, "id", "s", "c", AGORA)).rejects.toMatchObject({ message: expect.stringMatching(/BLING_CLIENT_ID/) })
  })

  test("renova só quando faltam menos de 5 minutos (ou sem data)", () => {
    const em = (min: number) => new Date(AGORA + min * 60_000).toISOString()
    expect(precisaRenovar(em(6), AGORA)).toBe(false)
    expect(precisaRenovar(em(4), AGORA)).toBe(true)
    expect(precisaRenovar(em(-1), AGORA)).toBe(true)
    expect(precisaRenovar(null, AGORA)).toBe(true)
    expect(precisaRenovar("lixo", AGORA)).toBe(true)
  })
})

describe("códigos", () => {
  test("aplica o código lembrado; o editado à mão vence; sem nada, o próprio SKU", () => {
    const mapa = { "AN-1": "ANEL-001" }
    const r = aplicarCodigos([{ sku: "AN-1", codigo: "AN-1" }, { sku: "BR-2", codigo: "BR-2" }, { sku: "AN-1", codigo: "ANEL-999" }, { sku: " CO-3 ", codigo: "" }], mapa)
    expect(r.map((l) => l.codigo)).toEqual(["ANEL-001", "BR-2", "ANEL-999", "CO-3"])
  })
  test("limparCodigo tira espaços e caracteres invisíveis", () => {
    expect(limparCodigo("  AN-1​ ")).toBe("AN-1")
    expect(limparCodigo(null)).toBe("")
  })
})

describe("produtos e contatos", () => {
  test("busca por codigos[] numa chamada só, só ativos, e acha sem diferenciar maiúsculas", async () => {
    const { f, chamadas } = falso([() => ({ corpo: { data: [{ id: 11, codigo: "AN-1", nome: "Anel", preco: 12.5 }, { id: 12, codigo: "br-2", nome: "Brinco", preco: 8 }] } })])
    const achados = await buscarProdutos(f, "tok", ["AN-1", "BR-2", "AN-1"])
    expect(chamadas).toHaveLength(1)
    const u = new URL(chamadas[0].url)
    expect(u.pathname).toBe("/Api/v3/produtos")
    expect(u.searchParams.getAll("codigos[]")).toEqual(["AN-1", "BR-2"])
    expect(u.searchParams.get("criterio")).toBe("2")
    expect(((chamadas[0].init?.headers ?? {}) as Record<string, string>).Authorization).toBe("Bearer tok")
    expect(achados.get("br-2")).toEqual({ id: 12, codigo: "br-2", nome: "Brinco", preco: 8 })
    expect(achados.get("an-1")?.preco).toBe(12.5)
    expect(achados.get("co-3")).toBeUndefined()
  })

  const codigosAte = (n: number) => Array.from({ length: n }, (_, i) => `C${i}`)
  const produtosDe = (c: Chamada) => ({ corpo: { data: new URL(c.url).searchParams.getAll("codigos[]").map((codigo) => ({ id: Number(codigo.slice(1)) + 1, codigo, nome: codigo, preco: 1 })) } })

  test("1000 códigos viram 10 lotes de 100, com pausa entre eles, e todos são achados; 1001 é recusado antes de chamar", async () => {
    const { f, chamadas } = falso(Array.from({ length: 10 }, () => produtosDe))
    const pausas: number[] = []
    const achados = await buscarProdutos(f, "t", codigosAte(1000), async (ms) => { pausas.push(ms) })
    expect(chamadas).toHaveLength(10)
    expect(chamadas.every((c) => new URL(c.url).searchParams.getAll("codigos[]").length === 100)).toBe(true)
    expect(achados.size).toBe(1000)
    expect(achados.get("c999")?.id).toBe(1000)
    expect(pausas).toHaveLength(10) // 9 entre os lotes e uma no fim, antes da próxima conversa com o Bling
    expect(Math.min(...pausas)).toBeGreaterThanOrEqual(334) // 3 chamadas por segundo no máximo
    const vazio = falso([])
    await expect(buscarProdutos(vazio.f, "t", codigosAte(1001))).rejects.toThrow(/máximo 1000/)
    expect(vazio.chamadas).toHaveLength(0)
  })

  test("até 100 códigos não espera nada", async () => {
    const pausas: number[] = []
    await buscarProdutos(falso([produtosDe]).f, "t", codigosAte(100), async (ms) => { pausas.push(ms) })
    expect(pausas).toEqual([])
  })

  test("429: espera e tenta o mesmo lote mais uma vez; se insistir, devolve o erro em português", async () => {
    const ocupado = () => ({ status: 429, corpo: { error: { type: "TOO_MANY_REQUESTS" } } })
    const pausas: number[] = []
    const esperar = async (ms: number) => { pausas.push(ms) }
    const volta = falso([ocupado, produtosDe])
    expect((await buscarProdutos(volta.f, "t", ["C1"], esperar)).size).toBe(1)
    expect(volta.chamadas[1].url).toBe(volta.chamadas[0].url)
    expect(pausas).toHaveLength(1)
    const insiste = falso([ocupado, ocupado])
    await expect(buscarProdutos(insiste.f, "t", ["C1"], esperar)).rejects.toThrow(/esperar um pouco/)
    expect(insiste.chamadas).toHaveLength(2)
  })

  test("contatos: pesquisa por nome/CNPJ e esconde os excluídos", async () => {
    const { f, chamadas } = falso([() => ({ corpo: { data: [{ id: 1, nome: "Arvenne", numeroDocumento: "123", situacao: "A" }, { id: 2, nome: "Arvenne velha", situacao: "E" }] } })])
    expect(await buscarContatos(f, "t", "Arvenne")).toEqual([{ id: 1, nome: "Arvenne", documento: "123" }])
    expect(new URL(chamadas[0].url).searchParams.get("pesquisa")).toBe("Arvenne")
  })
})

describe("pedido de venda", () => {
  test("corpo do pedido: contato, datas de hoje, itens com produto.id, quantidade e valor", () => {
    const corpo = corpoPedido({
      contatoId: 77, hoje: "2026-11-26", observacoes: "Arvenne – pedido nº W0007 – cliente Maria",
      itens: [{ produtoId: 11, codigo: "AN-1", descricao: "Anel", qtd: 2, valor: 12.5 }],
    })
    expect(corpo).toEqual({
      contato: { id: 77 }, data: "2026-11-26", dataSaida: "2026-11-26", dataPrevista: "2026-11-26",
      observacoes: "Arvenne – pedido nº W0007 – cliente Maria",
      itens: [{ codigo: "AN-1", descricao: "Anel", quantidade: 2, valor: 12.5, produto: { id: 11 } }],
    })
  })

  test("observação com nº e cliente; da página PDV sai só 'Arvenne'", () => {
    expect(observacaoPedido({ numeroPedido: "W0007", cliente: "Maria" })).toBe("Arvenne – pedido nº W0007 – cliente Maria")
    expect(observacaoPedido({})).toBe("Arvenne")
  })

  test("a data é a de São Paulo, mesmo logo depois da meia-noite UTC", () => {
    expect(dataHoje(new Date("2026-11-26T02:30:00Z"))).toBe("2026-11-25")
    expect(dataHoje(new Date("2026-11-26T12:00:00Z"))).toBe("2026-11-26")
  })

  test("total em centavos: 3 x 0,10 dá 0,30 (sem erro de ponto flutuante)", () => {
    expect(totalDasLinhas([{ qtd: 3, valor: 0.1 }])).toBe(0.3)
    expect(totalDasLinhas([{ qtd: 2, valor: 12.5 }, { qtd: 1, valor: 8.05 }])).toBe(33.05)
    expect(totalDasLinhas([])).toBe(0)
  })

  test("criar: POST /pedidos/vendas e depois lê o número em GET /pedidos/vendas/{id}", async () => {
    const { f, chamadas } = falso([() => ({ status: 201, corpo: { data: { id: 555 } } }), () => ({ corpo: { data: { id: 555, numero: 1234 } } })])
    expect(await criarPedido(f, "tok", { contato: { id: 1 } })).toEqual({ id: 555, numero: "1234" })
    expect(chamadas[0].init?.method).toBe("POST")
    expect(JSON.parse(chamadas[0].init?.body as string)).toEqual({ contato: { id: 1 } })
    expect(new URL(chamadas[1].url).pathname).toBe("/Api/v3/pedidos/vendas/555")
  })

  test("se ler o número falhar, o pedido já criado não se perde (número fica nulo)", async () => {
    const { f } = falso([() => ({ status: 201, corpo: { data: { id: 9 } } }), () => ({ status: 500, corpo: null })])
    expect(await criarPedido(f, "t", {})).toEqual({ id: 9, numero: null })
  })

  test("erro do Bling na criação vira mensagem com o campo recusado", async () => {
    const { f } = falso([() => ({ status: 400, corpo: { error: { type: "VALIDATION_ERROR", message: "x", description: "y", fields: [{ element: "itens[0].valor", msg: "valor inválido" }] } } })])
    await expect(criarPedido(f, "t", {})).rejects.toThrow(/itens\[0\]\.valor: valor inválido/)
  })
})

describe("adicionar a pedido que já existe", () => {
  const existentes = [
    { id: 1, codigo: "ANEL-001", descricao: "Anel Liso", quantidade: 2, valor: 12.5, produto: { id: 11 } },
    { id: 2, codigo: "BR-2", descricao: "Brinco", quantidade: 1, valor: 8, produto: { id: 12 } },
  ]
  const anel = (qtd: number, valor = 12.5) => ({ produtoId: 11, codigo: "ANEL-001", descricao: "Anel Liso", qtd, valor })

  test("peça igual (mesmo produto e mesmo valor) soma a quantidade e mantém o id", () => {
    const j = juntarItens(existentes, [anel(1)])
    expect(j).toHaveLength(2)
    expect(j[0]).toMatchObject({ antes: 2, item: { id: 1, quantidade: 3, valor: 12.5 } })
    expect(j[1]).toMatchObject({ antes: 1, item: { id: 2, quantidade: 1 } })
  })

  test("o código casa sem diferenciar maiúsculas; valor diferente vira linha nova, sem id", () => {
    const j = juntarItens(existentes, [{ ...anel(2), codigo: "anel-001", produtoId: 99 }, anel(1, 10)])
    expect(j[0].item).toMatchObject({ id: 1, quantidade: 4 })
    expect(j).toHaveLength(3)
    expect(j[2]).toMatchObject({ antes: null, item: { codigo: "ANEL-001", quantidade: 1, valor: 10, produto: { id: 11 } } })
    expect(j[2].item.id).toBeUndefined()
  })

  test("peça nova entra como linha; a mesma peça nova duas vezes soma na linha nova; centavos não enganam", () => {
    const novo = { produtoId: 13, codigo: "CO-3", descricao: "Colar", qtd: 1, valor: 20 }
    const j = juntarItens(existentes, [novo, { ...novo, qtd: 2 }, anel(1, 12.5000001)])
    expect(j).toHaveLength(3)
    expect(j[2]).toMatchObject({ antes: null, item: { codigo: "CO-3", quantidade: 3 } })
    expect(j[0].item.quantidade).toBe(3)
    expect(existentes[0].quantidade).toBe(2) // não mexe no que veio do Bling
    expect(totalDoJunto(j)).toBe(37.5 + 8 + 60) // 3 x 12,50 + 1 x 8 + 3 x 20
  })

  test("corpo do PATCH: só itens; linha que somou vai inteira com id e quantidade nova, linha nova completa e sem id, o resto nem é citado", () => {
    const j = juntarItens(existentes, [anel(1), { produtoId: 13, codigo: "CO-3", descricao: "Colar", qtd: 1, valor: 20 }])
    expect(corpoAtualizacao(j)).toEqual({
      itens: [{ ...existentes[0], quantidade: 3 }, { codigo: "CO-3", descricao: "Colar", quantidade: 1, valor: 20, produto: { id: 13 } }],
    })
    expect(Object.keys(corpoAtualizacao(j))).toEqual(["itens"]) // parcelas, transporte e observações ficam como estão
  })

  test("só pedido Em aberto (6) e sem nota fiscal pode mudar, com o motivo em português", () => {
    expect(podeAlterar({ situacaoId: 6, notaFiscalId: null })).toEqual({ pode: true, motivo: null })
    expect(podeAlterar({ situacaoId: 9, notaFiscalId: null })).toMatchObject({ pode: false, motivo: expect.stringMatching(/"Atendido".*Em aberto/) })
    expect(podeAlterar({ situacaoId: 6, notaFiscalId: 321 })).toMatchObject({ pode: false, motivo: expect.stringMatching(/nota fiscal/) })
    expect(podeAlterar({ situacaoId: null, notaFiscalId: null }).pode).toBe(false)
    expect(podeAlterar({ situacaoId: 77, notaFiscalId: null }).motivo).toMatch(/situação 77/)
  })

  const DADOS = { id: 555, numero: 1234, situacao: { id: 6, valor: 0 }, contato: { id: 77, nome: "Arvenne Pratas" }, total: "41.50", itens: [{ id: 1, codigo: "ANEL-001", descricao: "Anel Liso", quantidade: "2", valor: "12.5", produto: { id: 11 } }] }

  test("buscar pelo número: lista com ?numero= e depois o pedido pelo id; confere o número de cada item (filtro ignorado não pega pedido errado)", async () => {
    const { f, chamadas } = falso([
      () => ({ corpo: { data: [{ id: 700, numero: 1233 }, { id: 555, numero: 1234 }] } }),
      () => ({ corpo: { data: DADOS } }),
    ])
    const p = await buscarPedidoPorNumero(f, "tok", "1234")
    expect(chamadas[0].init?.method).toBe("GET")
    expect(new URL(chamadas[0].url).pathname).toBe("/Api/v3/pedidos/vendas")
    expect(new URL(chamadas[0].url).searchParams.get("numero")).toBe("1234")
    expect(new URL(chamadas[1].url).pathname).toBe("/Api/v3/pedidos/vendas/555")
    expect(p).toMatchObject({ id: 555, numero: "1234", contatoId: 77, contatoNome: "Arvenne Pratas", situacaoId: 6, notaFiscalId: null, total: 41.5 })
    expect(p.itens).toEqual([{ id: 1, codigo: "ANEL-001", descricao: "Anel Liso", quantidade: 2, valor: 12.5, produto: { id: 11 } }])
  })

  test("número que o Bling não tem: erro claro, sem pegar outro pedido", async () => {
    const { f, chamadas } = falso([() => ({ corpo: { data: [{ id: 700, numero: 1233 }] } })])
    await expect(buscarPedidoPorNumero(f, "t", "1234")).rejects.toThrow(/Não achei o pedido nº 1234/)
    expect(chamadas).toHaveLength(1)
  })

  test("nota fiscal no pedido é lida; alterar manda PATCH só com o corpo dado", async () => {
    const { f, chamadas } = falso([() => ({ corpo: { data: { ...DADOS, notaFiscal: { id: 9 } } } }), () => ({ corpo: null })])
    expect((await buscarPedido(f, "t", 555)).notaFiscalId).toBe(9)
    await alterarItens(f, "t", 555, { itens: [{ id: 1, quantidade: 3 }] })
    expect(chamadas[1].init?.method).toBe("PATCH")
    expect(new URL(chamadas[1].url).pathname).toBe("/Api/v3/pedidos/vendas/555")
    expect(JSON.parse(chamadas[1].init?.body as string)).toEqual({ itens: [{ id: 1, quantidade: 3 }] })
  })

  test("erro do Bling no PATCH vira mensagem em português", async () => {
    const { f } = falso([() => ({ status: 400, corpo: { error: { fields: [{ element: "itens[0].quantidade", msg: "inválida" }] } } })])
    await expect(alterarItens(f, "t", 1, { itens: [] })).rejects.toThrow(/itens\[0\]\.quantidade: inválida/)
  })
})

describe("gravação sem resposta clara", () => {
  // Bling mudo: a promessa só termina quando o tempo máximo da gravação corta a chamada.
  const mudo: FetchFn = (_url, init) => new Promise((_, recusar) => {
    init?.signal?.addEventListener("abort", () => recusar(init.signal?.reason))
  })
  test("Bling mudo: desiste no tempo máximo e avisa que pode ter gravado", async () => {
    await expect(criarPedido(mudo, "t", {}, 20)).rejects.toThrow(/pode ter sido criado/)
    await expect(alterarItens(mudo, "t", 1, { itens: [] }, 20)).rejects.toThrow(/podem ter sido adicionadas/)
  })
  test("sem informar, o tempo máximo já vem ligado e cabe na vida da função Edge", async () => {
    const { f, chamadas } = falso([() => ({ corpo: null })])
    await alterarItens(f, "t", 1, { itens: [] })
    expect(chamadas[0].init?.signal).toBeInstanceOf(AbortSignal)
    expect(LIMITE_GRAVAR_MS).toBeLessThan(120_000)
  })
  test("login vencido (401) não gravou: continua pedindo para reconectar", async () => {
    const vencido = () => ({ status: 401, corpo: null })
    await expect(criarPedido(falso([vencido]).f, "t", {})).rejects.toMatchObject({ reconectar: true, status: 409 })
    await expect(alterarItens(falso([vencido]).f, "t", 1, { itens: [] })).rejects.toMatchObject({ reconectar: true, status: 409 })
  })
})

describe("erros em português simples", () => {
  test.each([
    [401, null, /Conectar ao Bling/],
    [403, null, /permissões do aplicativo/],
    [429, { error: { type: "TOO_MANY_REQUESTS" } }, /esperar um pouco/],
    [404, null, /não encontrou/],
    [503, null, /problema agora/],
    [400, { error: { description: "Contato inexistente" } }, /Contato inexistente/],
    [400, null, /recusou/],
  ])("%s", (status, corpo, esperado) => {
    expect(traduzirErro(status, corpo)).toMatch(esperado)
  })
})
