import { useState, type ComponentType } from "react"
import { Baby, ChevronLeft, ChevronRight, Gem, MoveHorizontal, Minus, Palette, PenLine, Pencil, Plus, Ruler, Trash2, X } from "lucide-react"
import { Chips } from "@/components/cadastro/Chips"
import RespDialog from "@/components/RespDialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Label } from "@/components/ui/label"
import {
  EXPLICACAO_TIPO, ehTipoCor, itensOrdenados, nomeDoGrupo, opcoesDe, tiposQueCabem,
  type CorLista, type Grade, type Grupo, type Item as ItemGrupo, type Tipo,
} from "@/lib/cadastro"

const ICONES: Record<Tipo, ComponentType> = { Tamanho: Ruler, Comprimento: MoveHorizontal, Espessura: Minus, Cor: Palette, Pedra: Gem, Criança: Baby, Personalizada: PenLine }

// Grupo sem valor (ou personalizada sem nome) não fica na grade.
const vazia = (g: Grade): Grade => ({ ...g, grupos: g.grupos.filter((x) => x.itens.length > 0 && nomeDoGrupo(x)) })

type Gaveta = { passo: 1 | 2; indice?: number; novo: boolean }

// Passo 4 da tela: as variações da peça. Sem nenhuma, a peça é única. "Adicionar variação" abre uma gaveta em 2 passos
// (que variação? depois os valores); cada grupo escolhido vira um cartão. Cada tipo fixo entra uma vez, Personalizada quantas quiser
// (até 4 grupos). O código sugerido de cada cor ou pedra vem do banco (`sugerido`).
export default function VariacoesEditor({ categoria, grade, aoMudar, cores, sugerido }: {
  categoria: string
  grade: Grade
  aoMudar: (g: Grade) => void
  cores: CorLista[]
  sugerido: (grupo: string, valor: string) => string | null
  codigoSalvo?: (grupo: string, valor: string) => string | null
}) {
  const [gaveta, setGaveta] = useState<Gaveta | null>(null)
  const cabem = tiposQueCabem(categoria, grade)
  const temGrupo = grade.grupos.length > 0
  const grupoAberto = gaveta?.indice != null ? grade.grupos[gaveta.indice] : undefined

  function fechar() {
    aoMudar(vazia(grade))
    setGaveta(null)
  }
  function escolherTipo(tipo: Tipo) {
    aoMudar({ ...grade, grupos: [...grade.grupos, { tipo, nome: "", itens: [] }] })
    setGaveta({ passo: 2, indice: grade.grupos.length, novo: true })
  }
  function voltar() {
    aoMudar(vazia({ ...grade, grupos: grade.grupos.filter((_, n) => n !== gaveta?.indice) }))
    setGaveta({ passo: 1, novo: true })
  }
  const tirarGrupo = (indice: number) => aoMudar({ grupos: grade.grupos.filter((_, n) => n !== indice), removidas: [] })
  const mudarGrupo = (indice: number, g: Grupo) => aoMudar({ ...grade, grupos: grade.grupos.map((x, n) => (n === indice ? g : x)) })

  return (
    <div className="flex flex-col gap-3">
      {!temGrupo && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">Peça única, sem variação.</p>
          <Button type="button" variant="outline" size="toque" disabled={cabem.length === 0} onClick={() => setGaveta({ passo: 1, novo: true })}>
            <Plus /> Adicionar variação
          </Button>
          {cabem.length === 0 && <p className="text-xs text-muted-foreground">Escolha o tipo de peça primeiro.</p>}
        </div>
      )}
      {grade.grupos.map((g, indice) => {
        const Icone = ICONES[g.tipo]
        const titulo = nomeDoGrupo(g)
        return (
          <Card key={`${indice}-${g.tipo}`} size="sm" role="group" aria-label={`Variação ${titulo}`}>
            <CardHeader className="flex flex-row items-center gap-2">
              <Icone />
              <CardTitle className="flex min-w-0 flex-1 items-baseline gap-1.5 text-sm">
                {titulo} <span className="font-normal text-muted-foreground tabular-nums">({g.itens.length})</span>
              </CardTitle>
              <Button type="button" variant="ghost" size="icon-toque" aria-label={`Editar ${titulo}`} onClick={() => setGaveta({ passo: 2, indice, novo: false })}>
                <Pencil />
              </Button>
              <Button type="button" variant="ghost" size="icon-toque" aria-label={`Tirar ${titulo}`} onClick={() => tirarGrupo(indice)}>
                <Trash2 />
              </Button>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {itensOrdenados(categoria, g).map((i) => <Badge key={i.valor} variant="secondary">{i.valor}</Badge>)}
            </CardContent>
          </Card>
        )
      })}
      {temGrupo && cabem.length > 0 && (
        <Button type="button" variant="ghost" size="toque" className="self-start" onClick={() => setGaveta({ passo: 1, novo: true })}>
          <Plus /> Adicionar outra variação
        </Button>
      )}

      <RespDialog
        aberto={!!gaveta}
        aoMudar={(a) => !a && fechar()}
        teclado
        titulo={gaveta?.passo === 2 && grupoAberto ? (grupoAberto.tipo === "Personalizada" ? "Variação personalizada" : grupoAberto.tipo === "Cor" ? "Cores" : grupoAberto.tipo === "Pedra" ? "Pedras" : grupoAberto.tipo) : "Que variação?"}
        descricao={gaveta?.passo === 2 ? "Marque tudo o que a peça tem." : "Escolha o que muda de uma peça para outra."}
      >
        {gaveta?.passo === 1 && (
          <div className="flex flex-col gap-2 pb-2">
            {cabem.map((t) => {
              const Icone = ICONES[t]
              return (
                <Item key={t} asChild variant="outline">
                  <button type="button" className="text-left" onClick={() => escolherTipo(t)}>
                    <ItemMedia variant="icon"><Icone /></ItemMedia>
                    <ItemContent>
                      <ItemTitle>{t}</ItemTitle>
                      <ItemDescription>{EXPLICACAO_TIPO[t]}</ItemDescription>
                    </ItemContent>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </Item>
              )
            })}
          </div>
        )}
        {gaveta?.passo === 2 && gaveta.indice != null && grupoAberto && (
          <div className="flex flex-col gap-4">
            {gaveta.novo && (
              <Button type="button" variant="ghost" size="toque" className="-mt-1 self-start" onClick={voltar}>
                <ChevronLeft /> Voltar
              </Button>
            )}
            {ehTipoCor(grupoAberto.tipo) ? (
              <PassoCor grupo={grupoAberto} aoMudar={(g) => mudarGrupo(gaveta.indice!, g)} cores={cores} sugerido={sugerido} />
            ) : (
              <PassoMedida categoria={categoria} grupo={grupoAberto} aoMudar={(g) => mudarGrupo(gaveta.indice!, g)} />
            )}
            <PassoRodape grupo={grupoAberto} aoPronto={fechar} />
          </div>
        )}
      </RespDialog>
    </div>
  )
}

