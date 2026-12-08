import { useState, type ComponentType } from "react"
import { Baby, Diamond, ChevronLeft, ChevronRight, Gem, MoveHorizontal, Minus, Palette, PenLine, Pencil, Plus, Ruler, Trash2, X } from "lucide-react"
import { BolinhaCor, BolinhaDe } from "@/components/cadastro/BolinhaCor"
import { Chips } from "@/components/cadastro/Chips"
import RespDialog from "@/components/RespDialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import SeletorPedras from "@/components/cadastro/SeletorPedras"
import { Input } from "@/components/ui/input"
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item"
import { Label } from "@/components/ui/label"
import {
  EXPLICACAO_TIPO, MAX_GRUPOS, ehTipoCor, faltaNaGrade, idVariacao, itensOrdenados, nomeDoGrupo, opcoesDe, soCodigoProprio, tiposQueCabem, useGruposPersonalizados, useSiglaSugerida,
  type CorLista, type Grade, type Grupo, type GrupoPersonalizado, type Item as ItemGrupo, type Tipo,
} from "@/lib/cadastro"
import { cn } from "@/lib/utils"

const ICONES: Record<Tipo, ComponentType> = { Tamanho: Ruler, Comprimento: MoveHorizontal, Espessura: Minus, Cor: Palette, Pedra: Gem, "Tamanho da pedra": Diamond, Criança: Baby, Personalizada: PenLine }

// Grupo sem valor (ou personalizada sem nome) não fica na grade.
const vazia = (g: Grade): Grade => ({ ...g, grupos: g.grupos.filter((x) => x.itens.length > 0 && nomeDoGrupo(x)) })

type Gaveta = { passo: 1 | "salvas" | 2; indice?: number; novo: boolean }

const semAcento = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
const primeiraMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const soCodigo = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6)

