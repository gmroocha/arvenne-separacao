import { useRef } from "react"
import { useIsMutating, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase"
import type { Json } from "@/lib/gerado/database.types"
import { agendarAtualizacaoOperacional } from "@/lib/atualizacaoOperacional"
import { gravarPeca } from "@/lib/gravarPeca"
import { enfileirarMarca, type Destino, type RespostaLote } from "@/lib/lotePecas"
import { NOME_ETAPA, type StatusItem, type StatusPedido } from "@/lib/status"
import type { Evento, Item, NovoItem, Pedido, ResultadoBipagem } from "@/lib/tipos"
import { msg, msgBanco, type PedidoDetalhe, useAcao, TODAS, chavePedido, aplicarNoCache, type CamposPedido } from "./comum"

export type ItemPatch = Partial<
  Pick<Item, "status" | "observacao" | "conferido_em" | "etiquetado_em" | "etiqueta_previa" | "qtd_bipada" | "bipado_em" | "qtd" | "preco">
>

// Espera as gravações de peça deste pedido terminarem. Sem isso, "Ir para a próxima etapa" chegava ao
// banco antes das últimas peças marcadas (a fila grava uma por vez) e o banco recusava a etapa.
export async function esperarFilaDoPedido(qc: QueryClient, pedidoId: string, limiteMs = 60_000) {
  const fim = Date.now() + limiteMs
  while (qc.isMutating({ mutationKey: ["item", pedidoId] }) > 0 && Date.now() < fim) {
    await new Promise((r) => setTimeout(r, 100))
  }
  if (qc.isMutating({ mutationKey: ["item", pedidoId] }) > 0) {
    throw new Error("Ainda há peças sendo salvas. Aguarde antes de mudar de etapa.")
  }
}

// Muda a etapa do pedido. A tela atualiza antes do banco responder; se falhar, volta ao que era.
export function useMudarStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["status"],
    mutationFn: async ({ pedidoId, para, campos }: { pedidoId: string; para: StatusPedido; campos?: CamposPedido; silencioso?: boolean }) => {
      await esperarFilaDoPedido(qc, pedidoId)
      const { error } = await supabase.from("pedidos").update({ status: para, ...campos }).eq("id", pedidoId)
      if (error) throw error
    },
    onMutate: async ({ pedidoId, para, campos }) => {
      await qc.cancelQueries({ queryKey: chavePedido(pedidoId) })
      await qc.cancelQueries({ queryKey: ["pedidos"] })
      // Listas (esteira) também mudam na hora, para o cartão arrastado não "voltar" até o refetch.
      const listas = qc.getQueriesData({ queryKey: ["pedidos"] })
      qc.setQueriesData({ queryKey: ["pedidos"] }, (old: unknown) =>
        Array.isArray(old)
          ? old.map((p: { id: string }) => (p.id === pedidoId ? { ...p, ...campos, status: para, status_desde: new Date().toISOString() } : p))
          : old,
      )
      return { listas, anterior: aplicarNoCache(qc, pedidoId, (p) => ({ ...p, ...campos, status: para, status_desde: new Date().toISOString() })) }
    },
    onError: (e, a, ctx) => {
      if (ctx?.anterior) qc.setQueryData(chavePedido(a.pedidoId), ctx.anterior)
      ctx?.listas.forEach(([chave, dados]) => qc.setQueryData(chave, dados))
      toast.error(msg(e))
    },
    onSuccess: (_, a) => {
      if (!a.silencioso) toast.success(`Pedido movido para ${NOME_ETAPA[a.para]}`)
    },
    onSettled: (_, __, a) => {
      // Com gravações de peça ainda na fila, recarregar agora traria a peça "antiga" de volta por um
      // instante. A própria fila recarrega o pedido quando esvazia.
      if (qc.isMutating({ mutationKey: ["item", a.pedidoId] }) === 0) {
        qc.invalidateQueries({ queryKey: chavePedido(a.pedidoId) })
      }
      qc.invalidateQueries({ queryKey: ["pedidos"] })
      qc.invalidateQueries({ queryKey: ["acerto"] })
    },
  })
}


