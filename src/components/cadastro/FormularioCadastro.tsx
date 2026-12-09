import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { ArrowRight, Check, ChevronLeft, ScanBarcode, Trash2, TriangleAlert } from "lucide-react"
import { toast } from "sonner"
import { AvisoCodigo, Cod } from "@/components/cadastro/AvisoCodigo"
import { Chips } from "@/components/cadastro/Chips"
import DetalhesTecnicos from "@/components/cadastro/DetalhesTecnicos"
import FotosReferencia, { type FotoRef } from "@/components/cadastro/FotosReferencia"
import LeitorCodigo from "@/components/cadastro/LeitorCodigo"
import IrmaosBling from "@/components/cadastro/IrmaosBling"
import Localizacao from "@/components/cadastro/Localizacao"
import RevisaoVariacoes, { FOTOS_POR_VARIACAO } from "@/components/cadastro/RevisaoVariacoes"
import VariacoesEditor from "@/components/cadastro/VariacoesEditor"
import GuiaMedidas from "@/components/cadastro/GuiaMedidas"
import RespDialog from "@/components/RespDialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useMeuMembro, useSouGestor } from "@/lib/api"
import { blingBuscarProduto } from "@/lib/bling"
import { conferirNaOlist, guardarDaCopia, useConferenciaOlist } from "@/lib/olist"
import { consultarCodigoInfo, copiaFresca, useCodigoInfo, VALIDADE_COPIA_BLING } from "@/lib/codigoInfo"
import { codigoModelo } from "@/lib/codigoBase"
import { candidatosBling, categoriaDoNome, coresDoBling, multiplicadoresDosIrmaos, type NovoValor, type TipoIrmaos } from "@/lib/irmaosBling"
import { supabase } from "@/lib/supabase"
import {
  agruparPorAparencia, atributosParaEnvio, caminhosDaVariacao, chaveFotoPropria, separarFotosSalvas, atributosSalvos, chaveAparencia, CATEGORIAS, codigoEmRascunho, codigoJaCadastrado, codigosDerivados, entradaPrevia, errosDosCodigosProprios, faltaNaGrade, lerDecimal, mascaraMultiplicador, gradeCorDe, gradeDeVariacoes, gradeVazia, idVariacao,
  linhasDaGrade, nomeGradeDe, podeEditarProduto, podeExcluirProduto, rotuloVariacao, trocarCategoria, useCores, useExcluirCadastro, usePrevia,
  useDescartarRascunho, useSalvarCadastro, useSalvarRascunho, variaPorPedra, variaPorTamanhoPedra, type Atributo, type DadosRascunho, type Grade, type ProdutoAberto, type RascunhoAberto,
} from "@/lib/cadastro"
import { chavesDeMedida, detalhesAoAbrir, detalhesDaPeca, localizacaoCompleta, medidasDe, type DetalhesTexto } from "@/lib/cadastroDetalhes"
import { numeroParaTexto } from "@/lib/formato"
import { nomePadrao, variacoesNoNome } from "@/lib/nomeProduto"
import { useDebounce } from "@/lib/useDebounce"

const CAMPO = "h-11 text-base md:text-base lg:h-9 lg:text-sm"
type Bling = "parado" | "buscando" | "achou" | "nao" | "falhou"