// Passo 4 da tela: as variações da peça. Sem nenhuma, a peça é única. "Adicionar variação" abre uma gaveta em 2 passos
// (que variação? depois os valores); cada grupo escolhido vira um cartão. Cada tipo fixo entra uma vez, Personalizada quantas quiser
// (até 4 grupos). O código sugerido de cada cor ou pedra vem do banco (`sugerido`).
export default function VariacoesEditor({ categoria, grade, aoMudar, cores, sugerido, codigoPai, codigosProprios, aoMudarCodigo, errosCodigo }: {
  categoria: string
  grade: Grade
  aoMudar: (g: Grade) => void
  cores: CorLista[]
  sugerido: (grupo: string, valor: string) => string | null
  codigoPai: string // o código do produto, para a prévia do código completo de cada cor
  codigosProprios: Record<string, string> // código completo escrito pela pessoa, por `idVariacao`
  aoMudarCodigo: (id: string, texto: string | null) => void
  errosCodigo: Record<string, string>
}) {
  const [gaveta, setGaveta] = useState<Gaveta | null>(null)
  const cabem = tiposQueCabem(categoria, grade)
  const temGrupo = grade.grupos.length > 0
  const grupoAberto = gaveta?.indice != null ? grade.grupos[gaveta.indice] : undefined
  const salvas = useGruposPersonalizados().data ?? []
  const salvasLivres = salvas.filter((s) => !grade.grupos.some((g) => semAcento(nomeDoGrupo(g)) === semAcento(s.nome)))

  function fechar() {
    aoMudar(vazia(grade))
    setGaveta(null)
  }
  function escolherTipo(tipo: Tipo, nome?: string) {
    if (tipo === "Personalizada" && nome === undefined && salvasLivres.length > 0) return setGaveta({ passo: "salvas", novo: true })
    aoMudar({ ...grade, grupos: [...grade.grupos, { tipo, nome: nome ?? "", itens: [] }] })
    setGaveta({ passo: 2, indice: grade.grupos.length, novo: true })
  }
  function voltar() {
    const eraPersonalizada = grupoAberto?.tipo === "Personalizada"
    aoMudar(vazia({ ...grade, grupos: grade.grupos.filter((_, n) => n !== gaveta?.indice) }))
    setGaveta({ passo: eraPersonalizada && salvasLivres.length > 0 ? "salvas" : 1, novo: true })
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
              {itensOrdenados(categoria, g).map((i) => (
                <Badge key={i.valor} variant="secondary">
                  {ehTipoCor(g.tipo) && (i.hex ? <BolinhaCor hex={i.hex} /> : <BolinhaDe nome={i.valor} cores={cores} />)}
                  {i.valor}
                </Badge>
              ))}
            </CardContent>
          </Card>
        )
      })}
      {temGrupo && cabem.length > 0 && (
        <Button type="button" variant="ghost" size="toque" className="self-start" onClick={() => setGaveta({ passo: 1, novo: true })}>
          <Plus /> Adicionar outra variação
        </Button>
      )}
      {grade.grupos.length >= MAX_GRUPOS && <p className="text-xs text-muted-foreground">Máximo de {MAX_GRUPOS} variações.</p>}

      <RespDialog
        aberto={!!gaveta}
        aoMudar={(a) => !a && fechar()}
        teclado
        titulo={gaveta?.passo === "salvas" ? "Variação personalizada" : gaveta?.passo === 2 && grupoAberto ? (grupoAberto.tipo === "Personalizada" ? "Variação personalizada" : grupoAberto.tipo === "Cor" ? "Cores" : grupoAberto.tipo === "Pedra" ? "Pedras" : grupoAberto.tipo) : "Que variação?"}
        descricao={gaveta?.passo === 2 ? "Marque tudo o que a peça tem." : gaveta?.passo === "salvas" ? "Use uma já salva ou crie uma nova." : "Escolha o que muda de uma peça para outra."}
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
        {gaveta?.passo === "salvas" && (
          <div className="flex flex-col gap-2 pb-2">
            <Button type="button" variant="ghost" size="toque" className="-mt-1 self-start" onClick={() => setGaveta({ passo: 1, novo: true })}>
              <ChevronLeft /> Voltar
            </Button>
            {salvasLivres.map((s) => (
              <Item key={s.id} asChild variant="outline">
                <button type="button" className="text-left" onClick={() => escolherTipo("Personalizada", s.nome)}>
                  <ItemMedia variant="icon"><PenLine /></ItemMedia>
                  <ItemContent>
                    <ItemTitle>{s.nome}</ItemTitle>
                    <ItemDescription>{s.valores.map((v) => v.valor).join(" · ")}</ItemDescription>
                  </ItemContent>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </button>
              </Item>
            ))}
            <Item asChild variant="outline">
              <button type="button" className="text-left" onClick={() => escolherTipo("Personalizada", "")}>
                <ItemMedia variant="icon"><Plus /></ItemMedia>
                <ItemContent>
                  <ItemTitle>Criar nova</ItemTitle>
                  <ItemDescription>Com o nome e os códigos que você escolher</ItemDescription>
                </ItemContent>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            </Item>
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
              <PassoCor grupo={grupoAberto} aoMudar={(g) => mudarGrupo(gaveta.indice!, g)} cores={cores} sugerido={sugerido}
                completo={{ unica: grade.grupos.length === 1, pai: codigoPai, proprios: codigosProprios, aoMudar: aoMudarCodigo, erros: errosCodigo }} />
            ) : (
              <PassoMedida categoria={categoria} grupo={grupoAberto} aoMudar={(g) => mudarGrupo(gaveta.indice!, g)} salvas={salvas} />
            )}
            <PassoRodape grade={grade} grupo={grupoAberto} aoPronto={fechar} />
          </div>
        )}
      </RespDialog>
    </div>
  )
}

function PassoRodape({ grade, grupo, aoPronto }: { grade: Grade; grupo: Grupo; aoPronto: () => void }) {
  const n = grupo.itens.length
  const falta = faltaNaGrade(grade)
  return (
    <div className="flex flex-col gap-2">
      {falta && n > 0 && <p className="text-xs text-muted-foreground">{falta}</p>}
      <Button type="button" size="xl" disabled={n === 0 || !!falta} onClick={aoPronto}>
        Pronto ({n})
      </Button>
    </div>
  )
}

const CAMPO_CODIGO = "h-11 min-w-0 text-base font-mono uppercase lg:h-9 lg:text-sm"

