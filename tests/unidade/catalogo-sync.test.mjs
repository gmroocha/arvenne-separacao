import { afterAll, beforeAll, expect, test, vi } from "vitest"

// Função Edge catalogo-sync com Shopify e Supabase simulados: nada sai da máquina.
const sim = vi.hoisted(() => ({ respostas: [], gravado: [], apagado: [], marcador: null, handler: null, banco: new Map() }))
vi.mock("../../supabase/functions/_shared/http.ts", () => ({
  admin: () => ({
    from: (tabela) => ({
      upsert: async (linhas) => {
        if (tabela === "catalogo_sincronizacao") sim.marcador = linhas
        else { sim.gravado.push(...linhas); for (const l of linhas) sim.banco.set(l.variant_id, { ...l }) }
        return { error: null }
      },
      // O app lê o que já existe para gravar só o que mudou (por lote de ids) e, na completa, lista tudo para achar o que sumiu.
      select: () => ({
        in: async (_c, ids) => ({ data: ids.filter((i) => sim.banco.has(i)).map((i) => sim.banco.get(i)), error: null }),
        order: () => ({ range: async (de, ate) => ({ data: [...sim.banco.values()].slice(de, ate + 1).map((l) => ({ variant_id: l.variant_id })), error: null }) }),
      }),
      delete: () => ({
        in: async (_c, ids) => { sim.apagado.push(...ids); for (const i of ids) sim.banco.delete(i); return { error: null } },
      }),
    }),
  }),
  cors: {}, exigirEquipe: async () => null,
  json: (body, status = 200) => new Response(JSON.stringify(body), { status }),
}))
vi.mock("../../supabase/functions/_shared/shopify.ts", () => ({ consulta: async (q, v) => sim.respostas.shift()(q, v) }))
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (fn) => { sim.handler = fn }, env: { get: () => "" } })
  await import("../../supabase/functions/catalogo-sync/index.ts")
})
afterAll(() => vi.unstubAllGlobals())
const chamar = async (corpo) => (await sim.handler(new Request("http://x", { method: "POST", body: JSON.stringify(corpo) }))).json()
const variante = (id) => ({ legacyResourceId: String(id), sku: `S${id}`, title: "M", price: "10.00", inventoryPolicy: "DENY", image: null })
// O incremental começa perguntando à Shopify quantos produtos mudaram.
const contagem = (count) => () => ({ productsCount: { count } })
const produto = { legacyResourceId: "1", title: "Anel", status: "ACTIVE", featuredMedia: null }

test("V24: variante apagada na Shopify sai do cache; marcador do catálogo não muda", async () => {
  sim.marcador = null; sim.apagado = []
  sim.respostas.push(() => ({ nodes: [{ ...variante(10), product: produto }, null] }))
  const r = await chamar({ variantIds: ["10", "11"] })
  expect(r).toEqual({ modo: "variantes", variantes: 1, removidas: 1 })
  expect(sim.apagado).toEqual([11])
  expect(sim.marcador).toBeNull()
})

test("V26 e V23: produto com mais de 100 variantes lê todas as páginas e só então marca o catálogo", async () => {
  sim.gravado = []; sim.marcador = null
  sim.respostas.push(contagem(1))
  sim.respostas.push(() => ({ productVariants: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } }))
  sim.respostas.push(() => ({ products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{
    id: "gid://shopify/Product/1", ...produto,
    variants: { pageInfo: { hasNextPage: true, endCursor: "c1" }, nodes: Array.from({ length: 100 }, (_, n) => variante(n + 1)) } }] } }))
  sim.respostas.push((q, v) => {
    expect(v).toEqual({ id: "gid://shopify/Product/1", cursor: "c1" })
    return { product: { variants: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [variante(101)] } } }
  })
  const r = await chamar({ desde: "2026-11-12T10:00:00Z" })
  expect(r.variantes).toBe(101)
  expect(sim.gravado.map((l) => l.variant_id)).toContain(101)
  expect(sim.marcador.modo).toBe("incremental")
  expect(sim.marcador.variantes).toBe(101)
})

