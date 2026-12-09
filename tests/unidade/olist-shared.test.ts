import { expect, test } from "vitest"
import { conferirComTabela, sincronizarCatalogo, type BancoOlist, type LinhaOlist, type RespostaTabela } from "../../supabase/functions/_shared/olist-tabela.ts"
import { buscarCodigo, conferirCodigos, daFamilia, esquecerCatalogo, MAX_PAGINAS, URL_PESQUISA, type FetchFn } from "../../supabase/functions/_shared/olist.ts"

// Olist de mentira (formato da API v2 conferido em 08/12/2026): nada de rede nem de token real.
type P = { id?: string; codigo: string; nome?: string; situacao?: string; tipoVariacao?: string }
const sem = { retorno: { status: "Erro", status_processamento: 2, codigo_erro: 20, erros: [{ erro: "A consulta não retornou registros" }] } }
const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } })

// `catalogo`: o que a pesquisa devolve (por PARTE do código ou do nome, como a Olist), 2 por página para testar a paginação.
function olist(catalogo: P[], extra: { falhar?: (codigo: string, n: number) => Response | null } = {}) {
  const chamadas: { pesquisa: string; pagina: number; token: string }[] = []
  const f: FetchFn = async (url, init) => {
    expect(url).toBe(URL_PESQUISA)
    const q = new URLSearchParams(String(init?.body))
    const pesquisa = q.get("pesquisa") ?? "", n = Number(q.get("pagina") ?? 1)
    chamadas.push({ pesquisa, pagina: n, token: q.get("token") ?? "" })
    const falha = extra.falhar?.(pesquisa, chamadas.filter((c) => c.pesquisa === pesquisa).length)
    if (falha) return falha
    const achados = catalogo.filter((p) => p.codigo.toLowerCase().includes(pesquisa.toLowerCase()) || (p.nome ?? "").toLowerCase().includes(pesquisa.toLowerCase()))
    if (!achados.length) return resp(200, sem)
    const paginas = Math.ceil(achados.length / 2)
    return resp(200, { retorno: { status: "OK", pagina: n, numero_paginas: paginas, produtos: achados.slice((n - 1) * 2, n * 2).map((p, i) => ({ produto: { id: String(100 + i), nome: p.nome ?? p.codigo, situacao: "A", tipoVariacao: "N", ...p } })) } })
  }
  return { f, chamadas }
}
const nada = async () => {}

const CAT: P[] = [
  { codigo: "AN3543", nome: "Anel 2 Corações", tipoVariacao: "P" },
  { codigo: "AN3543-14", tipoVariacao: "V" }, { codigo: "AN3543-16", tipoVariacao: "V" },
  { codigo: "AN35", nome: "Anel AN35" }, { codigo: "TESTE-KIT-1", situacao: "I", tipoVariacao: "P" },
]

test("acha o código EXATO (pai, variação, inativo), sem diferenciar maiúsculas nem espaços; parte do código não conta", async () => {
  const { f } = olist(CAT)
  expect(await buscarCodigo(f, "t", "an3543")).toMatchObject({ codigo: "AN3543", nome: "Anel 2 Corações", tipo: "P" })
  expect(await buscarCodigo(f, "t", " AN3543-16 ")).toMatchObject({ codigo: "AN3543-16", tipo: "V" })
  expect(await buscarCodigo(f, "t", "teste-kit-1")).toMatchObject({ situacao: "I" }) // inativo também bloqueia
  expect(await buscarCodigo(f, "t", "AN354")).toBeNull() // a pesquisa da Olist acha AN3543 por parte: não é o mesmo código
  expect(await buscarCodigo(f, "t", "XYZ-999")).toBeNull() // "A consulta não retornou registros"
})

test("lê as páginas seguintes: o código exato pode estar na 3ª página", async () => {
  const cat = [...Array.from({ length: 5 }, (_, i) => ({ codigo: `BR-1${i}` })), { codigo: "BR-1" }]
  const { f, chamadas } = olist(cat)
  expect(await buscarCodigo(f, "t", "BR-1")).toMatchObject({ codigo: "BR-1" })
  expect(chamadas.map((c) => c.pagina)).toEqual([1, 2, 3])
})