function Secao({ n, titulo, contagem, acao, children }: { n: number; titulo: string; contagem?: number; acao?: ReactNode; children: ReactNode }) {
  return (
    <Card className="bg-card">
      <CardHeader>
        <CardTitle>
          <h3 className="flex items-center gap-2.5 text-lg font-semibold">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold tabular-nums" aria-hidden>{n}</span>
            {titulo}
            {contagem != null && <span className="font-normal text-muted-foreground tabular-nums">({contagem})</span>}
          </h3>
        </CardTitle>
        {acao && <CardAction>{acao}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  )
}

// Formulário de um produto (novo ou salvo), na ordem do trabalho: código, tipo, variações (com a conferência e as fotos de cada uma logo
// abaixo), nome, multiplicador, localização, detalhes técnicos, fotos do produto e, por último, a observação. Preço e código vêm do banco; aqui só se digita o multiplicador.
// `rascunho`: o formulário guardado pelo botão "Rascunho" (mesmo id e mesmas fotos); abre como um produto novo, com o que já estava preenchido.
export default function FormularioCadastro({ inicial, rascunho }: { inicial?: ProdutoAberto; rascunho?: RascunhoAberto }) {
  const navegar = useNavigate()
  const gestor = useSouGestor() ?? false
  const eu = useMeuMembro()
  const salvar = useSalvarCadastro()
  const excluir = useExcluirCadastro()
  const salvarRascunho = useSalvarRascunho()
  const descartarRascunho = useDescartarRascunho()
  const cores = useCores()
  const rd = rascunho?.rascunho.dados
  const urlsRascunho = rascunho?.urls ?? {}
  const [id] = useState(() => inicial?.produto.id ?? rascunho?.rascunho.id ?? crypto.randomUUID())
  const editando = !!inicial
  const somenteVer = !!inicial && !podeEditarProduto(inicial.produto, gestor, eu?.id)

  const daUrl = (caminho: string | null | undefined): FotoRef | null => (caminho ? { url: urlsRascunho[caminho] ?? "", caminho, enviando: false } : null)
  const [fotos, setFotos] = useState<(FotoRef | null)[]>(() => [0, 1, 2].map((i) => (inicial?.referencias[i] ? { url: inicial.referencias[i].url, caminho: inicial.referencias[i].caminho, enviando: false } : daUrl(rd?.fotos?.[i]))))
  // Fotos por APARÊNCIA (3 quadros cada, por chaveAparencia: Cor, Pedra e Personalizada; Tamanho e outras medidas não pedem foto, então Jaspe·P, M e G
  // dividem as mesmas). Peça com aparência tem foto por aparência, a não ser que "Uma foto serve para todas" esteja ligado; peça só com medidas usa as
  // fotos do produto. Produto salvo reabre por aparência só se alguma variação tem fotos; as de cada aparência são as da 1ª variação dela.
  // Uma variação pode ter fotos só dela (chaveFotoPropria), que passam na frente das da aparência (Jaspe·P com foto própria, M e G com as de Jaspe).
  const [fotosVar, setFotosVar] = useState<Record<string, (FotoRef | null)[]>>(() => {
    if (rd) return Object.fromEntries(Object.entries(rd.fotosVar ?? {}).map(([k, l]) => [k, [0, 1, 2].map((i) => daUrl(l[i]))]))
    const separadas = separarFotosSalvas((inicial?.variacoes ?? []).map((v) => {
      const atributos = atributosSalvos(v, inicial!.produto)
      return { id: idVariacao(atributos), aparencia: chaveAparencia({ atributos }), referencias: v.referencias ?? [] }
    }))
    return Object.fromEntries(Object.entries(separadas).map(([k, refs]) => [k, [0, 1, 2].map((i) => (refs[i] ? { url: inicial!.urls[refs[i]] ?? "", caminho: refs[i], enviando: false } : null))]))
  })
  const [umaFoto, setUmaFoto] = useState(() => (rd ? !!rd.umaFoto : !!inicial && !inicial.variacoes.some((v) => v.referencias?.length)))
  const [codigo, setCodigo] = useState(inicial?.produto.codigo ?? rd?.codigo ?? "")
  const [nome, setNome] = useState(inicial?.produto.nome ?? rd?.nome ?? "")
  const nomeEditado = useRef(editando || !!rd?.nome?.trim()) // nome que a pessoa já tem: a conferência do código não troca pelo do Bling
  const multEditado = useRef(editando || !!rd?.mult?.trim())
  const [categoria, setCategoria] = useState(inicial?.produto.categoria ?? rd?.categoria ?? "")
  const categoriaRef = useRef(categoria)
  useEffect(() => { categoriaRef.current = categoria }, [categoria])
  const [observacao, setObservacao] = useState(inicial?.produto.observacao ?? rd?.observacao ?? "")
  const [grade, setGrade] = useState<Grade>(() => (inicial ? gradeDeVariacoes(inicial.variacoes, inicial.produto) : rd?.grade ?? gradeVazia()))
  const [mult, setMult] = useState(inicial ? numeroParaTexto(inicial.produto.multiplicador) : rd?.mult ?? "")
  const [proprios, setProprios] = useState<Record<string, string>>(() => rd?.proprios ?? 
    Object.fromEntries((inicial?.variacoes ?? []).filter((v) => v.multiplicador_proprio != null).map((v) => [idVariacao(atributosSalvos(v, inicial!.produto)), numeroParaTexto(v.multiplicador_proprio)])))
  // Código completo escrito pela pessoa (o fornecedor não tem variante: cada cor é um código, ex. BRP0091A), por idVariacao.
  const [codigosProprios, setCodigosProprios] = useState<Record<string, string>>(() => rd?.codigosProprios ??
    Object.fromEntries((inicial?.variacoes ?? []).filter((v) => v.codigo_proprio).map((v) => [idVariacao(atributosSalvos(v, inicial!.produto)), v.codigo])))
  // Código para o qual o card dos irmãos do Bling já foi atendido (rascunho que já tem variações não pergunta de novo).
  const [cardFechado, setCardFechado] = useState(rd?.grade?.grupos?.length ? rd.codigo.trim().toUpperCase() : "")
  const [localizacao, setLocalizacao] = useState(inicial?.produto.localizacao ?? rd?.localizacao ?? "")
  const [detalhes, setDetalhes] = useState<DetalhesTexto>(() => (inicial ? detalhesAoAbrir(inicial.produto, inicial.variacoes).geral : rd?.detalhes ?? {}))
  // Medidas por valor de Tamanho, Tamanho da pedra, Espessura ou Comprimento ("P", "45cm · 3mm"); as chaves que saem da grade ficam guardadas.
  const [porMedida, setPorMedida] = useState<Record<string, DetalhesTexto>>(() => (inicial ? detalhesAoAbrir(inicial.produto, inicial.variacoes).porMedida : rd?.porMedida ?? {}))
  const [repetido, setRepetido] = useState<string | null>(null)
  const [noRascunho, setNoRascunho] = useState<string | null>(null) // nome de quem tem este código num rascunho (aviso; o rascunho não reserva o código)
  const qc = useQueryClient()
  const [bling, setBling] = useState<Bling>("parado")
  const [nomeDoBling, setNomeDoBling] = useState(false)
  const [blingCodigo, setBlingCodigo] = useState("") // código a que o estado do Bling se refere
  const [leitorAberto, setLeitorAberto] = useState(false)
  const buscandoBling = useRef("")
  const verificado = useRef(inicial?.produto.codigo ?? "")
  const [codigoConferido, setCodigoConferido] = useState(inicial?.produto.codigo ?? "") // o que vai para a Olist: ao sair do campo ou 600 ms depois de parar de digitar
  // A conferência na Olist começa 600 ms depois de parar de digitar o código (sair do campo dispara na hora).
  const codigoParado = useDebounce(codigo.trim().toUpperCase(), 600)
  useEffect(() => { setCodigoConferido(codigoParado) }, [codigoParado])
  const [erro, setErro] = useState<string | null>(null)
  const [conferindoAoSalvar, setConferindoAoSalvar] = useState(false)
  const [confirmarExclusao, setConfirmarExclusao] = useState(false)
  const [confirmarSaida, setConfirmarSaida] = useState(false)
  const [confirmarDescarte, setConfirmarDescarte] = useState(false)

  const linhas = useMemo(() => linhasDaGrade(grade, categoria), [grade, categoria])
  const tiradas = useMemo(
    () => linhasDaGrade({ ...grade, removidas: [] }, categoria).filter((l) => grade.removidas.includes(l.id)).map((l) => ({ id: l.id, rotulo: rotuloVariacao(l), atributos: l.atributos })),
    [grade, categoria],
  )
  const multNumero = mult.trim() ? lerDecimal(mult) : null
  const multInvalido = !!mult.trim() && (multNumero == null || multNumero <= 0)
  const porPedra = variaPorPedra(grade)
  const porTamanhoPedra = variaPorTamanhoPedra(grade)
  const temConfira = (linhas.length > 0 && grade.grupos.length > 0) || tiradas.length > 0
  const temAparencia = linhas.some((l) => chaveAparencia(l) !== "")
  const porVariacao = temAparencia && !umaFoto // cada aparência com as próprias fotos; senão (só medidas ou interruptor ligado) vale a foto do produto
  const aparencias = useMemo(() => agruparPorAparencia(linhas), [linhas])
  const enviando = fotos.some((f) => f?.enviando) || Object.values(fotosVar).some((l) => l.some((f) => f?.enviando))
  const caminhosDe = (l: Pick<(typeof linhas)[number], "id" | "atributos">) => caminhosDaVariacao(fotosVar, l)
  // Nome com cor, pedra ou tamanho das variações (o do Bling costuma vir de uma variação, ex. "... Jaspe P"): aviso amarelo até tirar.
  const variacoesNome = useMemo(() => variacoesNoNome(nome, linhas.flatMap((l) => l.atributos.map((a) => a.valor))), [nome, linhas])
  const avisoNome = variacoesNome.length > 0 || nomeDoBling
  const caminhosDaChave = (k: string) => (fotosVar[k] ?? []).flatMap((f) => (f?.caminho ? [f.caminho] : []))
  const doGrupo = (k: string) => caminhosDaChave(k).length
  const propriasIncompletas = linhas.find((l) => { const n = doGrupo(chaveFotoPropria(l)); return n > 0 && n < FOTOS_POR_VARIACAO })

  // Prévia dos códigos (debounce de 350 ms sobre o conteúdo, não sobre o objeto).
  const corpo = JSON.stringify(entradaPrevia(codigo, categoria, linhas))
  const corpoAtrasado = useDebounce(corpo, 350)
  const entrada = useMemo(() => JSON.parse(corpoAtrasado), [corpoAtrasado])
  const previa = usePrevia(entrada)
  const previaPronta = corpoAtrasado === corpo && previa.atual

  const mudarGrade = (g: Grade) => setGrade(g)
  const escolherCategoria = (valor: string) => {
    if (!valor || valor === categoria) return
    categoriaRef.current = valor
    setCategoria(valor)
    setGrade((g) => trocarCategoria(g, valor))
  }
  const tirarLinha = (idv: string) => setGrade((g) => ({ ...g, removidas: [...g.removidas, idv] }))
  const voltarLinha = (idv: string) => setGrade((g) => ({ ...g, removidas: g.removidas.filter((x) => x !== idv) }))
  const mudarFotosVar = (idv: string, f: (FotoRef | null)[]) => setFotosVar((m) => ({ ...m, [idv]: f }))
  const mudarProprio = (idv: string, texto: string | null) =>
    setProprios((p) => (texto === null ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== idv)) : { ...p, [idv]: texto }))

  const mudarCodigoProprio = (idv: string, texto: string | null) =>
    setCodigosProprios((p) => (texto === null ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== idv)) : { ...p, [idv]: texto }))

  // Sair do campo, Enter, botão Enviar e leitor chamam isto. `forcar` refaz a conferência mesmo do código já conferido.
  async function conferirCodigo(texto = codigo, forcar = false) {
    const c = texto.trim().toUpperCase()
    setCodigo(c)
    if (!c || (c === verificado.current && (!forcar || buscandoBling.current === c))) return // o clique em Enviar tira o foco do campo: já está buscando
    verificado.current = c
    buscandoBling.current = c
    setBlingCodigo(c)
    setRepetido(null)
    setNoRascunho(null)
    codigoJaCadastrado(c, id).then((p) => c === verificado.current && setRepetido(p?.nome ?? null)).catch(() => {})
    codigoEmRascunho(c, id).then((n) => c === verificado.current && setNoRascunho(n)).catch(() => {})
    // O Bling só ajuda a preencher nome e multiplicador: se falhar, a pessoa escreve e o cadastro segue.
    setBling("buscando")
    try {
      // Uma chamada ao banco lê as cópias locais (Bling e Olist), em ~50 ms. Cópia do Bling com mais de 2 h, vazia ou sem o código
      // (produto recém-criado) confere ao vivo, como antes. Olist fresca (< 30 min) responde sem chamar a Olist.
      const info = await consultarCodigoInfo(qc, c, forcar)
      if (c !== verificado.current) return
      if (info) guardarDaCopia(info.olist, [c], [c])
      setCodigoConferido(c) // a conferência da Olist começa depois, já com a cópia na memória (sem repetir a pergunta ao banco)
      if (/-PAI$/.test(c)) { setBling("parado"); return } // código de pai montado pelo app (BASE-PAI): no Bling só existem as cores
      const copia = info?.bling && copiaFresca(info.bling_sincronizado_em, VALIDADE_COPIA_BLING) ? info.bling : null
      const r = copia
        ? { encontrado: true, nome: copia.nome, preco: copia.preco }
        : await blingBuscarProduto(c)
      if (c !== verificado.current) return
      if (r.encontrado) {
        if (r.nome && !nomeEditado.current) { setNome(nomePadrao(r.nome)); setNomeDoBling(true) }
        if (r.preco != null && r.preco > 0 && !multEditado.current) setMult(numeroParaTexto(Math.round(r.preco * 100) / 100))
        const daPeca = categoriaDoNome(r.nome ?? "") // o nome do Bling começa pelo tipo ("Pingente ponta..."): só preenche se ainda está vazio
        if (daPeca && !categoriaRef.current) escolherCategoria(daPeca)
        setBling("achou")
      } else setBling("nao")
    } catch {
      if (c === verificado.current) setBling("falhou")
    } finally {
      if (buscandoBling.current === c) buscandoBling.current = ""
    }
  }

  // Cada variação precisa de um código final: o banco devolve null quando falta o de alguma cor, pedra ou personalizada.
  const semCodigo = previaPronta ? linhas.find((l) => !previa.codigoDe(l.chave)) : undefined

  const codigoAtual = codigo.trim().toUpperCase()
  // Código próprio vale no lugar do montado; os que o banco recusaria (formato, igual ao do produto, repetido) ficam marcados.
  // Código próprio que segue valendo quando a peça ganha outro grupo (pedra=jaspe com 32T2-07J; ao somar Tamanho, a linha vira 32T2-07J-14).
  const siglaDe = (a: Atributo) => a.codigo.trim().toUpperCase() || previa.sugerido(a.grupo, a.valor) || previa.codigoSalvo(a.grupo, a.valor)
  const derivados = codigosDerivados(linhas, codigosProprios, codigoAtual, previa.codigoDe, siglaDe)
  const efetivos = { ...derivados, ...codigosProprios } // o que vale por linha: o próprio (exato) ou o derivado dele
  const errosCodigo = errosDosCodigosProprios(linhas, efetivos, codigoAtual, previa.codigoDe)
  const codigoFinal = (l: (typeof linhas)[number]) => efetivos[l.id]?.trim().toUpperCase() || previa.codigoDe(l.chave)
  const primeiroErroCodigo = linhas.find((l) => errosCodigo[l.id])

  // Olist: o código do produto e o de cada variação (o próprio, se a pessoa escreveu um) não podem existir lá (nem inativos). Produto que já foi para a Olist não confere.
  // Os códigos das variações esperam 600 ms parados (quem escreve um código próprio não dispara uma conferência por letra).
  const finaisParados = useDebounce(JSON.stringify(previaPronta ? linhas.map(codigoFinal).filter((c): c is string => !!c) : []), 600)
  const codigosOlist = codigoAtual && codigoAtual === codigoConferido ? [codigoAtual, ...(JSON.parse(finaisParados) as string[])] : []
  const conferirOlist = !somenteVer && inicial?.produto.situacao !== "na_olist"
  // Família: na Olist o pai costuma ser XXX-PAI e as variações XXX-COR; "XXX" sozinho não aparece na pesquisa de lá.
  const familiasOlist = codigosOlist.length ? [codigoAtual] : []
  const olist = useConferenciaOlist(codigosOlist, familiasOlist, conferirOlist)
  const daFamilia = (olist.data?.encontrados ?? []).filter((p) => p.codigo.toUpperCase() === codigoAtual || p.familia === codigoAtual)
  const paiNaOlist = daFamilia.find((p) => p.codigo.toUpperCase() === codigoAtual) ?? daFamilia.find((p) => p.tipo === "P") ?? daFamilia[0]
  const varsNaOlist = (olist.data?.encontrados ?? []).filter((p) => !daFamilia.includes(p))
  const olistFalhou = olist.isError || (olist.data?.falhas.length ?? 0) > 0
  const faltaOlist = !conferirOlist ? null
    : codigoAtual && codigoAtual !== codigoConferido ? "Saia do campo Código para conferir na Olist."
    : paiNaOlist ? `${codigoAtual} já existe na Olist. Não cadastre de novo.`
    : varsNaOlist.length ? `Já existe na Olist: ${varsNaOlist.map((p) => p.codigo).join(", ")}. Mude o código dessas variações.`
    : olistFalhou ? "Não consegui conferir na Olist. Toque em Conferir de novo, no Código."
    : codigosOlist.length && !olist.data ? "Conferindo na Olist…"
    : null
  const blingAtual = blingCodigo === codigoAtual && codigoAtual ? bling : "parado"
  const olistAtual = conferirOlist && codigoAtual && codigoAtual === codigoConferido
  const olistOk = !!olistAtual && !paiNaOlist && !varsNaOlist.length && !olistFalhou && !!olist.data
  const carregando = blingAtual === "buscando" || (!!olistAtual && !olist.data && !olistFalhou)
  const avisosDoCodigo = (
    <>
      {blingAtual === "nao" && cardFechado !== codigoAtual && <AvisoCodigo><Cod c={codigoAtual} /> não existe no Bling</AvisoCodigo>}
      {blingAtual === "falhou" && <AvisoCodigo acao={{ rotulo: "Tentar de novo", aoClicar: () => void conferirCodigo(codigo, true) }}>Não consegui falar com o Bling</AvisoCodigo>}
      {olistAtual && paiNaOlist && <AvisoCodigo><Cod c={codigoAtual} /> já está na Olist</AvisoCodigo>}
      {olistAtual && !paiNaOlist && varsNaOlist.length > 0 && (
        <AvisoCodigo>Já está na Olist: <span className="font-mono font-semibold">{varsNaOlist.slice(0, 6).map((p) => p.codigo).join(", ")}{varsNaOlist.length > 6 ? ` e mais ${varsNaOlist.length - 6}` : ""}</span></AvisoCodigo>
      )}
      {olistAtual && !paiNaOlist && !varsNaOlist.length && olistFalhou && <AvisoCodigo acao={{ rotulo: "Conferir de novo", aoClicar: () => void olist.refetch() }}>Não consegui conferir na Olist</AvisoCodigo>}
      {carregando ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status"><Spinner className="size-3.5" /> Conferindo…</p>
      ) : (blingAtual === "achou" || olistOk) && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
          {blingAtual === "achou" && <><Check className="size-3.5 text-success" /> Bling</>}
          {blingAtual === "achou" && olistOk && <span aria-hidden>·</span>}
          {olistOk && <><Check className="size-3.5 text-success" /> Olist</>}
        </p>
      )}
    </>
  )
  // Irmãos do Bling: outros códigos do mesmo modelo (BRP0091 = BRP0091A, BRP0091R; 32T2-07 = 32T2-07J). O fornecedor não tem variante: cada
  // cor é um código. O card mostra o código digitado e os irmãos; a pessoa marca quais são desta peça (vêm marcados os do mesmo modelo e nome).
  const baseDoCodigo = codigoModelo(codigoAtual)
  const infoIrmaos = useCodigoInfo(blingCodigo, !editando && !somenteVer)
  const irmaos = blingCodigo === codigoAtual ? (infoIrmaos.data?.irmaos_bling ?? []) : []
  const blingDoDigitado = infoIrmaos.data?.bling ?? (blingAtual === "achou" ? { nome: "" } : null)
  const soCores = (cores.data ?? []).filter((c) => !c.pedra).map((c) => c.nome)
  const soPedras = (cores.data ?? []).filter((c) => c.pedra).map((c) => c.nome)
  const candidatos = irmaos.length ? candidatosBling(codigoAtual, blingDoDigitado, irmaos, [...soCores, ...soPedras]) : []
  const montarCores = (escolhidos: string[], tipo?: TipoIrmaos, novos?: Record<string, NovoValor>) => coresDoBling(codigoAtual, blingDoDigitado, irmaos, soCores, { pedras: soPedras, escolhidos, tipo, novos })
  const mostrarIrmaos = !editando && !somenteVer && !!codigoAtual && blingCodigo === codigoAtual && cardFechado !== codigoAtual && (irmaos.length > 0 || baseDoCodigo !== codigoAtual)
  const usarBase = () => { setCodigo(baseDoCodigo); void conferirCodigo(baseDoCodigo, true) }
  const criarCores = async (escolhidos: string[], tipo: TipoIrmaos, novos?: Record<string, NovoValor>) => {
    const g = montarCores(escolhidos, tipo, novos)
    if (!g) return
    const antes = codigoAtual
    // O tipo de peça vem antes da grade: trocarCategoria só tira da grade o que a peça não pode ter.
    setGrade(categoriaRef.current ? trocarCategoria(g.grade, categoriaRef.current) : g.grade)
    setCodigosProprios(g.codigos)
    setCardFechado(g.pai)
    // O produto passa a ter o código do modelo (ou MODELO-PAI quando o modelo também é uma cor): confere de novo na Olist.
    setCodigo(g.pai)
    if (g.pai !== antes) void conferirCodigo(g.pai, true)
    // Multiplicador: o preço do Bling é o multiplicador. Uma leitura só; se falhar, segue sem (a pessoa digita).
    try {
      const lidos = [...new Set([...Object.values(g.codigos), antes])].map((c) => c.toUpperCase())
      const { data, error } = await supabase.from("bling_produtos").select("codigo, preco").in("codigo", lidos).is("sumiu_em", null)
      if (error || !data) return
      const m = multiplicadoresDosIrmaos(Object.fromEntries(data.map((r) => [String(r.codigo).toUpperCase(), Number(r.preco)])), antes, g.codigos)
      if (m.produto != null && !multEditado.current) {
        setMult(numeroParaTexto(m.produto))
        multEditado.current = true // a conferência do código novo não sobrescreve
      }
      if (Object.keys(m.proprios).length) setProprios((p) => ({ ...p, ...Object.fromEntries(Object.entries(m.proprios).map(([id, n]) => [id, numeroParaTexto(n)])) }))
    } catch { /* sem o preço do Bling, a pessoa digita o multiplicador */ }
  }
  const chavesMedida = useMemo(() => chavesDeMedida(linhas), [linhas])
  const det = detalhesDaPeca({ categoria, linhas, variaPorPedra: porPedra, variaPorTamanhoPedra: porTamanhoPedra, geral: detalhes, porMedida })
  const propriosRuins = linhas.some((l) => proprios[l.id]?.trim() && (lerDecimal(proprios[l.id]) ?? 0) <= 0)
  const falta = !codigo.trim() ? "Informe o código."
    : !nome.trim() ? "Informe o nome."
    : !categoria ? "Escolha o tipo de peça."
    : multNumero == null || multNumero <= 0 ? "Informe o multiplicador."
    : faltaNaGrade(grade)
    ?? (linhas.length === 0 ? "Deixe ao menos uma variação." : null)
    ?? (semCodigo ? `Falta o código de uma variação (${rotuloVariacao(semCodigo)}).` : null)
    ?? (primeiroErroCodigo ? `Código da variação ${rotuloVariacao(primeiroErroCodigo)}: ${errosCodigo[primeiroErroCodigo.id]}` : null)
    ?? faltaOlist
    ?? (propriosRuins ? "Confira o multiplicador das variações: número maior que zero." : null)
    ?? (localizacao && !localizacaoCompleta(localizacao) ? "Escolha a gaveta da localização (ou toque em Limpar)." : null)
    ?? det.erro
    ?? (enviando ? "Enviando as fotos…" : null)
    ?? (editando ? null
      : porVariacao ? (() => {
        // A aparência precisa das 3 fotos, a não ser que todas as variações dela tenham fotos próprias; foto própria começada vai até 3.
        const g = aparencias.find((x) => doGrupo(x.chave) < FOTOS_POR_VARIACAO && x.linhas.some((l) => doGrupo(chaveFotoPropria(l)) === 0))
        if (g) return `Faltam fotos de ${g.rotulo} (${doGrupo(g.chave)}/${FOTOS_POR_VARIACAO}).`
        const p = propriasIncompletas
        return p ? `Faltam fotos de ${rotuloVariacao(p)} (${doGrupo(chaveFotoPropria(p))}/${FOTOS_POR_VARIACAO}).` : null
      })()
      : fotos.some((f) => f?.caminho) ? null : "Tire ao menos uma foto.")
    ?? (previa.isError ? "Não consegui montar os códigos das variações. Confira a internet." : null)
    ?? (!previaPronta ? "Montando os códigos das variações…" : null)

  // Rascunho aberto: confere o código que já estava preenchido (avisos do Bling, da Olist e de código repetido).
  useEffect(() => {
    if (!rd?.codigo?.trim()) return
    const t = setTimeout(() => void conferirCodigo(rd.codigo), 0)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const instantaneo = JSON.stringify([fotos.map((f) => f?.caminho ?? null), Object.entries(fotosVar).map(([k, l]) => [k, l.map((f) => f?.caminho ?? null)]), umaFoto, codigo, nome, categoria, observacao, grade, mult, proprios, codigosProprios, detalhes, porMedida, localizacao])
  const [inicialSnap] = useState(instantaneo)
  const sujo = instantaneo !== inicialSnap

  // O formulário como está (o que a pessoa tiver, sem exigir nada): o que o botão "Rascunho" guarda.
  const dadosDoRascunho = (): DadosRascunho => ({
    fotos: fotos.map((f) => f?.caminho ?? null),
    fotosVar: Object.fromEntries(Object.entries(fotosVar).map(([k, l]) => [k, l.map((f) => f?.caminho ?? null)])),
    umaFoto, codigo, nome, categoria, observacao, grade, mult, proprios, codigosProprios, detalhes, porMedida, localizacao,
  })
  const guardarRascunho = () => {
    setErro(null)
    if (enviando || salvarRascunho.isPending) return
    salvarRascunho.mutate({ id, dados: dadosDoRascunho() }, {
      onSuccess: () => { setConfirmarSaida(false); toast.success("Rascunho salvo"); navegar("/cadastro") },
      onError: (e) => { setConfirmarSaida(false); setErro(e.message) },
    })
  }

  async function gravar() {
    setErro(null)
    if (falta || multNumero == null || conferindoAoSalvar) return
    const cod = codigo.trim().toUpperCase()
    // Última conferência na Olist antes de gravar: não usa o que foi conferido antes; a função responde as variações pela tabela local (quando
    // fresca) e só pergunta à Olist o código do produto.
    if (conferirOlist) {
      setConferindoAoSalvar(true)
      try {
        const r = await conferirNaOlist([cod, ...linhas.map(codigoFinal).filter((c): c is string => !!c)], familiasOlist, { aoSalvar: true })
        if (r.encontrados.length) return setErro(`Já existe na Olist: ${r.encontrados.map((p) => p.codigo).join(", ")}. Nada foi salvo.`)
        if (r.falhas.length) return setErro("Não consegui conferir na Olist. Nada foi salvo; tente de novo.")
      } catch {
        return setErro("Não consegui conferir na Olist. Nada foi salvo; tente de novo.")
      } finally {
        setConferindoAoSalvar(false)
      }
    }
    salvar.mutate(
      {
        id,
        codigo: cod,
        nome: nome.trim(),
        categoria,
        nome_grade: nomeGradeDe(grade),
        grade_cor: gradeCorDe(grade),
        multiplicador: multNumero,
        observacao: observacao.trim(),
        detalhes: det.produto,
        localizacao,
        variacoes: linhas.map((l, i) => ({
          atributos: atributosParaEnvio(l),
          ...(efetivos[l.id]?.trim() ? { codigo: efetivos[l.id].trim().toUpperCase() } : {}),
          multiplicador_proprio: proprios[l.id]?.trim() ? lerDecimal(proprios[l.id]) : null,
          detalhes: det.variantes[i],
          referencias: porVariacao ? caminhosDe(l) : [],
        })),
        // Por aparência, cada variação leva as fotos da sua aparência (repetidas entre os tamanhos; o banco só proíbe repetir dentro da mesma variação)
        // e o produto fica com as da 1ª aparência (miniatura da lista e fila da foto de IA; não as fotos próprias de uma medida); senão, com as próprias.
        referencias: porVariacao ? (doGrupo(chaveAparencia(linhas[0])) ? caminhosDaChave(chaveAparencia(linhas[0])) : caminhosDe(linhas[0])) : fotos.flatMap((f) => (f?.caminho ? [f.caminho] : [])),
      },
      {
        onSuccess: () => {
          toast.success(`${cod} salvo`, { action: { label: "Cadastrar outro", onClick: () => navegar("/cadastro/novo") } })
          navegar("/cadastro")
        },
        onError: (e) => setErro(e.message),
      },
    )
  }

  const sair = () => (sujo && !somenteVer ? setConfirmarSaida(true) : navegar("/cadastro"))
  const produto = inicial?.produto

  return (
    <form className="mx-auto flex w-full max-w-2xl flex-col gap-8" onSubmit={(e) => { e.preventDefault(); void gravar() }} noValidate>
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon-toque" aria-label="Voltar para a lista" onClick={sair}><ChevronLeft /></Button>
        <h2 className="min-w-0 flex-1 truncate font-heading text-lg font-semibold">{produto ? <span className="font-mono">{produto.codigo}</span> : rascunho ? "Rascunho" : "Novo produto"}</h2>
        {produto && podeExcluirProduto(produto, gestor, eu?.id) && (
          <Button type="button" variant="ghost" size="icon-toque" className="text-destructive hover:text-destructive" aria-label="Excluir peça" onClick={() => setConfirmarExclusao(true)}><Trash2 /></Button>
        )}
      </div>
      {somenteVer && (
        <Alert>
          <AlertDescription>Você está só vendo: quem cadastrou (antes de aprovar) ou o gestor edita.</AlertDescription>
        </Alert>
      )}

      <fieldset disabled={somenteVer} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <Secao n={1} titulo="Código">
          <div className="flex flex-col gap-1.5">
            <div className="flex gap-2">
              <Input id="cad-codigo" aria-label="Código" className={`${CAMPO} min-w-0 flex-1 font-mono uppercase`} autoFocus={!editando && !rascunho} autoCapitalize="characters" autoComplete="off" enterKeyHint="send" value={codigo} onChange={(e) => setCodigo(e.target.value)} onBlur={() => void conferirCodigo()} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void conferirCodigo(codigo, true) } }} />
              <Button type="button" variant="outline" size="icon-toque" className="lg:size-9" aria-label="Ler código de barras" onClick={() => setLeitorAberto(true)}><ScanBarcode /></Button>
              <Button type="button" size="icon-toque" className="lg:size-9" aria-label="Enviar código" onClick={() => void conferirCodigo(codigo, true)}><ArrowRight /></Button>
            </div>
            {avisosDoCodigo}
            {mostrarIrmaos && (
              <IrmaosBling key={`${codigoAtual}:${candidatos.map((c) => c.codigo).join(",")}`} base={baseDoCodigo} candidatos={candidatos} cores={soCores} pedras={soPedras} categoria={categoria}
                aoUsarBase={baseDoCodigo !== codigoAtual ? usarBase : undefined} aoCriarCores={(e, t, n) => void criarCores(e, t, n)} paiPara={(e, t) => montarCores(e, t)?.pai ?? null} />
            )}
            <LeitorCodigo aberto={leitorAberto} aoFechar={() => setLeitorAberto(false)} aoUsar={(c) => { setLeitorAberto(false); void conferirCodigo(c, true) }} />
            {repetido && (
              <p className="flex items-start gap-1.5 text-sm text-warning" role="status">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" /> Este código já está cadastrado no app: {repetido}.
              </p>
            )}
            {noRascunho && (
              <p className="flex items-start gap-1.5 text-sm text-warning" role="status">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" /> Este código está no rascunho de {noRascunho}.
              </p>
            )}
          </div>
        </Secao>

        <Secao n={2} titulo="Tipo de peça">
          <Chips rotulo="Tipo de peça" colunas={3} opcoes={CATEGORIAS.map(([valor, rotulo]) => ({ valor, rotulo }))} valor={categoria} aoMudar={(v) => escolherCategoria(v as string)} />
        </Secao>

        <Secao n={3} titulo="Variações" contagem={temConfira ? linhas.length : undefined}>
          <VariacoesEditor categoria={categoria} grade={grade} aoMudar={mudarGrade} cores={cores.data ?? []} sugerido={previa.sugerido}
            codigoPai={codigo} codigosProprios={codigosProprios} aoMudarCodigo={mudarCodigoProprio} errosCodigo={errosCodigo} />
          {temConfira && (
            <>
              <Separator />
              <RevisaoVariacoes linhas={linhas} codigoDe={previa.codigoDe} codigosProprios={codigosProprios} codigosDerivados={derivados} aoMudarCodigo={mudarCodigoProprio} errosCodigo={errosCodigo} multiplicador={mult} proprios={proprios} aoMudarProprio={mudarProprio} aoTirar={tirarLinha} tiradas={tiradas} aoVoltar={voltarLinha}
                produtoId={id} fotosVar={fotosVar} aoMudarFotos={mudarFotosVar} umaFoto={umaFoto} aoMudarUmaFoto={setUmaFoto} cores={cores.data ?? []} />
            </>
          )}
        </Secao>

        <Secao n={4} titulo="Nome">
          <div className="flex flex-col gap-1.5">
            <Input id="cad-nome" aria-label="Nome" className={`${CAMPO} ${avisoNome ? "border-warning inset-ring-[0.5px] inset-ring-warning" : ""}`} autoComplete="off" value={nome} onChange={(e) => { nomeEditado.current = true; setNomeDoBling(false); setNome(e.target.value) }} />
            {avisoNome && (
              <p className="flex items-start gap-1.5 text-sm text-warning" role="status">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                {variacoesNome.length
                  ? `O nome tem ${variacoesNome.map((v) => `"${v}"`).join(variacoesNome.length > 2 ? ", " : " e ").replace(/, ([^,]*)$/, " e $1")}, que ${variacoesNome.length > 1 ? "são variações" : "é variação"}. Tire do nome: ele vale para todas.`
                  : "Veio do Bling e pode ter o nome de uma cor ou tamanho. Confira."}
              </p>
            )}
          </div>
        </Secao>

        <Secao n={5} titulo="Multiplicador">
          <div className="flex flex-col gap-1.5">
            <Input id="cad-mult" aria-label="Multiplicador" className="h-14 text-2xl tabular-nums md:h-12 md:text-2xl" inputMode="decimal" autoComplete="off" placeholder="0,0" aria-invalid={multInvalido} value={mult} onChange={(e) => { multEditado.current = true; setMult(mascaraMultiplicador(e.target.value)) }} />
            {multInvalido ? (
              <p className="text-sm text-destructive">Digite um número maior que zero, até 99,9 (ex.: 2 ou 9,4).</p>
            ) : (
              <p className="text-xs text-muted-foreground">Confira com a etiqueta.</p>
            )}
          </div>
        </Secao>

        <Secao n={6} titulo="Localização">
          <Localizacao valor={localizacao} aoMudar={setLocalizacao} />
        </Secao>

        <Secao n={7} titulo="Detalhes técnicos" acao={<GuiaMedidas categoria={categoria} />}>
          <DetalhesTecnicos categoria={categoria} variaPorPedra={porPedra} variaPorTamanhoPedra={porTamanhoPedra} valor={detalhes} aoMudar={setDetalhes} cores={cores.data ?? []}
            chaves={chavesMedida} porMedida={porMedida} aoMudarMedida={(chave, campo, texto) => setPorMedida((m) => ({ ...m, [chave]: { ...(m[chave] ?? medidasDe(detalhes)), [campo]: texto } }))} />
        </Secao>

        <Secao n={8} titulo="Fotos do produto">
          {porVariacao ? (
            <p className="text-sm text-muted-foreground">As fotos estão em cada variação, em &ldquo;Variações&rdquo;. Para usar uma foto só, ligue &ldquo;Uma foto serve para todas&rdquo;.</p>
          ) : (
            <FotosReferencia produtoId={id} fotos={fotos} aoMudar={setFotos} />
          )}
        </Secao>

        <Secao n={9} titulo="Observação">
          <Label htmlFor="cad-obs" className="sr-only">Observação (opcional)</Label>
          <Textarea id="cad-obs" rows={2} className="text-base lg:text-sm" placeholder="Opcional" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </Secao>
      </fieldset>

      {erro && (
        <Alert variant="destructive" role="alert">
          <TriangleAlert />
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      {rascunho && (
        <Button type="button" variant="ghost" size="toque" className="self-center text-destructive hover:text-destructive" onClick={() => setConfirmarDescarte(true)}>
          <Trash2 /> Descartar rascunho
        </Button>
      )}
      {!somenteVer && (
        <div className="sticky bottom-0 z-10 -mx-3 -mb-3 flex flex-col gap-2 border-t bg-background px-3 py-3 sm:-mx-4 sm:-mb-4 sm:px-4">
          {falta && <p className="text-center text-xs text-muted-foreground">{falta}</p>}
          <div className="flex gap-2">
            {!editando && (
              <Button type="button" variant="outline" size="xl" disabled={enviando || salvarRascunho.isPending || salvar.isPending} onClick={guardarRascunho}>
                {salvarRascunho.isPending && <Spinner />} Rascunho
              </Button>
            )}
            <Button type="submit" size="xl" className="flex-1" disabled={salvar.isPending || conferindoAoSalvar || !!falta}>
              {(salvar.isPending || conferindoAoSalvar) && <Spinner />} {editando ? "Salvar alterações" : "Salvar produto"}
            </Button>
          </div>
        </div>
      )}

      <RespDialog aberto={confirmarSaida} aoMudar={setConfirmarSaida} titulo="Sair sem salvar?"
        descricao={editando ? "O que você mudou nesta tela será perdido." : "Salve como rascunho para continuar depois, ou saia e perca o que você preencheu."}>
        <div className="flex flex-col gap-2 pt-2 sm:flex-row-reverse sm:justify-start">
          {!editando && (
            <Button type="button" size="toque" disabled={enviando || salvarRascunho.isPending} onClick={guardarRascunho}>
              {salvarRascunho.isPending && <Spinner />} Salvar rascunho
            </Button>
          )}
          <Button type="button" variant="outline" size="toque" onClick={() => setConfirmarSaida(false)}>Continuar editando</Button>
          <Button type="button" variant="destructive" size="toque" onClick={() => navegar("/cadastro")}>Sair sem salvar</Button>
        </div>
      </RespDialog>
      <RespDialog aberto={confirmarDescarte} aoMudar={setConfirmarDescarte} titulo="Descartar o rascunho?" descricao="Ele sai da lista de rascunhos. Os dados continuam guardados no banco.">
        <div className="flex flex-col gap-2 pt-2 sm:flex-row-reverse sm:justify-start">
          <Button type="button" variant="destructive" size="toque" disabled={descartarRascunho.isPending} onClick={() => descartarRascunho.mutate(id, {
            onSuccess: () => { setConfirmarDescarte(false); toast.success("Rascunho descartado"); navegar("/cadastro") },
            onError: (e) => { setConfirmarDescarte(false); setErro(e.message) },
          })}>
            {descartarRascunho.isPending && <Spinner />} Descartar
          </Button>
          <Button type="button" variant="outline" size="toque" onClick={() => setConfirmarDescarte(false)}>Voltar</Button>
        </div>
      </RespDialog>
      <RespDialog aberto={confirmarExclusao} aoMudar={setConfirmarExclusao} titulo={`Excluir ${produto?.codigo ?? "peça"}?`} descricao="A peça sai da lista e do cadastro. Os dados continuam guardados no banco.">
        <div className="flex flex-col gap-2 pt-2 sm:flex-row-reverse sm:justify-start">
          <Button type="button" variant="destructive" size="toque" disabled={excluir.isPending} onClick={() => produto && excluir.mutate(produto.id, {
            onSuccess: () => { setConfirmarExclusao(false); toast.success(`${produto.codigo} excluída`); navegar("/cadastro") },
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
