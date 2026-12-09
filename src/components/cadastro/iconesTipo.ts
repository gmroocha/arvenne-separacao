import type { ComponentType } from "react"
import { Baby, Diamond, Gem, Minus, MoveHorizontal, Palette, PenLine, Ruler } from "lucide-react"
import type { Tipo } from "@/lib/cadastro"

// Ícone de cada tipo de variação (editor de variações e card do Bling).
export const ICONES_TIPO: Record<Tipo, ComponentType<{ className?: string }>> = {
  Tamanho: Ruler, Comprimento: MoveHorizontal, Espessura: Minus, Cor: Palette, Pedra: Gem, "Tamanho da pedra": Diamond, Criança: Baby, Personalizada: PenLine,
}
