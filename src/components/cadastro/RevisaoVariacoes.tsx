import { useState } from "react"
import { ChevronDown, ChevronRight, RotateCcw, Trash2 } from "lucide-react"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { lerDecimal, mascaraMultiplicador, rotuloVariacao, type LinhaVariacao } from "@/lib/cadastro"
import { numeroParaTexto } from "@/lib/formato"

export type Tirada = { id: string; rotulo: string }
const exibir = (t: string) => { const n = lerDecimal(t); return n == null ? t.trim() : numeroParaTexto(n) }

// Passo 7: "Confira as variações". Uma linha por variação: rótulo e código (do banco) à esquerda, "× multiplicador" à direita
// (apagado quando é o do produto; normal com um ponto quando a variação tem o dela). Tocar abre a gaveta para mudar o
// multiplicador daquela variação ou tirá-la. O multiplicador vai cru para o banco; venda e custo são dele.
export default function RevisaoVariacoes({ linhas, codigoDe, multiplicador, proprios, aoMudarProprio, aoTirar, tiradas, aoVoltar }: {
  linhas: LinhaVariacao[]
  codigoDe: (chave: string) => string | null
  multiplicador: string // o do produto, como a pessoa digitou
  proprios: Record<string, string>
  aoMudarProprio: (id: string, texto: string | null) => void
  aoTirar: (id: string) => void
  tiradas: Tirada[]
  aoVoltar: (id: string) => void
}) {
  const [aberta, setAberta] = useState<string | null>(null)
  const [verTiradas, setVerTiradas] = useState(false)
  const linha = linhas.find((l) => l.id === aberta)
  const proprio = linha ? proprios[linha.id] : undefined
  const invalido = proprio !== undefined && proprio.trim() !== "" && (lerDecimal(proprio) ?? 0) <= 0

  return (
    <div className="flex flex-col gap-3">
      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {linhas.map((l) => {
            const p = proprios[l.id]
            const tem = p !== undefined && p.trim() !== ""
            const rotulo = rotuloVariacao(l)
            const codigo = codigoDe(l.chave)
            return (
              <li key={l.id}>
                <button type="button" className="flex h-14 w-full items-center gap-3 px-3 text-left outline-none first:rounded-t-xl last:rounded-b-xl hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => setAberta(l.id)}>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{rotulo}</span>
                    <span className="truncate font-mono text-xs text-muted-foreground">{codigo ?? "—"}</span>
                  </span>
                  <span className={`flex items-center gap-1.5 text-sm tabular-nums ${tem ? "" : "text-muted-foreground"}`}>
                    {tem && <span className="size-1.5 rounded-full bg-primary" />}
                    × {exibir(tem ? p : multiplicador) || "—"}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            )
          })}
        </ul>
      </Card>

      {tiradas.length > 0 && (
        <Collapsible open={verTiradas} onOpenChange={setVerTiradas}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="toque" className="text-muted-foreground">
              Tiradas ({tiradas.length}) <ChevronDown className={verTiradas ? "rotate-180" : ""} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="flex flex-col divide-y rounded-lg border">
              {tiradas.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 px-3 py-1">
                  <span className="truncate text-sm text-muted-foreground">{t.rotulo}</span>
                  <Button type="button" variant="ghost" size="toque" aria-label={`Voltar ${t.rotulo}`} onClick={() => aoVoltar(t.id)}>
                    <RotateCcw /> Voltar
                  </Button>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      <RespDialog aberto={!!linha} aoMudar={(a) => !a && setAberta(null)} teclado titulo={(linha && codigoDe(linha.chave)) || (linha ? rotuloVariacao(linha) : "Variação")} descricao={linha ? rotuloVariacao(linha) : undefined}>
        {linha && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mult-var">Multiplicador desta variação</Label>
              <Input
                id="mult-var" className="h-11 text-base tabular-nums lg:h-9" inputMode="decimal" autoComplete="off" placeholder={exibir(multiplicador)}
                aria-invalid={invalido} value={proprio ?? ""} onChange={(e) => aoMudarProprio(linha.id, mascaraMultiplicador(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Vazio = o do produto (× {exibir(multiplicador) || "—"}).</p>
            </div>
            <div className="flex flex-col gap-2">
              <Button type="button" size="xl" disabled={invalido} onClick={() => setAberta(null)}>Pronto</Button>
              <Button type="button" variant="outline" size="xl" disabled={proprio === undefined || proprio === ""} onClick={() => { aoMudarProprio(linha.id, null); setAberta(null) }}>
                Usar o do produto
              </Button>
              <Button type="button" variant="ghost" size="xl" className="text-destructive hover:text-destructive" onClick={() => { aoTirar(linha.id); setAberta(null) }}>
                <Trash2 /> Tirar esta variação
              </Button>
            </div>
          </div>
        )}
      </RespDialog>
    </div>
  )
}