function PassoRodape({ grupo, aoPronto }: { grupo: Grupo; aoPronto: () => void }) {
  const n = grupo.itens.length
  const incompleto = grupo.tipo === "Personalizada" && (!grupo.nome.trim() || grupo.itens.some((i) => !i.codigo.trim()))
  return (
    <Button type="button" size="xl" disabled={n === 0 || incompleto} onClick={aoPronto}>
      Pronto ({n})
    </Button>
  )
}

function PassoCor({ grupo, aoMudar, cores, sugerido }: { grupo: Grupo; aoMudar: (g: Grupo) => void; cores: CorLista[]; sugerido: (grupo: string, valor: string) => string | null }) {
  const tipo = grupo.tipo
  const lista = cores.filter((c) => c.pedra === (tipo === "Pedra"))
  const itens = grupo.itens
  const nomes = itens.map((i) => i.valor)
  const noBanco = new Set(lista.map((c) => c.nome))
  const fora = nomes.filter((n) => !noBanco.has(n)) // cor de um produto antigo, que não está na lista
  const mudar = (novos: ItemGrupo[]) => aoMudar({ ...grupo, itens: novos })
  const marcar = (v: string[]) => mudar([...itens.filter((i) => v.includes(i.valor)), ...v.filter((n) => !nomes.includes(n)).map((valor) => ({ valor, codigo: "" }))])
  const ordem = [...lista.map((c) => c.nome), ...fora]
  const ordenados = [...itens].sort((a, b) => ordem.indexOf(a.valor) - ordem.indexOf(b.valor))
  return (
    <div className="flex flex-col gap-4">
      <Chips rotulo={tipo === "Pedra" ? "Pedras" : "Cores"} opcoes={ordem.map((n) => ({ valor: n }))} valor={nomes} aoMudar={(v) => marcar(v as string[])} />
      {ordenados.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">Código de cada {tipo === "Pedra" ? "pedra" : "cor"}: já vem sugerido. Mude só se a etiqueta tiver outro.</p>
          {ordenados.map((c) => {
            const sug = sugerido(tipo, c.valor)
            return (
              <div key={c.valor} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] items-center gap-2">
                <Label htmlFor={`cor-cod-${c.valor}`} className="truncate text-sm">{c.valor} <span className="text-muted-foreground">— código</span></Label>
                <div className="flex items-center gap-1">
                  <Input
                    id={`cor-cod-${c.valor}`}
                    className="h-11 min-w-0 font-mono text-xs uppercase lg:h-9"
                    aria-label={`Código de ${c.valor}`}
                    autoComplete="off"
                    maxLength={6}
                    placeholder={sug ? undefined : "Código"}
                    value={c.codigo || sug || ""}
                    onChange={(e) => mudar(itens.map((i) => (i.valor === c.valor ? { ...i, codigo: e.target.value.toUpperCase() } : i)))}
                  />
                  {c.codigo && c.codigo !== sug && sug && (
                    <Button type="button" variant="ghost" size="icon-toque" aria-label={`Voltar ao código sugerido de ${c.valor}`} onClick={() => mudar(itens.map((i) => (i.valor === c.valor ? { ...i, codigo: "" } : i)))}>
                      <X />
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PassoMedida({ categoria, grupo, aoMudar }: { categoria: string; grupo: Grupo; aoMudar: (g: Grupo) => void }) {
  const tipo = grupo.tipo
  const personalizada = tipo === "Personalizada"
  const o = personalizada || ehTipoCor(tipo) ? { todos: [] as string[], destaque: [] as string[] } : opcoesDe(categoria, tipo)
  const valores = grupo.itens.map((i) => i.valor)
  const [outro, setOutro] = useState("")
  const [maisAberto, setMaisAberto] = useState(false)
  const mais = o.todos.filter((t) => !o.destaque.includes(t))
  const verMais = maisAberto || mais.some((t) => valores.includes(t))
  const visiveis = verMais ? o.todos : o.destaque
  const livres = grupo.itens.filter((i) => !o.todos.includes(i.valor))
  const mudar = (itens: ItemGrupo[], nome = grupo.nome) => aoMudar({ ...grupo, nome, itens })
  const adicionar = () => {
    const t = outro.trim()
    if (!t) return
    if (!valores.includes(t)) mudar([...grupo.itens, { valor: t, codigo: "" }])
    setOutro("")
  }
  const ordemFixa = (v: string) => (o.todos.indexOf(v) === -1 ? 999 : o.todos.indexOf(v))
  return (
    <div className="flex flex-col gap-4">
      {personalizada && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="var-nome">Nome da variação</Label>
          <Input id="var-nome" className="h-11 lg:h-9" maxLength={30} placeholder="Ex.: Formato" autoComplete="off" value={grupo.nome} onChange={(e) => mudar(grupo.itens, e.target.value)} />
        </div>
      )}
      {visiveis.length > 0 && (
        <Chips
          rotulo={tipo}
          opcoes={visiveis.map((v) => ({ valor: v }))}
          valor={valores.filter((v) => o.todos.includes(v))}
          aoMudar={(v) => mudar([...(v as string[]).map((valor) => ({ valor, codigo: "" })), ...livres].sort((a, b) => ordemFixa(a.valor) - ordemFixa(b.valor)))}
        />
      )}
      {mais.length > 0 && !verMais && (
        <Button type="button" variant="outline" size="toque" className="self-start" onClick={() => setMaisAberto(true)}>
          Mais tamanhos
        </Button>
      )}
      {livres.length > 0 && !personalizada && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Valores escritos à mão">
          {livres.map((i) => (
            <Button key={i.valor} type="button" size="toque" aria-label={`Tirar ${i.valor}`} onClick={() => mudar(grupo.itens.filter((x) => x.valor !== i.valor))}>
              {i.valor} <X />
            </Button>
          ))}
        </div>
      )}
      {livres.length > 0 && personalizada && (
        <div className="flex flex-col gap-2" role="group" aria-label="Valores e códigos">
          {livres.map((i) => (
            <div key={i.valor} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
              <span className="truncate text-sm">{i.valor}</span>
              <Input
                className="h-11 min-w-0 font-mono uppercase lg:h-9"
                aria-label={`Código de ${i.valor}`}
                autoComplete="off"
                maxLength={6}
                placeholder="Código"
                value={i.codigo}
                onChange={(e) => mudar(grupo.itens.map((x) => (x.valor === i.valor ? { ...x, codigo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") } : x)))}
              />
              <Button type="button" variant="ghost" size="icon-toque" aria-label={`Tirar ${i.valor}`} onClick={() => mudar(grupo.itens.filter((x) => x.valor !== i.valor))}>
                <X />
              </Button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="var-outro">Outro valor</Label>
        <div className="flex gap-2">
          <Input id="var-outro" className="h-11 lg:h-9" autoComplete="off" placeholder="Ex.: 12 ao 14, Único" value={outro} onChange={(e) => setOutro(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar() } }} />
          <Button type="button" variant="secondary" size="toque" onClick={adicionar}>Adicionar</Button>
        </div>
      </div>
    </div>
  )
}
