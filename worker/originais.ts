import type { R2Like } from "./tipos"

// Fotos originais do cadastro (Cloudflare R2). PUT /api/originais/<caminho> guarda (não sobrescreve); GET devolve.
// Só a equipe: o Worker repassa o token do login ao Supabase e confere se existe uma pessoa da equipe (membro_atual).
// Nenhuma chave secreta aqui: SUPABASE_URL e SUPABASE_ANON_KEY são públicas (as mesmas do app).
export type Ambiente = { ORIGINAIS: R2Like; SUPABASE_URL: string; SUPABASE_ANON_KEY: string }

export const PREFIXO = "/api/originais/"
export const LIMITE_BYTES = 25 * 1024 * 1024

// Mesmo formato do bucket "referencias": cadastro/<produto>/<arquivo>.<ext>. Sem "..", sem "//", sem barra nas pontas.
export function caminhoValido(c: string): boolean {
  if (!c || c.length > 200) return false
  if (!/^[A-Za-z0-9/_.-]+$/.test(c)) return false
  if (c.startsWith("/") || c.endsWith("/") || c.includes("//") || c.includes("..")) return false
  return c.split("/").every((p) => p !== "." && p.length > 0)
}

const resp = (status: number, erro?: string, extra?: HeadersInit) =>
  new Response(erro ? JSON.stringify({ erro }) : null, { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extra } })

// 200 = é da equipe; 401 = login inválido; 403 = logado, mas sem equipe; 502 = Supabase fora do ar.
async function autorizar(req: Request, env: Ambiente, buscar: typeof fetch): Promise<Response | null> {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]
  if (!token) return resp(401, "Entre no app para continuar.")
  let r: Response
  try {
    r = await buscar(`${env.SUPABASE_URL}/rest/v1/rpc/membro_atual`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
    })
  } catch {
    return resp(502, "Não consegui conferir o login.")
  }
  if (r.status === 401 || r.status === 403) return resp(401, "Login inválido ou vencido.")
  if (!r.ok) return resp(502, "Não consegui conferir o login.")
  const membro = await r.json().catch(() => null)
  return typeof membro === "string" && membro ? null : resp(403, "Só a equipe pode usar as fotos originais.")
}

export async function tratarOriginais(req: Request, env: Ambiente, buscar: typeof fetch = fetch): Promise<Response> {
  const url = new URL(req.url)
  if (!url.pathname.startsWith(PREFIXO)) return resp(404, "Não encontrado.")
  if (req.method !== "PUT" && req.method !== "GET") return resp(405, "Método não aceito.", { allow: "GET, PUT" })
  let caminho: string
  try { caminho = decodeURIComponent(url.pathname.slice(PREFIXO.length)) } catch { return resp(400, "Caminho inválido.") }
  if (!caminhoValido(caminho)) return resp(400, "Caminho inválido.")

  const negado = await autorizar(req, env, buscar)
  if (negado) return negado

  if (req.method === "GET") {
    const obj = await env.ORIGINAIS.get(caminho)
    if (!obj) return resp(404, "Original não encontrada.")
    return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType ?? "application/octet-stream", "cache-control": "private, no-store", "content-length": String(obj.size) } })
  }

  const tipo = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase()
  if (!tipo.startsWith("image/")) return resp(415, "Só imagem.")
  const declarado = Number(req.headers.get("content-length") ?? "")
  if (Number.isFinite(declarado) && declarado > LIMITE_BYTES) return resp(413, "A foto passa de 25 MB.")
  const corpo = await req.arrayBuffer()
  if (corpo.byteLength === 0) return resp(400, "Foto vazia.")
  if (corpo.byteLength > LIMITE_BYTES) return resp(413, "A foto passa de 25 MB.")
  // onlyIf etagDoesNotMatch "*": só grava se não existe (a checagem e a gravação são uma operação só no R2).
  const salvo = await env.ORIGINAIS.put(caminho, corpo, { httpMetadata: { contentType: tipo }, onlyIf: { etagDoesNotMatch: "*" } })
  if (salvo === null) return resp(409, "Esta original já existe.")
  return resp(201)
}