// Código completo da variação (ex. BRP0091-CR) editável: vale quando o fornecedor tem um código só para aquela cor (BRP0091A). Só aparece
// quando a cor ou pedra é a ÚNICA variação da peça: aí o valor sozinho é a variação inteira (`idVariacao` só com ele). Com mais de uma
// variação a edição na gaveta não alcança nenhuma combinação: cada uma se muda em "Confira as variações".
type Completo = { unica: boolean; pai: string; proprios: Record<string, string>; aoMudar: (id: string, texto: string | null) => void; erros: Record<string, string> }

// Código de cada cor, pedra ou valor marcado: rótulo e UM campo (já vem o sugerido; mude só se a etiqueta tiver outro). Quando a cor ou
// pedra é a única variação e o produto já tem código, o campo é o código completo (pai-SIGLA): escrever pai-XX muda só a sigla (XX);
// qualquer outro código vira o código próprio da variação (o fornecedor tem um código só para ela, ex. BRP0091A). Sem isso, o campo é a sigla.
function ListaCodigos({ itens, tipo, cores, sugerido, mudar, completo }: { itens: ItemGrupo[]; tipo: Tipo; cores: CorLista[]; sugerido: (grupo: string, valor: string) => string | null; mudar: (itens: ItemGrupo[]) => void; completo: Completo }) {
  if (itens.length === 0) return null
  const pai = completo.pai.trim().toUpperCase()
  const inteiro = completo.unica && !!pai
  const daPedra = tipo === "Pedra" ? "pedra" : "cor"
  const mudarSigla = (valor: string, codigo: string) => mudar(itens.map((i) => (i.valor === valor ? { ...i, codigo } : i)))
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">{inteiro ? `Código de cada ${daPedra}` : `Sigla de cada ${daPedra}`}: já vem sugerido. Mude só se a etiqueta tiver outro.</p>
      {itens.map((c) => {
        const sug = sugerido(tipo, c.valor)
        const idv = idVariacao([{ grupo: tipo, valor: c.valor }])
        const montado = pai && (c.codigo || sug) ? `${pai}-${c.codigo || sug}` : ""
        const proprio = completo.proprios[idv]
        const erro = inteiro ? completo.erros[idv] : undefined
        const mudado = inteiro ? proprio !== undefined || (!!c.codigo && c.codigo !== sug) : !!c.codigo && c.codigo !== sug
        const voltar = () => { mudarSigla(c.valor, ""); if (proprio !== undefined) completo.aoMudar(idv, null) }
        // pai-SIGLA (1 a 6 letras ou números) muda a sigla; o resto é código próprio.
        const escrever = (texto: string) => {
          const t = soCodigoProprio(texto)
          const sigla = t.startsWith(`${pai}-`) ? t.slice(pai.length + 1) : null
          if (sigla && /^[A-Z0-9]{1,6}$/.test(sigla)) {
            mudarSigla(c.valor, sigla === sug ? "" : sigla)
            if (proprio !== undefined) completo.aoMudar(idv, null)
          } else completo.aoMudar(idv, t === montado ? null : t)
        }
        return (
          <div key={c.valor} className="flex flex-col gap-1.5">
            <Label htmlFor={`cor-cod-${c.valor}`} className="min-w-0 gap-1.5 text-sm">
              {c.hex ? <BolinhaCor hex={c.hex} /> : <BolinhaDe nome={c.valor} cores={cores} />}
              <span className="truncate">{c.valor}</span>
            </Label>
            <div className="flex items-center gap-1">
              {inteiro ? (
                <Input
                  id={`cor-cod-${c.valor}`}
                  className={cn(CAMPO_CODIGO, "flex-1")}
                  aria-label={`Código completo de ${c.valor}`}
                  aria-invalid={!!erro}
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={40}
                  placeholder={montado ? undefined : "Código completo"}
                  value={proprio ?? montado}
                  onChange={(e) => escrever(e.target.value)}
                  onBlur={() => { if (proprio !== undefined && !proprio.trim()) completo.aoMudar(idv, null) }}
                />
              ) : (
                <Input
                  id={`cor-cod-${c.valor}`}
                  className={cn(CAMPO_CODIGO, "flex-1")}
                  aria-label={`Código de ${c.valor}`}
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={6}
                  placeholder={sug ? undefined : "Sigla"}
                  value={c.codigo || sug || ""}
                  onChange={(e) => mudarSigla(c.valor, soCodigo(e.target.value))}
                />
              )}
              {mudado && sug && (
                <Button type="button" variant="ghost" size="icon-toque" aria-label={`Voltar ao código sugerido de ${c.valor}`} onClick={voltar}>
                  <X />
                </Button>
              )}
            </div>
            {erro ? <p className="text-xs text-destructive">{erro}</p> : proprio ? <p className="text-xs text-muted-foreground">Código próprio desta {daPedra}.</p> : null}
          </div>
        )
      })}
      {!completo.unica && <p className="text-xs text-muted-foreground">O código completo de cada combinação se muda em “Confira as variações”.</p>}
    </div>
  )
}

