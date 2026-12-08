import { useMemo, useRef, useState } from "react"
import { Plus, Trash2, TriangleAlert, X } from "lucide-react"
import { toast } from "sonner"
import FotosReferencia, { type FotoRef } from "@/components/cadastro/FotosReferencia"
import { TituloSecao } from "@/components/comum/TituloSecao"
import RespDialog from "@/components/RespDialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useMeuMembro, useSouGestor } from "@/lib/api"
import { blingBuscarProduto } from "@/lib/bling"
import {
  CATEGORIAS, alternarTamanho, chaveVariacao, codigoJaCadastrado, ehKit, faltaSemCorrente, gradeDeVariacoes, gradeVazia, linhasDaGrade,
  modoDe, modosDe, podeExcluirProduto, tamanhosOrdenados, trocarModo, useExcluirCadastro, usePrecoPrevia, useSalvarCadastro,
  type Grade, type ModoGrade, type ProdutoAberto,
} from "@/lib/cadastro"
import { lerNumero, numeroParaTexto, reais, reaisTexto } from "@/lib/formato"
import { nomePadrao } from "@/lib/nomeProduto"
import { useDebounce } from "@/lib/useDebounce"

const CAMPO = "h-11 lg:h-9"
type Bling = "parado" | "buscando" | "achou" | "nao" | "falhou"

