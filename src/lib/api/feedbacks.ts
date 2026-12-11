import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import type { Feedback } from "@/lib/tipos"
import { useAcao } from "./comum"

// Feedbacks da equipe (página /feedbacks): guardados e visíveis a todos.
export function useFeedbacks() {
  return useQuery({
    queryKey: ["feedbacks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("feedbacks")
        .select("*, pedidos(numero, cliente_nome, origem), peca:pedido_itens!feedbacks_item_id_fkey(nome, variante, foto_url)")
        .order("created_at", { ascending: false })
        .limit(500)
      if (error) throw error
      return data as Feedback[]
    },
  })
}

// Feedbacks ainda em aberto, só a contagem (selo da barra lateral).
export function useContagemFeedbacksAbertos() {
  return useQuery({
    queryKey: ["feedbacks", "contagem"],
    queryFn: async () => {
      const { count, error } = await supabase.from("feedbacks").select("id", { count: "exact", head: true }).is("resolvido_em", null)
      if (error) throw error
      return count ?? 0
    },
  })
}

// Nota da peça (ex.: "peça de montagem: temos, falta montar"). Vazio apaga; o banco guarda o histórico.
export function useAnotarItem() {
  return useAcao(
    async ({ itemId, nota }: { itemId: string; nota: string }) => {
      const { error } = await supabase.rpc("anotar_item", { p_item: itemId, p_nota: nota })
      if (error) throw error
    },
    [["pedido"], ["pedidos"]],
    (_r, { nota }) => toast.success(nota.trim() ? "Nota guardada" : "Nota apagada"),
  )
}

export function useEnviarFeedback() {
  return useAcao(
    async (d: { texto: string; pagina: string; pedido_id: string | null; item_id?: string; sku?: string | null }) => {
      const { error } = await supabase.from("feedbacks").insert(d)
      if (error) throw error
    },
    [["feedbacks"]],
    () => toast.success("Feedback guardado. Obrigado!"),
  )
}

export function useResolverFeedback() {
  return useAcao(
    async ({ id, resolvido }: { id: string; resolvido: boolean }) => {
      const { error } = await supabase.from("feedbacks").update({ resolvido_em: resolvido ? new Date().toISOString() : null }).eq("id", id)
      if (error) throw error
    },
    [["feedbacks"]],
  )
}
