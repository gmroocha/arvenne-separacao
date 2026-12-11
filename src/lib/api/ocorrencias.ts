import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import type { Ocorrencia } from "@/lib/ocorrencias"
import type { Item } from "@/lib/tipos"
import { msg, semFuncao, msgBanco, TODAS } from "./comum"
import { esperarFilaDoPedido } from "./acoesPedido"

// ---------------------------------------------------------------------------
// Ocorrências (Fase 3): erro na bipagem, falta indevida e problema na entrega. Quem faz o quê vem do banco
// (autor_da_etapa, responsavel_sugerido); a tela só mostra e envia. Banco sem a migration: listas vazias.
// ---------------------------------------------------------------------------
export function useOcorrencias(pedidoId: string | undefined, ativo = true) {
  return useQuery({
    queryKey: ["ocorrencias", pedidoId],
    enabled: !!pedidoId && ativo,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from("v_ocorrencias").select("*").eq("pedido_id", pedidoId!).order("created_at", { ascending: false }).abortSignal(signal)
      if (error) {
        if (semFuncao(error)) return [] as Ocorrencia[]
        throw error
      }
      return data as unknown as Ocorrencia[]
    },
  })
}

// Erro achado na Bipagem: a peça volta para a Separação e o pedido volta sozinho para lá (função registrar_erro_bipagem).
export function useRegistrarErroBipagem(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["erro-peca", pedidoId],
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: async ({ item, motivo, obs, responsavel }: { item: Item; motivo: string; obs?: string; responsavel: string | null }) => {
      await esperarFilaDoPedido(qc, pedidoId) // as marcas de bipagem a caminho chegam antes
      const { error } = await supabase.rpc("registrar_erro_bipagem", { p_item: item.id, p_motivo: motivo, p_obs: obs?.trim() || null, p_responsavel: responsavel })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => toast.success("Erro registrado. A peça voltou para a Separação."),
    onError: (e) => toast.error(msg(e)),
    onSettled: () => [...TODAS, ["troca"], ["ocorrencias", pedidoId]].forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  })
}

// Quem provavelmente fez a etapa (sugestão, sempre editável). Sem a função no banco, nada.
export function useResponsavelSugerido(pedidoId: string | undefined, etapa: string | null, itemId: string | null, ativo = true) {
  return useQuery({
    queryKey: ["ocorrencias", "sugerido", pedidoId, etapa, itemId],
    enabled: !!pedidoId && !!etapa && ativo,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("responsavel_sugerido", { p_pedido: pedidoId!, p_etapa: etapa!, p_item: itemId })
      if (error) {
        if (semFuncao(error)) return null
        throw error
      }
      return (data as string | null) ?? null
    },
  })
}

export function useRegistrarProblemaEntrega(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { motivo: string; etapa: string | null; responsavel: string | null; item: string | null; obs?: string }) => {
      const { error } = await supabase.rpc("registrar_problema_entrega", {
        p_pedido: pedidoId, p_motivo: a.motivo, p_etapa: a.etapa, p_responsavel: a.responsavel, p_item: a.item, p_obs: a.obs?.trim() || null,
      })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => toast.success("Problema registrado"),
    onError: (e) => toast.error(msg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ocorrencias", pedidoId] }),
  })
}

export function useAnularOcorrencia(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("anular_ocorrencia", { p_id: id })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => toast.success("Ocorrência anulada"),
    onError: (e) => toast.error(msg(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ocorrencias", pedidoId] }),
  })
}
