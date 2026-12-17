import { describe, expect, test } from "vitest"
import {
  centavos, chaveConfere, COLUNAS, diaSaoPaulo, MAX_DIAS, paraPedidoExportado, tratar, validarPeriodo,
  type LinhaPedido, type Periodo,
} from "../../supabase/functions/exportar-pedidos/logica.ts"

// Nada de rede nem de banco: a leitura é uma função falsa.
const linha = (extra: Partial<LinhaPedido> = {}): LinhaPedido => ({
  numero: "#1234", shopify_order_id: 6543210987654, pedido_em: "2026-12-10T15:00:00Z", frete_pago_por: "cliente",
  frete_tipo: "PAC", frete_cobrado: 12.3, frete_custo: 10.5, frete_original: 25, desconto_frete: 12.7,
  status: "separacao", excluido_em: null, ...extra,
})

function chamar(url: string, opcoes: { chave?: string | null; segredo?: string | undefined; metodo?: string; linhas?: LinhaPedido[] } = {}) {
  const pedidos: Periodo[] = []
  const headers: Record<string, string> = {}
  if (opcoes.chave !== null) headers["x-chave-exportacao"] = opcoes.chave ?? "segredo-de-teste"
  const resp = tratar(new Request(url, { method: opcoes.metodo ?? "GET", headers }), {
    chave: "segredo" in opcoes ? opcoes.segredo : "segredo-de-teste",
    buscar: async (p) => { pedidos.push(p); return opcoes.linhas ?? [] },
  })
  return { resp, pedidos }
}
const URL_OK = "https://x.test/functions/v1/exportar-pedidos?de=2026-12-01&ate=2026-12-15"

describe("chave", () => {
  test("segredo não configurado responde 500, mesmo sem chave no pedido", async () => {
    for (const segredo of [undefined, ""]) {
      const { resp } = chamar(URL_OK, { segredo, chave: null })
      const r = await resp
      expect(r.status).toBe(500)
      expect((await r.json()).erro).toBe("Chave de exportação não configurada")
    }
  })
  test("chave errada ou faltando responde 401 e não lê o banco", async () => {
    for (const chave of ["errada", "", "segredo-de-teste-x", null]) {
      const { resp, pedidos } = chamar(URL_OK, { chave })
      expect((await resp).status).toBe(401)
      expect(pedidos).toHaveLength(0)
    }
  })
  test("compara por igualdade exata, sem aceitar prefixo", async () => {
    expect(await chaveConfere("abc", "abc")).toBe(true)
    expect(await chaveConfere("ab", "abc")).toBe(false)
    expect(await chaveConfere("abcd", "abc")).toBe(false)
    expect(await chaveConfere(null, "abc")).toBe(false)
    expect(await chaveConfere(null, "")).toBe(false)
  })
  test("só GET", async () => {
    expect((await chamar(URL_OK, { metodo: "POST" }).resp).status).toBe(405)
  })
})

describe("datas", () => {
  test.each([
    ["sem datas", "https://x.test/f"],
    ["sem ate", "https://x.test/f?de=2026-12-01"],
    ["formato errado", "https://x.test/f?de=01/12/2026&ate=2026-12-15"],
    ["data que não existe", "https://x.test/f?de=2026-02-30&ate=2026-03-05"],
    ["de depois de ate", "https://x.test/f?de=2026-12-15&ate=2026-12-01"],
    ["mais de 400 dias", "https://x.test/f?de=2025-01-01&ate=2026-12-15"],
  ])("%s responde 400 em português", async (_n, url) => {
    const { resp, pedidos } = chamar(url)
    const r = await resp
    expect(r.status).toBe(400)
    expect((await r.json()).erro).toMatch(/Datas|data|período/i)
    expect(pedidos).toHaveLength(0)
  })
  test("400 dias de diferença passa, 401 não", () => {
    expect("periodo" in validarPeriodo("2026-01-01", "2027-02-05")).toBe(true) // 400 dias depois
    expect("erro" in validarPeriodo("2026-01-01", "2027-02-06")).toBe(true) // 401
    expect(MAX_DIAS).toBe(400)
  })
  test("janela em São Paulo (UTC-3), com o ate incluído", () => {
    const v = validarPeriodo("2026-12-01", "2026-12-15")
    if (!("periodo" in v)) throw new Error("devia validar")
    expect(v.periodo.inicio).toBe("2026-12-01T03:00:00.000Z")
    expect(v.periodo.fim).toBe("2026-12-16T03:00:00.000Z") // 00:00 do dia 16 em SP: o dia 15 inteiro entra
  })
  test("virada de mês e de ano e dia 29/02", () => {
    const v = validarPeriodo("2028-02-29", "2028-12-31")
    if (!("periodo" in v)) throw new Error("devia validar")
    expect(v.periodo.fim).toBe("2029-01-01T03:00:00.000Z")
    expect("erro" in validarPeriodo("2026-02-29", "2026-03-01")).toBe(true)
  })
  test("dia do pedido é o de São Paulo, não o de UTC", () => {
    expect(diaSaoPaulo("2026-12-10T02:59:59Z")).toBe("2026-12-09") // 23:59 do dia 9 em SP
    expect(diaSaoPaulo("2026-12-10T03:00:00Z")).toBe("2026-12-10")
    expect(diaSaoPaulo("2026-12-16T02:59:00Z")).toBe("2026-12-15")
  })
})