// Marca a venda como paga e soma as peças ao pedido principal (função somar_venda): a venda vira
// "somada" e as peças entram no pedido como adicionais. Devolve a promessa para a tela navegar depois.
export async function somarVenda(p: { venda: string; forma: string; valor: number; pagoEm: string }) {
  const { error } = await supabase.rpc("somar_venda", { p_venda: p.venda, p_forma: p.forma, p_valor: p.valor, p_pago_em: p.pagoEm })
  if (error) throw new Error(msgBanco(error))
}

// Soma um pedido já pago a outro (função somar_pedido, só gestor): as peças dele entram no principal como adicionais, com o
// que já foi feito; o principal volta para a etapa da peça mais atrasada. Desfazer (desfazer_soma) devolve tudo, antes da postagem.
export function useSomarPedido() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ pedido, principal }: { pedido: string; principal: string }) => {
      await Promise.all([esperarFilaDoPedido(qc, pedido), esperarFilaDoPedido(qc, principal)])
      const { error } = await supabase.rpc("somar_pedido", { p_pedido: pedido, p_principal: principal })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => toast.success("Pedido somado"),
    onError: (e) => toast.error(msg(e)),
    onSettled: () => [...TODAS, ["troca"]].forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  })
}

export function useDesfazerSoma() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ pedido }: { pedido: string }) => {
      const { error } = await supabase.rpc("desfazer_soma", { p_pedido: pedido })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => toast.success("Soma desfeita"),
    onError: (e) => toast.error(msg(e)),
    onSettled: () => [...TODAS, ["troca"]].forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  })
}

export async function atualizarPedido(pedidoId: string, campos: CamposPedido) {
  const { error } = await supabase.from("pedidos").update(campos).eq("id", pedidoId)
  if (error) throw error
}

export async function corrigirFretePedido(pedidoId: string, pagoPor: "cliente" | "arvenne", cobrado: number | null, dados: CamposPedido) {
  const { error } = await supabase.rpc("corrigir_frete_pedido", { p_pedido: pedidoId, p_pago_por: pagoPor, p_cobrado: cobrado, p_dados: dados })
  if (error) throw new Error(msgBanco(error))
}

export function useAtualizarPedido(invalidar: unknown[][] = TODAS) {
  return useAcao(({ pedidoId, campos }: { pedidoId: string; campos: CamposPedido }) => atualizarPedido(pedidoId, campos), invalidar)
}

// Versão da tela do pedido: grava campos do pedido com atualização imediata e volta atrás se falhar.
export function usePatchPedido(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["patch-pedido", pedidoId],
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: (campos: CamposPedido) => atualizarPedido(pedidoId, campos),
    onMutate: async (campos) => {
      await qc.cancelQueries({ queryKey: chavePedido(pedidoId) })
      return { anterior: aplicarNoCache(qc, pedidoId, (p) => ({ ...p, ...campos })) }
    },
    onError: (e, _, ctx) => {
      if (ctx?.anterior) qc.setQueryData(chavePedido(pedidoId), ctx.anterior)
      toast.error(msg(e))
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ["patch-pedido", pedidoId] }) <= 1) {
        qc.invalidateQueries({ queryKey: chavePedido(pedidoId) })
        qc.invalidateQueries({ queryKey: ["pedidos"] })
      }
    },
  })
}

const ESTADOS_DE_PECAS: StatusPedido[] = ["novo", "separacao", "conferencia", "bipagem"]
const ZERAR_ETAPAS = { conferido_em: null, etiquetado_em: null, etiqueta_previa: false, qtd_bipada: 0, bipado_em: null } as const

// A fila local e o Broadcast compartilham o lote por cache. Só relê após as gravações
// terminarem; 600 ms de pausa local, ou 1200 ms a partir da última notificação.
function agendarReleituraPecas(qc: QueryClient, id: string) {
  agendarAtualizacaoOperacional(qc, [id], { espera: 600 })
}

// Só progresso da peça (achei, conferida, bipada): vai em lote para marcar_pecas. O resto (falta, retirar,
// restaurar, nota, quantidade) continua indo uma a uma por alterar_item.
const CAMPOS_DE_PROGRESSO = new Set<keyof ItemPatch>(["status", "conferido_em", "etiquetado_em", "etiqueta_previa", "qtd_bipada", "bipado_em"])
function soProgresso(campos: ItemPatch): boolean {
  const chaves = Object.keys(campos) as (keyof ItemPatch)[]
  if (chaves.some((k) => !CAMPOS_DE_PROGRESSO.has(k))) return false
  return campos.status === undefined || campos.status === "pendente" || campos.status === "encontrado"
}

