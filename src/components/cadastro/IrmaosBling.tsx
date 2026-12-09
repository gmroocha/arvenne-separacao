import { useState } from "react"
import { ChevronDown, Palette } from "lucide-react"
import NovosValoresDialog from "@/components/cadastro/NovosValoresDialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import { ICONES_TIPO } from "@/components/cadastro/iconesTipo"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { corDoNomeBling, ehCorOuPedra, tipoSugerido, TIPOS_IRMAOS, valoresDeOutra, type CandidatoBling, type NovoValor, type TipoIrmaos } from "@/lib/irmaosBling"

// Bloco logo abaixo do campo Código: o Bling tem outros códigos do mesmo modelo (e do mesmo lote). A pessoa marca quais são variações desta
// peça (já vêm marcados os do mesmo modelo com o mesmo nome), diz de que a variação é (qualquer tipo: Cor, Pedra, as medidas
// ou Outra; já vem a sugestão) e cria as variações, cada uma com o código dela. Cor ou Pedra com valor fora da lista: ao criar, pergunta se
// entra como cor ou pedra nova. Os do mesmo lote que só começam igual (32T2-02, 32T2-03L) ficam recolhidos e desmarcados.
// Ignorar o bloco não muda nada. O pai monta o bloco de novo (key) quando a lista muda, e a marcação volta à sugestão.
const semAcento = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()

const ROTULO: Record<string, string> = { Outra: "Outra (modelo)" }

