import type { ParteSomada } from "@/lib/tipos"

// "Venda" (somada pela venda do WhatsApp) ou "Pedido" (somado por "Somar a outro pedido"): é como a parte se chama na tela.
export const rotuloParte = (p: Pick<ParteSomada, "pedido_somado">) => (p.pedido_somado ? "Pedido" : "Venda")

// A parte (pedido somado) pode ser desfeita pelo gestor, antes da postagem; vendas somadas pelo fluxo antigo não.
export const podeDesfazer = (p: Pick<ParteSomada, "pedido_somado">, gestor?: boolean) => gestor === true && p.pedido_somado === true
