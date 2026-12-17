import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest"

// Função Edge exportar-pedidos com o Supabase simulado: só confere a leitura (colunas, filtro, paginação).
const sim = vi.hoisted(() => ({ handler: null, chamadas: [], paginas: [], erro: null, segredo: "segredo-de-teste" }))
vi.mock("../../supabase/functions/_shared/http.ts", () => ({
  admin: () => ({
    from: (tabela) => {
      const c = { tabela, filtros: [], ordens: [] }
      sim.chamadas.push(c)
      const q = {
        select: (cols) => { c.colunas = cols; return q },
        gte: (col, v) => { c.filtros.push(["gte", col, v]); return q },
        lt: (col, v) => { c.filtros.push(["lt", col, v]); return q },
        order: (col) => { c.ordens.push(col); return q },
        range: async (a, b) => { c.faixa = [a, b]; return sim.erro ? { data: null, error: { message: sim.erro } } : { data: sim.paginas.shift() ?? [], error: null } },
      }
      return q
    },
  }),
}))
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (fn) => { sim.handler = fn }, env: { get: (n) => (n === "EXPORTAR_PEDIDOS_CHAVE" ? sim.segredo : undefined) } })
  await import("../../supabase/functions/exportar-pedidos/index.ts")
})
afterAll(() => vi.unstubAllGlobals())
beforeEach(() => { sim.chamadas = []; sim.paginas = []; sim.erro = null; sim.segredo = "segredo-de-teste" })

const linha = (i) => ({ numero: `#${i}`, shopify_order_id: i, pedido_em: "2026-12-10T15:00:00Z", frete_pago_por: null, frete_tipo: null, frete_cobrado: null, frete_custo: null, frete_original: null, desconto_frete: null, status: "separacao", excluido_em: null })
const pedir = () => sim.handler(new Request("https://x.test/f?de=2026-12-01&ate=2026-12-15", { headers: { "x-chave-exportacao": "segredo-de-teste" } }))

test("lê só a tabela pedidos, com colunas enxutas, filtro por pedido_em e ordem estável", async () => {
  sim.paginas.push([linha(1)])
  const r = await pedir()
  expect(r.status).toBe(200)
  expect(sim.chamadas).toHaveLength(1)
  const [c] = sim.chamadas
  expect(c.tabela).toBe("pedidos")
  expect(c.colunas).not.toMatch(/cliente|cpf|telefone|email|entrega|token/)
  expect(c.filtros).toEqual([["gte", "pedido_em", "2026-12-01T03:00:00.000Z"], ["lt", "pedido_em", "2026-12-16T03:00:00.000Z"]])
  expect(c.ordens).toEqual(["pedido_em", "id"])
  expect(c.faixa).toEqual([0, 999])
})
test("passa de 1.000 pedidos lendo a página seguinte", async () => {
  sim.paginas.push(Array.from({ length: 1000 }, (_, i) => linha(i)), [linha(1000)])
  const corpo = await (await pedir()).json()
  expect(corpo.pedidos).toHaveLength(1001)
  expect(sim.chamadas.map((c) => c.faixa)).toEqual([[0, 999], [1000, 1999]])
})
test("erro do banco responde 500 sem vazar a mensagem interna", async () => {
  sim.erro = "tabela secreta quebrou"
  const r = await pedir()
  expect(r.status).toBe(500)
  expect(await r.text()).not.toContain("secreta")
})
test("sem segredo configurado não lê nada", async () => {
  sim.segredo = ""
  expect((await pedir()).status).toBe(500)
  expect(sim.chamadas).toHaveLength(0)
})
