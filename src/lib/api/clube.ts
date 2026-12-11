import { useQuery } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import type { Json } from "@/lib/gerado/database.types"
import type { ModeloClube, PecaClube } from "@/lib/tipos"
import { semFuncao, msgBanco, useAcao } from "./comum"

export type CatalogoClube = "clube" | "live"
export type DadosPecaClube = { codigo: string; nome: string; variante: string | null; preco: number | null; foto_url: string | null; catalogo?: CatalogoClube; live_em?: string | null }

export function useCriarPecaClube() {
  return useAcao(
    async (d: DadosPecaClube) => {
      const { data, error } = await supabase.from("pecas_clube").insert(d).select().single()
      if (error) throw error
      return data as PecaClube
    },
    [["clube"]],
  )
}

// Edita uma peça do Clube (código, nome, variante, preço, foto). Peças já lançadas em pedidos não mudam.
export function useAtualizarPecaClube() {
  return useAcao(
    async ({ id, ...d }: DadosPecaClube & { id: string }) => {
      const { data, error } = await supabase.from("pecas_clube").update(d).eq("id", id).select().single()
      if (error) throw error
      return data as PecaClube
    },
    [["clube"]],
  )
}

// Produtos com variantes do Clube (o "pai"). Poucos: vêm todos, e a tela junta as variantes pelo modelo_id.
export function useModelosClube(catalogo: CatalogoClube = "clube") {
  return useQuery({
    queryKey: ["clube", "modelos", catalogo],
    queryFn: async () => {
      const consulta = (comCatalogo: boolean) => {
        const q = supabase.from("clube_modelos").select("*").order("created_at", { ascending: false }).limit(1000)
        return comCatalogo ? q.eq("catalogo", catalogo) : q
      }
      let { data, error } = await consulta(true)
      if (error && semFuncao(error) && catalogo === "clube") ({ data, error } = await consulta(false))
      if (error) {
        if (semFuncao(error)) return [] as ModeloClube[] // banco ainda sem a migration: tudo como peça simples
        throw error
      }
      return data as ModeloClube[]
    },
  })
}

// Todas as variantes (ativas ou não) de um produto do Clube, para editar o produto inteiro.
export function usePecasDoModelo(modeloId: string | null) {
  return useQuery({
    queryKey: ["clube", "pecas-do-modelo", modeloId],
    enabled: !!modeloId,
    queryFn: async () => {
      const { data, error } = await supabase.from("pecas_clube").select("*").eq("modelo_id", modeloId!).eq("ativo", true).order("created_at").order("id")
      if (error) throw error
      return data as PecaClube[]
    },
  })
}

// Um item de salvar_modelo_clube: peça simples (sem "variantes" nem "id") ou produto com variantes. Tudo ou nada no banco.
export type ItemModeloClube = {
  id?: string
  codigo: string
  nome: string
  preco: number | null
  foto_url: string | null
  variante?: string | null
  ativo?: boolean
  catalogo?: CatalogoClube
  live_em?: string | null
  variantes?: { id?: string; codigo: string; variante: string; preco: number | null }[]
}
export type ResultadoModeloClube = { modelo_id: string | null; pecas: PecaClube[] }

export function useSalvarModeloClube() {
  return useAcao(
    async (itens: ItemModeloClube | ItemModeloClube[]) => {
      const { data, error } = await supabase.rpc("salvar_modelo_clube", { p: itens as unknown as Json })
      if (error) throw new Error(msgBanco(error))
      return (data ?? []) as unknown as ResultadoModeloClube[]
    },
    [["clube"]],
  )
}

export function useAtivarPecaClube() {
  return useAcao(
    async ({ id, ativo }: { id: string; ativo: boolean }) => {
      const { error } = await supabase.from("pecas_clube").update({ ativo }).eq("id", id)
      if (error) throw error
    },
    [["clube"]],
  )
}