// Resposta do banco ao lote: grava no cache sem reler o pedido. Peça que já tem marca mais nova na fila
// fica como está (a tela dela está à frente do banco).
function aplicarRespostaLote(qc: QueryClient, pedidoId: string, r: RespostaLote, emFila: Set<string>) {
  const antes = qc.getQueryData<PedidoDetalhe>(chavePedido(pedidoId))
  qc.setQueryData<PedidoDetalhe>(chavePedido(pedidoId), (old) => {
    if (!old) return old
    const porId = new Map(r.itens.map((i) => [i.id, i]))
    return {
      ...old,
      status: r.pedido.status as StatusPedido,
      status_desde: r.pedido.status_desde,
      etapa_antes_desvio: r.pedido.etapa_antes_desvio as Pedido["etapa_antes_desvio"],
      pedido_itens: old.pedido_itens.map((i) => (porId.has(i.id) && !emFila.has(i.id) ? { ...i, ...porId.get(i.id)! } as Item : i)),
      pedido_eventos: r.eventos.length ? [...(r.eventos as Evento[]).reverse(), ...old.pedido_eventos] : old.pedido_eventos,
    }
  })
  if (antes && antes.status !== r.pedido.status) {
    // A etapa do pedido mudou: as listas e os contadores ficam desatualizados e se leem ao serem abertos.
    qc.invalidateQueries({ queryKey: ["pedidos"], refetchType: "none" })
    qc.invalidateQueries({ queryKey: ["repetidas"], refetchType: "none" })
  }
}

