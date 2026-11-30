import type { ReactNode } from "react"
import { Check, Copy, TriangleAlert } from "lucide-react"
import { LinhaPeca } from "@/components/comum/Peca"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { PecaNota, ValoresNota as Valores } from "@/lib/api"
import { copiar } from "@/lib/copiar"
import { reais, reaisTexto } from "@/lib/formato"
import { cn } from "@/lib/utils"

// Valor como o Bling aceita colar: só números e vírgula (1115,16).
const paraColar = (v: number) => reaisTexto(v).replace(/\./g, "")

const MOTIVO = { credito: "Reembolso", troca: "Trocada", desistiu: "Desistiu", outro: "Retirada" } as const

// Uma linha "rótulo ........ valor": a régua pontilhada liga os dois, como num extrato.
function Linha({ rotulo, valor, sinal, fraco, forte }: { rotulo: ReactNode; valor: number; sinal?: "-" | "+"; fraco?: boolean; forte?: boolean }) {
  return (
    <div className={cn("flex items-baseline gap-2 text-sm", fraco && "text-muted-foreground", forte && "font-semibold text-foreground")}>
      <span className="shrink-0">{rotulo}</span>
      <span aria-hidden className="min-w-4 flex-1 translate-y-[-0.25em] border-b border-dotted border-border" />
      <span className="shrink-0 tabular-nums">
        {sinal === "-" && "− "}
        {sinal === "+" && "+ "}
        {reais(valor)}
      </span>
    </div>
  )
}

// Um passo do caminho do pedido: número na bolinha, título e conteúdo; a linha vertical liga os passos.
function Etapa({ n, titulo, detalhe, ultimo, children }: { n: number; titulo: string; detalhe?: string; ultimo?: boolean; children: ReactNode }) {
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!ultimo && <span aria-hidden className="absolute top-6 bottom-0 left-2.5 w-px bg-border" />}
      <span className="relative mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-[11px] font-medium text-muted-foreground tabular-nums ring-1 ring-border">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="text-sm font-medium">{titulo}</span>
          {detalhe && <span className="text-xs text-muted-foreground">{detalhe}</span>}
        </div>
        {children}
      </div>
    </li>
  )
}

const pecas = (n: number) => `${n} ${n === 1 ? "peça" : "peças"}`

function ListaPecas({ itens, sinal, motivo }: { itens: (PecaNota & { motivo?: keyof typeof MOTIVO; saiu_depois?: boolean })[]; sinal: "-" | "+"; motivo?: boolean }) {
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {itens.map((p, i) => (
        <li key={`${p.sku}-${i}`} className="px-2 py-1.5">
          <LinhaPeca item={{ ...p, observacao: null }} tamanho="sm" semBorda semNome emLinha esmaecida={sinal === "-" || p.saiu_depois}>
            <span className="flex flex-col items-end gap-0.5">
              <span className="text-sm tabular-nums">
                {sinal === "-" ? "− " : "+ "}
                {reais(p.valor)}
              </span>
              {p.saiu_depois && (
                <Badge variant="outline" className="h-5 px-1.5 text-[11px]">
                  Saiu depois
                </Badge>
              )}
              {motivo && p.motivo && (
                <Badge variant="outline" className="h-5 px-1.5 text-[11px]">
                  {MOTIVO[p.motivo]}
                </Badge>
              )}
            </span>
          </LinhaPeca>
        </li>
      ))}
    </ul>
  )
}

// Os 4 campos do Bling, na mesma ordem da tela "Cálculo do imposto", cada um com Copiar.
function CampoBling({ rotulo, valor, ajuda, total }: { rotulo: string; valor: number; ajuda?: string; total?: boolean }) {
  return (
    <div className={cn("flex min-h-12 items-center gap-2 py-1.5", total ? "border-t-2 border-foreground/80 pt-2.5" : "border-b border-dashed last:border-b-0")}>
      <div className="min-w-0 flex-1">
        <div className={cn("text-xs", total ? "font-medium text-foreground" : "text-muted-foreground")}>{rotulo}</div>
        {ajuda && <div className="text-[11px] leading-tight text-muted-foreground">{ajuda}</div>}
      </div>
      <span className={cn("tabular-nums", total ? "text-xl font-semibold tracking-tight" : "text-base font-medium")}>{reais(valor)}</span>
      <Button variant="ghost" size="icon-toque" className="-mr-2 shrink-0" aria-label={`Copiar ${rotulo}`} onClick={() => copiar(paraColar(valor), `${rotulo} copiado`)}>
        <Copy />
      </Button>
    </div>
  )
}

