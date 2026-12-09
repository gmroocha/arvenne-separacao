import { useState } from "react"
import { Camera, Check, ChevronDown, ChevronRight, RotateCcw, Trash2 } from "lucide-react"
import FotosReferencia, { type FotoRef } from "@/components/cadastro/FotosReferencia"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { BolinhaCor, BolinhaDe } from "@/components/cadastro/BolinhaCor"
import { agruparPorAparencia, chaveAparencia, chaveFotoPropria, lerDecimal, mascaraMultiplicador, prefixoComum, rotuloMedida, rotuloVariacao, soCodigoProprio, tipoDoNome, type Atributo, type CorLista, type GrupoAparencia, type LinhaVariacao } from "@/lib/cadastro"
import { numeroParaTexto } from "@/lib/formato"

export const FOTOS_POR_VARIACAO = 3
export const quadrosVazios = (): (FotoRef | null)[] => Array.from({ length: FOTOS_POR_VARIACAO }, () => null)
const VAZIOS = quadrosVazios() // referência estável: um array novo a cada render faria a gaveta de fotos reler "vazio" no meio de um envio
export type Tirada = { id: string; rotulo: string; atributos?: Atributo[] }
const exibir = (t: string) => { const n = lerDecimal(t); return n == null ? t.trim() : numeroParaTexto(n) }

