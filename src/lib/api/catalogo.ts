import { useCallback, useEffect } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase, chamarFuncao } from "@/lib/supabase"
import { juntarLidos, lerLinkCarrinho, type LidoCarrinho } from "@/lib/carrinho"
import { itemDoSite } from "@/lib/itens"
import type { NovoItem, PecaClube } from "@/lib/tipos"
import { semFuncao, useAcao } from "./comum"
import { type CatalogoClube } from "./clube"

export type VarianteSite = Omit<NovoItem, "chave" | "origem" | "peca_clube_id" | "qtd">

// V33: o Clube mostrava só as 30 mais recentes, sem como ver as outras. "limite" cresce com "Carregar mais".
// "catalogo": 'clube' (padrão) ou 'live'; "liveEm" (AAAA-MM-DD) limita a uma live. Banco sem a migration das lives: o Clube
// lista tudo como sempre e a Live fica vazia.
export type FiltroCatalogo = { catalogo?: CatalogoClube; liveEm?: string | null }
export function usePecasClube(busca: string, incluirInativas = false, limite = 30, filtro: FiltroCatalogo = {}) {
  const catalogo = filtro.catalogo ?? "clube"
  const liveEm = catalogo === "live" ? (filtro.liveEm ?? null) : null
  return useQuery({
    queryKey: ["clube", busca, incluirInativas, limite, catalogo, liveEm],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const consulta = (comCatalogo: boolean) => {
        let q = supabase.from("pecas_clube").select("*").order("created_at", { ascending: false }).order("id").limit(limite)
        if (comCatalogo) q = q.eq("catalogo", catalogo)
        if (comCatalogo && liveEm) q = q.eq("live_em", liveEm)
        if (!incluirInativas) q = q.eq("ativo", true)
        const t = busca.trim().replace(/[%,()]/g, " ")
        if (t) q = q.or(`codigo.ilike.%${t}%,nome.ilike.%${t}%`)
        return q
      }
      let { data, error } = await consulta(true)
      if (error && semFuncao(error)) {
        if (catalogo === "live") return [] as (PecaClube & { ativo: boolean })[]
        ;({ data, error } = await consulta(false))
      }
      if (error) throw error
      return data as (PecaClube & { ativo: boolean })[]
    },
  })
}

export type LiveData = { live_em: string; pecas: number }
// Datas de live com peças ativas (mais recente primeiro). "semBanco": a migration das lives ainda não foi aplicada.
// Etiqueta "para a live": preço cheio e preço com desconto de cada peça, calculados no banco (precos_etiqueta_live).
// Peça sem preço não volta.
export async function precosEtiquetaLive(ids: string[], pct: number) {
  const { data, error } = await supabase.rpc("precos_etiqueta_live", { p_ids: ids, p_pct: pct })
  if (error) throw error
  return (data ?? []) as { id: string; codigo: string; preco: number; preco_desconto: number }[]
}

export function useLives() {
  return useQuery({
    queryKey: ["clube", "lives"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("lives")
      if (error) {
        if (semFuncao(error)) return { lives: [] as LiveData[], semBanco: true }
        throw error
      }
      return { lives: (data ?? []) as LiveData[], semBanco: false }
    },
  })
}

type LinhaCatalogo = {
  variant_id: number
  sku: string | null
  produto: string
  variante: string | null
  preco: number | null
  foto_url: string | null
}

const paraVariante = (r: LinhaCatalogo): VarianteSite => ({
  shopify_variant_id: r.variant_id,
  sku: r.sku,
  nome: r.produto,
  variante: r.variante,
  foto_url: r.foto_url,
  preco: r.preco,
})