// Todas as ações numa peça (achei, conferida, bipada, desfazer, falta, defeito...).
// O progresso (achei, conferida, bipada) muda a tela na hora e vai em lote, a cada ~400 ms, numa única
// requisição por pedido (marcar_pecas): quem calcula a etapa do pedido é o banco, na mesma transação.
// As demais ações vão por alterar_item. Efeitos no pedido:
//  - falta/defeito leva o pedido a "avisar cliente" (o banco guarda de qual etapa);
//  - resolvidos os problemas, ele volta à etapa de origem (ou à separação, se sobra peça pendente);
//  - o pedido avança sozinho quando todas as peças terminam a etapa.
export function useAcoesItem(pedidoId: string) {
  const qc = useQueryClient()
  const chave = ["item", pedidoId]

  const destino: Destino = {
    enviar: (marcas) => supabase.rpc("marcar_pecas", { p_pedido: pedidoId, p_marcas: marcas as unknown as Json }) as PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null; status?: number }>,
    aoResponder: (r, emFila) => aplicarRespostaLote(qc, pedidoId, r, emFila),
    aoDescartar: (mensagem) => {
      toast.error(msg({ message: mensagem }))
      void qc.invalidateQueries({ queryKey: chavePedido(pedidoId) })
    },
  }

  const gravarOutros = useMutation({
    mutationKey: chave,
    meta: { preservarPecas: true },
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: async ({ itemId, campos }: { itemId: string; campos: ItemPatch }) => {
      const { error } = await gravarPeca(() => supabase.rpc("alterar_item", { p_item: itemId, p_campos: campos }))
      if (error) throw error
    },
    onError: (e, { itemId }) => {
      const item = qc.getQueryData<PedidoDetalhe>(chavePedido(pedidoId))?.pedido_itens.find((i) => i.id === itemId)
      toast.error(`${item?.sku || item?.nome || "Peça"}: ${msg(e)}`)
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: chave }) <= 1) agendarReleituraPecas(qc, pedidoId)
    },
  })

  // Com codigo (leitura do leitor) ou delta (+1/-1) a contagem parte do número que está na tela agora, não do
  // toque: com toques rápidos o botão ainda trazia a contagem antiga (V64). O resultado ("ok"/"excedente") é local.
  return (item: Item, campos: ItemPatch, codigo?: string, delta?: number): Promise<ResultadoBipagem | null> | void => {
    const atual = qc.getQueryData<PedidoDetalhe>(chavePedido(pedidoId))
    if (!atual) return
    const base = atual.pedido_itens.find((i) => i.id === item.id) ?? item
    const passo = codigo ? 1 : (delta ?? 0)
    const progresso = soProgresso(campos)
    let patch: ItemPatch = campos.status && campos.status !== "encontrado" ? { ...ZERAR_ETAPAS, ...campos } : { ...campos }
    if (progresso && "conferido_em" in campos) {
      patch = { ...patch, etiquetado_em: campos.conferido_em ?? null, ...(campos.conferido_em ? {} : { qtd_bipada: 0, bipado_em: null }) }
    }
    if (progresso && patch.qtd_bipada !== undefined) {
      patch.qtd_bipada = Math.min(base.qtd, Math.max(0, passo ? base.qtd_bipada + passo : patch.qtd_bipada))
    }
    const excedente = !!codigo && base.qtd_bipada >= base.qtd
    // Cancela uma leitura em andamento (ela traria o estado velho de volta) e grava sobre o que está no cache agora.
    void qc.cancelQueries({ queryKey: chavePedido(pedidoId) })
    if (campos.status) {
      const depois = atual.pedido_itens.map((i) => (i.id === item.id ? { ...i, ...patch } : i))
      const problemas = depois.some((i) => i.status === "falta" || i.status === "defeito")
      if (problemas && ESTADOS_DE_PECAS.includes(atual.status)) toast.info("Avise a cliente sobre a peça em falta")
    }
    // Troca direto, sem animação: a transição dos blocos (deslizar para o lugar) travava a tela (V65).
    if (!excedente) {
      qc.setQueryData<PedidoDetalhe>(chavePedido(pedidoId), (old) =>
        old ? { ...old, pedido_itens: old.pedido_itens.map((i) => (i.id === item.id ? { ...i, ...patch } : i)) } : old,
      )
    }
    if (!progresso) {
      void gravarOutros.mutateAsync({ itemId: item.id, campos: patch }).catch(() => null)
      return
    }
    if (excedente) return Promise.resolve("excedente" as ResultadoBipagem)
    if (campos.status) enfileirarMarca(qc, pedidoId, { item: item.id, campo: "status", valor: campos.status }, destino)
    if ("conferido_em" in campos) enfileirarMarca(qc, pedidoId, { item: item.id, campo: "conferida", valor: campos.conferido_em != null }, destino)
    if (patch.qtd_bipada !== undefined && !campos.status && !("conferido_em" in campos)) {
      enfileirarMarca(qc, pedidoId, { item: item.id, campo: "bipada", valor: patch.qtd_bipada, ...(codigo ? { codigo } : {}) }, destino)
    }
    return codigo ? Promise.resolve("ok" as ResultadoBipagem) : undefined
  }
}

// Recalcula a etapa do pedido pelas peças (marcar_pecas sem marcas). Cura pedido parado, por exemplo um que já
// estava com a etapa completa quando esta versão entrou no ar.
export function useRecalcularEtapa(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["recalcular", pedidoId],
    mutationFn: async () => {
      await esperarFilaDoPedido(qc, pedidoId)
      const { data, error } = await supabase.rpc("marcar_pecas", { p_pedido: pedidoId, p_marcas: [] })
      if (error) throw error
      return data as unknown as RespostaLote
    },
    onSuccess: (r) => aplicarRespostaLote(qc, pedidoId, r, new Set()),
    onError: () => void qc.invalidateQueries({ queryKey: chavePedido(pedidoId) }),
  })
}

// Falta parcial: "faltam N de M". O banco divide a linha (função marcar_falta): o resto segue na separação
// e as N em falta viram uma linha nova. Com N igual à quantidade, é a linha inteira. Como em useAcoesItem,
// a primeira peça em falta leva o pedido a "avisar cliente".
export function useMarcarFalta(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["item", pedidoId],
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: async ({ item, qtd, status = "falta" }: { item: Item; qtd: number; status?: "falta" | "defeito" }) => {
      const { error } = await supabase.rpc("marcar_falta", { p_item: item.id, p_qtd: qtd, p_status: status })
      if (error) throw error
    },
    onSuccess: () => {
      const atual = qc.getQueryData<PedidoDetalhe>(chavePedido(pedidoId))
      if (atual && ESTADOS_DE_PECAS.includes(atual.status)) {
        toast.info("Avise a cliente sobre a peça em falta")
      }
    },
    onError: (e) => toast.error(msgBanco(e)),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ["item", pedidoId] }) <= 1) {
        ;[chavePedido(pedidoId), ["pedidos"], ["troca"], ["repetidas"], ["acerto"]].forEach((queryKey) => qc.invalidateQueries({ queryKey }))
      }
    },
  })
}