// Campo "Nova cor" / "Nova pedra": ao digitar aparece o chip tracejado "+ Nome" com a sigla que o banco sugere; tocar (ou Enter) marca.
function NovaCorOuPedra({ tipo, lista, itens, sugerido, adicionar }: { tipo: "Cor" | "Pedra"; lista: CorLista[]; itens: ItemGrupo[]; sugerido: (grupo: string, valor: string) => string | null; adicionar: (nome: string, hex?: string) => void }) {
  const [texto, setTexto] = useState("")
  const [hex, setHex] = useState("")
  const nome = primeiraMaiuscula(texto.trim())
  const usadas = itens.filter((i) => !lista.some((c) => c.nome === i.valor)).map((i) => sugerido(tipo, i.valor)).filter((x): x is string => !!x)
  const sigla = useSiglaSugerida(nome, usadas).data
  const existente = lista.find((c) => semAcento(c.nome) === semAcento(nome))
  const marcada = itens.some((i) => semAcento(i.valor) === semAcento(nome))
  const incluir = () => {
    if (!nome) return
    if (!marcada) adicionar(existente?.nome ?? nome, existente ? undefined : hex || undefined)
    setTexto("")
    setHex("")
  }
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`nova-${tipo}`}>{tipo === "Pedra" ? "Nova pedra" : "Nova cor"}</Label>
      <Input
        id={`nova-${tipo}`}
        className="h-11 text-base lg:h-9 lg:text-sm"
        autoComplete="off"
        maxLength={30}
        placeholder={tipo === "Pedra" ? "Ex.: Turmalina" : "Ex.: Turquesa"}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); incluir() } }}
      />
      {nome.length >= 2 && !marcada && (
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="toque" className="border-dashed" aria-label={`Adicionar ${existente?.nome ?? nome}`} onClick={incluir}>
            {existente ? <BolinhaCor hex={existente.hex} efeito={existente.efeito} /> : <BolinhaCor hex={hex} />}
            <Plus /> {existente?.nome ?? nome}
          </Button>
          {!existente && sigla && <span className="font-mono text-xs text-muted-foreground">{sigla}</span>}
          {!existente && (
            <label className="relative ml-auto flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 text-xs text-muted-foreground" title="Cor da bolinha">
              <BolinhaCor hex={hex} className="size-6" />
              <span className="sr-only">Cor da bolinha</span>
              <input
                type="color"
                aria-label="Cor da bolinha"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
                value={hex || "#cccccc"}
                onChange={(e) => setHex(e.target.value.toUpperCase())}
              />
            </label>
          )}
        </div>
      )}
    </div>
  )
}

// Pedras agrupadas como na loja (Zircônia, moissanite e vidro ficam em Sintéticas).
const SECOES_PEDRA: { titulo: string; grupos: string[] }[] = [
  { titulo: "Pedra natural", grupos: ["Pedra natural"] },
  { titulo: "Pérola", grupos: ["Pérola"] },
  { titulo: "Sintéticas", grupos: ["Sintéticas"] },
]

