import { useMemo } from "react"
import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import { intervaloListas } from "@/lib/tempoReal"
import { consultaLimitada } from "@/lib/consultaLimitada"
import { STATUS_DA_FASE, type StatusPedido } from "@/lib/status"
import type { Evento, Item, PedidoOperacao, Pedido } from "@/lib/tipos"
import { semFuncao, type PedidoDetalhe, LIMITE_LISTA, filtroBuscaPedidos, type CamposPedido } from "./comum"

export function usePedidosFase(fase: "venda", busca = "") {
  const filtro = filtroBuscaPedidos(busca)
  return useQuery({
    queryKey: ["pedidos", fase, filtro ?? ""],
    refetchInterval: intervaloListas,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from("v_pedidos").select("*").in("status", STATUS_DA_FASE[fase]).limit(LIMITE_LISTA)
      if (filtro) q = q.or(filtro)
      q = q.order("pedido_em", { ascending: false })
      const { data, error } = await q
      if (error) throw error
      return data as Pedido[]
    },
  })
}

// A esteira lê somente progresso, prazo, responsáveis e regras operacionais.
export function usePedidosExpedicao(busca = "") {
  const filtro = filtroBuscaPedidos(busca)
  return useQuery({
    queryKey: ["pedidos", "expedicao", filtro ?? ""],
    // Lista mais lida do app: com o canal ao vivo, só a reserva de 5 min (o aviso do banco já atualiza na hora). Ler a cada
    // 60 s fixos em 6 aparelhos sobrecarregou o banco gratuito em 19/11/2026 (V115). O tempo na etapa anda na tela sozinho;
    // a cor do termômetro pode atrasar até 5 min.
    refetchInterval: intervaloListas,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      let q = supabase.from("v_pedidos_operacao").select("*")
        .in("status", STATUS_DA_FASE.expedicao).order("prazo", { ascending: true, nullsFirst: false }).limit(LIMITE_LISTA)
      if (filtro) q = q.or(filtro)
      const { data, error } = await q.abortSignal(signal)
      if (error) throw error
      return data as PedidoOperacao[]
    },
  })
}

// Quantos pedidos do WhatsApp já postados esperam a mensagem de rastreio (etapa "Enviar rastreio"): selo da barra lateral.
// Só a contagem direto da tabela (a RLS esconde o que a pessoa não vê): a view da operação calcula acerto, regras e
// termômetro de cada pedido e era lida a cada aviso do tempo real só para contar.
export function usePendentesRastreio() {
  return useQuery({
    queryKey: ["pedidos", "rastreio"],
    refetchInterval: intervaloListas,
    queryFn: async ({ signal }) => {
      const { count, error } = await supabase
        .from("pedidos")
        .select("id", { count: "exact", head: true })
        .eq("status", "enviar_rastreio")
        .neq("origem", "shopify")
        .abortSignal(signal)
      if (error) throw error
      return count ?? 0
    },
  })
}

export function useArquivo(busca: string, limite: number) {
  return useQuery({
    queryKey: ["pedidos", "arquivo", busca, limite],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase
        .from("v_pedidos")
        .select("*")
        // Concluídos (status enviado) têm página própria; somadas ficam dentro do pedido principal (V72).
        .in("status", ["cancelado", "perdida"])
        .order("status_desde", { ascending: false })
        .limit(limite)
      const filtro = filtroBuscaPedidos(busca)
      if (filtro) q = q.or(filtro)
      const { data, error } = await q
      if (error) throw error
      return data as Pedido[]
    },
  })
}

// Pedidos concluídos (status "enviado"): a caminho ou entregues. Leitura direta da tabela: a página só
// precisa de cliente, rastreio e datas (nada financeiro).
const COLUNAS_CONCLUIDO = "id, numero, origem, cliente_nome, cliente_telefone, rastreio, rastreio_url, rastreio_enviado_em, postado_em, entregue_em, status_desde, shopify_url, entrega_cidade, entrega_uf" as const
export type PedidoConcluido = {
  id: string; numero: string; origem: "shopify" | "whatsapp"; cliente_nome: string | null; cliente_telefone: string | null
  rastreio: string | null; rastreio_url: string | null; rastreio_enviado_em: string | null; postado_em: string | null
  entregue_em: string | null; status_desde: string; shopify_url: string | null
  entrega_cidade: string | null; entrega_uf: string | null
}
export function useConcluidos(busca: string) {
  const filtro = filtroBuscaPedidos(busca)
  return useQuery({
    queryKey: ["pedidos", "concluidos", filtro ?? ""],
    refetchInterval: intervaloListas,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      let q = supabase.from("pedidos").select(COLUNAS_CONCLUIDO).eq("status", "enviado").order("status_desde", { ascending: false }).limit(LIMITE_LISTA)
      if (filtro) q = q.or(filtro)
      const { data, error } = await q.abortSignal(signal)
      if (error) throw error
      return data as unknown as PedidoConcluido[]
    },
  })
}