test("resultado maior que o limite de páginas sem o código exato: NÃO diz que não existe (falha)", async () => {
  const cat = Array.from({ length: MAX_PAGINAS * 2 + 2 }, (_, i) => ({ codigo: `CO-${i}`, nome: "Colar" }))
  const { f } = olist(cat)
  await expect(buscarCodigo(f, "t", "Colar")).rejects.toThrow(/grande demais/)
})

test("limite da API (429 ou API bloqueada): espera e tenta de novo; se continuar, falha (nunca 'não existe')", async () => {
  const esperas: number[] = []
  const esperar = async (ms: number) => { esperas.push(ms) }
  const um = olist(CAT, { falhar: (_c, n) => (n <= 2 ? resp(429, "Too Many Requests") : null) })
  expect(await buscarCodigo(um.f, "t", "AN3543", esperar)).toMatchObject({ codigo: "AN3543" })
  expect(esperas).toEqual([1500, 3000])
  const bloq = olist(CAT, { falhar: () => resp(200, { retorno: { status: "Erro", codigo_erro: 6, erros: [{ erro: "API Bloqueada - Excedido o número de acessos a API" }] } }) })
  await expect(buscarCodigo(bloq.f, "t", "AN3543", nada)).rejects.toThrow(/pedidos demais/)
})

test("erro da Olist, HTTP 500 ou resposta estranha: falha, nunca 'não existe'", async () => {
  await expect(buscarCodigo(olist(CAT, { falhar: () => resp(200, { retorno: { status: "Erro", erros: [{ erro: "Token inválido" }] } }) }).f, "t", "AN1", nada)).rejects.toThrow(/Token inválido/)
  await expect(buscarCodigo(olist(CAT, { falhar: () => resp(500, {}) }).f, "t", "AN1", nada)).rejects.toThrow(/500/)
  await expect(buscarCodigo(olist(CAT, { falhar: () => resp(200, { outra: 1 }) }).f, "t", "AN1", nada)).rejects.toThrow(/formato/)
})

test("conferirCodigos: sem repetir, na ordem pedida; o que falhou vai para `falhas`", async () => {
  const { f, chamadas } = olist(CAT, { falhar: (c) => (c === "QUEBRA-1" ? resp(500, {}) : null) })
  const r = await conferirCodigos(f, "tok", ["an3543-16", "NOVO-1", "AN3543-16", " ", "QUEBRA-1", "AN3543"], nada)
  expect(r.encontrados.map((p) => p.codigo)).toEqual(["AN3543-16", "AN3543"])
  expect(r.falhas).toEqual(["QUEBRA-1"])
  expect(chamadas.filter((c) => c.pesquisa === "AN3543-16")).toHaveLength(1)
  expect(chamadas.every((c) => c.token === "tok")).toBe(true)
})

// Bug de 08/12/2026: BRP0094 estava na Olist (pai e variações BRP0094-AMA, BRP0094-CRI...), mas a pesquisa da Olist só acha o
// código EXATO, e "BRP0094" sozinho não existe lá. O cadastro dizia "Não existe na Olist". A família vem do catálogo inteiro.
const FAM: P[] = [
  { codigo: "BRP0091-PAI", nome: "Brinco Pedra Dupla", tipoVariacao: "P" }, { codigo: "BRP0091", tipoVariacao: "V" },
  { codigo: "BRP0091-AMA", tipoVariacao: "V" }, { codigo: "BRP0094-AMA", tipoVariacao: "V" }, { codigo: "BRP0094-CRI", tipoVariacao: "V" },
  { codigo: "BRP0091F", nome: "Brinco Pedra Flor", tipoVariacao: "P" }, { codigo: "BRP0091-R", tipoVariacao: "V" },
]

