import type { ReactNode } from "react"
import { useSombraRolagem } from "@/hooks/use-sombra-rolagem"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

export type Opcao = { valor: string; rotulo?: ReactNode; nome?: string; desabilitada?: boolean }

const ITEM =
  "h-11 min-w-11 flex-none rounded-lg px-3.5 data-[state=on]:border-primary! data-[state=on]:bg-primary! data-[state=on]:text-primary-foreground! lg:h-9"

// Chips de escolha (ToggleGroup do shadcn): `multiplo` marca vários; senão marca um (tocar de novo desmarca).
// `colunas` deixa todos com a mesma largura numa grade; sem ele os chips quebram de linha. `linhas` = rolagem lateral: os chips
// enchem essa quantidade de linhas e o resto passa para o lado (arrastar).
export function Chips({ rotulo, opcoes, valor, aoMudar, colunas, linhas, quebraNoPc, compacto, className }: {
  rotulo: string
  opcoes: Opcao[]
  valor: string | string[]
  aoMudar: (v: string | string[]) => void
  colunas?: 2 | 3 | 4 | 5 | 6 | 8
  linhas?: 1 | 2 | 3
  quebraNoPc?: boolean // com `linhas`: a partir de lg os chips quebram de linha em vez de rolar para o lado
  compacto?: boolean // filtros: chips mais baixos
  className?: string
}) {
  const { aoMontar, style: sombra } = useSombraRolagem<HTMLDivElement>()
  const grade = colunas ? { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5", 6: "grid-cols-6", 8: "grid-cols-8" }[colunas] : null
  const denso = (colunas ?? 0) >= 6 // letras e números soltos: sem folga lateral, para caberem 8 por linha
  const rolagem = linhas ? cn("grid auto-cols-max grid-flow-col overflow-x-auto overscroll-x-contain pb-2 snap-x sem-barra", quebraNoPc && "lg:flex lg:flex-wrap lg:overflow-visible lg:pb-0", { 1: "grid-rows-1", 2: "grid-rows-2", 3: "grid-rows-3" }[linhas]) : null
  const cls = cn("w-full flex-wrap justify-start gap-2", grade && `grid ${grade}`, rolagem, denso && "gap-1.5", className)
  const itens = opcoes.map((o) => (
    <ToggleGroupItem key={o.valor} value={o.valor} disabled={o.desabilitada} aria-label={o.nome ?? (typeof o.rotulo === "string" ? o.rotulo : o.valor)} className={cn(ITEM, compacto && "h-9 px-3 text-xs", grade && "w-full px-2", linhas && "snap-start", denso && "min-w-0 px-0")}>
      {o.rotulo ?? o.valor}
    </ToggleGroupItem>
  ))
  return Array.isArray(valor) ? (
    <ToggleGroup ref={aoMontar} style={linhas ? sombra : undefined} type="multiple" variant="outline" aria-label={rotulo} className={cls} value={valor} onValueChange={aoMudar}>{itens}</ToggleGroup>
  ) : (
    <ToggleGroup ref={aoMontar} style={linhas ? sombra : undefined} type="single" variant="outline" aria-label={rotulo} className={cls} value={valor} onValueChange={(v) => aoMudar(v)}>{itens}</ToggleGroup>
  )
}