// "Encontrada" numa peça em falta/troca: sai da troca ainda aberta e volta como encontrada (vai para a Conferência),
// numa transação só (função encontrar_peca). Resolvidos os problemas, o pedido sai do desvio no banco.
export function useEncontrarPeca(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["item", pedidoId],
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: async (item: Item) => {
      const { error } = await supabase.rpc("encontrar_peca", { p_item: item.id })
      if (error) throw new Error(msgBanco(error))
    },
    onError: (e) => toast.error(msg(e)),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ["item", pedidoId] }) <= 1) {
        ;[chavePedido(pedidoId), ["pedidos"], ["troca"], ["repetidas"], ["acerto"]].forEach((queryKey) => qc.invalidateQueries({ queryKey }))
      }
    },
  })
}

// Mover o pedido de etapa à mão (menu "Mover para outra etapa") e "Concluir pedido" (= mover para "enviado").
// Para frente o banco marca como feito tudo o que vem antes (e grava etapas_puladas); para trás zera o trabalho do
// destino em diante. Recusa troca em andamento, acerto pendente e peça em falta (a mensagem vem do banco).
export function useMoverEtapa(pedidoId: string, { avisar = true }: { avisar?: boolean } = {}) {
  const qc = useQueryClient()
  return useMutation({
    mutationKey: ["mover-etapa", pedidoId],
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: async ({ destino }: { destino: StatusPedido }) => {
      await esperarFilaDoPedido(qc, pedidoId)
      const { data, error } = await supabase.rpc("mover_etapa", { p_pedido: pedidoId, p_destino: destino })
      if (error) throw new Error(msgBanco(error))
      return data as string
    },
    // Com avisar=false quem chamou mostra o resultado (barra da etapa: o diálogo traz o erro e o aviso de etapa concluída).
    onSuccess: (_, a) => { if (avisar) toast.success(a.destino === "enviado" ? "Pedido concluído" : `Pedido movido para ${NOME_ETAPA[a.destino]}`) },
    onError: (e) => { if (avisar) toast.error(msg(e)) },
    onSettled: () => [...TODAS, ["troca"]].forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  })
}

// Reiniciar: zera o trabalho de uma etapa (ou de todas) para refazer, numa transação no banco
// (função reiniciar_pedido). Nada é apagado: histórico de bipagens e números digitados (nota, LR) ficam
// guardados. "Do zero" devolve o pedido ao estado original: peças que entraram por troca saem, a troca
// em andamento é cancelada e as peças removidas depois da venda voltam (as tiradas na venda não).
export function useReiniciar(pedidoId: string) {
  const qc = useQueryClient()
  return useMutation({
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: async ({ tudo, etapa }: { tudo: boolean; etapa: StatusPedido }) => {
      const { error } = await supabase.rpc("reiniciar_pedido", { p_pedido: pedidoId, p_etapa: etapa, p_tudo: tudo })
      if (error) throw error
    },
    onSuccess: (_, a) => toast.success(a.tudo ? "Pedido reiniciado" : "Etapa reiniciada"),
    onError: (e) => toast.error(msg(e)),
    onSettled: () => [...TODAS, ["troca"]].forEach((queryKey) => qc.invalidateQueries({ queryKey })),
  })
}

export function useAtualizarItem() {
  return useAcao(
    async ({ itemId, campos }: { itemId: string; campos: { qtd?: number; preco?: number | null; status?: StatusItem } }) => {
      const { error } = await supabase.from("pedido_itens").update(campos).eq("id", itemId)
      if (error) throw error
    },
    TODAS,
  )
}

