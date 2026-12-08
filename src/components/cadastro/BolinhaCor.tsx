import { cn } from "@/lib/utils"

// Bolinha redonda de 16 px com a cor da lista (hex), antes do nome de uma cor ou pedra. Furta-cor é iridescente; sem cor, cinza neutro.
const FURTA_COR = "conic-gradient(from 20deg, #f6b6d6, #b6d8f6, #b8f0d4, #f6ecb0, #f6b6d6)"

export function BolinhaCor({ hex, efeito, className }: { hex?: string | null; efeito?: string | null; className?: string }) {
  const fundo = efeito === "furta_cor" ? FURTA_COR : hex || undefined
  return (
    <span
      aria-hidden
      data-bolinha={efeito === "furta_cor" ? "furta_cor" : (hex ?? "")}
      className={cn("inline-block size-4 shrink-0 rounded-full border border-border", !fundo && "bg-muted", className)}
      style={fundo ? { background: fundo } : undefined}
    />
  )
}

// Acha a cor pelo nome (sem diferenciar acento nem maiúscula) para desenhar a bolinha de um chip.
const chave = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()
export function BolinhaDe({ nome, cores, className }: { nome: string; cores: { nome: string; hex: string | null; efeito: string | null }[]; className?: string }) {
  const c = cores.find((x) => chave(x.nome) === chave(nome))
  return <BolinhaCor hex={c?.hex} efeito={c?.efeito} className={className} />
}
