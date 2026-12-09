// Função Edge `olist` (só leitura na Olist ERP). Ações:
//   conferir_codigos (qualquer pessoa da equipe) { codigos: string[], familias?: string[] }
//     → { ok, encontrados: [{codigo, nome, situacao, tipo, id, familia?}], falhas: string[] }
//     `familias` (o código do produto): acha também XXX-PAI, XXX-AMA etc. no catálogo inteiro (a pesquisa da Olist só acha o código exato).
//     Diz quais códigos JÁ EXISTEM na Olist (ativos ou inativos, pai, variação ou simples). O cadastro de produtos bloqueia o
//     salvar se algum existe ou se algum não pôde ser conferido (`falhas`). Não grava nada em lugar nenhum.
//     Com a tabela `olist_produtos` sincronizada há menos de 30 min, família e variações saem dela e só o código do pai vai ao vivo.
//     `ao_vivo: true` força tudo ao vivo (usado ao salvar).
//   sincronizar (só o agendamento, com x-cron-secret igual ao CRON_SECRET, ou o gestor): lê o catálogo da Olist e atualiza
//     `olist_produtos` (código que sumiu ganha sumiu_em; nada é apagado). Se a Olist falhar, a tabela fica como estava.
// Segredo (só no painel do Supabase): OLIST_TOKEN.

import { admin, comoUsuario, cors, json } from "../_shared/http.ts"
import { ErroOlist, normalizar, type FetchFn } from "../_shared/olist.ts"
import { conferirComTabela, sincronizarCatalogo, type BancoOlist, type ExistenteOlist } from "../_shared/olist-tabela.ts"

const f: FetchFn = (url, init) => fetch(url, init)
export const MAX_CODIGOS = 100

// Escrita na tabela local: só aqui, com service_role (o app não grava).
function bancoOlist(): BancoOlist {
  const sb = admin()
  const ok = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message) }
  return {
    lerExistentes: async () => {
      const todas: ExistenteOlist[] = []
      for (let de = 0; ; de += 1000) {
        const r = await sb.from("olist_produtos").select("codigo, codigo_original, nome, situacao, tipo, id_olist, sumiu_em").order("codigo").range(de, de + 999)
        if (r.error) throw new Error(r.error.message)
        todas.push(...(r.data as ExistenteOlist[]))
        if (r.data.length < 1000) return todas
      }
    },
    gravarLote: async (linhas) => ok(await sb.from("olist_produtos").upsert(linhas, { onConflict: "codigo" })),
    marcarSumidos: async (codigos, quando) => {
      for (let i = 0; i < codigos.length; i += 200) ok(await sb.from("olist_produtos").update({ sumiu_em: quando }).is("sumiu_em", null).in("codigo", codigos.slice(i, i + 200)))
    },
    gravarSincronizacao: async (s) => ok(await sb.from("olist_sincronizacao").update(s).eq("id", true)),
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405)

  const segredo = Deno.env.get("CRON_SECRET")
  const doAgendamento = !!segredo && req.headers.get("x-cron-secret") === segredo
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "")
  if (!jwt && !doAgendamento) return json({ erro: "Entre no app para fazer isso." }, 401)
  const eu = comoUsuario(req)
  const { data: gestor, error: erroGestor } = doAgendamento ? { data: true, error: null } : await eu.rpc("sou_gestor")
  if (erroGestor) return json({ erro: "Entre no app para fazer isso." }, 401)

  try {
    const corpo = (await req.json().catch(() => ({}))) as { acao?: string; codigos?: unknown; familias?: unknown; ao_vivo?: unknown }
    if (corpo.acao === "sincronizar") {
      if (!doAgendamento && gestor !== true) return json({ erro: "Só o gestor pode fazer isso." }, 403)
      const tk = Deno.env.get("OLIST_TOKEN")
      if (!tk) return json({ erro: "Falta o segredo OLIST_TOKEN no painel do Supabase (Edge Functions > Secrets)." }, 500)
      return json({ ok: true, ...(await sincronizarCatalogo(f, tk, bancoOlist())) })
    }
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
    const tabela = async (cods: string[], fams: string[]) => {
      const { data, error } = await eu.rpc("cadastro_olist_conferir", { codigos: cods, familias: fams })
      if (error) throw new Error(error.message)
      return data as { encontrados: never[]; sincronizado_em: string | null }
    }
    return json({ ok: true, ...(await conferirComTabela(f, token, codigos, familias, tabela, { aoVivo: corpo.ao_vivo === true })) })
  } catch (e) {
    if (e instanceof ErroOlist) return json({ erro: e.message }, e.status)
    console.error("olist", e instanceof Error ? e.message : e)
    return json({ erro: "Não foi possível conferir na Olist agora. Tente de novo em instantes." }, 500)
  }
})