test("família: o código do produto acha XXX-PAI e XXX-COR no catálogo; outro produto que só começa igual (BRP0091F) não conta", async () => {
  esquecerCatalogo()
  const { f, chamadas } = olist(FAM)
  const r = await conferirCodigos(f, "t", ["BRP0094", "BRP0094-SF"], nada, ["brp0094"])
  expect(r.falhas).toEqual([])
  expect(r.encontrados.map((p) => [p.codigo, p.familia])).toEqual([["BRP0094-AMA", "BRP0094"], ["BRP0094-CRI", "BRP0094"]])
  // O catálogo é a pesquisa vazia, todas as páginas (2 por página no simulador).
  expect(chamadas.filter((c) => c.pesquisa === "").map((c) => c.pagina).sort()).toEqual([1, 2, 3, 4])

  const r2 = await conferirCodigos(f, "t", ["BRP0091"], nada, ["BRP0091"])
  expect(r2.encontrados.map((p) => p.codigo)).toEqual(["BRP0091", "BRP0091-PAI", "BRP0091-AMA", "BRP0091-R"])
  expect(r2.encontrados[0].familia).toBeUndefined() // o exato vem sem `familia`
  // Catálogo guardado: a segunda conferência não pede a lista de novo.
  expect(chamadas.filter((c) => c.pesquisa === "")).toHaveLength(4)
  expect(daFamilia(FAM.map((p) => ({ codigo: p.codigo, nome: "", situacao: "A", tipo: "", id: "" })), "BRP009")).toEqual([])
})

test("família: catálogo que não carrega vai para `falhas` (nunca 'não existe')", async () => {
  esquecerCatalogo()
  const { f } = olist(FAM, { falhar: (c, n) => (c === "" && n >= 2 ? resp(500, {}) : null) })
  const r = await conferirCodigos(f, "t", ["BRP0094"], nada, ["BRP0094"])
  expect(r.falhas).toEqual(["BRP0094"])
  expect(r.encontrados).toEqual([])
  // Falhou: não fica guardado vazio; na próxima, carrega de novo.
  const ok = olist(FAM)
  expect((await conferirCodigos(ok.f, "t", ["BRP0094"], nada, ["BRP0094"])).encontrados).toHaveLength(2)
})

// ---- Tabela local (olist_produtos): sincronizar e conferir rápido ----
function bancoDeMentira() {
  const gravacoes: number[] = []
  const linhas = new Map<string, Omit<LinhaOlist, "sumiu_em"> & { sumiu_em: string | null }>()
  const sinc: { ultima_em?: string; total?: number; erro: string | null }[] = []
  const banco: BancoOlist = {
    gravarLote: async (ls) => { gravacoes.push(ls.length); for (const l of ls) linhas.set(l.codigo, { ...l }) },
    lerExistentes: async () => [...linhas.values()].map((l) => ({ ...l })),
    marcarSumidos: async (codigos) => { for (const c of codigos) { const l = linhas.get(c); if (l && !l.sumiu_em) l.sumiu_em = "agora" } },
    gravarSincronizacao: async (s) => { sinc.push(s) },
  }
  return { banco, linhas, sinc, gravacoes }
}

test("sincronizar: grava o catálogo em lote (código normalizado), marca sumiu_em de quem saiu e nunca apaga; volta a nulo se reaparece", async () => {
  const { banco, linhas, sinc } = bancoDeMentira()
  esquecerCatalogo()
  await sincronizarCatalogo(olist(FAM).f, "t", banco, nada, () => new Date("2026-12-11T10:00:00Z"))
  expect(linhas.get("BRP0094-AMA")).toMatchObject({ codigo_original: "BRP0094-AMA", sumiu_em: null })
  expect(sinc.at(-1)).toMatchObject({ total: FAM.length, erro: null })
  const antes = linhas.size
  // Segunda rodada sem BRP0094-AMA: ganha sumiu_em; a linha continua lá.
  esquecerCatalogo()
  await sincronizarCatalogo(olist(FAM.filter((p) => p.codigo !== "BRP0094-AMA")).f, "t", banco, nada, () => new Date("2026-12-11T10:10:00Z"))
  expect(linhas.size).toBe(antes)
  expect(linhas.get("BRP0094-AMA")?.sumiu_em).toBeTruthy()
  expect(linhas.get("BRP0094-CRI")?.sumiu_em).toBeNull()
  // Reapareceu: sumiu_em volta a nulo.
  esquecerCatalogo()
  await sincronizarCatalogo(olist(FAM).f, "t", banco, nada, () => new Date("2026-12-11T10:20:00Z"))
  expect(linhas.get("BRP0094-AMA")?.sumiu_em).toBeNull()
})