// Venda (WhatsApp): qtd, preço e remover mudam na tela na hora; o banco grava em fila.
// O total continua vindo do banco (v_pedidos) e atualiza quando a fila esvazia.
// Depois de gravar na venda, só os valores (v_pedidos, calculados no banco) voltam: as peças já estão certas no
// cache. Uma leitura em vez de três (pedido, peças e histórico); o histórico chega pelo tempo real.
const leiturasTotais = new WeakMap<QueryClient, Map<string, number>>()
export async function atualizarTotaisVenda(qc: QueryClient, pedidoId: string) {
  let leituras = leiturasTotais.get(qc)
  if (!leituras) { leituras = new Map(); leiturasTotais.set(qc, leituras) }
  const versao = (leituras.get(pedidoId) ?? 0) + 1
  leituras.set(pedidoId, versao)
  // Uma tentativa: em falha, o cache é recarregado e o pagamento oferece "Tentar recalcular".
  const { data, error } = await supabase.from("v_pedidos").select("*").eq("id", pedidoId).single().retry(false)
  if (error || !data) {
    if (leituras.get(pedidoId) === versao) void qc.invalidateQueries({ queryKey: chavePedido(pedidoId) })
    return null
  }
  // Uma leitura anterior de Cartão não pode sobrescrever a resposta mais nova de Pix no resumo.
  if (leituras.get(pedidoId) === versao)
    qc.setQueryData<PedidoDetalhe>(chavePedido(pedidoId), (p) => (p ? { ...p, ...(data as Pedido) } : p))
  return data as Pedido
}

// Quantas gravações da venda ainda estão a caminho (peças ou campos): o total mostra "recalculando".
export const useRecalculandoVenda = (pedidoId: string) =>
  useIsMutating({ predicate: (m) => ["item-venda", "autosave"].includes(String(m.options.mutationKey?.[0])) && m.options.mutationKey?.[1] === pedidoId }) > 0

export function useAcoesItemVenda(pedidoId: string) {
  const qc = useQueryClient()
  const chave = ["item-venda", pedidoId]
  // Última versão pedida de cada peça: cliques seguidos no "+" entram na fila, mas só o último vai ao banco.
  const versao = useRef(new Map<string, number>())
  const gravar = useMutation({
    mutationKey: chave,
    scope: { id: `pedido-${pedidoId}` },
    mutationFn: async ({ itemId, campos, v }: { itemId: string; campos: ItemPatch; v: number }) => {
      if (versao.current.get(itemId) !== v) return
      const { error } = await supabase.from("pedido_itens").update(campos).eq("id", itemId)
      if (error) throw error
    },
    onMutate: async ({ itemId, campos }) => {
      await qc.cancelQueries({ queryKey: chavePedido(pedidoId) })
      return {
        anterior: aplicarNoCache(qc, pedidoId, (p) => ({
          ...p,
          pedido_itens: p.pedido_itens.map((i) => (i.id === itemId ? { ...i, ...campos } : i)),
        })),
      }
    },
    onError: (e, _, ctx) => {
      if (ctx?.anterior) qc.setQueryData(chavePedido(pedidoId), ctx.anterior)
      toast.error(msg(e))
      qc.invalidateQueries({ queryKey: chavePedido(pedidoId) })
    },
    onSettled: async () => {
      if (qc.isMutating({ mutationKey: chave }) <= 1) {
        qc.invalidateQueries({ queryKey: ["pedidos"] })
        await atualizarTotaisVenda(qc, pedidoId)
      }
    },
  })
  return (itemId: string, campos: ItemPatch) => {
    // Campos acumulados da peça: a gravação que vale leva tudo o que mudou nela desde a última.
    const v = (versao.current.get(itemId) ?? 0) + 1
    versao.current.set(itemId, v)
    const acumulado = { ...(acumulados.get(`${pedidoId}:${itemId}`) ?? {}), ...campos }
    acumulados.set(`${pedidoId}:${itemId}`, acumulado)
    gravar.mutate(
      { itemId, campos: acumulado, v },
      { onSettled: () => versao.current.get(itemId) === v && acumulados.delete(`${pedidoId}:${itemId}`) },
    )
  }
}
const acumulados = new Map<string, ItemPatch>()