// Aba "Site": busca no catálogo copiado da Shopify (catalogo_site), só produtos ativos.
export function useBuscaSite(termo: string) {
  return useQuery({
    queryKey: ["busca-site", termo],
    enabled: termo.length >= 2,
    queryFn: async () => {
      const t = termo.replace(/[%,()]/g, " ").trim()
      const { data, error } = await supabase
        .from("catalogo_site")
        .select("variant_id, sku, produto, variante, preco, foto_url")
        .or(`produto.ilike.%${t}%,sku.ilike.%${t}%`)
        .or("status.is.null,status.eq.ACTIVE")
        .order("produto")
        .limit(30)
      if (error) throw error
      return (data as LinhaCatalogo[]).map(paraVariante)
    },
  })
}

// Página Catálogo: todas as variantes ativas copiadas da Shopify, lidas uma vez (em blocos de 1000) e filtradas
// na tela. Guardadas por 30 min; "Atualizar da Shopify" e a atualização automática renovam.
export type PecaCatalogo = { variant_id: number; sku: string | null; produto: string; variante: string | null; preco: number | null; foto_url: string | null; atualizado_em: string | null }
export function useCatalogoCompleto() {
  return useQuery({
    queryKey: ["catalogo-completo"],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const linhas: PecaCatalogo[] = []
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase
          .from("catalogo_site")
          .select("variant_id, sku, produto, variante, preco, foto_url, atualizado_em")
          .or("status.is.null,status.eq.ACTIVE")
          .order("produto")
          .order("variant_id")
          .range(de, de + 999)
        if (error) throw error
        linhas.push(...((data ?? []) as PecaCatalogo[]))
        if ((data ?? []).length < 1000) break
      }
      return linhas
    },
  })
}

// Resolve as variantes do carrinho. Antes de ler, pede à Shopify (via catalogo-sync) as variantes
// do carrinho, para preço e foto virem atuais. Se a Shopify não responder (credencial ausente,
// fora do ar), usa a cópia do banco. IDs que faltam voltam em "faltando".
export async function buscarVariantes(variantIds: string[]) {
  try {
    await chamarFuncao("catalogo-sync", { variantIds })
  } catch {
    // segue com a cópia local
  }
  const { data, error } = await supabase
    .from("catalogo_site")
    .select("variant_id, sku, produto, variante, preco, foto_url")
    // V24: produto arquivado ou rascunho não entra no carrinho; vai para "faltando".
    .or("status.is.null,status.eq.ACTIVE")
    .in("variant_id", variantIds.map((id) => {
      const n = Number(id)
      if (!Number.isSafeInteger(n) || n < 1) throw new Error("Código de variante inválido")
      return n
    }))
  if (error) throw error
  const achadas = (data as LinhaCatalogo[]).map(paraVariante)
  const ids = new Set(achadas.map((v) => String(v.shopify_variant_id)))
  return { variantes: achadas, faltando: variantIds.filter((id) => !ids.has(String(id))) }
}

// Lê um link de carrinho (do site ou compartilhado) e devolve as peças prontas para o pedido.
// "lidos" são as variantes e quantidades encontradas (servem para tentar de novo depois de atualizar o
// catálogo); "faltando" são as variantes que o catálogo ainda não conhece.
export type CarrinhoLido = { itens: NovoItem[]; faltando: string[]; lidos: LidoCarrinho[] }

export async function variantesDoCarrinho(entrada: LidoCarrinho[]): Promise<CarrinhoLido> {
  const lidos = juntarLidos(entrada)
  const { variantes, faltando } = await buscarVariantes(lidos.map((l) => l.variantId))
  const itens = variantes.map((v) => itemDoSite(v, lidos.find((l) => String(l.variantId) === String(v.shopify_variant_id))?.qtd ?? 1))
  return { itens, faltando, lidos }
}

export function useLerCarrinho() {
  return useCallback(async (entrada: string | LidoCarrinho[]): Promise<CarrinhoLido | null> => {
    let lidos: LidoCarrinho[]
    if (typeof entrada !== "string") lidos = entrada
    else {
      const link = lerLinkCarrinho(entrada)
      if (!link) return null
      if (link.tipo === "itens") lidos = link.itens
      else {
        // Link de checkout: a função Edge carrinho-ler procura o checkout na Shopify e devolve as peças.
        try {
          const r = await chamarFuncao<{ itens: { variantId: string | number; qtd: number }[] }>("carrinho-ler", { url: link.url })
          lidos = (r.itens ?? []).map((i) => ({ variantId: String(i.variantId), qtd: Number(i.qtd) || 1 }))
        } catch (e) {
          throw new Error(e instanceof Error && e.message ? e.message : "Não consegui ler esse link de checkout")
        }
        if (!lidos.length) throw new Error("Esse checkout está vazio")
      }
    }
    return variantesDoCarrinho(lidos)
  }, [])
}