export default function ValoresNota({ valores }: { valores: Valores }) {
  const { nota, original, saiu, entrou, partes, suspeitas } = valores
  const naoBate = suspeitas.length > 0 || Math.abs(valores.diferenca) >= 0.01
  const freteAjuda = nota.frete_pago_por === "arvenne" ? "A Arvenne paga: vai zero" : nota.frete_pago_por === "cliente" ? "Pago pela cliente" : undefined

  const bling = (
    <section aria-label="Valores para o Bling" className="rounded-xl bg-muted/40 px-3 pt-2 pb-3 ring-1 ring-foreground/10">
      <div className="flex items-baseline justify-between gap-2 pb-1">
        <span className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Cálculo do imposto · Bling</span>
        <span className="text-xs text-muted-foreground tabular-nums">{pecas(nota.qtd_pecas)}</span>
      </div>
      <CampoBling rotulo="Total Produtos" valor={nota.produtos} ajuda="Peças a preço cheio" />
      <CampoBling rotulo="Valor do Frete" valor={nota.frete} ajuda={freteAjuda} />
      <CampoBling rotulo="Desconto" valor={nota.desconto} ajuda="Todo o desconto do pedido" />
      <CampoBling rotulo="Total da Nota" valor={nota.total} total />
      <p className={cn("mt-2 flex items-center gap-1.5 text-xs tabular-nums", naoBate ? "text-muted-foreground" : "text-success")}>
        {!naoBate && <Check className="size-3.5 shrink-0" />}
        <span>
          {reaisTexto(nota.produtos)} + {reaisTexto(nota.frete)} − {reaisTexto(nota.desconto)} = {reaisTexto(nota.total)}
        </span>
      </p>
    </section>
  )

  const acerto =
    valores.pago != null && valores.acerto != null && Math.abs(valores.acerto) >= 0.01 ? (
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="warning" className="tabular-nums">
          {valores.acerto < 0 ? `A devolver ${reais(-valores.acerto)}` : `Falta receber ${reais(valores.acerto)}`}
        </Badge>
        <span>
          A cliente pagou {reais(valores.pago)}. A nota sai com o valor final.
        </span>
      </p>
    ) : null

  const aviso = naoBate && (
    <Alert variant="warning">
      <TriangleAlert />
      <AlertTitle>Confira antes de emitir: os valores não batem</AlertTitle>
      <AlertDescription>
        {Math.abs(valores.diferenca) >= 0.01 && (
          <p>
            As peças do pacote valem {reais(Math.abs(valores.diferenca))} {valores.diferenca > 0 ? "a mais" : "a menos"} do que foi cobrado da cliente.
          </p>
        )}
        {suspeitas.length > 0 && <p>{suspeitas.length === 1 ? "Esta peça saiu numa troca, mas continua no pacote:" : "Estas peças saíram numa troca, mas continuam no pacote:"}</p>}
      </AlertDescription>
      {suspeitas.length > 0 && (
        <ul className="col-span-2 mt-2 flex flex-col gap-1.5">
          {suspeitas.map((p, i) => (
            <li key={`${p.sku}-${i}`}>
              <LinhaPeca item={p} tamanho="sm" semNome emLinha className="bg-card text-foreground" />
            </li>
          ))}
        </ul>
      )}
    </Alert>
  )

  // Sem mudança depois do pagamento: só os campos do Bling.
  if (!original) {
    return (
      <div className="flex flex-col gap-3">
        {aviso}
        {bling}
        {acerto}
      </div>
    )
  }

  let n = 1
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">Como chegamos nos valores</h3>
      {aviso}
      <ol aria-label="Como chegamos nos valores da nota" className="flex flex-col">
        <Etapa n={n++} titulo="Pedido pago" detalhe={pecas(original.qtd_pecas)}>
          <div className="flex flex-col gap-1">
            <Linha rotulo="Peças (preço cheio)" valor={original.produtos} />
            <Linha rotulo="Desconto" valor={original.desconto} sinal="-" fraco />
            <Linha rotulo="Frete" valor={original.frete} fraco />
            <Linha rotulo="Pago" valor={original.total} forte />
          </div>
        </Etapa>
        {saiu.length > 0 && (
          <Etapa n={n++} titulo="Saíram depois" detalhe={pecas(valores.saiu_qtd)}>
            <ListaPecas itens={saiu} sinal="-" motivo />
            <Linha rotulo="Total que saiu (preço cheio)" valor={valores.saiu_total} sinal="-" fraco />
          </Etapa>
        )}
        {entrou.length > 0 && (
          <Etapa n={n++} titulo="Entraram" detalhe={pecas(valores.entrou_qtd)}>
            <ListaPecas itens={entrou} sinal="+" />
            <Linha rotulo="Total que entrou (preço cheio)" valor={valores.entrou_total} sinal="+" fraco />
          </Etapa>
        )}
        {partes.length > 0 && (
          <Etapa n={n++} titulo="Vendas somadas" detalhe={`${partes.length} ${partes.length === 1 ? "venda" : "vendas"}`}>
            <div className="flex flex-col gap-1">
              {partes.map((p) => (
                <Linha key={p.numero} rotulo={`${p.numero} · ${pecas(p.qtd_pecas)}`} valor={p.valor} sinal="+" />
              ))}
            </div>
          </Etapa>
        )}
        <Etapa n={n++} titulo="Vai na nota" ultimo>
          {bling}
          {acerto}
        </Etapa>
      </ol>
    </div>
  )
}
