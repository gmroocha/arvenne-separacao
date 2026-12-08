import { useState } from "react"
import { ChevronDown, Palette } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { CandidatoBling } from "@/lib/irmaosBling"

// Card discreto logo abaixo do campo Código: o código digitado parece ser de uma cor (32T2-07J, BRP0091A) e/ou o Bling tem outros códigos
// do mesmo modelo. A pessoa marca quais códigos do Bling são desta peça (já vêm marcados os do mesmo modelo com o mesmo nome, sem a
// cor); os do mesmo lote que só começam igual (32T2-02, 32T2-03L) ficam recolhidos e desmarcados. Duas saídas, as duas opcionais: usar
// o modelo como código do produto, ou criar as marcadas como variações (cada uma com o código dela). Ignorar o card não muda nada.
// O pai monta o card de novo (key) quando a lista muda, e a marcação volta à sugestão.
export default function IrmaosBling({ base, candidatos, aoUsarBase, aoCriarCores, paiPara }: {
  base: string
  candidatos: CandidatoBling[]
  aoUsarBase?: () => void // some quando o código já é o modelo
  aoCriarCores?: (escolhidos: string[]) => void
  paiPara: (escolhidos: string[]) => string | null // o código que o produto terá (MODELO ou MODELO-PAI); null = não dá para montar
}) {
  const [marcados, setMarcados] = useState(() => new Set(candidatos.filter((c) => c.marcado).map((c) => c.codigo)))
  const desta = candidatos.filter((c) => c.desta)
  const outros = candidatos.filter((c) => !c.desta)
  const [verOutros, setVerOutros] = useState(() => outros.some((c) => c.marcado))
  const escolhidos = candidatos.filter((c) => marcados.has(c.codigo)).map((c) => c.codigo)
  const pai = escolhidos.length ? paiPara(escolhidos) : null
  const titulo = aoUsarBase ? "Este código parece ser de uma cor" : "O Bling tem outras cores desta peça"
  const trocar = (codigo: string, sim: boolean) => setMarcados((m) => { const n = new Set(m); if (sim) n.add(codigo); else n.delete(codigo); return n })

  const linha = (c: CandidatoBling) => (
    <li key={c.codigo}>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 lg:min-h-9">
        <Checkbox checked={marcados.has(c.codigo)} onCheckedChange={(v) => trocar(c.codigo, v === true)} aria-label={`${c.codigo} é desta peça`} />
        <span className="shrink-0 font-mono text-xs font-semibold text-foreground">{c.codigo}</span>
        <span className="min-w-0 truncate text-xs">{c.nome}{c.digitado && <span className="text-muted-foreground"> · digitado</span>}</span>
      </label>
    </li>
  )

  return (
    <Alert role="group" aria-label={titulo} className="mt-1">
      <Palette />
      <AlertTitle>{titulo}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2.5">
        {desta.length > 0 ? (
          <>
            <p>Marque os códigos do Bling que são variações desta peça (<span className="font-mono font-semibold text-foreground">{base}</span>):</p>
            <ul className="-mx-1 flex flex-col" aria-label="Desta peça">{desta.map(linha)}</ul>
          </>
        ) : (
          <p>A peça parece ser <span className="font-mono font-semibold text-foreground">{base}</span>; o Bling não tem outros códigos dela.</p>
        )}
        {outros.length > 0 && (
          <Collapsible open={verOutros} onOpenChange={setVerOutros}>
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="-ml-2 self-start text-muted-foreground">
                Outros que começam igual ({outros.length}) <ChevronDown className={verOutros ? "rotate-180" : ""} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="-mx-1 flex flex-col" aria-label="Outros que começam igual">{outros.map(linha)}</ul>
            </CollapsibleContent>
          </Collapsible>
        )}
        {aoCriarCores && pai?.endsWith("-PAI") && (
          <p className="text-xs"><span className="font-mono font-semibold text-foreground">{pai.slice(0, -4)}</span> entra como cor e o produto fica com o código <span className="font-mono font-semibold text-foreground">{pai}</span>.</p>
        )}
        {(aoUsarBase || (aoCriarCores && candidatos.length > 0)) && (
          <div className="flex flex-col gap-2 sm:flex-row">
            {aoUsarBase && <Button type="button" variant="outline" size="toque" className="min-w-0" onClick={aoUsarBase}>Usar <span className="font-mono">{base}</span> como código do produto</Button>}
            {aoCriarCores && candidatos.length > 0 && (
              <Button type="button" variant="outline" size="toque" disabled={!pai} onClick={() => aoCriarCores(escolhidos)}>
                Criar as cores como variações ({escolhidos.length})
              </Button>
            )}
          </div>
        )}
      </AlertDescription>
    </Alert>
  )
}
