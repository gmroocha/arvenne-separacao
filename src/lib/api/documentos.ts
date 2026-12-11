import { useMemo } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import { intervaloListas } from "@/lib/tempoReal"
import { consultaLimitada } from "@/lib/consultaLimitada"
import type { PecaRepetida, Romaneio } from "@/lib/tipos"
import { semFuncao } from "./comum"

// Valores da nota fiscal, passo a passo (função valores_nota): os 4 campos do Bling, o pedido como foi pago, o que
// saiu e entrou depois e o aviso quando as peças do pacote não batem com o que foi cobrado. A tela só exibe.
export type PecaNota = { sku: string | null; nome: string; variante: string | null; foto_url: string | null; qtd: number; valor: number; texto?: string | null }
export type ValoresNota = {
  nota: { qtd_pecas: number; produtos: number; frete: number; desconto: number; total: number; frete_pago_por: string | null }
  original: { qtd_pecas: number; produtos: number; frete: number; desconto: number; total: number } | null
  saiu: (PecaNota & { motivo: "credito" | "troca" | "desistiu" | "outro" })[]
  saiu_qtd: number
  saiu_total: number
  entrou: (PecaNota & { saiu_depois: boolean })[]
  entrou_qtd: number
  entrou_total: number
  partes: { numero: string; qtd_pecas: number; valor: number }[]
  pago: number | null
  acerto: number | null
  diferenca: number
  suspeitas: PecaNota[]
}

export function useValoresNota(pedidoId: string) {
  return useQuery({
    // Debaixo de ["pedido", id]: o tempo real e as gravações do pedido já releem.
    queryKey: ["pedido", pedidoId, "valores-nota"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("valores_nota", { p_pedido: pedidoId })
      if (error) {
        if (semFuncao(error)) return { semBanco: true as const }
        throw error
      }
      return { semBanco: false as const, valores: data as unknown as ValoresNota | null }
    },
  })
}

export function useRomaneio(token: string | undefined) {
  return useQuery({
    queryKey: ["romaneio", token],
    enabled: !!token,
    refetchInterval: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("romaneio_publico", { p_token: token! })
      if (error?.code === "22P02") return null // link com token malformado
      if (error) throw error
      return (data as Romaneio | null) ?? null
    },
  })
}

// Peças repetidas entre os pedidos escolhidos (null = todos em Novo/Separação). Contagens e prazo vêm do banco.
// avancadas: soma os pedidos que já passaram da separação (nunca os concluídos) e as peças já encontradas.
export function useRepetidas(selecao: string[] | null = null, habilitado = true, avancadas = false) {
  return useQuery({
    queryKey: ["repetidas", "lista", selecao, avancadas],
    enabled: habilitado,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase
        // p_avancadas só vai quando ligado: a tela de sempre não depende da migration nova.
        .rpc("pecas_repetidas", avancadas ? { p_pedidos: selecao, p_avancadas: true } : { p_pedidos: selecao })
        .order("qtd_pedidos", { ascending: false })
      if (error) throw error
      return data as PecaRepetida[]
    },
  })
}

// Contagem das peças em vários pedidos, só para o selo da barra lateral (não carrega as linhas).
// No máximo uma leitura a cada 30 s por aparelho (mesmo limitador do selo de pedidos).
export function useContagemRepetidas() {
  const qc = useQueryClient()
  const chave = ["repetidas", "contagem"]
  const limitada = useMemo(
    () => consultaLimitada(
      30_000,
      async () => {
        // Só a contagem (função leve): a view completa calcula o prazo de cada peça.
        const { data, error } = await supabase.rpc("contagem_repetidas")
        if (error) throw error
        return data ?? 0
      },
      () => qc.getQueryData<number>(chave),
      () => { void qc.invalidateQueries({ queryKey: chave }) },
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc],
  )
  // Selo da barra lateral: não precisa voltar a cada peça marcada.
  return useQuery({ queryKey: chave, staleTime: 60_000, refetchInterval: intervaloListas, queryFn: limitada })
}