// Conferência das variações (dentro da seção "Variações"). Uma linha por variação: rótulo e código (do banco) à esquerda, "× multiplicador" à direita
// (apagado quando é o do produto; normal com um ponto quando a variação tem o dela). Tocar abre a gaveta para mudar o
// multiplicador daquela variação, escrever o código completo dela (o fornecedor não tem variante: cada cor é um código, ex. BRP0091A) ou
// tirá-la. O multiplicador vai cru para o banco; venda e custo são dele.
// Fotos (09/12/2026): só Cor, Pedra, Personalizada, Tamanho da pedra e Criança pedem foto; Tamanho, Comprimento e Espessura não. Quando a peça tem
// os dois tipos de grupo (pingente com 7 pedras x P/M/G), a conferência é um cartão por aparência (miniatura e n/3, bolinha, nome, código-base,
// multiplicador) com um chip por medida embaixo; tocar no cabeçalho abre as 3 fotos da aparência (valem para todas as medidas) e tocar no chip
// abre a gaveta da variação, que pode ter fotos só dela (vazio = as da aparência; câmera pequena no chip quando tem). Só aparência: uma linha por variação, cada uma com as fotos da sua aparência. Só medidas: linhas sem fotos
// (vale a foto do produto).
export default function RevisaoVariacoes({ linhas, codigoDe, codigosProprios, codigosDerivados, aoMudarCodigo, errosCodigo, multiplicador, proprios, aoMudarProprio, aoTirar, tiradas, aoVoltar, produtoId, fotosVar, aoMudarFotos, umaFoto, aoMudarUmaFoto, cores }: {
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
  fotosVar: Record<string, (FotoRef | null)[]> // fotos de cada aparência (3 quadros), por chaveAparencia
  aoMudarFotos: (chave: string, fotos: (FotoRef | null)[]) => void
  umaFoto: boolean // ligado: uma foto do produto serve para todas e as variações não têm fotos
  aoMudarUmaFoto: (v: boolean) => void
  cores: CorLista[] // para a bolinha da cor ou pedra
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

  const [propriaAberta, setPropriaAberta] = useState<string | null>(null) // medida em que a pessoa pediu fotos diferentes (ainda sem foto)
  const [fotoAberta, setFotoAberta] = useState<string | null>(null) // chave da aparência com a gaveta das fotos aberta
  const temAparencia = linhas.some((l) => chaveAparencia(l) !== "")
  const temMedida = linhas.some((l) => rotuloMedida(l) !== "")
  const agrupado = temAparencia && temMedida
  const comFotos = temAparencia && !umaFoto // as fotos ficam nas aparências; senão vale a foto do produto
  const grupos = agrupado ? agruparPorAparencia(linhas) : []
  const grupoFoto = grupos.find((g) => g.chave === fotoAberta)
  const fotosDe = (chave: string) => fotosVar[chave] ?? VAZIOS
  const quantas = (chave: string) => fotosDe(chave).filter((f) => f?.caminho || f?.enviando).length
  const exibidas = new Set(agrupado ? tiradas.filter((t) => t.atributos && grupos.some((g) => g.chave === chaveAparencia({ atributos: t.atributos! }))).map((t) => t.id) : [])
  const foraDosCartoes = tiradas.filter((t) => !exibidas.has(t.id))
  const bolinha = (g: GrupoAparencia) => {
    const a = g.atributos.find((x) => ["Cor", "Pedra"].includes(tipoDoNome(x.grupo)))
    return a ? (a.hex ? <BolinhaCor hex={a.hex} /> : <BolinhaDe nome={a.valor} cores={cores} />) : null
  }
  const multDe = (l: LinhaVariacao) => { const p = proprios[l.id]; return p !== undefined && p.trim() !== "" ? p : null }

  return (
    <div className="flex flex-col gap-3">
      {linhas.length > 0 && temAparencia && (
        <div className="flex items-start gap-3 rounded-lg border px-3 py-2.5">
          <Switch id="uma-foto" checked={umaFoto} onCheckedChange={aoMudarUmaFoto} className="mt-0.5" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <Label htmlFor="uma-foto" className="text-sm font-medium">Uma foto serve para todas</Label>
            <p className="text-xs text-muted-foreground">{umaFoto ? "As fotos do produto ficam no fim do formulário." : `Tire ${FOTOS_POR_VARIACAO} fotos de cada ${agrupado ? "aparência: toque no nome. Medida com foto diferente: toque nela" : "variação: toque na linha"}.`}</p>
          </div>
        </div>
      )}
      {agrupado ? (
        <div className="flex flex-col gap-3">
          {grupos.map((g) => {
            const n = quantas(g.chave)
            const primeira = fotosDe(g.chave).find((f) => f?.url)
            const base = codigosProprios[g.chave]?.trim().toUpperCase() || prefixoComum(g.linhas.map((l) => codigoFinal(l) ?? ""))
            const tiradasDoGrupo = tiradas.filter((t) => t.atributos && chaveAparencia({ atributos: t.atributos }) === g.chave)
            return (
              <Card key={g.chave} className="gap-0 py-0">
                <button type="button" className="flex h-16 w-full items-center gap-3 rounded-t-xl px-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => (comFotos ? setFotoAberta(g.chave) : setAberta(g.linhas[0].id))}>
                  {comFotos && (
                    <span className="flex h-11 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 text-muted-foreground">
                      {primeira ? <img src={primeira.url} alt="" className="size-full object-cover" /> : <Camera className="size-4" />}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">{bolinha(g)}<span className="truncate">{g.rotulo}</span></span>
                    <span className="truncate font-mono text-xs text-muted-foreground">{base || "—"}</span>
                  </span>
                  {comFotos && <span className={`text-xs tabular-nums ${n < FOTOS_POR_VARIACAO ? "text-destructive" : "text-muted-foreground"}`} aria-label={`${n} de ${FOTOS_POR_VARIACAO} fotos`}>{n}/{FOTOS_POR_VARIACAO}</span>}
                  <span className="text-sm tabular-nums text-muted-foreground">× {exibir(multiplicador) || "—"}</span>
                  {comFotos && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
                </button>
                <div className="flex flex-wrap gap-2 border-t px-3 py-2.5">
                  {g.linhas.map((l) => {
                    const m = multDe(l)
                    return (
                      <button key={l.id} type="button" aria-label={rotuloVariacao(l)} onClick={() => setAberta(l.id)}
                        className={`flex min-w-14 flex-col items-center rounded-lg border px-2.5 py-1.5 text-center outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 ${errosCodigo[l.id] ? "border-destructive" : ""}`}>
                        <span className="flex items-center gap-1 text-sm font-medium">{comFotos && quantas(chaveFotoPropria(l)) > 0 && <Camera className="size-3 text-muted-foreground" aria-label="Fotos próprias" />}{rotuloMedida(l)}{m && <span className="text-xs font-normal tabular-nums text-muted-foreground">× {exibir(m)}</span>}</span>
                        <span className={`font-mono text-[11px] ${errosCodigo[l.id] ? "text-destructive" : "text-muted-foreground"}`}>{codigoFinal(l) ?? "—"}</span>
                      </button>
                    )
                  })}
                  {tiradasDoGrupo.map((t) => (
                    <button key={t.id} type="button" aria-label={`Voltar ${t.rotulo}`} onClick={() => aoVoltar(t.id)}
                      className="flex min-w-14 flex-col items-center rounded-lg border border-dashed px-2.5 py-1.5 text-center text-muted-foreground opacity-60 outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
                      <span className="text-sm line-through">{rotuloMedida({ atributos: t.atributos! })}</span>
                      <span className="flex items-center gap-1 text-[11px]"><RotateCcw className="size-3" /> Voltar</span>
                    </button>
                  ))}
                </div>
              </Card>
            )
          })}
        </div>
      ) : (
      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {linhas.map((l) => {
            const p = proprios[l.id]
            const tem = p !== undefined && p.trim() !== ""
            const rotulo = rotuloVariacao(l)
            const codigo = codigoFinal(l)
            const doFornecedor = !!codigosProprios[l.id]?.trim() || !!codigosDerivados[l.id]
            const n = quantas(chaveAparencia(l))
            const primeira = fotosDe(chaveAparencia(l)).find((f) => f?.url)
            return (
              <li key={l.id}>
                <button type="button" className="flex h-16 w-full items-center gap-3 px-3 text-left outline-none first:rounded-t-xl last:rounded-b-xl hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => setAberta(l.id)}>
                  {comFotos && (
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
                  {comFotos && <span className={`text-xs tabular-nums ${n < FOTOS_POR_VARIACAO ? "text-destructive" : "text-muted-foreground"}`} aria-label={`${n} de ${FOTOS_POR_VARIACAO} fotos`}>{n}/{FOTOS_POR_VARIACAO}</span>}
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
      )}

      {foraDosCartoes.length > 0 && (
        <Collapsible open={verTiradas} onOpenChange={setVerTiradas}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="toque" className="text-muted-foreground">
              Tiradas ({foraDosCartoes.length}) <ChevronDown className={verTiradas ? "rotate-180" : ""} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="flex flex-col divide-y rounded-lg border">
              {foraDosCartoes.map((t) => (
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
            {comFotos && agrupado && (() => {
              // Padrão: a medida usa as fotos da aparência (mostradas aqui, para não parecer vazia). "Usar fotos diferentes" abre os 3 quadros só dela.
              const k = chaveFotoPropria(linha)
              const n = quantas(k)
              const chaveAp = chaveAparencia(linha)
              const aparencia = grupos.find((g) => g.chave === chaveAp)?.rotulo ?? ""
              const medida = rotuloMedida(linha)
              const daAparencia = fotosDe(chaveAp).filter((f): f is FotoRef => !!f?.url)
              if (n === 0 && propriaAberta !== linha.id)
                return (
                  <div className="flex flex-col gap-1.5">
                    <Label>Fotos</Label>
                    {daAparencia.length ? (
                      <>
                        <div className="grid grid-cols-3 gap-2" aria-label={`Fotos de ${aparencia}`}>
                          {daAparencia.map((f) => <img key={f.url} src={f.url} alt="" className="aspect-[3/4] w-full rounded-lg border object-cover" />)}
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Check className="size-3.5" /> Usando as fotos de {aparencia}.</p>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">{aparencia} ainda não tem fotos. Toque em {aparencia} na lista: as fotos valem para todas as medidas.</p>
                    )}
                    <Button type="button" variant="outline" size="toque" className="self-start" onClick={() => setPropriaAberta(linha.id)}><Camera /> Usar fotos diferentes para {medida}</Button>
                  </div>
                )
              return (
                <div className="flex flex-col gap-1.5">
                  <Label>Fotos só de {rotuloVariacao(linha)} ({n}/{FOTOS_POR_VARIACAO})</Label>
                  <FotosReferencia key={k} produtoId={produtoId} fotos={fotosDe(k)} aoMudar={(f) => aoMudarFotos(k, f)} />
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">Valem só para {medida}.</p>
                    <Button type="button" variant="ghost" size="toque" className="shrink-0" onClick={() => { aoMudarFotos(k, quadrosVazios()); setPropriaAberta(null) }}>Usar as de {aparencia}</Button>
                  </div>
                </div>
              )
            })()}
            {comFotos && !agrupado && (
              <div className="flex flex-col gap-1.5">
                <Label>Fotos desta variação ({quantas(chaveAparencia(linha))}/{FOTOS_POR_VARIACAO})</Label>
                <FotosReferencia key={linha.id} produtoId={produtoId} fotos={fotosDe(chaveAparencia(linha))} aoMudar={(f) => aoMudarFotos(chaveAparencia(linha), f)} />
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

      <RespDialog aberto={!!grupoFoto} aoMudar={(a) => !a && setFotoAberta(null)} titulo={grupoFoto?.rotulo ?? "Fotos"} descricao={grupoFoto ? `Valem para ${grupoFoto.linhas.map(rotuloMedida).join(", ")}` : undefined}>
        {grupoFoto && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Fotos de {grupoFoto.rotulo} ({quantas(grupoFoto.chave)}/{FOTOS_POR_VARIACAO})</Label>
              <FotosReferencia key={grupoFoto.chave} produtoId={produtoId} fotos={fotosDe(grupoFoto.chave)} aoMudar={(f) => aoMudarFotos(grupoFoto.chave, f)} />
            </div>
            <Button type="button" size="xl" onClick={() => setFotoAberta(null)}>Pronto</Button>
          </div>
        )}
      </RespDialog>
    </div>
  )
}
