import { useEffect, useState, type ReactNode } from "react"
import { useIsMobile } from "@/hooks/use-mobile"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"

// Área realmente visível (com o teclado aberto ela encolhe): o diálogo se centraliza nela, não na tela inteira.
function useAreaVisivel(ativo: boolean): { topo: number; altura: number } | null {
  const [area, setArea] = useState<{ topo: number; altura: number } | null>(null)
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null
    if (!ativo || !vv) return
    const ler = () => setArea({ topo: vv.offsetTop, altura: vv.height })
    ler()
    vv.addEventListener("resize", ler)
    vv.addEventListener("scroll", ler)
    return () => { vv.removeEventListener("resize", ler); vv.removeEventListener("scroll", ler) }
  }, [ativo])
  return ativo ? area : null
}

type Props = {
  aberto: boolean
  aoMudar: (aberto: boolean) => void
  titulo: string
  descricao?: string
  // Só a largura (PC: sm:max-w-6xl; celular: gaveta mais alta). A rolagem continua do diálogo.
  largo?: boolean
  // Largura média (PC: sm:max-w-2xl), para leitura em coluna como o histórico; no celular, gaveta alta.
  medio?: boolean
  // O conteúdo cuida da própria rolagem (ex.: TrocaDialog): sem rolagem/respiro extra do diálogo.
  rolagemPropria?: boolean
  // Tem campo de texto. No celular a gaveta de baixo se perdia com o teclado (a gaveta nasce fora da tela, o foco
  // arrastava a página e a altura era recalculada): aqui vira uma janela centralizada na área visível (acima do teclado).
  teclado?: boolean
  children: ReactNode
}

// Dialog no PC, Drawer (gaveta de baixo) no celular.
export default function RespDialog({ aberto, aoMudar, titulo, descricao, largo, medio, rolagemPropria, teclado, children }: Props) {
  const celular = useIsMobile()
  const area = useAreaVisivel(celular && !!teclado && aberto)
  if (celular && teclado)
    return (
      <Dialog open={aberto} onOpenChange={aoMudar}>
        <DialogContent
          data-teclado
          className="-translate-y-1/2 overflow-x-hidden overflow-y-auto"
          style={area ? { top: area.topo + area.altura / 2, maxHeight: area.altura - 24 } : { top: "50%", maxHeight: "calc(100dvh - 1.5rem)" }}
        >
          <DialogHeader className="pr-8">
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription className={descricao ? undefined : "sr-only"}>{descricao ?? titulo}</DialogDescription>
          </DialogHeader>
          {children}
        </DialogContent>
      </Dialog>
    )
  if (celular)
    return (
      <Drawer open={aberto} onOpenChange={aoMudar}>
        <DrawerContent
          className={
            // Rolagem própria (TrocaDialog): altura fixa, para a gaveta não crescer/encolher ao trocar de aba.
            rolagemPropria
              ? "data-[vaul-drawer-direction=bottom]:h-[94svh] data-[vaul-drawer-direction=bottom]:max-h-[94svh]"
              : largo || medio
                ? "data-[vaul-drawer-direction=bottom]:max-h-[94svh]"
                : undefined
          }
        >
          <DrawerHeader className="text-left">
            <DrawerTitle>{titulo}</DrawerTitle>
            <DrawerDescription className={descricao ? undefined : "sr-only"}>{descricao ?? titulo}</DrawerDescription>
          </DrawerHeader>
          {/* min-h-0 + flex-1: a rolagem fica aqui dentro (sem isso o conteúdo vaza por baixo da gaveta). */}
          <div className={`min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 ${rolagemPropria ? "[scrollbar-gutter:stable]" : "pb-6"}`}>{children}</div>
        </DrawerContent>
      </Drawer>
    )
  return (
    <Dialog open={aberto} onOpenChange={aoMudar}>
      <DialogContent className={`max-h-[94svh] overflow-x-hidden ${rolagemPropria ? "overflow-y-hidden" : "overflow-y-auto"} ${largo ? "sm:max-w-6xl" : medio ? "sm:max-w-2xl" : "sm:max-w-lg"}`}>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription className={descricao ? undefined : "sr-only"}>{descricao ?? titulo}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
