import { useEffect, type ReactNode } from "react"
import { useArrastarComMouse } from "@/hooks/use-arrastar-mouse"
import { useSombraRolagem } from "@/hooks/use-sombra-rolagem"
import { cn } from "@/lib/utils"

type Props = {
  children: ReactNode
  className?: string
  /** Muda quando a etapa ativa muda: a faixa rola para centralizá-la. */
  chave?: string | number | null
}

// Faixa horizontal sem barra de rolagem. Um degradê suave nas bordas (hook useSombraRolagem) mostra que há mais conteúdo,
// em vez de cortar o último item. A etapa ativa (aria-current ou aria-pressed) fica centralizada. No PC dá para
// arrastar com o mouse (clique segurado).
export default function FaixaRolavel({ children, className, chave }: Props) {
  const { aoMontar, el, style, rola } = useSombraRolagem<HTMLDivElement>()
  const arrastar = useArrastarComMouse()

  useEffect(() => {
    el
      ?.querySelector<HTMLElement>('[aria-current="step"], [aria-pressed="true"]')
      ?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" })
  }, [chave, el])

  return (
    <div ref={aoMontar} style={style} className={cn("sem-barra overflow-x-auto", rola && "cursor-grab", className)} {...arrastar}>
      {children}
    </div>
  )
}
