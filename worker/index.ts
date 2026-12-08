import { tratarOriginais, type Ambiente } from "./originais"
import type { AssetsLike } from "./tipos"

// Worker do app: o site (arquivos da pasta dist) continua sendo servido pelos arquivos estáticos; só /api/* passa por aqui
// (wrangler.jsonc: run_worker_first). Hoje só existe /api/originais/*.
export default {
  async fetch(req: Request, env: Ambiente & { ASSETS: AssetsLike }): Promise<Response> {
    const { pathname } = new URL(req.url)
    if (pathname.startsWith("/api/originais/")) return tratarOriginais(req, env)
    if (pathname.startsWith("/api/")) return new Response(JSON.stringify({ erro: "Não encontrado." }), { status: 404, headers: { "content-type": "application/json" } })
    return env.ASSETS.fetch(req)
  },
}
