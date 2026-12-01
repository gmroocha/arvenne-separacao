import { useState } from "react"
import { Package } from "lucide-react"
import { CampoBusca } from "@/components/comum/CampoBusca"
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { useBuscaPedidosParaSomar } from "@/lib/api"
import { NOME_ETAPA } from "@/lib/status"
import type { Pedido } from "@/lib/tipos"
import { useDebounce } from "@/lib/useDebounce"

type Props = {
  aoEscolher: (p: Pedido) => void
  // Só pedidos que ainda não foram postados (somar um pedido a outro).
  parado?: boolean
  // O próprio pedido não aparece na lista.
  exceto?: string
}

// Busca (número ou cliente) e lista dos pedidos em andamento. Serve à venda ("Somar a um pedido") e ao pedido ("Somar a outro pedido").
export default function ListaPedidosParaSomar({ aoEscolher, parado, exceto }: Props) {
  const [busca, setBusca] = useState("")
  const termo = useDebounce(busca.trim(), 300)
  const { data, isFetching } = useBuscaPedidosParaSomar(termo, true, { parado, exceto })

  return (
    <div className="flex flex-col gap-3 pt-2">
      <CampoBusca valor={busca} aoMudar={setBusca} placeholder="Número ou cliente" carregando={isFetching} autoFocus />
      <div className="flex flex-col gap-1">
        {data && data.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">Nenhum pedido em andamento encontrado.</p>}
        {data?.map((p) => (
          <Item key={p.id} asChild size="xs">
            <button type="button" className="text-left" onClick={() => aoEscolher(p)}>
              <ItemMedia variant="image">{p.fotos?.[0] ? <img src={p.fotos[0]} alt="" loading="lazy" /> : <Package />}</ItemMedia>
              <ItemContent className="gap-0">
                <ItemTitle>
                  {p.numero.replace(/^#/, "")} · {p.cliente_nome ?? "Sem nome"}
                </ItemTitle>
                <ItemDescription>
                  {NOME_ETAPA[p.status]} · {p.qtd_pecas} {p.qtd_pecas === 1 ? "peça" : "peças"}
                </ItemDescription>
              </ItemContent>
            </button>
          </Item>
        ))}
      </div>
    </div>
  )
}
