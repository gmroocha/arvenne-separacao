import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import type { Evento, Item, Pedido } from "@/lib/tipos"

const msgCrua = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message ?? "Erro inesperado")
// Tempo limite do banco (57014) vira um aviso compreensível; o resto segue a mensagem do banco.
export const msg = (e: unknown) =>
  /statement timeout/i.test(msgCrua(e)) ? "O banco demorou para responder e nada foi gravado. Tente de novo." : msgCrua(e)

// Banco ainda sem a migration de uma função/tabela nova: mensagem clara em vez do erro cru.
export const semFuncao = (e: unknown) => /could not find the function|could not find the table|does not exist|schema cache|relationship/i.test(`${msg(e)} ${(e as { details?: string })?.details ?? ""}`)
export const msgBanco = (e: unknown) => (semFuncao(e) ? "Atualize o banco para usar esta função" : msg(e))

export type PedidoLista = Pedido
export type PedidoDetalhe = Pedido & { pedido_itens: Item[]; pedido_eventos: Evento[] }


// Tamanho máximo das listas de uma fase; ao bater, a tela avisa que pode haver mais.
export const LIMITE_LISTA = 300

// Listas de uma fase, lidas de v_pedidos (o banco calcula total, prazo e contagens).
// Busca por número, cliente ou telefone feita no banco (V34): acha pedidos além dos primeiros da lista.
export function filtroBuscaPedidos(busca: string): string | null {
  const t = busca.trim().replace(/[%,()]/g, " ").trim()
  if (!t) return null
  const d = t.replace(/\D/g, "")
  return [`numero.ilike.%${t}%`, `cliente_nome.ilike.%${t}%`, `cliente_telefone.ilike.%${t}%`, d.length >= 3 ? `cliente_telefone.ilike.%${d}%` : null]
    .filter(Boolean)
    .join(",")
}


export function useAcao<A, R = unknown>(fn: (a: A) => Promise<R>, invalidar: unknown[][], aoConcluir?: (r: R, a: A) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, a) => {
      invalidar.forEach((queryKey) => qc.invalidateQueries({ queryKey }))
      aoConcluir?.(r, a)
    },
    onError: (e) => toast.error(msg(e)),
  })
}

export const TODAS = [["pedidos"], ["pedido"], ["repetidas"], ["acerto"]]


export const chavePedido = (id: string) => ["pedido", id]

// Troca o pedido em cache na hora e devolve o estado anterior, para desfazer se o banco recusar.
export function aplicarNoCache(qc: QueryClient, id: string, mudar: (p: PedidoDetalhe) => PedidoDetalhe) {
  const anterior = qc.getQueryData<PedidoDetalhe>(chavePedido(id))
  if (anterior) qc.setQueryData<PedidoDetalhe>(chavePedido(id), mudar(anterior))
  return anterior
}


// Atualiza campos do pedido (sem toast): usado pelo salvamento automático e pelas ações das telas.
export type CamposPedido = Partial<
  Pick<
    Pedido,
    | "cliente_id" | "cliente_nome" | "cliente_telefone" | "cliente_email" | "cliente_cpf" | "cliente_razao_social" | "cliente_ie"
    | "entrega_cep" | "entrega_logradouro" | "entrega_numero" | "entrega_complemento"
    | "entrega_bairro" | "entrega_cidade" | "entrega_uf"
    | "desconto_tipo" | "desconto_valor" | "cupom"
    | "frete_tipo" | "frete_pago_por" | "frete_cobrado" | "frete_custo"
    | "forma_pagamento" | "valor_pago" | "pago_em" | "data_compra" | "somar_em"
    | "status" | "rastreio" | "observacoes"
    | "nf_numero" | "nf_chave" | "nf_emitida_em" | "frete_gerado_em" | "frete_peso_g" | "frete_servico" | "rastreio_url"
    | "pedido_fornecedor_numero" | "pedido_fornecedor_em" | "embalado_em" | "postado_em" | "rastreio_enviado_em"
  >
> & {
  entregue_em?: string | null // quando a cliente recebeu (só na página Concluídos)
  pago_em_estimado?: boolean // false quando a equipe corrige a data do pagamento (a Shopify não sobrescreve)
}