function PassoCor({ grupo, aoMudar, cores, sugerido, completo }: { grupo: Grupo; aoMudar: (g: Grupo) => void; cores: CorLista[]; sugerido: (grupo: string, valor: string) => string | null; completo: Completo }) {
  const tipo = grupo.tipo as "Cor" | "Pedra"
  const lista = cores.filter((c) => c.pedra === (tipo === "Pedra"))
  const itens = grupo.itens
  const bolinha = (n: string) => { const x = itens.find((i) => i.valor === n); return x?.hex ? <BolinhaCor hex={x.hex} /> : <BolinhaDe nome={n} cores={lista} /> }
  const opcao = (n: string) => ({ valor: n, nome: n, rotulo: <span className="inline-flex items-center gap-2">{bolinha(n)}{n}</span> })
  const nomes = itens.map((i) => i.valor)
  const noBanco = new Set(lista.map((c) => c.nome))
  const fora = nomes.filter((n) => !noBanco.has(n)) // escrita agora, ou de um produto antigo: não está na lista
  const mudar = (novos: ItemGrupo[]) => aoMudar({ ...grupo, itens: novos })
  // `escopo`: os nomes que aquele grupo de chips mostra; só eles mudam.
  const marcar = (escopo: string[], v: string[]) =>
    mudar([...itens.filter((i) => !escopo.includes(i.valor) || v.includes(i.valor)), ...v.filter((n) => !nomes.includes(n)).map((valor) => ({ valor, codigo: "" }))])
  const ordem = [...lista.map((c) => c.nome), ...fora]
  const ordenados = [...itens].sort((a, b) => ordem.indexOf(a.valor) - ordem.indexOf(b.valor))
  const nova = <NovaCorOuPedra tipo={tipo} lista={lista} itens={itens} sugerido={sugerido} adicionar={(nome, hex) => mudar([...itens, { valor: nome, codigo: "", ...(hex ? { hex } : {}) }])} />
  if (tipo === "Cor") {
    const todos = [...lista.map((c) => c.nome), ...fora]
    return (
      <div className="flex flex-col gap-4">
        <Chips rotulo="Cores" opcoes={todos.map(opcao)} valor={nomes} aoMudar={(v) => marcar(todos, v as string[])} />
        {nova}
        <ListaCodigos itens={ordenados} tipo={tipo} cores={lista} sugerido={sugerido} mudar={mudar} completo={completo} />
      </div>
    )
  }
  const conhecidos = new Set(SECOES_PEDRA.flatMap((x) => x.grupos))
  const secoes = SECOES_PEDRA.map((x) => ({
    titulo: x.titulo,
    nomes: lista.filter((c) => x.grupos.includes(c.grupo ?? "Pedra natural") || (x.titulo === "Pedra natural" && c.grupo != null && !conhecidos.has(c.grupo))).map((c) => c.nome),
  })).filter((x) => x.nomes.length > 0).map((x) => ({ grupo: x.titulo, pedras: x.nomes }))
  return (
    <div className="flex flex-col gap-4">
      <SeletorPedras grupos={secoes} marcadas={nomes} aoMudar={(escopo, v) => marcar(escopo, v)} opcao={opcao} />
      {fora.length > 0 && <Chips rotulo="Adicionadas agora" opcoes={fora.map(opcao)} valor={fora} aoMudar={(v) => marcar(fora, v as string[])} />}
      {nova}
      <ListaCodigos itens={ordenados} tipo={tipo} cores={lista} sugerido={sugerido} mudar={mudar} completo={completo} />
    </div>
  )
}