// Formulário de uma peça: fotos, código e nome, grade (tamanhos x cores), preço e variações. Quem monta passa `inicial` para
// editar um produto salvo e troca a `key` para limpar e começar uma peça nova.
export default function FormularioCadastro({ inicial, aoTerminar, aoCancelar }: { inicial?: ProdutoAberto; aoTerminar: () => void; aoCancelar: () => void }) {
  const gestor = useSouGestor() ?? false
  const eu = useMeuMembro()
  const salvar = useSalvarCadastro()
  const excluir = useExcluirCadastro()
  const [id] = useState(() => inicial?.produto.id ?? crypto.randomUUID())
  const editando = !!inicial

  const [fotos, setFotos] = useState<(FotoRef | null)[]>(() => [0, 1, 2].map((i) => inicial?.referencias[i] ? { url: inicial.referencias[i].url, caminho: inicial.referencias[i].caminho, enviando: false } : null))
  const [codigo, setCodigo] = useState(inicial?.produto.codigo ?? "")
  const [nome, setNome] = useState(inicial?.produto.nome ?? "")
  const nomeEditado = useRef(editando)
  const [categoria, setCategoria] = useState(inicial?.produto.categoria ?? "")
  const [observacao, setObservacao] = useState(inicial?.produto.observacao ?? "")
  const [nomeGrade, setNomeGrade] = useState<string>(inicial?.produto.nome_grade ?? "Tamanho")
  const [grade, setGrade] = useState<Grade>(() =>
    inicial ? gradeDeVariacoes(inicial.variacoes, modoDe(inicial.produto.categoria, inicial.produto.nome_grade).todos) : gradeVazia())
  const [maisAberto, setMaisAberto] = useState(false)
  const [outroAberto, setOutroAberto] = useState(false)
  const [outro, setOutro] = useState("")
  const [mult, setMult] = useState(inicial ? numeroParaTexto(inicial.produto.multiplicador) : "")
  const [precos, setPrecos] = useState<Record<string, string>>(() =>
    Object.fromEntries((inicial?.variacoes ?? []).filter((v) => v.preco_proprio).map((v) => [chaveVariacao(v.cor ?? "", v.codigo_cor ?? "", v.tamanho ?? ""), v.preco_venda != null ? reaisTexto(v.preco_venda) : ""])))
  const codigosSalvos = useMemo(
    () => Object.fromEntries((inicial?.variacoes ?? []).map((v) => [chaveVariacao(v.cor ?? "", v.codigo_cor ?? "", v.tamanho ?? ""), v.codigo])),
    [inicial],
  )
  const [repetido, setRepetido] = useState<string | null>(null)
  const [bling, setBling] = useState<Bling>("parado")
  const verificado = useRef(inicial?.produto.codigo ?? "")
  const [erro, setErro] = useState<string | null>(null)
  const [confirmarExclusao, setConfirmarExclusao] = useState(false)

  const modos = modosDe(categoria)
  const modo = modoDe(categoria, nomeGrade)
  const linhas = useMemo(() => linhasDaGrade(grade, modo.todos), [grade, modo])
  // O que o banco já guardou de cada variação (o preço do kit vem somado da view; a tela não soma).
  const salvas = useMemo(
    () => Object.fromEntries((inicial?.variacoes ?? []).map((v) => [chaveVariacao(v.cor ?? "", v.codigo_cor ?? "", v.tamanho ?? ""), v])),
    [inicial],
  )
  const multNumero = mult.trim() ? lerNumero(mult) : null
  const previa = usePrecoPrevia(useDebounce(multNumero, 350))
  const multInvalido = !!mult.trim() && (multNumero == null || multNumero <= 0)
  const enviando = fotos.some((f) => f?.enviando)

  const mudarGrade = (f: (g: Grade) => Grade) => setGrade((g) => f(g))
  const marcarTamanho = (t: string) => mudarGrade((g) => alternarTamanho(g, modo, t))
  const tamanhosLivres = tamanhosOrdenados(grade.tamanhos, modo.todos).filter((t) => !modo.todos.includes(t))
  const escolherTipo = (valor: string) => {
    if (valor === categoria) return
    const novo = modoDe(valor)
    setCategoria(valor)
    setNomeGrade(novo.nome_grade)
    setMaisAberto(false)
    mudarGrade((g) => trocarModo(g, novo))
  }
  const escolherModo = (m: ModoGrade) => {
    setNomeGrade(m.nome_grade)
    setMaisAberto(false)
    mudarGrade((g) => trocarModo(g, m))
  }
  const maisTamanhos = modo.todos.filter((t) => !modo.destaque.includes(t))
  const verMais = maisAberto || maisTamanhos.some((t) => grade.tamanhos.includes(t))
  function adicionarOutro() {
    const t = outro.trim()
    if (!t) return
    mudarGrade((g) => ({ ...g, semTamanho: false, tamanhos: g.tamanhos.includes(t) ? g.tamanhos : [...g.tamanhos, t] }))
    setOutro("")
  }
  const tirarLinha = (chave: string) =>
    mudarGrade((g) => ({
      ...g,
      removidas: [...g.removidas, chave],
      extras: g.extras.filter((e) => chaveVariacao(e.cor, e.codigo_cor, e.tamanho) !== chave),
    }))

  async function aoSairDoCodigo() {
    const c = codigo.trim().toUpperCase()
    setCodigo(c)
    if (!c || c === verificado.current) return
    verificado.current = c
    setRepetido(null)
    codigoJaCadastrado(c, id).then((p) => c === verificado.current && setRepetido(p?.nome ?? null)).catch(() => {})
    // O Bling só ajuda a preencher o nome: se falhar, a pessoa escreve e o cadastro segue.
    setBling("buscando")
    try {
      const r = await blingBuscarProduto(c)
      if (c !== verificado.current) return
      if (r.encontrado && r.nome) {
        if (!nomeEditado.current) setNome(nomePadrao(r.nome))
        setBling("achou")
      } else setBling("nao")
    } catch {
      if (c === verificado.current) setBling("falhou")
    }
  }

  const falta = !codigo.trim() ? "Informe o código." : !nome.trim() ? "Informe o nome." : !categoria ? "Escolha o tipo de peça." : multNumero == null || multNumero <= 0 ? "Informe o multiplicador." : linhas.length === 0 ? "Marque os tamanhos (ou \"Sem tamanho\")." : faltaSemCorrente(grade, modo) ? "Para vender com corrente, marque também \"Sem corrente\"." : null
  const precoRuim = linhas.find((l) => precos[l.chave] !== undefined && (lerNumero(precos[l.chave]) ?? 0) <= 0)

  function gravar() {
    setErro(null)
    if (falta || precoRuim || multNumero == null) return
    salvar.mutate(
      {
        id,
        codigo: codigo.trim().toUpperCase(),
        nome: nome.trim(),
        categoria,
        nome_grade: modo.nome_grade,
        multiplicador: multNumero,
        observacao: observacao.trim(),
        variacoes: linhas.map((l) => ({
          cor: l.cor || null, codigo_cor: l.codigo_cor || null, tamanho: l.tamanho || null,
          preco_venda_proprio: precos[l.chave] !== undefined ? lerNumero(precos[l.chave]) : null,
        })),
        referencias: fotos.flatMap((f) => (f?.caminho ? [f.caminho] : [])),
      },
      {
        onSuccess: () => {
          toast.success(`${codigo.trim().toUpperCase()} salvo com ${linhas.length} ${linhas.length === 1 ? "variação" : "variações"}`)
          aoTerminar()
        },
        onError: (e) => setErro(e.message),
      },
    )
  }

  const produto = inicial?.produto
  return (
    <form className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); gravar() }} noValidate>
      {produto && (
        <Alert>
          <AlertTitle>Editando {produto.codigo}</AlertTitle>
          <AlertDescription className="flex flex-wrap gap-2 pt-1">
            <Button type="button" variant="outline" size="toque" onClick={aoCancelar}>
              <X /> Cancelar edição
            </Button>
            {podeExcluirProduto(produto, gestor, eu?.id) && (
              <Button type="button" variant="outline" size="toque" className="text-destructive" onClick={() => setConfirmarExclusao(true)}>
                <Trash2 /> Excluir peça
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <section className="flex flex-col gap-3" aria-label="Fotos">
        <TituloSecao>Fotos de referência</TituloSecao>
        <FotosReferencia produtoId={id} fotos={fotos} aoMudar={setFotos} />
      </section>

      <section className="flex flex-col gap-3" aria-label="Dados da peça">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cad-codigo">Código</Label>
          <Input id="cad-codigo" className={`${CAMPO} uppercase`} autoFocus autoCapitalize="characters" autoComplete="off" value={codigo} onChange={(e) => setCodigo(e.target.value)} onBlur={aoSairDoCodigo} />
          {repetido && (
            <p className="flex items-start gap-1.5 text-sm text-warning" role="status">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" /> Este código já está cadastrado no app: {repetido}.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cad-nome">Nome</Label>
          <Input id="cad-nome" className={CAMPO} autoComplete="off" value={nome} onChange={(e) => { nomeEditado.current = true; setNome(e.target.value) }} />
          {bling !== "parado" && (
            <p className="text-xs text-muted-foreground" role="status">
              {bling === "buscando" && "Procurando no Bling…"}
              {bling === "achou" && "Nome trazido do Bling. Confira e ajuste se precisar."}
              {bling === "nao" && "Este código não está no Bling. Escreva o nome."}
              {bling === "falhou" && "Não consegui falar com o Bling agora. Escreva o nome."}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium" id="cad-tipo">Tipo de peça</span>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="cad-tipo">
            {CATEGORIAS.map(([valor, texto]) => (
              <Button key={valor} type="button" size="toque" variant={categoria === valor ? "default" : "outline"} aria-pressed={categoria === valor} onClick={() => escolherTipo(valor)}>
                {texto}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cad-obs">Observação (opcional)</Label>
          <Textarea id="cad-obs" rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-label="Tamanhos">
        <TituloSecao>{modo.rotulo}</TituloSecao>
        {modos.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium" id="cad-variar">Variar por</span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="cad-variar">
              {modos.map((m) => (
                <Button key={m.nome_grade} type="button" size="toque" variant={m === modo ? "default" : "outline"} aria-pressed={m === modo} onClick={() => escolherModo(m)}>
                  {m.rotulo}
                </Button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2" role="group" aria-label={`${modo.rotulo} da peça`}>
          {[...modo.destaque, ...(verMais ? maisTamanhos : [])].map((t) => (
            <Button key={t} type="button" size="toque" variant={grade.tamanhos.includes(t) ? "default" : "outline"} aria-pressed={grade.tamanhos.includes(t)} aria-label={modo.texto?.[t] ?? t} onClick={() => marcarTamanho(t)}>
              {modo.texto?.[t] ?? t}
            </Button>
          ))}
          {maisTamanhos.length > 0 && !verMais && (
            <Button type="button" size="toque" variant="outline" onClick={() => setMaisAberto(true)}>
              Mais tamanhos
            </Button>
          )}
          {tamanhosLivres.map((t) => (
            <Button key={t} type="button" size="toque" variant="default" aria-pressed aria-label={`Tamanho ${t}`} onClick={() => marcarTamanho(t)}>
              {t} <X />
            </Button>
          ))}
          <Button type="button" size="toque" variant={outroAberto ? "secondary" : "outline"} aria-pressed={outroAberto} onClick={() => setOutroAberto((a) => !a)}>
            Outro
          </Button>
          <Button type="button" size="toque" variant={grade.semTamanho ? "default" : "outline"} aria-pressed={grade.semTamanho} onClick={() => mudarGrade((g) => ({ ...g, semTamanho: !g.semTamanho, tamanhos: [] }))}>
            Sem tamanho
          </Button>
        </div>
        {outroAberto && (
          <div className="flex gap-2">
            <Input className={CAMPO} aria-label="Outro tamanho" placeholder="Ex.: 12 ao 14, P, 45 cm" value={outro} onChange={(e) => setOutro(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); adicionarOutro() } }} />
            <Button type="button" size="toque" variant="secondary" onClick={adicionarOutro}>Adicionar</Button>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-label="Cores">
        <TituloSecao>Cores</TituloSecao>
        {grade.cores.length === 0 && <p className="text-sm text-muted-foreground">Sem cor: toque em &quot;+ Cor&quot; para separar a peça por cor. Cada cor repete a grade de tamanhos.</p>}
        {grade.cores.map((c, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Label htmlFor={`cad-cor-${i}`} className="text-xs text-muted-foreground">Cor</Label>
              <Input id={`cad-cor-${i}`} className={CAMPO} aria-label={`Cor ${i + 1}`} autoComplete="off" value={c.cor} onChange={(e) => mudarGrade((g) => ({ ...g, cores: g.cores.map((x, n) => (n === i ? { ...x, cor: e.target.value } : x)) }))} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Label htmlFor={`cad-cc-${i}`} className="text-xs text-muted-foreground">Código da cor</Label>
              <Input id={`cad-cc-${i}`} className={`${CAMPO} uppercase`} aria-label={`Código da cor ${i + 1}`} autoComplete="off" value={c.codigo_cor} onChange={(e) => mudarGrade((g) => ({ ...g, cores: g.cores.map((x, n) => (n === i ? { ...x, codigo_cor: e.target.value } : x)) }))} />
            </div>
            <Button type="button" variant="ghost" size="icon-toque" aria-label={`Tirar cor ${i + 1}`} onClick={() => mudarGrade((g) => ({ ...g, cores: g.cores.filter((_, n) => n !== i) }))}>
              <X />
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="toque" onClick={() => mudarGrade((g) => ({ ...g, cores: [...g.cores, { cor: "", codigo_cor: "" }] }))}>
            <Plus /> Cor
          </Button>
          <Button type="button" variant="outline" size="toque" onClick={() => mudarGrade((g) => ({ ...g, extras: [...g.extras, { cor: "", codigo_cor: "", tamanho: "" }] }))}>
            <Plus /> Variação personalizada
          </Button>
        </div>
        {grade.extras.map((e, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
            <Input className={CAMPO} aria-label={`Tamanho da variação personalizada ${i + 1}`} placeholder="Tamanho" value={e.tamanho} onChange={(ev) => mudarGrade((g) => ({ ...g, extras: g.extras.map((x, n) => (n === i ? { ...x, tamanho: ev.target.value } : x)) }))} />
            <Input className={CAMPO} aria-label={`Cor da variação personalizada ${i + 1}`} placeholder="Cor" value={e.cor} onChange={(ev) => mudarGrade((g) => ({ ...g, extras: g.extras.map((x, n) => (n === i ? { ...x, cor: ev.target.value } : x)) }))} />
            <Input className={`${CAMPO} uppercase`} aria-label={`Código da cor da variação personalizada ${i + 1}`} placeholder="Cód. cor" value={e.codigo_cor} onChange={(ev) => mudarGrade((g) => ({ ...g, extras: g.extras.map((x, n) => (n === i ? { ...x, codigo_cor: ev.target.value } : x)) }))} />
            <Button type="button" variant="ghost" size="icon-toque" aria-label={`Tirar variação personalizada ${i + 1}`} onClick={() => mudarGrade((g) => ({ ...g, extras: g.extras.filter((_, n) => n !== i) }))}>
              <X />
            </Button>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-3" aria-label="Preço">
        <TituloSecao>Preço</TituloSecao>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="cad-mult">Multiplicador</Label>
          <Input id="cad-mult" className={CAMPO} inputMode="decimal" autoComplete="off" placeholder="Ex.: 2 ou 1,5" aria-invalid={multInvalido} value={mult} onChange={(e) => setMult(e.target.value)} />
          {multInvalido ? (
            <p className="text-sm text-destructive">Digite um número maior que zero, com até 2 casas (ex.: 2 ou 1,5).</p>
          ) : (
            previa.data && (
              <p className="text-sm text-muted-foreground" aria-label="Prévia do preço">
                Venda <span className="font-semibold text-foreground tabular-nums">{reais(previa.data.venda)}</span> · Custo <span className="font-semibold text-foreground tabular-nums">{reais(previa.data.custo)}</span>
              </p>
            )
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-label="Variações">
        <TituloSecao contagem={linhas.length}>Variações</TituloSecao>
        {linhas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Marque os tamanhos acima (ou &quot;Sem tamanho&quot;) para ver as variações.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {linhas.map((l) => {
              const rotulo = [l.cor || l.codigo_cor, l.tamanho].filter(Boolean).join(" · ") || "Única"
              const proprio = precos[l.chave]
              const salva = salvas[l.chave]
              const kit = ehKit(categoria, l.tamanho)
              // Kit: o preço é a soma (sem corrente + corrente), feita pelo banco. Só dá para mostrar o que já foi salvo.
              const somaSalva = kit && salva?.kit && multNumero === inicial?.produto.multiplicador && salva.preco_venda != null
              return (
                <li key={l.chave} className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 p-2" aria-label={`Variação ${rotulo}`}>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{rotulo}</span>
                    {codigosSalvos[l.chave] && <span className="truncate font-mono text-xs text-muted-foreground">{codigosSalvos[l.chave]}</span>}
                  </div>
                  <Button type="button" variant="ghost" size="icon-toque" aria-label={`Tirar variação ${rotulo}`} onClick={() => tirarLinha(l.chave)}>
                    <X />
                  </Button>
                  <div className="col-span-2 flex items-center gap-2">
                    {proprio === undefined ? (
                      <>
                        {kit && !somaSalva ? (
                          <span className="min-w-20 text-sm text-muted-foreground">Kit: soma ao salvar</span>
                        ) : (
                          <span className="min-w-20 text-sm tabular-nums">
                            {somaSalva ? reais(salva.preco_venda!) : previa.data ? reais(previa.data.venda) : "—"}
                            {kit && <span className="ml-1.5 text-xs text-muted-foreground">kit</span>}
                          </span>
                        )}
                        <Button type="button" variant="outline" size="toque" onClick={() => setPrecos((p) => ({ ...p, [l.chave]: (somaSalva ? salva.preco_venda : previa.data?.venda) != null ? reaisTexto((somaSalva ? salva.preco_venda : previa.data?.venda)!) : "" }))}>
                          Mudar preço
                        </Button>
                      </>
                    ) : (
                      <>
                        <Input className={`${CAMPO} w-28`} inputMode="decimal" aria-label={`Preço de ${rotulo}`} value={proprio} onChange={(e) => setPrecos((p) => ({ ...p, [l.chave]: e.target.value }))} />
                        <Button type="button" variant="ghost" size="toque" onClick={() => setPrecos((p) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== l.chave)))}>
                          Preço padrão
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {(erro || precoRuim) && (
        <Alert variant="destructive" role="alert">
          <TriangleAlert />
          <AlertDescription>{erro ?? "Confira o preço próprio das variações: precisa ser maior que zero."}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col gap-2">
        <Button type="submit" size="xl" disabled={salvar.isPending || enviando || !!falta || !!precoRuim}>
          {(salvar.isPending || enviando) && <Spinner />} {enviando ? "Enviando fotos…" : editando ? "Salvar alterações" : "Salvar peça"}
        </Button>
        {falta && <p className="text-center text-xs text-muted-foreground">{falta}</p>}
      </div>

      <RespDialog aberto={confirmarExclusao} aoMudar={setConfirmarExclusao} titulo={`Excluir ${produto?.codigo ?? "peça"}?`} descricao="A peça sai da lista e do cadastro. Os dados continuam guardados no banco.">
        <div className="flex flex-col gap-2 pt-2 sm:flex-row-reverse sm:justify-start">
          <Button type="button" variant="destructive" size="toque" disabled={excluir.isPending} onClick={() => produto && excluir.mutate(produto.id, {
            onSuccess: () => { setConfirmarExclusao(false); toast.success(`${produto.codigo} excluída`); aoTerminar() },
            onError: (e) => { setConfirmarExclusao(false); setErro(e.message) },
          })}>
            {excluir.isPending && <Spinner />} Excluir
          </Button>
          <Button type="button" variant="outline" size="toque" onClick={() => setConfirmarExclusao(false)}>Voltar</Button>
        </div>
      </RespDialog>
    </form>
  )
}
