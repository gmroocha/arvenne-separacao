import { Palette } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { IrmaoBling } from "@/lib/codigoInfo"

const MAX_LISTA = 6

// Card discreto logo abaixo do campo Código: o código digitado parece ser de uma cor (BRP0091A) e o Bling tem outros códigos da mesma
// peça. Duas saídas, as duas opcionais: usar a base como código do produto, ou montar as cores como variações com o código de cada irmão.
// Ignorar o card não muda nada.
export default function IrmaosBling({ base, irmaos, aoUsarBase, aoCriarCores, paiNovo }: {
  base: string
  irmaos: IrmaoBling[]
  aoUsarBase?: () => void // some quando o código já é a base
  aoCriarCores?: () => void // some quando não há irmão para montar
  paiNovo?: string // a base também é uma cor no Bling: criar as cores troca o código do produto para BASE-PAI
}) {
  const titulo = aoUsarBase ? "Este código parece ser de uma cor" : "O Bling tem outras cores desta peça"
  return (
    <Alert role="group" aria-label={titulo} className="mt-1">
      <Palette />
      <AlertTitle>{titulo}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2.5">
        {irmaos.length > 0 ? (
          <>
            <p>No Bling há {irmaos.length} {irmaos.length === 1 ? "código" : "códigos"} desta peça:</p>
            <ul className="flex flex-col gap-0.5">
              {irmaos.slice(0, MAX_LISTA).map((i) => (
                <li key={i.codigo} className="flex min-w-0 items-baseline gap-2">
                  <span className="shrink-0 font-mono text-xs font-semibold text-foreground">{i.codigo}</span>
                  <span className="min-w-0 truncate text-xs">{i.nome}</span>
                </li>
              ))}
              {irmaos.length > MAX_LISTA && <li className="text-xs">e mais {irmaos.length - MAX_LISTA}</li>}
            </ul>
          </>
        ) : (
          <p>A peça parece ser <span className="font-mono font-semibold text-foreground">{base}</span>; o Bling não tem outros códigos dela.</p>
        )}
        {aoCriarCores && paiNovo && (
          <p className="text-xs">Ao criar as cores, <span className="font-mono font-semibold text-foreground">{base}</span> entra como cor e o produto fica com o código <span className="font-mono font-semibold text-foreground">{paiNovo}</span>.</p>
        )}
        {(aoUsarBase || aoCriarCores) && (
          <div className="flex flex-col gap-2 sm:flex-row">
            {aoUsarBase && <Button type="button" variant="outline" size="toque" className="min-w-0" onClick={aoUsarBase}>Usar <span className="font-mono">{base}</span> como código do produto</Button>}
            {aoCriarCores && <Button type="button" variant="outline" size="toque" onClick={aoCriarCores}>Criar as cores como variações</Button>}
          </div>
        )}
      </AlertDescription>
    </Alert>
  )
}