// Quantas variantes o catálogo copiado tem (0 = ainda não foi carregado da Shopify) e quando foi
// a última alteração gravada nele (max atualizado_em).
export type CatalogoInfo = { total: number; atualizadoEm: string | null }
export function useCatalogoInfo() {
  return useQuery({
    queryKey: ["catalogo-info"],
    queryFn: lerCatalogoInfo,
  })
}
// atualizadoEm = início da última sincronização completa/incremental concluída (V23). A leitura avulsa
// de variantes do carrinho não conta: ela não traz as mudanças dos outros produtos.
async function lerCatalogoInfo(): Promise<CatalogoInfo> {
  const [c, m] = await Promise.all([
    supabase.from("catalogo_site").select("variant_id", { count: "exact", head: true }),
    supabase.from("catalogo_sincronizacao").select("iniciado_em").order("iniciado_em", { ascending: false }).limit(1),
  ])
  if (c.error) throw c.error
  if (m.error) throw m.error
  return { total: c.count ?? 0, atualizadoEm: m.data?.[0]?.iniciado_em ?? null }
}
// Compatibilidade: só a contagem.
export function useCatalogoTotal() {
  const q = useCatalogoInfo()
  return { ...q, data: q.data?.total }
}

// Sincroniza o catálogo: incremental (só o que mudou desde a última gravação, menos 10 min de folga) por
// padrão; completo ({}) só com o catálogo vazio ou quando pedido.
async function sincronizarCatalogo(completo = false) {
  const info = await lerCatalogoInfo().catch(() => null)
  if (completo || !info || info.total < 20 || !info.atualizadoEm) return chamarFuncao<{ variantes: number; removidas?: number }>("catalogo-sync", {})
  const desde = new Date(new Date(info.atualizadoEm).getTime() - 10 * 60_000).toISOString()
  return chamarFuncao<{ variantes: number; removidas?: number }>("catalogo-sync", { desde })
}

export function useAtualizarCatalogo() {
  return useAcao((opcoes?: { completo?: boolean }) => sincronizarCatalogo(opcoes?.completo), [["busca-site"], ["catalogo-total"], ["catalogo-info"], ["sugestoes"], ["catalogo-completo"]])
}

// Atualização automática em segundo plano: ao abrir uma tela de busca/troca, se o catálogo está parado há mais
// de 30 min, dispara a sincronização incremental (uma vez por 30 min na sessão). Não bloqueia nada.
const ATUALIZACAO_VELHA_MS = 30 * 60_000
let ultimaTentativaCatalogo = 0
export function useAtualizacaoAutomaticaCatalogo(ativo: boolean) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!ativo) return
    let vivo = true
    void (async () => {
      const info = await lerCatalogoInfo().catch(() => null)
      if (!vivo || !info || info.total < 20) return // vazio: quem abre a busca carrega o completo
      const idade = info.atualizadoEm ? Date.now() - new Date(info.atualizadoEm).getTime() : Infinity
      if (idade < ATUALIZACAO_VELHA_MS || Date.now() - ultimaTentativaCatalogo < ATUALIZACAO_VELHA_MS) return
      ultimaTentativaCatalogo = Date.now()
      await sincronizarCatalogo().catch(() => {})
      for (const k of ["busca-site", "sugestoes", "catalogo-total", "catalogo-info", "catalogo-completo"]) qc.invalidateQueries({ queryKey: [k] })
    })()
    return () => {
      vivo = false
    }
  }, [ativo, qc])
}
