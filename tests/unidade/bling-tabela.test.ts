import { expect, test } from "vitest"
import { sincronizarProdutos, type BancoBling, type EstadoSincronizacao, type LinhaBling } from "../../supabase/functions/_shared/bling-tabela.ts"
import type { FetchFn } from "../../supabase/functions/_shared/bling.ts"

// Bling de mentira (API v3, GET /produtos?pagina&limite&criterio=2): nada de rede nem de token real.
type P = { id?: number; codigo?: string; nome?: string; preco?: number; situacao?: string }
const resp = (status: number, corpo: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json", ...headers } })

function bling(catalogo: P[], porPagina: number, extra: { responder?: (pagina: number, tentativa: number) => Response | null } = {}) {
  const chamadas: { pagina: number; limite: number; criterio: string; token: string; em: number }[] = []
  let relogio = 0
  const f: FetchFn = async (url, init) => {
    const u = new URL(url)
    expect(u.origin + u.pathname).toBe("https://api.bling.com.br/Api/v3/produtos")
    const pagina = Number(u.searchParams.get("pagina"))
    chamadas.push({ pagina, limite: Number(u.searchParams.get("limite")), criterio: u.searchParams.get("criterio") ?? "", token: String(((init?.headers ?? {}) as Record<string, string>).Authorization), em: relogio++ })
    const tentativa = chamadas.filter((c) => c.pagina === pagina).length
    const falha = extra.responder?.(pagina, tentativa)
    if (falha) return falha
    return resp(200, { data: catalogo.slice((pagina - 1) * porPagina, pagina * porPagina).map((p, i) => ({ id: 100 + i, situacao: "A", nome: p.codigo, preco: 10, ...p })) })
  }
  return { f, chamadas }
}

type Linhas = Map<string, Omit<LinhaBling, "sumiu_em"> & { sumiu_em: string | null }>
function bancoDeMentira(estadoInicial: Partial<EstadoSincronizacao> = {}) {
  const linhas: Linhas = new Map()
  const sinc: Record<string, unknown> = { pagina_proxima: 1, ciclo_inicio: null, ciclo_total: 0, ...estadoInicial }
  const lotes: number[] = []
  const banco: BancoBling = {
    lerEstado: async () => ({ pagina_proxima: sinc.pagina_proxima as number, ciclo_inicio: sinc.ciclo_inicio as string | null, ciclo_total: sinc.ciclo_total as number }),
    gravarLote: async (l) => { lotes.push(l.length); for (const x of l) linhas.set(x.codigo, x) },
    lerExistentes: async () => [...linhas.values()].map((l) => ({ ...l })),
    marcarSumidos: async (codigos) => { for (const c of codigos) { const l = linhas.get(c); if (l && l.sumiu_em === null) l.sumiu_em = "sumiu" } },
    marcarSumidosAntesDe: async (antesDe) => { for (const l of linhas.values()) if (l.sumiu_em === null && l.atualizado_em < antesDe) l.sumiu_em = "sumiu" },
    gravarSincronizacao: async (s) => { Object.assign(sinc, s) },
  }
  return { banco, linhas, sinc, lotes }
}
const nada = async () => {}
const agora = (iso: string) => () => new Date(iso).getTime()
const cat = (n: number): P[] => Array.from({ length: n }, (_, i) => ({ codigo: `ab${String(i + 1).padStart(3, "0")}`, nome: `Produto ${i + 1}`, preco: 5 + i }))

test("sincronizar: lê todas as páginas (limite e criterio=2), normaliza o código, guarda nome e preço, total e tempo", async () => {
  const { f, chamadas } = bling([...cat(5), { codigo: " X-1 ", nome: "Com espaço", preco: 7.5 }, { nome: "Sem código" }], 3)
  const { banco, linhas, sinc } = bancoDeMentira()
  const r = await sincronizarProdutos(f, "tok", banco, { esperar: nada, limite: 3, agora: agora("2026-12-12T10:00:00Z"), intervaloMs: 0 })
  expect(r).toMatchObject({ completo: true, total: 6, pagina_proxima: 1 })
  expect(chamadas.map((c) => [c.pagina, c.limite, c.criterio, c.token])).toEqual([[1, 3, "2", "Bearer tok"], [2, 3, "2", "Bearer tok"], [3, 3, "2", "Bearer tok"]])
  expect([...linhas.keys()].sort()).toEqual(["AB001", "AB002", "AB003", "AB004", "AB005", "X-1"]) // sem código fica de fora
  expect(linhas.get("X-1")).toMatchObject({ codigo_original: "X-1", nome: "Com espaço", preco: 7.5, sumiu_em: null })
  expect(sinc).toMatchObject({ total: 6, erro: null, pagina_proxima: 1, ciclo_inicio: null, ultima_em: "2026-12-12T10:00:00.000Z", duracao_ms: 0 })
})

test("sincronizar: respeita 3 chamadas por segundo (espera entre as páginas)", async () => {
  const { f } = bling(cat(7), 3)
  const esperas: number[] = []
  const { banco } = bancoDeMentira()
  await sincronizarProdutos(f, "t", banco, { esperar: async (ms) => { esperas.push(ms) }, limite: 3 })
  expect(esperas).toEqual([350, 350]) // 3 páginas: espera antes da 2ª e da 3ª
})

test("sincronizar: 429 espera (Retry-After ou 1 s, 2 s...) e tenta de novo; passou das tentativas, falha sem mexer na tabela", async () => {
  const { banco, linhas, sinc } = bancoDeMentira()
  const esperas: number[] = []
  const a = bling(cat(4), 2, { responder: (p, t) => (p === 2 && t <= 2 ? resp(429, { error: { type: "TOO_MANY_REQUESTS" } }, t === 1 ? { "Retry-After": "3" } : {}) : null) })
  const r = await sincronizarProdutos(a.f, "t", banco, { esperar: async (ms) => { esperas.push(ms) }, limite: 2, intervaloMs: 0 })
  expect(r).toMatchObject({ completo: true, total: 4 })
  expect(esperas.filter((e) => e > 0)).toEqual([3000, 2000])
  expect(a.chamadas.filter((c) => c.pagina === 2)).toHaveLength(3) // 2 recusas + a boa
  expect(linhas.size).toBe(4)

  const b = bancoDeMentira()
  const sempre = bling(cat(4), 2, { responder: (p) => (p === 2 ? resp(429, { error: { type: "TOO_MANY_REQUESTS" } }) : null) })
  await expect(sincronizarProdutos(sempre.f, "t", b.banco, { esperar: nada, limite: 2, intervaloMs: 0 })).rejects.toThrow(/esperar um pouco/)
  expect(b.linhas.size).toBe(0) // a página 1 já tinha sido lida, mas NADA foi gravado
  expect(b.sinc.erro).toMatch(/esperar um pouco/)
  expect(b.sinc.ultima_em).toBeUndefined()
  expect(sinc.erro).toBeNull()
})

test("sincronizar: produto que saiu do Bling ganha sumiu_em, nunca é apagado; se volta, sumiu_em volta a nulo", async () => {
  const { banco, linhas } = bancoDeMentira()
  await sincronizarProdutos(bling(cat(4), 100).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T10:00:00Z") })
  expect([...linhas.values()].every((l) => l.sumiu_em === null)).toBe(true)
  await sincronizarProdutos(bling(cat(4).filter((p) => p.codigo !== "ab002"), 100).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T10:30:00Z") })
  expect(linhas.size).toBe(4) // nada apagado
  expect(linhas.get("AB002")!.sumiu_em).toBe("sumiu")
  expect(linhas.get("AB001")!.sumiu_em).toBeNull()
  await sincronizarProdutos(bling(cat(4), 100).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T11:00:00Z") })
  expect(linhas.get("AB002")!.sumiu_em).toBeNull()
})

test("sincronizar: Bling que falha (500, 401, formato estranho) NÃO mexe na tabela; só anota o erro", async () => {
  const { banco, linhas, sinc } = bancoDeMentira()
  await sincronizarProdutos(bling(cat(4), 100).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T10:00:00Z") })
  const antes = JSON.stringify([...linhas.entries()])
  const ultima = sinc.ultima_em
  for (const [r, texto] of [
    [resp(500, { error: { type: "INTERNAL" } }), /com problema/],
    [resp(401, { error: { type: "invalid_token" } }), /conectar de novo/],
    [resp(200, { x: 1 }), /formato/],
    [resp(200, { data: [] }), /vazia/],
  ] as const) {
    await expect(sincronizarProdutos(bling(cat(4), 100, { responder: () => r.clone() }).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T12:00:00Z") })).rejects.toThrow(texto)
    expect(JSON.stringify([...linhas.entries()])).toBe(antes) // nem linha nova, nem sumiu_em
    expect(sinc.ultima_em).toBe(ultima)
    expect(sinc.erro).toMatch(texto)
  }
  // Rede fora do ar também.
  await expect(sincronizarProdutos(async () => { throw new Error("rede caiu") }, "t", banco, { esperar: nada })).rejects.toThrow("rede caiu")
  expect(JSON.stringify([...linhas.entries()])).toBe(antes)
  expect(sinc.erro).toBe("rede caiu")
})

test("sincronizar em partes: sem tempo, grava o que leu, guarda a página em que parou e a próxima chamada continua dali; só no fim marca os sumidos", async () => {
  const { banco, linhas, sinc } = bancoDeMentira()
  // Um produto que já estava na tabela e saiu do Bling: só pode ganhar sumiu_em quando a lista inteira for lida.
  await banco.gravarLote([{ codigo: "VELHO", codigo_original: "VELHO", nome: "", preco: 0, situacao: "A", id_bling: "1", atualizado_em: "2026-12-11T00:00:00.000Z", sumiu_em: null }])
  const catalogo = cat(7)
  let t = new Date("2026-12-12T09:00:00Z").getTime()
  const relogio = () => (t += 70_000) // cada leitura de relógio "gasta" 70 s: depois da 2ª página o orçamento de 100 s acabou
  const a = bling(catalogo, 3)
  const r1 = await sincronizarProdutos(a.f, "t", banco, { esperar: nada, limite: 3, orcamentoMs: 100_000, agora: relogio, intervaloMs: 0 })
  expect(r1.completo).toBe(false)
  expect(a.chamadas.map((c) => c.pagina)).toEqual([1, 2]) // parou antes da 3ª
  expect(sinc).toMatchObject({ pagina_proxima: 3, ciclo_total: 6 })
  expect(sinc.ciclo_inicio).toBeTruthy()
  expect(sinc.ultima_em).toBeUndefined() // ainda não terminou: a cópia não conta como "sincronizada"
  expect(linhas.get("VELHO")!.sumiu_em).toBeNull()
  expect(linhas.size).toBe(7) // VELHO + 6 lidos

  const b = bling(catalogo, 3)
  const r2 = await sincronizarProdutos(b.f, "t", banco, { esperar: nada, limite: 3, agora: agora("2026-12-12T10:05:00Z"), intervaloMs: 0 })
  expect(r2).toMatchObject({ completo: true, total: 7 })
  expect(b.chamadas.map((c) => c.pagina)).toEqual([3]) // continuou da página 3
  expect(sinc).toMatchObject({ pagina_proxima: 1, ciclo_inicio: null, ciclo_total: 0, total: 7, erro: null })
  expect(sinc.ultima_em).toBeTruthy()
  expect(linhas.get("VELHO")!.sumiu_em).toBe("sumiu")
  expect([...linhas.values()].filter((l) => l.sumiu_em === null)).toHaveLength(7)
})

test("sincronizar em partes: ciclo parado há mais de 6 h recomeça da página 1", async () => {
  const { banco, sinc } = bancoDeMentira({ pagina_proxima: 4, ciclo_inicio: "2026-12-12T01:00:00.000Z", ciclo_total: 300 })
  const a = bling(cat(5), 3)
  await sincronizarProdutos(a.f, "t", banco, { esperar: nada, limite: 3, agora: agora("2026-12-12T10:00:00Z"), intervaloMs: 0 })
  expect(a.chamadas[0].pagina).toBe(1)
  expect(sinc.total).toBe(5)
})

test("sincronizar só grava o que mudou: rodada igual não grava nada; preço novo, produto novo e volta de sumido gravam só esses", async () => {
  const { banco, linhas, lotes } = bancoDeMentira()
  const catalogo = cat(6)
  await sincronizarProdutos(bling(catalogo, 100).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T10:00:00Z") })
  expect(lotes).toEqual([6]) // primeira vez: tudo é novo
  // Igual: zero gravação (e o preço do banco pode vir como texto "5.00").
  lotes.length = 0
  linhas.get("AB001")!.preco = "5.00" as unknown as number
  await sincronizarProdutos(bling(catalogo, 100).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T10:30:00Z") })
  expect(lotes).toEqual([])
  expect(linhas.get("AB001")!.atualizado_em).toBe("2026-12-12T10:00:00.000Z") // não foi regravada
  // Um preço mudou, um é novo, um estava sumido e voltou, um saiu do Bling.
  linhas.get("AB004")!.sumiu_em = "sumiu"
  const nova = catalogo.filter((p) => p.codigo !== "ab006").map((p) => (p.codigo === "ab002" ? { ...p, preco: 99 } : p)).concat({ codigo: "ab007", nome: "Novo", preco: 3 })
  await sincronizarProdutos(bling(nova, 100).f, "t", banco, { esperar: nada, agora: agora("2026-12-12T11:00:00Z") })
  expect(lotes).toEqual([3]) // AB002 (preço), AB004 (voltou), AB007 (novo)
  expect(linhas.get("AB002")!.preco).toBe(99)
  expect(linhas.get("AB004")!.sumiu_em).toBeNull()
  expect(linhas.get("AB007")).toBeTruthy()
  expect(linhas.get("AB006")!.sumiu_em).toBe("sumiu") // saiu: só marca, nunca apaga
  expect(linhas.get("AB001")!.sumiu_em).toBeNull()
})

test("sincronizar: falha ao ler o que já existe não grava nada e anota o erro", async () => {
  const { banco, linhas, sinc } = bancoDeMentira()
  banco.lerExistentes = async () => { throw new Error("banco fora") }
  await expect(sincronizarProdutos(bling(cat(3), 100).f, "t", banco, { esperar: nada })).rejects.toThrow("banco fora")
  expect(linhas.size).toBe(0)
  expect(sinc.erro).toBe("banco fora")
})