test("sincronizar só grava o que mudou: rodada igual não grava nada; nome novo e produto novo gravam só esses; sumiu e voltou regrava", async () => {
  const { banco, linhas, gravacoes } = bancoDeMentira()
  const FIXO = FAM.map((p, i) => ({ ...p, id: `id${i}` })) // a Olist de mentira numera pela posição na página: id fixo para não parecer mudança
  esquecerCatalogo()
  await sincronizarCatalogo(olist(FIXO).f, "t", banco, nada, () => new Date("2026-12-11T10:00:00Z"))
  expect(gravacoes).toEqual([FIXO.length])
  gravacoes.length = 0
  esquecerCatalogo()
  await sincronizarCatalogo(olist(FIXO).f, "t", banco, nada, () => new Date("2026-12-11T10:10:00Z"))
  expect(gravacoes).toEqual([]) // nada mudou: nenhuma gravação
  expect(linhas.get("BRP0094-AMA")!.atualizado_em).toBe("2026-12-11T10:00:00.000Z")
  // Um nome mudou, um produto é novo, um saiu.
  esquecerCatalogo()
  const mudou = FIXO.filter((p) => p.codigo !== "BRP0094-AMA").map((p) => (p.codigo === "BRP0094-CRI" ? { ...p, nome: "Nome novo" } : p)).concat({ id: "idN", codigo: "NOVO-1", nome: "Novo" } as never)
  await sincronizarCatalogo(olist(mudou).f, "t", banco, nada, () => new Date("2026-12-11T10:20:00Z"))
  expect(gravacoes).toEqual([2])
  expect(linhas.get("BRP0094-CRI")!.nome).toBe("Nome novo")
  expect(linhas.get("NOVO-1")).toBeTruthy()
  expect(linhas.get("BRP0094-AMA")!.sumiu_em).toBeTruthy()
  // Voltou: regrava só ela.
  gravacoes.length = 0
  esquecerCatalogo()
  await sincronizarCatalogo(olist(FIXO.concat({ id: "idN", codigo: "NOVO-1", nome: "Novo" } as never).map((p) => (p.codigo === "BRP0094-CRI" ? { ...p, nome: "Nome novo" } : p))).f, "t", banco, nada, () => new Date("2026-12-11T10:30:00Z"))
  expect(gravacoes).toEqual([1])
  expect(linhas.get("BRP0094-AMA")!.sumiu_em).toBeNull()
})

test("sincronizar: catálogo que falha NÃO mexe na tabela (nem marca sumiu_em), só anota o erro", async () => {
  const { banco, linhas, sinc } = bancoDeMentira()
  esquecerCatalogo()
  await sincronizarCatalogo(olist(FAM).f, "t", banco, nada, () => new Date("2026-12-11T10:00:00Z"))
  const foto = JSON.stringify([...linhas.entries()])
  esquecerCatalogo()
  const ruim = olist(FAM, { falhar: (c, n) => (c === "" && n >= 2 ? resp(500, {}) : null) })
  await expect(sincronizarCatalogo(ruim.f, "t", banco, nada, () => new Date("2026-12-11T10:10:00Z"))).rejects.toThrow()
  expect(JSON.stringify([...linhas.entries()])).toBe(foto)
  expect(sinc.at(-1)?.erro).toBeTruthy()
  expect(sinc.at(-1)?.ultima_em).toBeUndefined() // a última sincronização boa continua valendo
})

