import { expect, test } from "vitest"
import { buscarCodigo, conferirCodigos, daFamilia, esquecerCatalogo, MAX_PAGINAS, URL_PESQUISA, type FetchFn } from "../../supabase/functions/_shared/olist.ts"

// Olist de mentira (formato da API v2 conferido em 08/12/2026): nada de rede nem de token real.
type P = { codigo: string; nome?: string; situacao?: string; tipoVariacao?: string }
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