test.each([
 ['produto desapareceu',null],
 ['cursor repetido',{variants:{nodes:[variante(101)],pageInfo:{hasNextPage:true,endCursor:'c1'}}}],
 ['cursor ausente',{variants:{nodes:[variante(101)],pageInfo:{hasNextPage:true,endCursor:null}}}],
])('V46: não avança o marcador do catálogo quando %s na paginação',async(_nome,proxima)=>{
 sim.gravado=[];sim.marcador=null;sim.respostas=[]
 sim.respostas.push(contagem(1))
 sim.respostas.push(()=>({productVariants:{pageInfo:{hasNextPage:false,endCursor:null},nodes:[]}}))
 sim.respostas.push(()=>({products:{pageInfo:{hasNextPage:false,endCursor:null},nodes:[{
  id:'gid://shopify/Product/1',...produto,variants:{pageInfo:{hasNextPage:true,endCursor:'c1'},nodes:[variante(1)]}
 }]}}))
 sim.respostas.push(()=>({product:proxima}))
 sim.respostas.push(()=>({product:null})) // a implementação antiga quebrava o loop como se tivesse terminado
 const r=await chamar({desde:'2026-11-12T10:00:00Z'})
 expect(r.erro).toMatch(/variantes|paginação/)
 expect(sim.marcador).toBeNull()
 expect(sim.gravado).toEqual([])
})

test('V46: incremental não aninha 25 produtos por 100 variantes em uma consulta',async()=>{
 sim.marcador=null;sim.respostas=[]
 sim.respostas.push(contagem(1))
 sim.respostas.push(()=>({productVariants:{pageInfo:{hasNextPage:false,endCursor:null},nodes:[]}}))
 sim.respostas.push(q=>{
  expect(q).toMatch(/products\(first: 3,/)
  return {products:{pageInfo:{hasNextPage:false,endCursor:null},nodes:[]}}
 })
 const r=await chamar({desde:'2026-11-12T10:00:00Z'})
 expect(r.erro).toBeUndefined()
 expect(sim.marcador).not.toBeNull()
})

test('só grava o que mudou: sincronização completa repetida não grava nada; preço novo grava só a variante; a que sumiu da Shopify sai do cache', async () => {
  sim.banco.clear(); sim.gravado = []; sim.apagado = []; sim.marcador = null; sim.respostas = []
  const pagina = (nodes) => () => ({ productVariants: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: nodes.map((n) => ({ ...n, product: produto })) } })
  sim.respostas.push(pagina([variante(1), variante(2), variante(3)]))
  const r1 = await chamar({})
  expect(r1).toMatchObject({ modo: 'completo', variantes: 3, removidas: 0 })
  expect(sim.gravado.map((l) => l.variant_id)).toEqual([1, 2, 3])
  sim.gravado = []
  sim.respostas.push(pagina([variante(1), variante(2), variante(3)]))
  await chamar({})
  expect(sim.gravado).toEqual([]) // tudo igual: nenhuma gravação
  sim.respostas.push(pagina([variante(1), { ...variante(2), price: '12.50' }])) // 3 saiu da Shopify, 2 mudou de preço
  const r3 = await chamar({})
  expect(sim.gravado.map((l) => [l.variant_id, l.preco])).toEqual([[2, 12.5]])
  expect(sim.apagado).toEqual([3])
  expect(r3.removidas).toBe(1)
})

test.each([61, 783])('V117: %i produtos alterados: lê o catálogo inteiro (de 100 em 100) em vez de 3 em 3 produtos até estourar o tempo', async (alterados) => {
  sim.banco.clear(); sim.gravado = []; sim.apagado = []; sim.marcador = null; sim.respostas = []
  sim.banco.set(9, { variant_id: 9 }) // não existe mais na Shopify
  const consultas = []
  // Responde pelo tipo da consulta, para o teste não depender da ordem das chamadas.
  const responder = (q, v) => {
    consultas.push({ q, v })
    if (q.includes('productsCount')) return { productsCount: { count: alterados } }
    if (q.includes('productVariants(')) return { productVariants: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ ...variante(1), product: produto }] } }
    return { products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } }
  }
  sim.respostas = Array.from({ length: 5 }, () => responder)
  const r = await chamar({ desde: '2026-12-02T20:38:53Z' })
  expect(r).toEqual({ modo: 'completo', variantes: 1, removidas: 1 })
  expect(consultas.some(({ q }) => q.includes('products(first: 3'))).toBe(false)
  expect(consultas.find(({ q }) => q.includes('productVariants(')).v.q).toBeNull() // sem filtro de data: tudo
  expect(sim.apagado).toEqual([9])
  expect(sim.marcador.modo).toBe('completo') // o marcador avança e a próxima volta a ser rápida
})

test('V117: poucos produtos alterados: continua incremental e não apaga nada do cache', async () => {
  sim.banco.clear(); sim.apagado = []; sim.marcador = null; sim.respostas = []
  sim.banco.set(9, { variant_id: 9 })
  sim.respostas.push(contagem(60))
  sim.respostas.push(() => ({ productVariants: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } }))
  sim.respostas.push(() => ({ products: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } }))
  const r = await chamar({ desde: '2026-12-14T10:00:00Z' })
  expect(r).toEqual({ modo: 'incremental', variantes: 0, removidas: 0 })
  expect(sim.apagado).toEqual([])
})
