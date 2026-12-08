// Função Edge `olist` (só leitura na Olist ERP). Ações:
//   conferir_codigos (qualquer pessoa da equipe) { codigos: string[], familias?: string[] }
//     → { ok, encontrados: [{codigo, nome, situacao, tipo, id, familia?}], falhas: string[] }
//     `familias` (o código do produto): acha também XXX-PAI, XXX-AMA etc. no catálogo inteiro (a pesquisa da Olist só acha o código exato).
//     Diz quais códigos JÁ EXISTEM na Olist (ativos ou inativos, pai, variação ou simples). O cadastro de produtos bloqueia o
//     salvar se algum existe ou se algum não pôde ser conferido (`falhas`). Não grava nada em lugar nenhum.
// Segredo (só no painel do Supabase): OLIST_TOKEN.

import { comoUsuario, cors, json } from "../_shared/http.ts"
import { conferirCodigos, ErroOlist, normalizar, type FetchFn } from "../_shared/olist.ts"

const f: FetchFn = (url, init) => fetch(url, init)
export const MAX_CODIGOS = 100

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405)

  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "")
  if (!jwt) return json({ erro: "Entre no app para fazer isso." }, 401)
  const eu = comoUsuario(req)
  const { data: gestor, error: erroGestor } = await eu.rpc("sou_gestor")
  if (erroGestor) return json({ erro: "Entre no app para fazer isso." }, 401)

  try {
    const corpo = (await req.json().catch(() => ({}))) as { acao?: string; codigos?: unknown; familias?: unknown }
    if (corpo.acao !== "conferir_codigos") return json({ erro: "Ação desconhecida." }, 400)
    // Aberta a toda a equipe, mas só a quem é da equipe: login sem cadastro no Time não passa.
    if (gestor !== true) {
      const { data: membro } = await eu.rpc("membro_atual")
      if (!membro) return json({ erro: "Só a equipe pode fazer isso." }, 403)
    }
    if (!Array.isArray(corpo.codigos)) return json({ erro: "Informe os códigos." }, 400)
    const codigos = [...new Set(corpo.codigos.map(normalizar).filter(Boolean))]
    if (codigos.length === 0) return json({ erro: "Informe os códigos." }, 400)
    if (codigos.length > MAX_CODIGOS) return json({ erro: `No máximo ${MAX_CODIGOS} códigos por vez.` }, 400)
    const familias = Array.isArray(corpo.familias) ? [...new Set(corpo.familias.map(normalizar).filter(Boolean))] : []
    if (familias.length > 5) return json({ erro: "No máximo 5 famílias por vez." }, 400)
    if ([...codigos, ...familias].some((c) => c.length > 60)) return json({ erro: "Código grande demais." }, 400)
    const token = Deno.env.get("OLIST_TOKEN")
    if (!token) return json({ erro: "Falta o segredo OLIST_TOKEN no painel do Supabase (Edge Functions > Secrets)." }, 500)
    return json({ ok: true, ...(await conferirCodigos(f, token, codigos, undefined, familias)) })
  } catch (e) {
    if (e instanceof ErroOlist) return json({ erro: e.message }, e.status)
    console.error("olist", e instanceof Error ? e.message : e)
    return json({ erro: "Não foi possível conferir na Olist agora. Tente de novo em instantes." }, 500)
  }
})
