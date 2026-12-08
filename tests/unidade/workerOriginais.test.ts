import { expect, test } from "vitest"
import { caminhoValido, tratarOriginais, type Ambiente } from "../../worker/originais"

const ID = "cadastro/6f0c9d2e-1111-4222-8333-444455556666/aaaaaaaa-1111-4222-8333-444455556666.jpg"
const guardado = new Map<string, { tipo: string; dados: ArrayBuffer }>()
const env = (): Ambiente => ({
  SUPABASE_URL: "https://x.supabase.test",
  SUPABASE_ANON_KEY: "anon-ficticia",
  ORIGINAIS: {
    async get(k) { const o = guardado.get(k); return o ? { body: new Blob([o.dados]).stream(), size: o.dados.byteLength, httpMetadata: { contentType: o.tipo } } : null },
    async put(k, v, o) { if (o?.onlyIf?.etagDoesNotMatch === "*" && guardado.has(k)) return null; guardado.set(k, { tipo: o?.httpMetadata?.contentType ?? "", dados: v }); return {} },
  },
})
// Supabase falso: o token "equipe" é da equipe, "sem-equipe" é logado sem equipe, o resto é login inválido.
const chamadas: string[] = []
const supabase = (async (url: string | URL | Request, init?: RequestInit) => {
  chamadas.push(String(url))
  const auth = (init?.headers as Record<string, string>).authorization
  if (auth === "Bearer equipe") return new Response(JSON.stringify("11111111-2222-3333-4444-555555555555"))
  if (auth === "Bearer sem-equipe") return new Response("null")
  return new Response("{}", { status: 401 })
}) as typeof fetch
const req = (metodo: string, caminho: string, { token = "equipe", tipo = "image/jpeg", corpo = new Uint8Array([1, 2, 3]) as BodyInit | null, extra = {} as Record<string, string> } = {}) =>
  new Request(`https://app.test/api/originais/${caminho}`, { method: metodo, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(metodo === "PUT" ? { "content-type": tipo } : {}), ...extra }, body: metodo === "PUT" ? corpo : null })

test("caminho: só o formato do bucket referencias", () => {
  expect(caminhoValido(ID)).toBe(true)
  for (const ruim of ["", "../x.jpg", "cadastro/../x.jpg", "/cadastro/x.jpg", "cadastro/x.jpg/", "cadastro//x.jpg", "cadastro/x y.jpg", "cadastro/x%2f.jpg", "cadastro/ç.jpg", "a/./b.jpg", "a".repeat(201)])
    expect(caminhoValido(ruim), JSON.stringify(ruim)).toBe(false)
})

test("sem token 401, login inválido 401, logado sem equipe 403", async () => {
  expect((await tratarOriginais(req("PUT", ID, { token: "" }), env(), supabase)).status).toBe(401)
  expect((await tratarOriginais(req("PUT", ID, { token: "velho" }), env(), supabase)).status).toBe(401)
  expect((await tratarOriginais(req("GET", ID, { token: "sem-equipe" }), env(), supabase)).status).toBe(403)
  expect(guardado.size).toBe(0)
  expect(chamadas.every((c) => c === "https://x.supabase.test/rest/v1/rpc/membro_atual")).toBe(true)
})

test("caminho ruim é recusado antes de qualquer chamada ao Supabase", async () => {
  const antes = chamadas.length
  const r = await tratarOriginais(new Request("https://app.test/api/originais/cadastro/..%2fx.jpg", { method: "PUT", headers: { authorization: "Bearer equipe", "content-type": "image/jpeg" }, body: "x" }), env(), supabase)
  expect(r.status).toBe(400)
  expect(chamadas.length).toBe(antes)
})

test("PUT guarda, GET devolve, PUT repetido dá 409 e não sobrescreve", async () => {
  const e = env()
  expect((await tratarOriginais(req("PUT", ID), e, supabase)).status).toBe(201)
  const r = await tratarOriginais(req("GET", ID), e, supabase)
  expect(r.status).toBe(200)
  expect(r.headers.get("content-type")).toBe("image/jpeg")
  expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([1, 2, 3])
  expect((await tratarOriginais(req("PUT", ID, { corpo: new Uint8Array([9]) }), e, supabase)).status).toBe(409)
  expect(guardado.get(ID)!.dados.byteLength).toBe(3)
  expect((await tratarOriginais(req("GET", "cadastro/nao/existe.jpg"), e, supabase)).status).toBe(404)
})

test("só imagem, vazia e acima de 25 MB são recusadas", async () => {
  expect((await tratarOriginais(req("PUT", "cadastro/a/b.jpg", { tipo: "text/html" }), env(), supabase)).status).toBe(415)
  expect((await tratarOriginais(req("PUT", "cadastro/a/c.jpg", { corpo: new Uint8Array(0) }), env(), supabase)).status).toBe(400)
  expect((await tratarOriginais(req("PUT", "cadastro/a/d.jpg", { extra: { "content-length": String(26 * 1024 * 1024) } }), env(), supabase)).status).toBe(413)
  expect((await tratarOriginais(req("PUT", "cadastro/a/e.jpg", { corpo: new Uint8Array(25 * 1024 * 1024 + 1) }), env(), supabase)).status).toBe(413)
  expect((await tratarOriginais(req("DELETE", ID), env(), supabase)).status).toBe(405)
})
