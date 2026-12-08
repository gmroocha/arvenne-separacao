import type { ReactNode } from "react"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

export type Opcao = { valor: string; rotulo?: ReactNode; nome?: string }

const ITEM =
  "h-11 min-w-11 flex-none rounded-lg px-3.5 data-[state=on]:border-primary! data-[state=on]:bg-primary! data-[state=on]:text-primary-foreground! lg:h-9"

// Chips de escolha (ToggleGroup do shadcn): `multiplo` marca vários; senão marca um (tocar de novo desmarca).
// `colunas` deixa todos com a mesma largura numa grade; sem ele os chips quebram de linha.
export function Chips({ rotulo, opcoes, valor, aoMudar, colunas, compacto, className }: {
  rotulo: string
  opcoes: Opcao[]
  valor: string | string[]
  aoMudar: (v: string | string[]) => void
  colunas?: 2 | 3 | 4 | 5 | 6 | 8
  compacto?: boolean // filtros: chips mais baixos
  className?: string
}) {
  const grade = colunas ? { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5", 6: "grid-cols-6", 8: "grid-cols-8" }[colunas] : null
  const denso = (colunas ?? 0) >= 6 // letras e números soltos: sem folga lateral, para caberem 8 por linha
  const cls = cn("w-full flex-wrap justify-start", grade && `grid ${grade}`, denso && "gap-1", className)
  const itens = opcoes.map((o) => (
    <ToggleGroupItem key={o.valor} value={o.valor} aria-label={o.nome ?? (typeof o.rotulo === "string" ? o.rotulo : o.valor)} className={cn(ITEM, compacto && "h-9 px-3 text-xs", grade && "w-full px-2", denso && "min-w-0 px-0")}>
      {o.rotulo ?? o.valor}
    </ToggleGroupItem>
  ))
  return Array.isArray(valor) ? (
    <ToggleGroup type="multiple" variant="outline" aria-label={rotulo} className={cls} value={valor} onValueChange={aoMudar}>{itens}</ToggleGroup>
  ) : (
    <ToggleGroup type="single" variant="outline" aria-label={rotulo} className={cls} value={valor} onValueChange={(v) => aoMudar(v)}>{itens}</ToggleGroup>
  )
}
