import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"

const GAVETEIROS = "ABCDEFGHIJKLMNO".split("")
const NUM_GAVETAS = 12

// Onde a peça fica guardada, uma por produto (gaveteiro A a O + gaveta 1 a 12, ex.: C7). Opcional. O valor é o texto que o
// banco guarda ("C7") ou vazio. Dois controles deslizantes lado a lado; mexer em qualquer um já define a localização
// (o outro assume o valor que está mostrando: A ou 1 quando ainda não foi tocado).
export default function Localizacao({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const gaveteiro = valor.slice(0, 1)
  const gaveta = valor.slice(1)
  const iGaveteiro = gaveteiro ? Math.max(0, GAVETEIROS.indexOf(gaveteiro)) : 0
  const nGaveta = gaveta ? Number(gaveta) : 1
  const definido = !!valor
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="text-4xl font-semibold tabular-nums" aria-live="polite" data-testid="localizacao-valor">
          {valor || <span className="text-lg font-normal text-muted-foreground">Sem localização</span>}
        </p>
        {definido && <Button type="button" variant="ghost" size="toque" onClick={() => aoMudar("")}>Limpar</Button>}
      </div>
      <div className="grid grid-cols-2 gap-5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">Gaveteiro</span>
          <p className={`text-3xl font-semibold tabular-nums ${definido ? "" : "text-muted-foreground/50"}`}>{definido ? GAVETEIROS[iGaveteiro] : "–"}</p>
          <Slider aria-label="Gaveteiro" min={0} max={GAVETEIROS.length - 1} step={1} value={[iGaveteiro]} className={definido ? "" : "opacity-60"}
            onValueChange={([v]) => aoMudar(`${GAVETEIROS[v]}${nGaveta}`)} />
          <div className="flex justify-between text-xs text-muted-foreground"><span>A</span><span>O</span></div>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">Gaveta</span>
          <p className={`text-3xl font-semibold tabular-nums ${definido ? "" : "text-muted-foreground/50"}`}>{definido ? nGaveta : "–"}</p>
          <Slider aria-label="Gaveta" min={1} max={NUM_GAVETAS} step={1} value={[nGaveta]} className={definido ? "" : "opacity-60"}
            onValueChange={([v]) => aoMudar(`${GAVETEIROS[iGaveteiro]}${v}`)} />
          <div className="flex justify-between text-xs text-muted-foreground"><span>1</span><span>{NUM_GAVETAS}</span></div>
        </div>
      </div>
    </div>
  )
}
