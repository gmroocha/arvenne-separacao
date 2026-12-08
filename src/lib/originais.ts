import { supabase } from "@/lib/supabase"

// Foto original (arquivo intacto, em alta) fica no Cloudflare R2, pelo Worker em /api/originais/<caminho> (mesmo caminho do
// bucket "referencias", onde fica a versão leve). Só a equipe logada (o Worker confere o login no Supabase).
// "indisponivel" = a rota não existe (npm run dev sem Worker): o cadastro segue sem aviso.
export type ResultadoOriginal = "ok" | "indisponivel" | "falhou"

const rota = (caminho: string) => `/api/originais/${caminho.split("/").map(encodeURIComponent).join("/")}`
async function token() {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

export async function enviarOriginal(caminho: string, arquivo: File): Promise<ResultadoOriginal> {
  try {
    const t = await token()
    if (!t) return "falhou"
    const r = await fetch(rota(caminho), { method: "PUT", headers: { authorization: `Bearer ${t}`, "content-type": arquivo.type || "image/jpeg" }, body: arquivo })
    if (r.status === 404 || r.status === 405) return "indisponivel"
    return r.ok || r.status === 409 ? "ok" : "falhou" // 409 = já estava lá (não sobrescreve)
  } catch {
    return "falhou"
  }
}

// Para a Fase 2 (Magnific): busca a original com o token da sessão; devolve um blob: URL (quem chamar libera com
// URL.revokeObjectURL) ou null se não existir.
export async function urlOriginal(caminho: string): Promise<string | null> {
  const t = await token()
  if (!t) return null
  const r = await fetch(rota(caminho), { headers: { authorization: `Bearer ${t}` } })
  if (!r.ok) return null
  return URL.createObjectURL(await r.blob())
}
