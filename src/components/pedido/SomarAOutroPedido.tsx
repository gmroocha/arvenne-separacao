import { useState } from "react"
import { useNavigate } from "react-router"
import { ArrowDown, Package, TriangleAlert } from "lucide-react"
import RespDialog from "@/components/RespDialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import ListaPedidosParaSomar from "@/components/venda/ListaPedidosParaSomar"
import { usePedidoParaSomar, useSomarPedido } from "@/lib/api"
import { NOME_ETAPA } from "@/lib/status"
import type { Pedido } from "@/lib/tipos"

type Props = { pedidoId: string; aberto: boolean; aoMudar: (aberto: boolean) => void }

const soDigitos = (v?: string | null) => (v ?? "").replace(/\D/g, "")
const normal = (v?: string | null) => (v ?? "").trim().toLowerCase()
const pecas = (n: number) => `${n} ${n === 1 ? "peça" : "peças"}`
const numeroDe = (p: Pedido) => p.numero.replace(/^#/, "")

function Resumo({ rotulo, p }: { rotulo: string; p: Pedido }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
      <Package className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{rotulo}</p>
        <p className="truncate text-sm font-semibold">
          {numeroDe(p)} · {p.cliente_nome ?? "Sem nome"}
        </p>
        <p className="text-xs text-muted-foreground">
          {NOME_ETAPA[p.status]} · {pecas(p.qtd_pecas)}
        </p>
      </div>
    </div>
  )
}

// "Somar a outro pedido" (só gestor): este pedido, já pago, vira parte de outro. Escolhe o principal na lista e confirma vendo os dois.
export default function SomarAOutroPedido({ pedidoId, aberto, aoMudar }: Props) {
  const navegar = useNavigate()
  const [principal, setPrincipal] = useState<Pedido | null>(null)
  const este = usePedidoParaSomar(pedidoId, aberto)
  const somar = useSomarPedido()
  const fechar = (a: boolean) => {
    aoMudar(a)
    if (!a) setPrincipal(null)
  }
  const diferente =
    este.data && principal
      ? normal(este.data.cliente_nome) !== normal(principal.cliente_nome) || (!!soDigitos(este.data.entrega_cep) && !!soDigitos(principal.entrega_cep) && soDigitos(este.data.entrega_cep) !== soDigitos(principal.entrega_cep))
      : false

  return (
    <RespDialog
      aberto={aberto}
      aoMudar={fechar}
      titulo={principal ? "Somar a este pedido?" : "Somar a outro pedido"}
      descricao={principal ? undefined : "Escolha o pedido que fica como principal. Este pedido vira parte dele e vão no mesmo pacote."}
    >
      {!principal ? (
        <ListaPedidosParaSomar parado exceto={pedidoId} aoEscolher={setPrincipal} />
      ) : (
        <div className="flex flex-col gap-3 pt-2">
          {este.data && <Resumo rotulo="Este pedido (vira parte)" p={este.data} />}
          <ArrowDown className="mx-auto size-4 text-muted-foreground" aria-hidden />
          <Resumo rotulo="Pedido principal" p={principal} />
          {diferente && (
            <Alert variant="warning">
              <TriangleAlert />
              <AlertDescription>O nome da cliente ou o CEP não é o mesmo nos dois pedidos. Confira antes de somar: tudo vai para o endereço do principal.</AlertDescription>
            </Alert>
          )}
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
            <li>As peças deste pedido entram no principal como peças adicionais, com o que já foi feito nelas.</li>
            <li>O principal volta para a etapa da peça mais atrasada. Nota fiscal e frete que ele já tinha são desfeitos.</li>
            <li>Este pedido vai para o Arquivo como "somado". Dá para desfazer antes da postagem.</li>
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="xl" onClick={() => setPrincipal(null)} disabled={somar.isPending}>
              Escolher outro
            </Button>
            <Button
              size="xl"
              disabled={somar.isPending || !este.data}
              onClick={() =>
                somar.mutate(
                  { pedido: pedidoId, principal: principal.id },
                  {
                    onSuccess: () => {
                      fechar(false)
                      navegar(`/pedidos/${principal.id}`)
                    },
                  },
                )
              }
            >
              Somar pedidos
            </Button>
          </div>
        </div>
      )}
    </RespDialog>
  )
}