function PassoMedida({ categoria, grupo, aoMudar, salvas }: { categoria: string; grupo: Grupo; aoMudar: (g: Grupo) => void; salvas: GrupoPersonalizado[] }) {
  const tipo = grupo.tipo
  const personalizada = tipo === "Personalizada"
  const o = personalizada || ehTipoCor(tipo) ? { todos: [] as string[], destaque: [] as string[] } : opcoesDe(categoria, tipo)
  const valores = grupo.itens.map((i) => i.valor)
  const [outro, setOutro] = useState("")
  const [outroCodigo, setOutroCodigo] = useState("")
  const [maisAberto, setMaisAberto] = useState(false)
  const mais = o.todos.filter((t) => !o.destaque.includes(t))
  const verMais = maisAberto || mais.some((t) => valores.includes(t))
  const visiveis = verMais ? o.todos : o.destaque
  const salva = personalizada ? salvas.find((s) => semAcento(s.nome) === semAcento(grupo.nome)) : undefined
  const valoresSalvos = salva?.valores ?? []
  const livres = grupo.itens.filter((i) => !o.todos.includes(i.valor) && !valoresSalvos.some((v) => v.valor === i.valor))
  const mudar = (itens: ItemGrupo[], nome = grupo.nome) => aoMudar({ ...grupo, nome, itens })
  const doSalvo = valoresSalvos.find((v) => semAcento(v.valor) === semAcento(outro))
  const codigoNovo = doSalvo?.codigo ?? soCodigo(outroCodigo)
  const podeAdicionar = !!outro.trim() && (!personalizada || !!codigoNovo)
  const adicionar = () => {
    const t = primeiraMaiuscula(outro.trim())
    if (!t || !podeAdicionar) return
    if (!valores.some((v) => semAcento(v) === semAcento(t))) mudar([...grupo.itens, { valor: doSalvo?.valor ?? t, codigo: personalizada ? codigoNovo : "" }])
    setOutro("")
    setOutroCodigo("")
  }
  const ordemFixa = (v: string) => (o.todos.indexOf(v) === -1 ? 999 : o.todos.indexOf(v))
  const marcarSalvos = (v: string[]) =>
    mudar([
      ...grupo.itens.filter((i) => !valoresSalvos.some((s) => s.valor === i.valor) || v.includes(i.valor)),
      ...v.filter((n) => !valores.includes(n)).map((valor) => ({ valor, codigo: valoresSalvos.find((s) => s.valor === valor)?.codigo ?? "" })),
    ])
  return (
    <div className="flex flex-col gap-4">
      {personalizada && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="var-nome">Nome da variação</Label>
          <Input id="var-nome" className="h-11 text-base lg:h-9 lg:text-sm" maxLength={30} placeholder="Ex.: Formato da pedra" autoComplete="off" value={grupo.nome} onChange={(e) => mudar(grupo.itens, e.target.value)} />
        </div>
      )}
      {visiveis.length > 0 && (
        <Chips
          rotulo={tipo}
          opcoes={visiveis.map((v) => ({ valor: v }))}
          valor={valores.filter((v) => o.todos.includes(v))}
          aoMudar={(v) => mudar([...(v as string[]).map((valor) => ({ valor, codigo: "" })), ...grupo.itens.filter((i) => !o.todos.includes(i.valor))].sort((a, b) => ordemFixa(a.valor) - ordemFixa(b.valor)))}
        />
      )}
      {valoresSalvos.length > 0 && (
        <Chips
          rotulo={`Valores salvos de ${salva!.nome}`}
          opcoes={valoresSalvos.map((v) => ({ valor: v.valor, nome: v.valor, rotulo: <>{v.valor} <span className="font-mono text-xs opacity-70">{v.codigo}</span></> }))}
          valor={valores.filter((v) => valoresSalvos.some((s) => s.valor === v))}
          aoMudar={(v) => marcarSalvos(v as string[])}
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
                className={CAMPO_CODIGO}
                aria-label={`Código de ${i.valor}`}
                autoComplete="off"
                maxLength={6}
                placeholder="Código"
                value={i.codigo}
                onChange={(e) => mudar(grupo.itens.map((x) => (x.valor === i.valor ? { ...x, codigo: soCodigo(e.target.value) } : x)))}
              />
              <Button type="button" variant="ghost" size="icon-toque" aria-label={`Tirar ${i.valor}`} onClick={() => mudar(grupo.itens.filter((x) => x.valor !== i.valor))}>
                <X />
              </Button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <div className={cn("grid gap-2", personalizada ? "grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)]" : "grid-cols-1")}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="var-outro">{personalizada ? "Valor" : "Outro valor"}</Label>
            <Input id="var-outro" className="h-11 text-base lg:h-9 lg:text-sm" autoComplete="off" placeholder={personalizada ? "Ex.: Redondo" : "Ex.: 12 ao 14, Único"} value={outro} onChange={(e) => setOutro(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar() } }} />
          </div>
          {personalizada && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="var-outro-codigo">Código</Label>
              <Input
                id="var-outro-codigo" className={CAMPO_CODIGO} autoComplete="off" maxLength={6} placeholder="Ex.: RD"
                value={doSalvo ? doSalvo.codigo : outroCodigo} readOnly={!!doSalvo}
                onChange={(e) => setOutroCodigo(soCodigo(e.target.value))}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionar() } }}
              />
            </div>
          )}
        </div>
        {personalizada && codigoNovo && <p className="text-xs text-muted-foreground">Fica …-{codigoNovo}</p>}
        <Button type="button" variant="secondary" size="toque" className="self-start" disabled={!podeAdicionar} onClick={adicionar}>Adicionar</Button>
      </div>
    </div>
  )
}