// Contagens da barra lateral: vendas em aberto e pedidos da expedição atrasados. No máximo uma leitura a cada 15 s por
// aparelho (toda gravação de pedido invalida a lista; o selo se atualiza no fim do prazo).
export function useContagens() {
  const qc = useQueryClient()
  const chave = ["pedidos", "contagem"]
  const limitada = useMemo(
    () => consultaLimitada(
      15_000,
      async () => {
        const { data, error } = await supabase.rpc("contagens_pedidos")
        if (error) throw error
        return data as { emAberto: number; atrasados: number }
      },
      () => qc.getQueryData<{ emAberto: number; atrasados: number }>(chave),
      () => { void qc.invalidateQueries({ queryKey: chave }) },
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qc],
  )
  return useQuery({ queryKey: chave, refetchInterval: intervaloListas, queryFn: limitada })
}

// Pedidos da expedição (ainda não enviados) para "Somar a um pedido": por número ou nome da cliente.
// Lista para somar: o que o cartão mostra e o que passa para a venda (cliente e endereço). Sem prazo/etapas/acerto.
const COLUNAS_SOMAR =
  "id, numero, status, qtd_pecas, qtd_linhas, fotos, pedido_em, cliente_id, cliente_nome, cliente_telefone, cliente_email, cliente_cpf, cliente_razao_social, cliente_ie, entrega_cep, entrega_logradouro, entrega_numero, entrega_complemento, entrega_bairro, entrega_cidade, entrega_uf" as const

// `parado`: só pedidos que ainda não foram postados (a soma de um pedido a outro só vale antes da postagem); `exceto`: o próprio pedido.
export function useBuscaPedidosParaSomar(busca: string, ativo: boolean, { parado = false, exceto }: { parado?: boolean; exceto?: string } = {}) {
  return useQuery({
    queryKey: ["pedidos", "somar", busca, parado, exceto ?? null],
    enabled: ativo,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // Só as colunas da lista: a v_pedidos inteira (prazo, etapas, acerto) custa ~4× mais no banco.
      let q = supabase
        .from("v_pedidos")
        .select(COLUNAS_SOMAR)
        .in("status", parado ? STATUS_DA_FASE.expedicao.filter((e) => e !== "enviar_rastreio") : STATUS_DA_FASE.expedicao)
        .order("pedido_em", { ascending: false })
        .limit(20)
      if (exceto) q = q.neq("id", exceto)
      const t = busca.trim().replace(/[%,()]/g, " ")
      if (t) q = q.or(`numero.ilike.%${t}%,cliente_nome.ilike.%${t}%`)
      const { data, error } = await q
      if (error) throw error
      return data as unknown as Pedido[] // só as colunas acima (as que a tela de somar usa)
    },
  })
}

// O pedido a somar com as mesmas colunas da lista (diálogo "Somar a outro pedido").
export function usePedidoParaSomar(id: string | null | undefined, ativo: boolean) {
  return useQuery({
    queryKey: ["pedido", "para-somar", id],
    enabled: !!id && ativo,
    queryFn: async () => {
      const { data, error } = await supabase.from("v_pedidos").select(COLUNAS_SOMAR).eq("id", id!).single()
      if (error) throw error
      return data as unknown as Pedido
    },
  })
}

// Número e cliente de um pedido (faixa "Vai somar ao pedido ...").
export function usePedidoResumo(id: string | null | undefined) {
  return useQuery({
    queryKey: ["pedido", "resumo", id],
    enabled: !!id,
    queryFn: async () => {
      const { data, error } = await supabase.from("v_pedidos").select("id, numero, cliente_nome, status").eq("id", id!).single()
      if (error) throw error
      return data as Pick<Pedido, "id" | "numero" | "cliente_nome" | "status">
    },
  })
}

// Mudança de etapa ainda a caminho do banco para este pedido (a mais recente), ou nada.
function etapaPendente(qc: QueryClient, pedidoId: string) {
  const m = qc
    .getMutationCache()
    .findAll({ mutationKey: ["status"], status: "pending" })
    .filter((x) => (x.state.variables as { pedidoId?: string } | undefined)?.pedidoId === pedidoId)
    .at(-1)
  return m?.state.variables as { para: StatusPedido; campos?: CamposPedido } | undefined
}