describe("mapeamento", () => {
  test("dinheiro em texto com 2 casas, sem float", () => {
    expect(centavos(12.3)).toBe("12.30")
    expect(centavos("12.3")).toBe("12.30")
    expect(centavos(0)).toBe("0.00")
    expect(centavos(1234.5)).toBe("1234.50")
    expect(centavos(0.1 + 0.2)).toBe("0.30")
    expect(centavos("10,5")).toBe("10.50")
    expect(centavos(null)).toBeNull()
    expect(centavos("")).toBeNull()
    expect(centavos("abc")).toBeNull()
  })
  test("campos do contrato", () => {
    expect(paraPedidoExportado(linha())).toEqual({
      numero: "#1234", shopify_order_id: "6543210987654", data: "2026-12-10", frete_pago_por: "cliente", frete_tipo: "PAC",
      frete_cobrado: "12.30", frete_custo: "10.50", frete_original: "25.00", desconto_frete: "12.70", cancelado: false, excluido: false,
    })
  })
  test("pedido de WhatsApp sem Shopify e sem custo: nulos, não zero", () => {
    const p = paraPedidoExportado(linha({ numero: "W0001", shopify_order_id: null, frete_pago_por: null, frete_tipo: null, frete_cobrado: null, frete_custo: null, frete_original: null, desconto_frete: null }))
    expect(p).toMatchObject({ numero: "W0001", shopify_order_id: null, frete_pago_por: null, frete_tipo: null, frete_cobrado: null, frete_custo: null, frete_original: null, desconto_frete: null })
  })
  test("frete_pago_por fora de cliente/arvenne vira null", () => {
    expect(paraPedidoExportado(linha({ frete_pago_por: "arvenne" })).frete_pago_por).toBe("arvenne")
    expect(paraPedidoExportado(linha({ frete_pago_por: "outro" })).frete_pago_por).toBeNull()
  })
  test("cancelado e excluído saem marcados, em campos independentes", () => {
    expect(paraPedidoExportado(linha({ status: "cancelado" }))).toMatchObject({ cancelado: true, excluido: false })
    expect(paraPedidoExportado(linha({ excluido_em: "2026-12-12T10:00:00Z" }))).toMatchObject({ cancelado: false, excluido: true })
    expect(paraPedidoExportado(linha({ status: "cancelado", excluido_em: "2026-12-12T10:00:00Z" }))).toMatchObject({ cancelado: true, excluido: true })
    expect(paraPedidoExportado(linha({ status: "enviado" }))).toMatchObject({ cancelado: false, excluido: false })
  })
})

describe("sem dado pessoal", () => {
  const PESSOAL = ["cliente", "cpf", "telefone", "email", "entrega", "token", "razao", "ie", "observacoes", "cupom", "shopify_bruto", "rastreio"]
  test("a consulta pede só as colunas do contrato", () => {
    const colunas = COLUNAS.split(",").map((c) => c.trim())
    expect(colunas).toEqual(["numero", "shopify_order_id", "pedido_em", "frete_pago_por", "frete_tipo", "frete_cobrado", "frete_custo", "frete_original", "desconto_frete", "status", "excluido_em"])
    for (const c of colunas) for (const p of PESSOAL) expect(c.includes(p)).toBe(false)
  })
  test("coluna extra que venha da leitura não passa para a resposta", async () => {
    const suja = { ...linha(), cliente_nome: "Fulana", cliente_cpf: "000", cliente_telefone: "1", cliente_email: "a@b", entrega_logradouro: "Rua", token_publico: "t" } as LinhaPedido
    const r = await chamar(URL_OK, { linhas: [suja] }).resp
    const texto = await r.clone().text()
    for (const p of ["Fulana", "000", "a@b", "Rua", "cliente_", "entrega_", "token"]) expect(texto).not.toContain(p)
    expect(Object.keys((await r.json()).pedidos[0]).sort()).toEqual(
      ["cancelado", "data", "desconto_frete", "excluido", "frete_cobrado", "frete_custo", "frete_original", "frete_pago_por", "frete_tipo", "numero", "shopify_order_id"],
    )
  })
})

describe("resposta 200", () => {
  test("devolve de, ate e os pedidos; lê uma vez com a janela certa", async () => {
    const { resp, pedidos } = chamar(URL_OK, { linhas: [linha(), linha({ numero: "W0001", shopify_order_id: null, status: "cancelado" })] })
    const r = await resp
    expect(r.status).toBe(200)
    expect(r.headers.get("content-type")).toContain("application/json")
    const corpo = await r.json()
    expect(corpo.de).toBe("2026-12-01")
    expect(corpo.ate).toBe("2026-12-15")
    expect(corpo.pedidos.map((p: { numero: string }) => p.numero)).toEqual(["#1234", "W0001"])
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0].inicio).toBe("2026-12-01T03:00:00.000Z")
    expect(pedidos[0].fim).toBe("2026-12-16T03:00:00.000Z")
  })
  test("período sem pedidos devolve lista vazia", async () => {
    const r = await chamar(URL_OK).resp
    expect((await r.json()).pedidos).toEqual([])
  })
})
