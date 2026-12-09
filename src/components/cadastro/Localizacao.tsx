import { useEffect } from "react"
import { Button } from "@/components/ui/button"
import { useSombraRolagem } from "@/hooks/use-sombra-rolagem"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

const GAVETEIROS = "ABCDEFGHIJKLMNO".split("")
const GAVETAS = Array.from({ length: 12 }, (_, i) => String(i + 1))

const CARTAO =
  "size-14 flex-none snap-start rounded-xl border text-xl font-semibold tabular-nums data-[state=on]:border-primary! data-[state=on]:bg-primary! data-[state=on]:text-primary-foreground! lg:size-12 lg:text-lg"

// Uma fileira de cartões (todas as letras ou todos os números), arrastando para o lado. O escolhido aparece na fileira ao abrir.
function Fileira({ rotulo, opcoes, valor, aoMudar, desligada }: { rotulo: string; opcoes: string[]; valor: string; aoMudar: (v: string) => void; desligada?: boolean }) {
  const { aoMontar, el: grupo, style } = useSombraRolagem<HTMLDivElement>()
  useEffect(() => {
    const alvo = grupo?.querySelector<HTMLElement>("[data-state=on]")
    if (grupo && alvo) grupo.scrollTo({ left: alvo.offsetLeft - (grupo.clientWidth - alvo.clientWidth) / 2 }) // só a fileira rola, a página não
  }, [grupo]) // só ao abrir (produto salvo): tocar num cartão não recentra a fileira
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="text-sm font-medium">{rotulo}</span>
      <ToggleGroup ref={aoMontar} style={style} type="single" variant="outline" spacing={2} aria-label={rotulo} disabled={desligada} value={valor} onValueChange={(v) => v && aoMudar(v)}
        className="sem-barra relative -mx-4 flex w-auto justify-start gap-2 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 pb-1 snap-x">
        {opcoes.map((o) => (
          <ToggleGroupItem key={o} value={o} aria-label={`${rotulo} ${o}`} className={CARTAO}>{o}</ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

// Onde a peça fica guardada, uma por produto (gaveteiro A a O + gaveta 1 a 12, ex.: C7). Opcional. O valor é o texto que o banco
// guarda ("C7"), só o gaveteiro enquanto falta a gaveta ("C"; o formulário avisa) ou vazio. Duas fileiras de cartões com todas as
// letras e todos os números, arrastando para o lado (pedido do Gustavo, 08/12/2026). A gaveta só abre depois do gaveteiro.
export default function Localizacao({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const gaveteiro = GAVETEIROS.includes(valor.slice(0, 1)) ? valor.slice(0, 1) : ""
  const gaveta = gaveteiro ? valor.slice(1) : ""
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="text-4xl font-semibold tabular-nums" aria-live="polite" data-testid="localizacao-valor">
          {valor ? <>{gaveteiro}<span className={cn(!gaveta && "text-muted-foreground/50")}>{gaveta || "–"}</span></> : <span className="text-lg font-normal text-muted-foreground">Sem localização</span>}
        </p>
        {valor && <Button type="button" variant="ghost" size="toque" onClick={() => aoMudar("")}>Limpar</Button>}
      </div>
      <Fileira rotulo="Gaveteiro" opcoes={GAVETEIROS} valor={gaveteiro} aoMudar={(l) => aoMudar(`${l}${gaveta}`)} />
      <Fileira rotulo="Gaveta" opcoes={GAVETAS} valor={gaveta} aoMudar={(n) => aoMudar(`${gaveteiro}${n}`)} desligada={!gaveteiro} />
      {!gaveteiro && <p className="-mt-2 text-xs text-muted-foreground">Escolha o gaveteiro primeiro.</p>}
    </div>
  )
}
