import { useState } from "react"
import { ChevronDown, Palette } from "lucide-react"
import { Chips } from "@/components/cadastro/Chips"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { corDoNomeBling, reconhecidos, tipoSugerido, valoresDeOutra, type CandidatoBling, type TipoIrmaos } from "@/lib/irmaosBling"

// Bloco logo abaixo do campo Código: o Bling tem outros códigos do mesmo modelo (e do mesmo lote). A pessoa marca quais são variações desta
// peça (já vêm marcados os do mesmo modelo com o mesmo nome), diz de que a variação é (Cor, Pedra ou Outra; já vem a sugestão) e cria as
// variações, cada uma com o código dela. Os do mesmo lote que só começam igual (32T2-02, 32T2-03L) ficam recolhidos e desmarcados.
// Ignorar o bloco não muda nada. O pai monta o bloco de novo (key) quando a lista muda, e a marcação volta à sugestão.
const OPCOES = [{ valor: "Cor", rotulo: "Cor" }, { valor: "Pedra", rotulo: "Pedra" }, { valor: "Outra", rotulo: "Outra" }]

export default function IrmaosBling({ base, candidatos, cores, pedras, aoUsarBase, aoCriarCores, paiPara }: {
  base: string
  candidatos: CandidatoBling[]
  cores: string[] // nomes das cores ativas
  pedras: string[] // nomes das pedras ativas
  aoUsarBase?: () => void // some quando o código já é o modelo
  aoCriarCores?: (escolhidos: string[], tipo: TipoIrmaos) => void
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

  const daCor = nomes.length > 0 && !!reconhecidos(nomes, cores)
  const daPedra = nomes.length > 0 && !!reconhecidos(nomes, pedras)
  const sugerido = tipoSugerido(nomes, cores, pedras)
  const valido = (t: TipoIrmaos) => t === "Outra" || (t === "Cor" ? daCor : daPedra)
  const tipo: TipoIrmaos = tipoManual && valido(tipoManual) ? tipoManual : sugerido
  const pai = escolhidos.length ? paiPara(escolhidos, tipo) : null

  // Valor que cada marcado terá no tipo atual (o badge da linha).
  const outraDe = new Map(dasVariacoes.map((c, i) => [c.codigo, valoresDeOutra(dasVariacoes.map((x) => ({ codigo: x.codigo, nome: x.nome ?? "" })))[i]]))
  const valorDe = (c: CandidatoBling): string | null => {
    if (!outraDe.has(c.codigo)) return null
    if (tipo === "Outra") return outraDe.get(c.codigo) ?? null
    return corDoNomeBling(c.nome ?? "", tipo === "Cor" ? cores : pedras)
  }

  // Por que Cor ou Pedra não vale: o primeiro marcado que não está na lista que mais combina ("Apatite não está na lista de pedras.").
  const avisoTipo = (() => {
    if (!nomes.length || (daCor && daPedra)) return null
    if (daCor || daPedra) return null
    const naPedra = nomes.filter((n) => corDoNomeBling(n, pedras)).length
    const naCor = nomes.filter((n) => corDoNomeBling(n, cores)).length
    const usaPedra = naPedra >= naCor
    const lista = usaPedra ? pedras : cores
    const i = nomes.findIndex((n) => !corDoNomeBling(n, lista))
    if (i < 0 || lista.length === 0) return null
    return `${outraDe.get(dasVariacoes[i].codigo) ?? dasVariacoes[i].codigo} não está na lista de ${usaPedra ? "pedras" : "cores"}.`
  })()

  const trocar = (codigo: string, sim: boolean) => setMarcados((m) => { const n = new Set(m); if (sim) n.add(codigo); else n.delete(codigo); return n })
  const botao = tipo === "Outra" ? `Criar ${dasVariacoes.length} variações` : `Criar ${dasVariacoes.length} variações de ${tipo}`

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
          {valor && <Badge variant="secondary" className="max-w-[40%] shrink-0 truncate">{valor}</Badge>}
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
          <p className="text-sm font-medium">Essas variações são de:</p>
          <Chips rotulo="Essas variações são de" colunas={3} valor={tipo} aoMudar={(v) => setTipoManual((v as TipoIrmaos) || null)}
            opcoes={OPCOES.map((o) => ({ ...o, desabilitada: !valido(o.valor as TipoIrmaos) }))} />
          {avisoTipo && <p className="text-xs text-muted-foreground">{avisoTipo}</p>}
        </div>
      )}

      {aoCriarCores && pai?.endsWith("-PAI") && (
        <p className="text-xs text-muted-foreground"><span className="font-mono font-semibold text-foreground">{pai.slice(0, -4)}</span> entra como variação e o produto fica com o código <span className="font-mono font-semibold text-foreground">{pai}</span>.</p>
      )}

      {(aoUsarBase || (aoCriarCores && candidatos.length > 0)) && (
        <div className="flex flex-col gap-2">
          {aoCriarCores && candidatos.length > 0 && (
            <Button type="button" className="h-auto min-h-11 w-full whitespace-normal py-2" disabled={!pai} onClick={() => aoCriarCores(escolhidos, tipo)}>{botao}</Button>
          )}
          {aoUsarBase && (
            <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal py-2" onClick={aoUsarBase}>
              Só usar <span className="font-mono">{base}</span> como código
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
