import { useState } from "react"
import { Chips, type Opcao } from "@/components/cadastro/Chips"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

const alfabetica = (lista: string[]) => [...lista].sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }))
const ROTULOS: Record<string, string> = { "Pedra natural": "Naturais", "Sintéticas": "Sintéticas", "Pérola": "Pérolas" }

// Pedras por grupo: um seletor segmentado (Naturais, Sintéticas, Pérolas) e só as pedras do grupo escolhido, como chips.
// Cada opção mostra quantas pedras do grupo estão marcadas. Abre no grupo que já tem pedra marcada, senão no primeiro. As pedras vêm em
// ordem alfabética, em 3 linhas com rolagem lateral (pedido do Gustavo, 08/12/2026).
export default function SeletorPedras({ grupos, marcadas, aoMudar, opcao }: {
  grupos: { grupo: string; pedras: string[] }[]
  marcadas: string[]
  aoMudar: (pedrasDoGrupo: string[], novas: string[]) => void // troca as marcadas daquele grupo
  opcao: (nome: string) => Opcao
}) {
  const [escolhido, setEscolhido] = useState<string | null>(null)
  if (grupos.length === 0) return null
  const doGrupo = (g: { pedras: string[] }) => marcadas.filter((p) => g.pedras.includes(p))
  const atual = grupos.find((g) => g.grupo === escolhido) ?? grupos.find((g) => doGrupo(g).length > 0) ?? grupos[0]
  return (
    <div className="flex flex-col gap-3">
      <ToggleGroup type="single" variant="outline" spacing={0} aria-label="Grupo de pedras" className="w-full" value={atual.grupo} onValueChange={(v) => v && setEscolhido(v)}>
        {grupos.map((g) => {
          const n = doGrupo(g).length
          return (
            <ToggleGroupItem key={g.grupo} value={g.grupo} data-testid={`grupo-pedra-${g.grupo}`} className="h-11 flex-1 gap-1.5 px-2 data-[state=on]:border-primary! data-[state=on]:bg-primary! data-[state=on]:text-primary-foreground! lg:h-9">
              {ROTULOS[g.grupo] ?? g.grupo}
              {n > 0 && <span className="min-w-5 rounded-full bg-foreground/15 px-1.5 text-xs tabular-nums" data-testid="contador-pedra">{n}</span>}
            </ToggleGroupItem>
          )
        })}
      </ToggleGroup>
      <Chips rotulo={atual.grupo} linhas={atual.pedras.length > 6 ? 3 : undefined} quebraNoPc opcoes={alfabetica(atual.pedras).map(opcao)} valor={doGrupo(atual)} aoMudar={(v) => aoMudar(atual.pedras, v as string[])} />
    </div>
  )
}
