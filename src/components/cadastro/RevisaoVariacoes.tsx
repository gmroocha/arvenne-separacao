import { useState } from "react"
import { Camera, ChevronDown, ChevronRight, RotateCcw, Trash2 } from "lucide-react"
import FotosReferencia, { type FotoRef } from "@/components/cadastro/FotosReferencia"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { lerDecimal, mascaraMultiplicador, rotuloVariacao, soCodigoProprio, type LinhaVariacao } from "@/lib/cadastro"
import { numeroParaTexto } from "@/lib/formato"

export const FOTOS_POR_VARIACAO = 3
export const quadrosVazios = (): (FotoRef | null)[] => Array.from({ length: FOTOS_POR_VARIACAO }, () => null)
export type Tirada = { id: string; rotulo: string }
const exibir = (t: string) => { const n = lerDecimal(t); return n == null ? t.trim() : numeroParaTexto(n) }

// Conferência das variações (dentro da seção "Variações"). Uma linha por variação: rótulo e código (do banco) à esquerda, "× multiplicador" à direita
// (apagado quando é o do produto; normal com um ponto quando a variação tem o dela). Tocar abre a gaveta para mudar o
// multiplicador daquela variação, escrever o código completo dela (o fornecedor não tem variante: cada cor é um código, ex. BRP0091A) ou
// tirá-la. O multiplicador vai cru para o banco; venda e custo são dele.
export default function RevisaoVariacoes({ linhas, codigoDe, codigosProprios, codigosDerivados, aoMudarCodigo, errosCodigo, multiplicador, proprios, aoMudarProprio, aoTirar, tiradas, aoVoltar, produtoId, fotosVar, aoMudarFotos, umaFoto, aoMudarUmaFoto }: {
  linhas: LinhaVariacao[]
  codigoDe: (chave: string) => string | null // o código montado (pai-SIGLA), do banco
  codigosProprios: Record<string, string> // código completo escrito pela pessoa, por id da variação
  codigosDerivados: Record<string, string> // código próprio de um começo da variação + o resto do montado (32T2-07J + -14), por id da variação
  aoMudarCodigo: (id: string, texto: string | null) => void
  errosCodigo: Record<string, string>
  multiplicador: string // o do produto, como a pessoa digitou
  proprios: Record<string, string>
  aoMudarProprio: (id: string, texto: string | null) => void
  aoTirar: (id: string) => void
  tiradas: Tirada[]
  aoVoltar: (id: string) => void
  produtoId: string
  fotosVar: Record<string, (FotoRef | null)[]> // fotos de cada variação (3 quadros), por id da variação
  aoMudarFotos: (id: string, fotos: (FotoRef | null)[]) => void
  umaFoto: boolean // ligado: uma foto do produto serve para todas e as variações não têm fotos
  aoMudarUmaFoto: (v: boolean) => void
}) {
  const [aberta, setAberta] = useState<string | null>(null)
  const [verTiradas, setVerTiradas] = useState(false)
  const linha = linhas.find((l) => l.id === aberta)
  const proprio = linha ? proprios[linha.id] : undefined
  const invalido = proprio !== undefined && proprio.trim() !== "" && (lerDecimal(proprio) ?? 0) <= 0
  const codigoProprio = linha ? codigosProprios[linha.id] : undefined
  const montado = (linha && (codigosDerivados[linha.id] || codigoDe(linha.chave))) || ""
  const erroCodigo = linha ? errosCodigo[linha.id] : undefined
  const codigoFinal = (l: LinhaVariacao) => codigosProprios[l.id]?.trim().toUpperCase() || codigosDerivados[l.id] || codigoDe(l.chave)

  const fotosDe = (id: string) => fotosVar[id] ?? quadrosVazios()
  const quantas = (id: string) => fotosDe(id).filter((f) => f?.caminho || f?.enviando).length

  return (
    <div className="flex flex-col gap-3">
      {linhas.length > 0 && (
        <div className="flex items-start gap-3 rounded-lg border px-3 py-2.5">
          <Switch id="uma-foto" checked={umaFoto} onCheckedChange={aoMudarUmaFoto} className="mt-0.5" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Label htmlFor="uma-foto" className="text-sm font-medium">Uma foto serve para todas</Label>
            <p className="text-xs text-muted-foreground">{umaFoto ? "As fotos do produto ficam no fim do formulário." : `Tire ${FOTOS_POR_VARIACAO} fotos de cada variação: toque na linha.`}</p>
          </div>
        </div>
      )}
      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {linhas.map((l) => {
            const p = proprios[l.id]
            const tem = p !== undefined && p.trim() !== ""
            const rotulo = rotuloVariacao(l)
            const codigo = codigoFinal(l)
            const doFornecedor = !!codigosProprios[l.id]?.trim() || !!codigosDerivados[l.id]
            const n = quantas(l.id)
            const primeira = fotosDe(l.id).find((f) => f?.url)
            return (
              <li key={l.id}>
                <button type="button" className="flex h-16 w-full items-center gap-3 px-3 text-left outline-none first:rounded-t-xl last:rounded-b-xl hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => setAberta(l.id)}>
                  {!umaFoto && (
                    <span className="flex h-11 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 text-muted-foreground">
                      {primeira ? <img src={primeira.url} alt="" className="size-full object-cover" /> : <Camera className="size-4" />}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{rotulo}</span>
                    <span className={`flex items-center gap-1.5 truncate font-mono text-xs ${errosCodigo[l.id] ? "text-destructive" : "text-muted-foreground"}`}>
                      {doFornecedor && <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-label="Código próprio" />}
                      <span className="truncate">{codigo ?? "—"}</span>
                    </span>
                  </span>
                  {!umaFoto && <span className={`text-xs tabular-nums ${n < FOTOS_POR_VARIACAO ? "text-destructive" : "text-muted-foreground"}`} aria-label={`${n} de ${FOTOS_POR_VARIACAO} fotos`}>{n}/{FOTOS_POR_VARIACAO}</span>}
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

      <RespDialog aberto={!!linha} aoMudar={(a) => !a && setAberta(null)} teclado titulo={(linha && codigoFinal(linha)) || (linha ? rotuloVariacao(linha) : "Variação")} descricao={linha ? rotuloVariacao(linha) : undefined}>
        {linha && (
          <div className="flex flex-col gap-4">
            {!umaFoto && (
              <div className="flex flex-col gap-1.5">
                <Label>Fotos desta variação ({quantas(linha.id)}/{FOTOS_POR_VARIACAO})</Label>
                <FotosReferencia key={linha.id} produtoId={produtoId} fotos={fotosDe(linha.id)} aoMudar={(f) => aoMudarFotos(linha.id, f)} />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cod-var">Código completo desta variação</Label>
              <div className="flex items-center gap-1">
                <Input
                  id="cod-var" className="h-11 min-w-0 flex-1 font-mono text-base uppercase lg:h-9 lg:text-sm" autoComplete="off" autoCapitalize="characters" maxLength={40}
                  aria-invalid={!!erroCodigo} placeholder={montado || "Código"} value={codigoProprio ?? montado}
                  onChange={(e) => { const t = soCodigoProprio(e.target.value); aoMudarCodigo(linha.id, t === montado ? null : t) }}
                />
                {codigoProprio !== undefined && montado && (
                  <Button type="button" variant="outline" size="toque" onClick={() => aoMudarCodigo(linha.id, null)}>Voltar ao sugerido</Button>
                )}
              </div>
              {erroCodigo ? <p className="text-xs text-destructive">{erroCodigo}</p> : <p className="text-xs text-muted-foreground">{codigoProprio?.trim() ? `Código próprio. O sugerido era ${montado || "—"}.` : "Mude se o fornecedor tem um código só para esta variação (ex. BRP0091A)."}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mult-var">Multiplicador desta variação</Label>
              <Input
                id="mult-var" className="h-11 text-base tabular-nums lg:h-9" inputMode="decimal" autoComplete="off" placeholder={exibir(multiplicador)}
                aria-invalid={invalido} value={proprio ?? ""} onChange={(e) => aoMudarProprio(linha.id, mascaraMultiplicador(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Vazio = o do produto (× {exibir(multiplicador) || "—"}).</p>
            </div>
            <div className="flex flex-col gap-2">
              <Button type="button" size="xl" disabled={invalido || !!erroCodigo} onClick={() => { if (codigoProprio !== undefined && !codigoProprio.trim()) aoMudarCodigo(linha.id, null); setAberta(null) }}>Pronto</Button>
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
