import { Chips } from "@/components/cadastro/Chips"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { lerDecimal, type CorLista } from "@/lib/cadastro"
import { camposDe, gruposDePedras, pedrasDe, textoDe, type DetalhesTexto } from "@/lib/cadastroDetalhes"

// Passo 8: detalhes técnicos, tudo opcional. Medidas em campos com sufixo (mm, cm, g), duas por linha; pedra, fecho e modelo em
// chips de escolha única; "Ajustável" num interruptor. Os campos mudam com o tipo de peça; Pedra some quando a peça varia por pedra.
export default function DetalhesTecnicos({ categoria, variaPorPedra, valor, aoMudar, cores = [] }: { categoria: string; variaPorPedra: boolean; valor: DetalhesTexto; aoMudar: (v: DetalhesTexto) => void; cores?: CorLista[] }) {
  const campos = camposDe(categoria, variaPorPedra)
  const set = (chave: string, v: string) => aoMudar({ ...valor, [chave]: v })
  const pedras = gruposDePedras(cores).flatMap((g) => g.pedras)
  if (campos.length === 0) return <p className="text-sm text-muted-foreground">Escolha o tipo de peça para ver os campos.</p>
  const numeros = campos.filter((c) => c.tipo === "numero")
  return (
    <div className="flex flex-col gap-5">
      {campos.filter((c) => c.tipo === "pedras").map((c) => (
        <div key={c.chave} className="flex flex-col gap-2">
          <span className="text-sm font-medium">{c.rotulo}</span>
          <Chips rotulo={c.rotulo} opcoes={pedras.map((v) => ({ valor: v }))} valor={pedrasDe(valor)} aoMudar={(v) => aoMudar({ ...valor, pedras: v as string[] })} />
        </div>
      ))}
      {campos.filter((c) => c.tipo === "escolha").map((c) => c.tipo === "escolha" && (
        <div key={c.chave} className="flex flex-col gap-2">
          <span className="text-sm font-medium">{c.rotulo}</span>
          <Chips rotulo={c.rotulo} opcoes={c.opcoes.map((v) => ({ valor: v }))} valor={textoDe(valor, c.chave)} aoMudar={(v) => set(c.chave, v as string)} />
        </div>
      ))}
      {numeros.length > 0 && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-4">
          {numeros.map((c) => {
            const t = textoDe(valor, c.chave)
            const ruim = !!t.trim() && (lerDecimal(t) ?? 0) <= 0
            return c.tipo === "numero" && (
              <div key={c.chave} className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={`det-${c.chave}`} className="text-sm">{c.rotulo}</Label>
                <InputGroup className="h-11 lg:h-9">
                  <InputGroupInput id={`det-${c.chave}`} inputMode="decimal" autoComplete="off" className="tabular-nums" aria-invalid={ruim} value={t} onChange={(e) => set(c.chave, e.target.value)} />
                  <InputGroupAddon align="inline-end"><InputGroupText>{c.sufixo}</InputGroupText></InputGroupAddon>
                </InputGroup>
              </div>
            )
          })}
        </div>
      )}
      {campos.filter((c) => c.tipo === "sim_nao").map((c) => (
        <div key={c.chave} className="flex items-center justify-between gap-3">
          <Label htmlFor={`det-${c.chave}`}>{c.rotulo}</Label>
          <Switch id={`det-${c.chave}`} checked={!!textoDe(valor, c.chave)} onCheckedChange={(v) => set(c.chave, v ? "sim" : "")} />
        </div>
      ))}
    </div>
  )
}