export function usePedido(id: string | undefined) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: ["pedido", id],
    enabled: !!id,
    // Pedido que saiu da vista (foi para outra etapa e outra responsável) não volta a aparecer por insistir.
    retry: (vezes, e) => (e as { code?: string })?.code !== "PGRST116" && vezes < 3,
    queryFn: async ({ signal }) => {
      // Um refoco/reconexão durante a fila não pode apagar as peças já marcadas na tela.
      // Ao esvaziar, a fila agenda uma única leitura do estado confirmado.
      const atual = qc.getQueryData<PedidoDetalhe>(["pedido", id])
      if (atual && qc.isMutating({ mutationKey: ["item", id], predicate: (m) => m.options.meta?.preservarPecas === true }) > 0) return atual
      const [p, i, e] = await Promise.all([
        supabase.from("v_pedidos").select("*").eq("id", id!).abortSignal(signal).single(),
        supabase.from("pedido_itens").select("*").eq("pedido_id", id!).order("ordem").abortSignal(signal),
        supabase.from("pedido_eventos").select("*").eq("pedido_id", id!).order("created_at", { ascending: false }).abortSignal(signal),
      ])
      if (p.error) throw p.error
      if (i.error) throw i.error
      if (e.error) throw e.error
      const detalhe = { ...(p.data as Pedido), pedido_itens: i.data as Item[], pedido_eventos: e.data as Evento[] } as PedidoDetalhe
      // V60: leitura feita antes de a nova etapa chegar ao banco traria a etapa antiga por cima da que a
      // pessoa acabou de confirmar (a tela "voltava"). Enquanto a mudança está a caminho, vale a nova;
      // quando ela termina, o pedido é lido de novo do banco.
      const pendente = etapaPendente(qc, id!)
      return pendente ? { ...detalhe, ...pendente.campos, status: pendente.para } : detalhe
    },
  })
}

// Detalhe de um pedido concluído (Sheet de Concluídos): peças e quantas linhas o pedido tem (contagem do banco, v_pedidos).
// Quem fez cada etapa vem de quem_fez_etapas. Nada financeiro.
export type DetalheConcluido = {
  linhas: number
  itens: Pick<Item, "id" | "sku" | "nome" | "variante" | "foto_url" | "qtd" | "status" | "ordem" | "separado_por" | "conferido_por" | "bipado_por">[]
}
export function useDetalheConcluido(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ["pedido", "concluido", pedidoId],
    enabled: !!pedidoId,
    queryFn: async ({ signal }) => {
      const [p, i0] = await Promise.all([
        supabase.from("v_pedidos").select("qtd_linhas").eq("id", pedidoId!).abortSignal(signal).single(),
        supabase.from("pedido_itens").select("id, sku, nome, variante, foto_url, qtd, status, ordem, separado_por, conferido_por, bipado_por").eq("pedido_id", pedidoId!).neq("status", "removido").order("ordem").abortSignal(signal),
      ])
      // Banco sem a migration da Fase 3 (colunas *_por): lê as peças sem elas.
      const i = i0.error?.code === "42703"
        ? await supabase.from("pedido_itens").select("id, sku, nome, variante, foto_url, qtd, status, ordem").eq("pedido_id", pedidoId!).neq("status", "removido").order("ordem").abortSignal(signal)
        : i0
      if (p.error) throw p.error
      if (i.error) throw i.error
      return { linhas: (p.data as { qtd_linhas: number }).qtd_linhas, itens: i.data as unknown as DetalheConcluido["itens"] } satisfies DetalheConcluido
    },
  })
}

// Quem fez cada etapa do pedido e quando saiu dela (função quem_fez_etapas, que usa a mesma regra de responsavel_sugerido).
// Banco sem a função: lista vazia.
export type QuemFezEtapa = { etapa: string; ordem: number; membro_id: string | null; nome: string | null; concluida_em: string | null }
export function useQuemFezEtapas(pedidoId: string | undefined) {
  return useQuery({
    queryKey: ["pedido", "quem-fez", pedidoId],
    enabled: !!pedidoId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("quem_fez_etapas", { p_pedido: pedidoId! })
      if (error) {
        if (semFuncao(error)) return [] as QuemFezEtapa[]
        throw error
      }
      return data as unknown as QuemFezEtapa[]
    },
  })
}
