import type { ReactNode } from "react"
import { CircleX } from "lucide-react"
import { Button } from "@/components/ui/button"

// Aviso vermelho curto do campo Código (Bling e Olist): ícone, uma frase e, se couber, uma ação à direita.
export function AvisoCodigo({ children, acao }: { children: ReactNode; acao?: { rotulo: string; aoClicar: () => void } }) {
  return (
    <div role="alert" className="flex items-center gap-2 rounded-lg border-[1.5px] border-destructive px-3 py-2 text-sm text-destructive">
      <CircleX className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      {acao && <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={acao.aoClicar}>{acao.rotulo}</Button>}
    </div>
  )
}

export const Cod = ({ c }: { c: string }) => <span className="font-mono font-semibold">{c}</span>