// Com somar (só na venda), peça já no pedido ganha quantidade em vez de uma linha nova.
// A ordem das linhas e a soma são feitas no banco (função adicionar_itens), numa transação.
const linhasDosItens = (itens: NovoItem[]) => itens.map((i) => ({
  origem: i.origem,
  shopify_variant_id: i.shopify_variant_id,
  peca_clube_id: i.peca_clube_id,
  sku: i.sku,
  nome: i.nome,
  variante: i.variante,
  foto_url: i.foto_url,
  qtd: i.qtd,
  preco: i.preco,
  ...(i.entrada ? { entrada: i.entrada } : {}),
}))

// V06: uma chamada grava as substitutas e o acerto ou desfaz tudo.
export function useSubstituirItem() {
  return useAcao(
    async ({ itemId, itens }: { itemId: string; itens: NovoItem[] }) => {
      const { error } = await supabase.rpc("substituir_item", { p_item: itemId, p_itens: linhasDosItens(itens) })
      if (error) throw new Error(msgBanco(error))
    },
    [...TODAS, ["troca"]],
  )
}

export function useAdicionarItens() {
  return useAcao(
    async ({ pedidoId, itens, somar, jaEncontradas }: { pedidoId: string; itens: NovoItem[]; somar?: boolean; jaEncontradas?: boolean }) => {
      if (!itens.length) return
      const linhas = linhasDosItens(itens)
      // Peças pendentes de antes: não podem virar "encontrado" junto com as novas.
      let antes = new Set<string>()
      if (jaEncontradas) {
        const { data, error: e0 } = await supabase.from("pedido_itens").select("id").eq("pedido_id", pedidoId).eq("status", "pendente")
        if (e0) throw e0
        antes = new Set((data ?? []).map((r) => r.id as string))
      }
      const { error } = await supabase.rpc("adicionar_itens", { p_pedido: pedidoId, p_itens: linhas, p_somar: !!somar })
      if (error) throw error
      // Peça que entra depois da separação (conferência, etiquetagem, bipagem) já vale como encontrada:
      // as etapas só listam e contam peças encontradas. Peça nova nasce "pendente".
      if (jaEncontradas) {
        const { data, error: e1 } = await supabase.from("pedido_itens").select("id").eq("pedido_id", pedidoId).eq("status", "pendente")
        if (e1) throw e1
        const novas = (data ?? []).map((r) => r.id as string).filter((id) => !antes.has(id))
        if (novas.length) {
          const { error: e2 } = await supabase.from("pedido_itens").update({ status: "encontrado" }).in("id", novas)
          if (e2) throw e2
        }
      }
    },
    TODAS,
  )
}

export async function registrarNota(pedidoId: string, texto: string) {
  const { data: u } = await supabase.auth.getUser()
  const { error } = await supabase.from("pedido_eventos").insert({ pedido_id: pedidoId, tipo: "nota", texto, usuario_email: u.user?.email ?? null })
  if (error) throw error
}

export function useAdicionarNota() {
  return useAcao(({ pedidoId, texto }: { pedidoId: string; texto: string }) => registrarNota(pedidoId, texto), [["pedido"]])
}

export function useCriarVenda() {
  return useAcao(
    async () => {
      const { data, error } = await supabase.rpc("criar_venda", { p: {} })
      if (error) throw error
      return (data as { id: string; numero: string }[])[0]
    },
    TODAS,
  )
}

// Venda nova em aberto com a mesma cliente, frete, desconto e peças (o banco copia; nada de pagamento).
// Funções simples (sem hook): o menu de clique direito existe em cada cartão das listas.
export async function duplicarVenda(pedidoId: string) {
  const { data, error } = await supabase.rpc("duplicar_venda", { p_pedido: pedidoId })
  if (error) throw error
  return (data as { id: string; numero: string }[])[0]
}

// Some de todas as telas; o banco guarda os dados e confere se pode (não paga ou no Arquivo, sem troca).
export async function excluirPedido(pedidoId: string) {
  const { error } = await supabase.rpc("excluir_pedido", { p_pedido: pedidoId })
  if (error) throw error
}

// codigo (só na bipagem): leitura do leitor; o banco confere que é o SKU da peça. O resultado é decidido na tela.
export type AcaoItem = (item: Item, campos: ItemPatch, codigo?: string, delta?: number) => Promise<ResultadoBipagem | null> | void