const P = (codigo: string, familia?: string) => ({ codigo, nome: "", situacao: "A", tipo: "N", id: "1", ...(familia ? { familia } : {}) })
const AGORA = new Date("2026-12-11T10:30:00Z").getTime()
const tabelaCom = (r: RespostaTabela, chamadas: string[][] = []) => async (c: string[], f: string[]) => { chamadas.push([...c, "|", ...f]); return r }

test("conferir com a tabela fresca: família e variações vêm dela; só o pai (código da família) vai ao vivo, sem duplicar", async () => {
  esquecerCatalogo()
  const { f, chamadas } = olist([{ codigo: "BRP0094-PAI", tipoVariacao: "P" }, { codigo: "BRP0094", nome: "Pai ao vivo" }])
  const t = tabelaCom({ sincronizado_em: "2026-12-11T10:25:00Z", encontrados: [P("BRP0094-AMA", "BRP0094"), P("BRP0094-SF")] })
  const r = await conferirComTabela(f, "t", ["BRP0094", "BRP0094-SF"], ["BRP0094"], t, { esperar: nada, agora: AGORA })
  expect(r.falhas).toEqual([])
  expect(r.encontrados.map((p) => p.codigo).sort()).toEqual(["BRP0094", "BRP0094-AMA", "BRP0094-SF"])
  // Ao vivo: só o pai, 1 pesquisa exata (nada de catálogo inteiro nem das variações).
  expect(chamadas.every((c) => c.pesquisa === "BRP0094")).toBe(true)
  expect(chamadas).toHaveLength(1)
})

test("conferir: o pai ao vivo que falha vai para `falhas` mesmo com a tabela fresca (nunca 'não existe')", async () => {
  esquecerCatalogo()
  const { f } = olist([], { falhar: () => resp(500, {}) })
  const t = tabelaCom({ sincronizado_em: "2026-12-11T10:25:00Z", encontrados: [] })
  const r = await conferirComTabela(f, "t", ["AN1"], ["AN1"], t, { esperar: nada, agora: AGORA })
  expect(r.falhas).toEqual(["AN1"])
})

test("conferir com a tabela velha (>30 min), vazia de sincronização ou com erro: cai no ao vivo de antes (catálogo inteiro)", async () => {
  for (const t of [
    tabelaCom({ sincronizado_em: "2026-12-11T09:50:00Z", encontrados: [P("BRP0094-AMA", "BRP0094")] }),
    tabelaCom({ sincronizado_em: null, encontrados: [] }),
    async () => { throw new Error("banco fora") },
  ]) {
    esquecerCatalogo()
    const { f, chamadas } = olist(FAM)
    const r = await conferirComTabela(f, "t", ["BRP0094"], ["BRP0094"], t, { esperar: nada, agora: AGORA })
    expect(r.encontrados.map((p) => p.codigo)).toEqual(["BRP0094-AMA", "BRP0094-CRI"])
    expect(chamadas.some((c) => c.pesquisa === "")).toBe(true) // leu o catálogo
  }
})

test("conferir com ao_vivo: ignora a tabela fresca e o catálogo guardado na memória", async () => {
  esquecerCatalogo()
  const { f, chamadas } = olist(FAM)
  await conferirCodigos(f, "t", ["BRP0094"], nada, ["BRP0094"]) // guarda o catálogo
  const lidas = chamadas.filter((c) => c.pesquisa === "").length
  const consultas: string[][] = []
  const t = tabelaCom({ sincronizado_em: "2026-12-11T10:29:00Z", encontrados: [] }, consultas)
  const r = await conferirComTabela(f, "t", ["BRP0094"], ["BRP0094"], t, { aoVivo: true, esperar: nada, agora: AGORA })
  expect(consultas).toEqual([]) // nem olhou a tabela
  expect(r.encontrados.map((p) => p.codigo)).toEqual(["BRP0094-AMA", "BRP0094-CRI"])
  expect(chamadas.filter((c) => c.pesquisa === "").length).toBe(lidas * 2) // leu o catálogo de novo
})
