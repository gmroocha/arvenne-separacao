import { useState } from "react"
import { ChevronDown, Plus, X } from "lucide-react"
import { BolinhaDe } from "@/components/cadastro/BolinhaCor"
import { Chips } from "@/components/cadastro/Chips"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { lerDecimal, type CorLista } from "@/lib/cadastro"
import { camposDe, gruposDePedras, medidasOpcionaisDe, pedrasDe, textoDe, type DetalhesTexto } from "@/lib/cadastroDetalhes"

// Detalhes técnicos, tudo opcional. Medidas em campos com sufixo (mm, cm, g), duas por linha; fecho e modelo em chips de escolha
// única; pedras em grupos que abrem e fecham (várias marcáveis); "Ajustável" num interruptor. Os campos mudam com o tipo de peça; Pedra some quando a peça varia por pedra.
export default function DetalhesTecnicos({ categoria, variaPorPedra, variaPorTamanhoPedra = false, valor, aoMudar, cores = [] }: { categoria: string; variaPorPedra: boolean; variaPorTamanhoPedra?: boolean; valor: DetalhesTexto; aoMudar: (v: DetalhesTexto) => void; cores?: CorLista[] }) {
  const campos = camposDe(categoria, variaPorPedra, variaPorTamanhoPedra)
  // Medidas opcionais (piercing): aparecem as que a pessoa adicionou e as que o produto salvo já tem.
  const opcionais = medidasOpcionaisDe(categoria, variaPorTamanhoPedra)
  const [escolhidas, setEscolhidas] = useState<string[]>([])
  const [gaveta, setGaveta] = useState(false)
  const visiveis = opcionais.filter((c) => escolhidas.includes(c.chave) || !!textoDe(valor, c.chave).trim())
  const faltam = opcionais.filter((c) => !visiveis.includes(c))
  const remover = (chave: string) => { setEscolhidas((e) => e.filter((x) => x !== chave)); aoMudar({ ...valor, [chave]: "" }) }
  const set = (chave: string, v: string) => aoMudar({ ...valor, [chave]: v })
  // Zircônia, Moissanite e Vidro são três grupos no banco, mas uma gaveta só na tela.
  const grupos = gruposDePedras(cores).reduce<{ grupo: string; pedras: string[] }[]>((acc, g) => {
    const nome = ["Zircônia", "Moissanite", "Vidro"].includes(g.grupo) ? "Zircônia, moissanite e vidro" : g.grupo
    const existente = acc.find((x) => x.grupo === nome)
    if (existente) existente.pedras.push(...g.pedras)
    else acc.push({ grupo: nome, pedras: [...g.pedras] })
    return acc
  }, [])
  if (campos.length === 0) return <p className="text-sm text-muted-foreground">Escolha o tipo de peça para ver os campos.</p>
  const numeros = [...campos.filter((c) => c.tipo === "numero"), ...visiveis]
  return (
    <div className="flex flex-col gap-5">
      {campos.filter((c) => c.tipo === "pedras").map((c) => (
        <div key={c.chave} className="flex flex-col gap-2">
          <span className="text-sm font-medium">{c.rotulo}</span>
          <div className="flex flex-col gap-2">
            {grupos.map((g) => {
              const marcadas = pedrasDe(valor).filter((p) => g.pedras.includes(p))
              const titulo = g.grupo
              return (
                <Collapsible key={g.grupo} defaultOpen={marcadas.length > 0} className="group/pedras rounded-lg border">
                  <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:text-sm">
                    <span className="min-w-0 flex-1 truncate">{titulo}</span>
                    {marcadas.length > 0 && <span className="text-muted-foreground tabular-nums">({marcadas.length})</span>}
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/pedras:rotate-180" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="px-3 pb-3">
                    <Chips
                      rotulo={g.grupo}
                      opcoes={g.pedras.map((v) => ({ valor: v, nome: v, rotulo: <span className="inline-flex items-center gap-2"><BolinhaDe nome={v} cores={cores} />{v}</span> }))}
                      valor={marcadas}
                      aoMudar={(v) => aoMudar({ ...valor, pedras: [...pedrasDe(valor).filter((p) => !g.pedras.includes(p)), ...(v as string[])] })}
                    />
                  </CollapsibleContent>
                </Collapsible>
              )
            })}
          </div>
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
                  <InputGroupInput id={`det-${c.chave}`} inputMode="decimal" autoComplete="off" className="text-base tabular-nums md:text-base lg:text-sm" aria-invalid={ruim} value={t} onChange={(e) => set(c.chave, e.target.value)} />
                  <InputGroupAddon align="inline-end"><InputGroupText>{c.sufixo}</InputGroupText></InputGroupAddon>
                </InputGroup>
                {visiveis.includes(c) && (
                  <Button type="button" variant="ghost" size="sm" className="self-start text-muted-foreground" aria-label={`Remover ${c.rotulo}`} onClick={() => remover(c.chave)}>
                    <X /> Remover
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {opcionais.length > 0 && (
        <>
          <Button type="button" variant="outline" size="toque" className="self-start" disabled={faltam.length === 0} onClick={() => setGaveta(true)}>
            <Plus /> Adicionar medida
          </Button>
          <RespDialog aberto={gaveta} aoMudar={setGaveta} titulo="Adicionar medida" descricao="Escolha a medida que a peça tem.">
            <div className="flex flex-col gap-2 pb-2">
              {faltam.map((c) => (
                <Button key={c.chave} type="button" variant="outline" size="toque" className="justify-start" onClick={() => { setEscolhidas((e) => [...e, c.chave]); setGaveta(false) }}>
                  {c.rotulo}
                </Button>
              ))}
            </div>
          </RespDialog>
        </>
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

