import { Chips } from "@/components/cadastro/Chips"
import { Button } from "@/components/ui/button"

const GAVETEIROS = "ABCDEFGHIJKLMNO".split("")
const GAVETAS = Array.from({ length: 12 }, (_, i) => String(i + 1))

// Onde a peça fica guardada, uma por produto (gaveteiro A a O + gaveta 1 a 12, ex.: C7). Opcional. O valor é o texto que o
// banco guarda ("C7") ou vazio; só o gaveteiro ("C") ainda não é uma localização completa (o formulário não deixa salvar assim).
export default function Localizacao({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const gaveteiro = valor.slice(0, 1)
  const gaveta = valor.slice(1)
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="text-3xl font-semibold tabular-nums" aria-live="polite" data-testid="localizacao-valor">
          {valor || <span className="text-lg font-normal text-muted-foreground">Sem localização</span>}
        </p>
        {valor && <Button type="button" variant="ghost" size="toque" onClick={() => aoMudar("")}>Limpar</Button>}
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Gaveteiro</span>
        <Chips rotulo="Gaveteiro" colunas={8} opcoes={GAVETEIROS.map((v) => ({ valor: v }))} valor={gaveteiro} aoMudar={(v) => aoMudar(v ? `${v}${gaveta}` : "")} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Gaveta</span>
        <fieldset disabled={!gaveteiro} className="m-0 min-w-0 border-0 p-0 disabled:opacity-50">
          <Chips rotulo="Gaveta" colunas={6} opcoes={GAVETAS.map((v) => ({ valor: v }))} valor={gaveta} aoMudar={(v) => gaveteiro && aoMudar(`${gaveteiro}${v}`)} />
        </fieldset>
      </div>
    </div>
  )
}