export default function IrmaosBling({ base, candidatos, cores, pedras, aoUsarBase, aoCriarCores, paiPara }: {
  base: string
  candidatos: CandidatoBling[]
  cores: string[] // nomes das cores ativas
  pedras: string[] // nomes das pedras ativas
  categoria?: string // não usado: todos os tipos aparecem em qualquer peça
  aoUsarBase?: () => void // some quando o código já é o modelo
  aoCriarCores?: (escolhidos: string[], tipo: TipoIrmaos, novos?: Record<string, NovoValor>) => void
  paiPara: (escolhidos: string[], tipo: TipoIrmaos) => string | null // o código que o produto terá (MODELO ou MODELO-PAI); null = não dá para montar
}) {
  const [marcados, setMarcados] = useState(() => new Set(candidatos.filter((c) => c.marcado).map((c) => c.codigo)))
  const [tipoManual, setTipoManual] = useState<TipoIrmaos | null>(null)
  const desta = candidatos.filter((c) => c.desta)
  const outros = candidatos.filter((c) => !c.desta)
  const [verOutros, setVerOutros] = useState(() => outros.some((c) => c.marcado))
  const escolhidosC = candidatos.filter((c) => marcados.has(c.codigo))
  const escolhidos = escolhidosC.map((c) => c.codigo)
  // O modelo que vira o código do produto (MODELO) não é variação: sai da conta. Com MODELO-PAI ele entra como variação.
  const pai0 = escolhidos.length ? paiPara(escolhidos, "Outra") : null
  const dasVariacoes = escolhidosC.filter((c) => c.codigo.toUpperCase() !== pai0)
  const nomes = dasVariacoes.map((c) => c.nome ?? "")

  const opcoes = TIPOS_IRMAOS
  const sugerido = tipoSugerido(nomes, cores, pedras)
  const tipo: TipoIrmaos = tipoManual && opcoes.includes(tipoManual) ? tipoManual : opcoes.includes(sugerido) ? sugerido : "Outra"
  const pai = escolhidos.length ? paiPara(escolhidos, tipo) : null
  const lista = tipo === "Pedra" ? pedras : cores

  // Valor que cada marcado terá no tipo atual (o badge da linha). Em Cor ou Pedra, o que não está na lista fica "novo".
  const outras = valoresDeOutra(dasVariacoes.map((x) => ({ codigo: x.codigo, nome: x.nome ?? "" })))
  const outraDe = new Map(dasVariacoes.map((c, i) => [c.codigo, outras[i]]))
  const daLista = (c: CandidatoBling) => (ehCorOuPedra(tipo) ? corDoNomeBling(c.nome ?? "", lista) : null)
  const valorDe = (c: CandidatoBling): { texto: string; novo: boolean } | null => {
    if (!outraDe.has(c.codigo)) return null
    if (!ehCorOuPedra(tipo)) return { texto: outraDe.get(c.codigo) ?? "", novo: false }
    const achado = daLista(c)
    return achado ? { texto: achado, novo: false } : { texto: outraDe.get(c.codigo) ?? "", novo: true }
  }
  // Os que Cor ou Pedra não reconhece: pedem confirmação como valor novo ao criar.
  const faltantes = ehCorOuPedra(tipo) ? dasVariacoes.filter((c) => !daLista(c)).map((c) => ({ codigo: c.codigo, texto: outraDe.get(c.codigo) ?? c.codigo })) : []
  const repetido = (() => {
    if (!ehCorOuPedra(tipo)) return null
    const vistos = new Set<string>()
    for (const c of dasVariacoes) {
      const v = daLista(c)
      if (!v) continue
      if (vistos.has(semAcento(v))) return v
      vistos.add(semAcento(v))
    }
    return null
  })()
  const [novosAberto, setNovosAberto] = useState(false)

  const trocar = (codigo: string, sim: boolean) => setMarcados((m) => { const n = new Set(m); if (sim) n.add(codigo); else n.delete(codigo); return n })
  const botao = tipo === "Outra" ? `Criar ${dasVariacoes.length} variações` : `Criar ${dasVariacoes.length} variações de ${tipo === "Tamanho da pedra" ? "tamanho da pedra" : tipo}`
  const criar = () => { if (faltantes.length) setNovosAberto(true); else aoCriarCores?.(escolhidos, tipo) }

  const linha = (c: CandidatoBling) => {
    const valor = valorDe(c)
    return (
      <li key={c.codigo}>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
          <Checkbox checked={marcados.has(c.codigo)} onCheckedChange={(v) => trocar(c.codigo, v === true)} aria-label={`${c.codigo} é desta peça`} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-mono text-sm font-semibold text-foreground">{c.codigo}</span>
            <span className="line-clamp-2 text-xs text-muted-foreground">{c.nome}{c.digitado && " · digitado"}</span>
          </span>
          {valor && <Badge variant={valor.novo ? "outline" : "secondary"} className="max-w-[40%] shrink-0 truncate">{valor.novo ? `${valor.texto} · novo` : valor.texto}</Badge>}
        </label>
      </li>
    )
  }

  return (
    <div role="group" aria-label="O Bling tem outros códigos deste modelo" className="mt-1 flex flex-col gap-3 rounded-lg border bg-muted/30 p-3 sm:p-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Palette className="size-4 shrink-0" />
          <p className="text-sm font-medium">O Bling tem outros códigos deste modelo</p>
        </div>
        {desta.length > 0 ? (
          <p className="text-sm text-muted-foreground">Marque os que são variações de <span className="font-mono font-semibold text-foreground">{base}</span>.</p>
        ) : (
          <p className="text-sm text-muted-foreground">A peça parece ser <span className="font-mono font-semibold text-foreground">{base}</span>; o Bling não tem outros códigos dela.</p>
        )}
      </div>

      {desta.length > 0 && (
        <ul className="divide-y rounded-md border bg-background" aria-label="Desta peça">{desta.map(linha)}</ul>
      )}

      {outros.length > 0 && (
        <Collapsible open={verOutros} onOpenChange={setVerOutros}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="-ml-2 self-start text-muted-foreground">
              Outros que começam igual ({outros.length}) <ChevronDown className={verOutros ? "rotate-180" : ""} />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-1.5">
            <ul className="divide-y rounded-md border bg-background" aria-label="Outros que começam igual">{outros.map(linha)}</ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      {aoCriarCores && dasVariacoes.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tipo-irmaos" className="text-sm font-medium">Essas variações são de:</Label>
          <Select value={tipo} onValueChange={(v) => setTipoManual(v as TipoIrmaos)}>
            <SelectTrigger id="tipo-irmaos" aria-label="Essas variações são de" className="h-11 w-full text-base lg:h-9 lg:text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {opcoes.map((t) => {
                const Icone = ICONES_TIPO[t === "Outra" ? "Personalizada" : t]
                return <SelectItem key={t} value={t}><Icone className="size-4 text-muted-foreground" />{ROTULO[t] ?? t}</SelectItem>
              })}
            </SelectContent>
          </Select>
          {repetido ? (
            <p className="text-xs text-destructive">Duas variações teriam {tipo === "Pedra" ? "a mesma pedra" : "a mesma cor"} ({repetido}). Desmarque uma ou escolha outro tipo.</p>
          ) : faltantes.length > 0 ? (
            <p className="text-xs text-muted-foreground">{faltantes.length === 1 ? "1 valor não está" : `${faltantes.length} valores não estão`} na lista de {tipo === "Pedra" ? "pedras" : "cores"}: ao criar, você confirma se entram como novos.</p>
          ) : null}
        </div>
      )}

      {aoCriarCores && pai?.endsWith("-PAI") && (
        <p className="text-xs text-muted-foreground"><span className="font-mono font-semibold text-foreground">{pai.slice(0, -4)}</span> entra como variação e o produto fica com o código <span className="font-mono font-semibold text-foreground">{pai}</span>.</p>
      )}

      {(aoUsarBase || (aoCriarCores && candidatos.length > 0)) && (
        <div className="flex flex-col gap-2">
          {aoCriarCores && candidatos.length > 0 && (
            <Button type="button" className="h-auto min-h-11 w-full whitespace-normal py-2" disabled={!pai || !!repetido} onClick={criar}>{botao}</Button>
          )}
          {aoUsarBase && (
            <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal py-2" onClick={aoUsarBase}>
              Só usar <span className="font-mono">{base}</span> como código
            </Button>
          )}
        </div>
      )}
      {ehCorOuPedra(tipo) && faltantes.length > 0 && (
        <NovosValoresDialog aberto={novosAberto} aoMudar={setNovosAberto} tipo={tipo} faltantes={faltantes} daLista={lista} outraLista={tipo === "Pedra" ? cores : pedras}
          reservados={dasVariacoes.map((c) => daLista(c)).filter((x): x is string => !!x)}
          aoConfirmar={(novos) => { setNovosAberto(false); aoCriarCores?.(escolhidos, tipo, novos) }} />
      )}
    </div>
  )
}
