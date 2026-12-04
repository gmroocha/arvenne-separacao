import { useState } from "react"
import { toast } from "sonner"
import { CircleCheck, Search, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { blingAdicionar, blingVerPedido, useBlingPedidos, type Conferencia, type Gerado, type LinhaPedidoLr, type PedidoExistente } from "@/lib/bling"
import { quando, reais } from "@/lib/formato"

type Alvo = { numero?: string; blingId?: number }
type Props = {
  aberto: boolean
  aoFechar: () => void
  itens: LinhaPedidoLr[] // as peças conferidas, com o preço que a pessoa está vendo
  lembrar: { sku: string; codigo: string }[]
  pedidoId?: string
  jaGerado: Conferencia["ja_gerado"]
  aoAdicionar: (r: Gerado) => void
}

// "Adicionar a pedido existente": escolhe um pedido de venda que já está no Bling da LR (dos últimos do app ou pelo número)
// e soma as peças conferidas nele. Quem sabe se o pedido pode mudar e quanto fica é a função; a tela só exibe.
export default function AdicionarAPedido({ aberto, aoFechar, itens, lembrar, pedidoId, jaGerado, aoAdicionar }: Props) {
  const recentes = useBlingPedidos(undefined, 15)
  const [numero, setNumero] = useState("")
  const [alvo, setAlvo] = useState<Alvo | null>(null)
  const [vendo, setVendo] = useState<PedidoExistente | null>(null)
  const [ocupado, setOcupado] = useState<"ver" | "adicionar" | null>(null)
  const [repetir, setRepetir] = useState(false)

  // Fechar volta tudo ao começo (o componente também sai de cena quando o pedido é adicionado).
  const fechar = () => {
    setNumero("")
    setAlvo(null)
    setVendo(null)
    setRepetir(false)
    aoFechar()
  }

  async function ver(a: Alvo) {
    setOcupado("ver")
    try {
      const r = await blingVerPedido({ ...a, itens, pedidoId })
      setAlvo(a)
      setVendo(r)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível falar com o Bling.")
    } finally {
      setOcupado(null)
    }
  }

  async function adicionar() {
    if (!alvo) return
    setOcupado("adicionar")
    try {
      const r = await blingAdicionar({ ...alvo, itens, lembrar, pedidoId, confirmarRepetido: repetir })
      toast.success(`Peças adicionadas ao pedido nº ${r.numero}`)
      for (const a of r.avisos ?? []) toast.warning(a)
      aoAdicionar(r)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível adicionar ao pedido.")
    } finally {
      setOcupado(null)
    }
  }

  const buscar = () => {
    const n = numero.trim()
    if (!/^\d{1,12}$/.test(n)) return toast.error("Digite o número do pedido no Bling (só números).")
    void ver({ numero: n })
  }

  const entram = vendo?.itens_depois.filter((i) => i.antes === null || i.antes !== i.qtd) ?? []

  return (
    <>
      <Dialog open={aberto && !vendo} onOpenChange={(a) => !a && !ocupado && fechar()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adicionar a qual pedido?</DialogTitle>
            <DialogDescription>Escolha um dos últimos pedidos ou digite o número do pedido de venda no Bling da LR.</DialogDescription>
          </DialogHeader>
          <div className="flex max-h-[42svh] flex-col gap-2 overflow-y-auto">
            {recentes.isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : !recentes.data?.length ? (
              <p className="text-sm text-muted-foreground">Nenhum pedido gerado pelo app ainda. Digite o número abaixo.</p>
            ) : (
              <ul className="flex flex-col gap-2" aria-label="Últimos pedidos do Bling">
                {recentes.data.map((p) => (
                  <li key={p.id}>
                    <Button
                      variant="outline"
                      className="h-auto w-full flex-col items-stretch gap-0.5 py-2 text-left font-normal whitespace-normal"
                      disabled={!!ocupado}
                      aria-label={`Escolher o pedido nº ${p.bling_numero ?? p.bling_id}`}
                      onClick={() => void ver({ blingId: p.bling_id })}
                    >
                      <span className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold tabular-nums">Nº {p.bling_numero ?? p.bling_id}</span>
                        <span className="text-xs text-muted-foreground">{quando(p.criado_em)}</span>
                      </span>
                      <span className="line-clamp-2 text-sm break-words text-muted-foreground">{(p.itens ?? []).map((i) => `${i.codigo} ×${i.qtd}`).join(", ")}</span>
                      <span className="text-sm font-medium tabular-nums">{reais(p.total)}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => { e.preventDefault(); buscar() }}
          >
            <label htmlFor="numero-pedido-bling" className="text-sm font-medium">Ou digite o nº do pedido no Bling</label>
            <div className="flex gap-2">
              <Input
                id="numero-pedido-bling"
                className="h-11 min-w-0 flex-1 tabular-nums lg:h-9"
                inputMode="numeric"
                aria-label="Número do pedido no Bling"
                placeholder="Ex.: 1234"
                value={numero}
                disabled={!!ocupado}
                onChange={(e) => setNumero(e.target.value.replace(/\D/g, ""))}
              />
              <Button type="submit" size="toque" disabled={!numero.trim() || !!ocupado}>
                {ocupado === "ver" ? <Spinner /> : <Search />} Buscar
              </Button>
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" size="toque" disabled={!!ocupado} onClick={fechar}>Cancelar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={aberto && !!vendo} onOpenChange={(a) => !a && !ocupado && fechar()}>
        <DialogContent className="sm:max-w-md">
          {vendo && (
            <>
              <DialogHeader>
                <DialogTitle>Adicionar ao pedido nº {vendo.numero}?</DialogTitle>
                <DialogDescription>Confira antes de enviar para a LR.</DialogDescription>
              </DialogHeader>
              <div className="flex max-h-[52svh] flex-col gap-3 overflow-y-auto">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Cliente</dt>
                  <dd className="min-w-0 font-medium break-words">{vendo.contato_nome || "—"}</dd>
                  <dt className="text-muted-foreground">Situação</dt>
                  <dd className="font-medium">{vendo.situacao}</dd>
                  {vendo.pode_alterar && (
                    <>
                      <dt className="text-muted-foreground">Total depois</dt>
                      <dd className="font-medium tabular-nums">{reais(vendo.total_depois)}</dd>
                    </>
                  )}
                </dl>
                {!vendo.pode_alterar && (
                  <Alert variant="destructive" aria-label="Pedido que não pode mudar">
                    <TriangleAlert />
                    <AlertTitle>Este pedido não pode receber peças</AlertTitle>
                    <AlertDescription>{vendo.motivo}</AlertDescription>
                  </Alert>
                )}
                {vendo.cliente_diferente && (
                  <Alert variant="warning" aria-label="Cliente diferente">
                    <TriangleAlert />
                    <AlertTitle>Cliente diferente</AlertTitle>
                    <AlertDescription>Este pedido é de {vendo.contato_nome}, não da Arvenne escolhida. Pode seguir se for isso mesmo.</AlertDescription>
                  </Alert>
                )}
                <section className="flex flex-col gap-1" aria-label="Peças que já estão no pedido">
                  <h3 className="text-xs font-medium text-muted-foreground">Já está no pedido</h3>
                  {vendo.itens_atuais.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhuma peça.</p>
                  ) : (
                    <ul className="flex flex-col text-sm">
                      {vendo.itens_atuais.map((i, n) => (
                        <li key={n} className="flex items-baseline justify-between gap-2 border-b py-1 last:border-b-0">
                          <span className="min-w-0 font-mono break-all">{i.codigo}</span>
                          <span className="shrink-0 tabular-nums">×{i.qtd}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section className="flex flex-col gap-1" aria-label="Peças que vão entrar">
                  <h3 className="text-xs font-medium text-muted-foreground">Vão entrar</h3>
                  <ul className="flex flex-col text-sm">
                    {entram.map((i, n) => (
                      <li key={n} className="flex items-baseline justify-between gap-2 border-b py-1 last:border-b-0">
                        <span className="min-w-0 font-mono break-all">{i.codigo}</span>
                        <span className="flex shrink-0 items-center gap-1 font-medium tabular-nums">
                          {i.antes === null ? <>novo ×{i.qtd}</> : <>{i.antes} → {i.qtd}</>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
                {jaGerado && (
                  <label className="flex cursor-pointer items-start gap-2 text-sm">
                    <Checkbox className="mt-0.5" checked={repetir} onCheckedChange={(c) => setRepetir(c === true)} aria-label="Adicionar mesmo assim" />
                    <span>Este pedido já foi gerado no Bling (nº {jaGerado.numero ?? jaGerado.bling_id}). Adicionar mesmo assim.</span>
                  </label>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" size="toque" disabled={!!ocupado} onClick={() => { setVendo(null); setRepetir(false) }}>Voltar</Button>
                <Button size="toque" disabled={!!ocupado || !vendo.pode_alterar || (!!jaGerado && !repetir)} onClick={adicionar}>
                  {ocupado === "adicionar" ? <Spinner /> : <CircleCheck />} Adicionar agora
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
