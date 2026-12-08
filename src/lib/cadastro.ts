import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import { msgBanco } from "@/lib/api"
import type { Json } from "@/lib/gerado/database.types"

// Cadastro de produtos (/cadastro). A tela não calcula dinheiro nem código: venda e custo vêm do banco (cadastro_preco,
// v_cadastro_variacoes) e o código de cada variação vem da prévia (cadastro_previa). Aqui ficam só as regras da grade
// (quais variações a pessoa marcou), o envio das fotos de referência e as consultas.

// Número digitado (multiplicador, medida, peso): só "9", "9,4" ou "9,41" (até 6 dígitos antes da vírgula, o limite do banco) (vírgula ou ponto). Nada de milhar: "1,234" é recusado,
// em vez de virar mil duzentos e trinta e quatro sem a pessoa perceber.
export function lerDecimal(t: string): number | null {
  const x = t.trim()
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(x)) return null
  return Number(x.replace(",", "."))
}

export const CATEGORIAS = [
  ["ANEL", "Anel"], ["BRINCO", "Brinco"], ["COLAR", "Colar"], ["CORRENTE", "Corrente"], ["PULSEIRA", "Pulseira"],
  ["PINGENTE", "Pingente"], ["TORNOZELEIRA", "Tornozeleira"], ["CONJUNTO", "Conjunto"], ["OUTRO", "Outro"],
] as const

// Uma peça varia em até dois grupos: o de COR (Cor ou Pedra) e o de MEDIDA (Tamanho, Comprimento, Espessura, Criança ou
// uma Personalizada com nome livre). Cada grupo entra no máximo uma vez; as variações são o cruzamento dos dois.
export type TipoCor = "Cor" | "Pedra"
export type TipoMedida = "Tamanho" | "Comprimento" | "Espessura" | "Criança" | "Personalizada"
export type Tipo = TipoCor | TipoMedida
export const ehTipoCor = (t: Tipo): t is TipoCor => t === "Cor" || t === "Pedra"

export type Opcoes = { todos: string[]; destaque: string[] } // `destaque` aparece de cara; o resto fica em "Mais"
const mm = (...n: number[]) => n.map((x) => `${x}mm`)
const cm = ["40cm", "45cm", "50cm", "60cm", "70cm"]
const ESPESSURA = mm(1, 2, 3, 4, 5, 6, 8)
const anel = Array.from({ length: 15 }, (_, i) => `N°${10 + i}`)
const op = (todos: string[], destaque = todos): Opcoes => ({ todos, destaque })
const LIVRE = op([])

// Tabela aprovada em 08/12/2026 (a mesma que a Olist usa). Conjunto não tem medida (kit com corrente fica para o lote de kits).
const MEDIDAS: Record<string, Partial<Record<TipoMedida, Opcoes>>> = {
  ANEL: { Tamanho: op(anel, ["N°14", "N°16", "N°18", "N°20", "N°22"]) },
  BRINCO: { Tamanho: op(mm(4, 6, 8, 10, 12)) },
  COLAR: { Comprimento: op(cm) },
  CORRENTE: { Comprimento: op(cm), Espessura: op(ESPESSURA) },
  PULSEIRA: { Espessura: op(ESPESSURA) },
  TORNOZELEIRA: { Espessura: op(ESPESSURA) },
  PINGENTE: { Tamanho: op(["P", "M", "G"]), Criança: op(["Menino", "Menina"]) },
  CONJUNTO: {},
  OUTRO: { Tamanho: LIVRE, Comprimento: op(cm), Espessura: op(ESPESSURA), Criança: op(["Menino", "Menina"]) },
}
const SEM_COR = new Set(["CORRENTE"])

export const tiposDeCor = (categoria: string): TipoCor[] => (!MEDIDAS[categoria] || SEM_COR.has(categoria) ? [] : ["Cor", "Pedra"])
export const tiposDeMedida = (categoria: string): TipoMedida[] =>
  MEDIDAS[categoria] ? [...(Object.keys(MEDIDAS[categoria]) as TipoMedida[]), "Personalizada"] : []
export const opcoesDe = (categoria: string, tipo: TipoMedida): Opcoes => MEDIDAS[categoria]?.[tipo] ?? LIVRE

export const EXPLICACAO_TIPO: Record<Tipo, string> = {
  Cor: "A peça existe em cores diferentes",
  Pedra: "A peça muda de pedra",
  Tamanho: "Medida da peça (aro, mm, P, M, G)",
  Comprimento: "Tamanho da corrente, em cm",
  Espessura: "Grossura, em mm",
  Criança: "Menino ou menina",
  Personalizada: "Outra variação, com o nome que você escolher",
}

export type Cor = { cor: string; codigo_cor: string } // codigo_cor vazio = usa o sugerido pelo banco
export type Extra = Cor & { tamanho: string } // só de produtos salvos na versão anterior
export type GrupoCor = { tipo: TipoCor; itens: Cor[] }
export type GrupoMedida = { tipo: TipoMedida; nome: string; valores: string[] } // `nome` só vale na Personalizada
export type Grade = { cor: GrupoCor | null; medida: GrupoMedida | null; extras: Extra[]; removidas: string[] }
export type LinhaVariacao = { id: string; chave: string; cor: string; codigo_cor: string; tamanho: string }

export const gradeVazia = (): Grade => ({ cor: null, medida: null, extras: [], removidas: [] })

// Tipos que ainda cabem na grade (no máximo 1 de cada grupo) e fazem sentido para a categoria.
export const tiposQueCabem = (categoria: string, g: Grade): Tipo[] => [
  ...(g.cor ? [] : tiposDeCor(categoria)),
  ...(g.medida ? [] : tiposDeMedida(categoria)),
]

export const nomeDaMedida = (m: GrupoMedida) => (m.tipo === "Personalizada" ? m.nome.trim() : m.tipo)
export const nomeGradeDe = (g: Grade) => (g.medida ? nomeDaMedida(g.medida) || "Tamanho" : "Tamanho")
export const gradeCorDe = (g: Grade): TipoCor => g.cor?.tipo ?? "Cor"

const FIXOS = new Set(Object.values(MEDIDAS).flatMap((m) => Object.values(m).flatMap((o) => o.todos)))

// Trocou o tipo de peça: sai o grupo que a categoria nova não tem e os botões fixos que ela não oferece; os escritos à mão ficam.
export function trocarCategoria(g: Grade, categoria: string): Grade {
  const cor = g.cor && tiposDeCor(categoria).includes(g.cor.tipo) ? g.cor : null
  let medida = g.medida
  if (medida && !tiposDeMedida(categoria).includes(medida.tipo)) medida = null
  if (medida && medida.tipo !== "Personalizada") {
    const o = opcoesDe(categoria, medida.tipo).todos
    const valores = medida.valores.filter((v) => o.includes(v) || !FIXOS.has(v))
    medida = valores.length ? { ...medida, valores } : null
  }
  return { ...g, cor, medida }
}

export const alternarValor = (valores: string[], v: string) => (valores.includes(v) ? valores.filter((x) => x !== v) : [...valores, v])

const aparar = (c: Cor): Cor => ({ cor: c.cor.trim(), codigo_cor: c.codigo_cor.trim() })

// Chave da prévia do banco (cor|código da cor|valor, em minúsculas).
export const chaveVariacao = (cor: string, codigoCor: string, tamanho: string) =>
  [cor, codigoCor, tamanho].map((s) => s.trim().toLowerCase()).join("|")
// Identidade estável da variação (não muda quando a pessoa edita o código da cor): serve para tirar e para multiplicador próprio.
export const idVariacao = (cor: string, codigoCor: string, tamanho: string) =>
  [cor || codigoCor, tamanho].map((s) => s.trim().toLowerCase()).join("|")
export const rotuloVariacao = (l: Pick<LinhaVariacao, "cor" | "codigo_cor" | "tamanho">) =>
  [l.cor || l.codigo_cor, l.tamanho].filter(Boolean).join(" · ") || "Única"

// Valores na ordem da lista do tipo e depois os livres, na ordem em que foram escritos.
export function valoresOrdenados(valores: string[], ordem: string[] = []): string[] {
  const lista = [...new Set(valores.map((t) => t.trim()).filter(Boolean))]
  return [...ordem.filter((t) => lista.includes(t)), ...lista.filter((t) => !ordem.includes(t))]
}

export const ordemDaMedida = (categoria: string, m: GrupoMedida | null) => (m && m.tipo !== "Personalizada" ? opcoesDe(categoria, m.tipo).todos : [])

export function linhasDaGrade(g: Grade, ordem: string[] = []): LinhaVariacao[] {
  const cores = (g.cor?.itens ?? []).map(aparar).filter((c) => c.cor || c.codigo_cor)
  const grupos = cores.length ? cores : [{ cor: "", codigo_cor: "" }]
  const valores = g.medida ? valoresOrdenados(g.medida.valores, ordem) : []
  const tamanhos = valores.length ? valores : [""]
  const vistos = new Set<string>()
  const saida: LinhaVariacao[] = []
  const somar = (c: Cor, tamanho: string) => {
    const id = idVariacao(c.cor, c.codigo_cor, tamanho)
    if (vistos.has(id) || g.removidas.includes(id)) return
    vistos.add(id)
    saida.push({ id, chave: chaveVariacao(c.cor, c.codigo_cor, tamanho), cor: c.cor, codigo_cor: c.codigo_cor, tamanho })
  }
  for (const c of grupos) for (const t of tamanhos) somar(c, t)
  for (const e of g.extras) {
    const tamanho = e.tamanho.trim()
    const c = aparar(e)
    if (tamanho || c.cor || c.codigo_cor) somar(c, tamanho)
  }
  return saida
}

// O que falta para a grade valer (grupo escolhido sem nenhum valor, personalizada sem nome).
export function faltaNaGrade(g: Grade): string | null {
  if (g.cor && g.cor.itens.length === 0) return `Escolha ao menos ${g.cor.tipo === "Pedra" ? "uma pedra" : "uma cor"} (ou tire a variação).`
  if (g.medida?.tipo === "Personalizada" && !g.medida.nome.trim()) return "Dê um nome à variação personalizada."
  if (g.medida && g.medida.valores.length === 0) return `Escolha ao menos um valor em ${nomeDaMedida(g.medida)} (ou tire a variação).`
  return null
}

const NOMES_MEDIDA = ["Tamanho", "Comprimento", "Espessura", "Criança"] as const
// Faz o caminho de volta, ao abrir um produto salvo: reconstrói os dois grupos pelo nome_grade e grade_cor e as variações tiradas.
export function gradeDeVariacoes(
  vars: { cor: string | null; codigo_cor: string | null; tamanho: string | null }[],
  produto: { categoria: string; nome_grade?: string | null; grade_cor?: string | null },
): Grade {
  const lidas = vars.map((v) => ({ cor: v.cor ?? "", codigo_cor: v.codigo_cor ?? "", tamanho: v.tamanho ?? "" }))
  const itens: Cor[] = []
  for (const v of lidas) {
    if (!(v.cor || v.codigo_cor)) continue
    if (!itens.some((c) => idVariacao(c.cor, c.codigo_cor, "") === idVariacao(v.cor, v.codigo_cor, ""))) itens.push({ cor: v.cor, codigo_cor: v.codigo_cor })
  }
  const nome = (produto.nome_grade ?? "").trim() || "Tamanho"
  const tipo: TipoMedida = (NOMES_MEDIDA as readonly string[]).includes(nome) ? (nome as TipoMedida) : "Personalizada"
  const ordem = tipo === "Personalizada" ? [] : opcoesDe(produto.categoria, tipo).todos
  // Com cores, só as variações com cor formam a grade; as sem cor voltam como extras.
  const daGrade = itens.length ? lidas.filter((v) => v.cor || v.codigo_cor) : lidas
  const valores = valoresOrdenados(daGrade.map((v) => v.tamanho), ordem)
  const base: Grade = {
    cor: itens.length ? { tipo: produto.grade_cor === "Pedra" ? "Pedra" : "Cor", itens } : null,
    medida: valores.length ? { tipo, nome: tipo === "Personalizada" ? nome : "", valores } : null,
    extras: [],
    removidas: [],
  }
  const salvas = new Set(lidas.map((v) => idVariacao(v.cor, v.codigo_cor, v.tamanho)))
  const todas = (itens.length ? itens : [{ cor: "", codigo_cor: "" }]).flatMap((c) => (valores.length ? valores : [""]).map((t) => idVariacao(c.cor, c.codigo_cor, t)))
  base.removidas = todas.filter((k) => !salvas.has(k))
  const naGrade = new Set(todas)
  base.extras = lidas.filter((v) => !naGrade.has(idVariacao(v.cor, v.codigo_cor, v.tamanho)))
  return base
}

export const SITUACAO: Record<string, { texto: string; variante: "secondary" | "warning" | "success" | "outline" }> = {
  rascunho: { texto: "Rascunho", variante: "secondary" },
  aguardando_foto: { texto: "Aguardando foto", variante: "warning" },
  foto_pronta: { texto: "Foto pronta", variante: "success" },
  aprovado: { texto: "Aprovado", variante: "success" },
  na_olist: { texto: "Na Olist", variante: "outline" },
}

// ---------------------------------------------------------------------------------------------------------------------
// Consultas e gravações

export type ProdutoCadastro = {
  id: string
  codigo: string
  nome: string
  categoria: string
  multiplicador: number
  nome_grade: string
  grade_cor: string
  detalhes: Record<string, unknown> | null
  situacao: string
  criado_por: string | null
  criado_em: string
  observacao: string | null
  qtd_variacoes: number
  qtd_referencias: number
  criado_por_nome: string | null
  preco_venda: number | null
  preco_custo: number | null
}
export type VariacaoCadastro = {
  id: string
  produto_id: string
  codigo: string
  cor: string | null
  codigo_cor: string | null
  tamanho: string | null
  preco_venda: number | null
  preco_proprio: boolean
  kit: boolean
  corrente_codigo: string | null
  multiplicador: number
  multiplicador_proprio: number | null
}

// Quem pode editar e excluir (a regra de verdade é do banco; a tela só esconde o que não vale).
export const podeEditarProduto = (p: Pick<ProdutoCadastro, "criado_por" | "situacao">, gestor: boolean, meuId: string | null | undefined) =>
  gestor || (!!meuId && p.criado_por === meuId && ["rascunho", "aguardando_foto", "foto_pronta"].includes(p.situacao))
export const podeExcluirProduto = (p: Pick<ProdutoCadastro, "criado_por" | "situacao">, gestor: boolean, meuId: string | null | undefined) =>
  gestor || (!!meuId && p.criado_por === meuId && ["rascunho", "aguardando_foto"].includes(p.situacao))

export const POR_PAGINA = 30
export type FiltroLista = { busca: string; situacao: string; limite: number }

// Lista de produtos (mais novos primeiro), busca por código ou nome, filtro de situação, "Ver mais" de 30 em 30.
export function useListaCadastros({ busca, situacao, limite }: FiltroLista) {
  return useQuery({
    queryKey: ["cadastro", "lista", busca, situacao, limite],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from("v_cadastro_produtos").select("*").order("criado_em", { ascending: false }).limit(limite + 1)
      if (situacao) q = q.eq("situacao", situacao)
      const termo = busca.trim().replace(/[,()%*\\]/g, " ").trim()
      if (termo) q = q.or(`codigo.ilike.%${termo}%,nome.ilike.%${termo}%`)
      const { data, error } = await q
      if (error) throw new Error(msgBanco(error))
      const todos = (data ?? []) as unknown as ProdutoCadastro[]
      return { itens: todos.slice(0, limite), temMais: todos.length > limite }
    },
  })
}

// Foto de referência por URL assinada (o bucket é privado). Devolve caminho -> URL.
async function assinar(caminhos: string[]): Promise<Record<string, string>> {
  if (!caminhos.length) return {}
  const { data, error } = await supabase.storage.from("referencias").createSignedUrls(caminhos, 3600)
  if (error) throw new Error(error.message)
  const mapa: Record<string, string> = {}
  for (const d of data ?? []) if (d.path && d.signedUrl) mapa[d.path] = d.signedUrl
  return mapa
}

// Miniatura de cada produto da lista: a primeira foto de referência.
export function useMiniaturas(ids: string[]) {
  return useQuery({
    queryKey: ["cadastro", "miniaturas", ids.join(",")],
    enabled: ids.length > 0,
    staleTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.from("cadastro_fotos").select("produto_id,caminho,ordem").eq("tipo", "referencia").is("excluido_em", null).in("produto_id", ids).order("ordem", { ascending: true })
      if (error) throw new Error(msgBanco(error))
      const primeira: Record<string, string> = {}
      for (const f of data ?? []) if (!primeira[f.produto_id]) primeira[f.produto_id] = f.caminho
      const urls = await assinar(Object.values(primeira))
      return Object.fromEntries(Object.entries(primeira).map(([id, c]) => [id, urls[c]]).filter(([, u]) => u)) as Record<string, string>
    },
  })
}

export type ProdutoAberto = { produto: ProdutoCadastro; variacoes: VariacaoCadastro[]; referencias: { caminho: string; url: string }[] }

export function useProdutoAberto(id: string | null) {
  return useQuery({
    queryKey: ["cadastro", "produto", id],
    enabled: !!id,
    gcTime: 0,
    queryFn: async (): Promise<ProdutoAberto> => {
      const [p, v, f] = await Promise.all([
        supabase.from("v_cadastro_produtos").select("*").eq("id", id!).limit(1),
        supabase.from("v_cadastro_variacoes").select("*").eq("produto_id", id!).order("ordem", { ascending: true }),
        supabase.from("cadastro_fotos").select("caminho,ordem").eq("produto_id", id!).eq("tipo", "referencia").is("excluido_em", null).order("ordem", { ascending: true }),
      ])
      for (const r of [p, v, f]) if (r.error) throw new Error(msgBanco(r.error))
      const produto = (p.data ?? [])[0] as unknown as ProdutoCadastro | undefined
      if (!produto) throw new Error("Produto não encontrado.")
      const caminhos = (f.data ?? []).map((x) => x.caminho)
      const urls = await assinar(caminhos)
      return { produto, variacoes: (v.data ?? []) as unknown as VariacaoCadastro[], referencias: caminhos.map((caminho) => ({ caminho, url: urls[caminho] ?? "" })) }
    },
  })
}

// O código já existe no app? (outro produto, não excluído.) O banco recusa de qualquer jeito ao salvar; isto avisa antes.
export async function codigoJaCadastrado(codigo: string, ignorarId?: string): Promise<{ nome: string } | null> {
  const { data, error } = await supabase.from("v_cadastro_produtos").select("id,nome").eq("codigo", codigo.trim().toUpperCase()).limit(2)
  if (error) throw new Error(msgBanco(error))
  const outro = (data ?? []).find((p) => p.id !== ignorarId)
  return outro ? { nome: outro.nome ?? "" } : null
}

// Cores e pedras da lista do banco, com a sigla de 2 letras. `pedra` separa as duas listas.
export type CorLista = { id: string; nome: string; sigla: string; pedra: boolean; ordem: number }
export function useCores() {
  return useQuery({
    queryKey: ["cadastro", "cores"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("cadastro_cores").select("id,nome,sigla,pedra,ordem").eq("ativo", true).order("ordem", { ascending: true })
      if (error) throw new Error(msgBanco(error))
      return (data ?? []) as CorLista[]
    },
  })
}

// Prévia dos códigos: o banco devolve o código sugerido de cada cor (pai + "-" + sigla) e o código de cada variação.
export type Previa = { cores: { cor: string; codigo_sugerido: string | null }[]; variacoes: { chave: string; codigo: string | null }[] }
export type EntradaPrevia = { codigo: string; categoria: string; variacoes: { cor: string; codigo_cor: string; tamanho: string }[] }
export function usePrevia(entrada: EntradaPrevia) {
  const corpo = JSON.stringify(entrada)
  const query = useQuery({
    queryKey: ["cadastro", "previa", corpo],
    enabled: entrada.variacoes.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cadastro_previa", { dados: entrada as unknown as Json })
      if (error) throw new Error(msgBanco(error))
      return (data ?? { cores: [], variacoes: [] }) as unknown as Previa
    },
  })
  return {
    ...query,
    // Os dados valem para a grade de agora (e não para a anterior, enquanto a nova ainda carrega).
    atual: entrada.variacoes.length === 0 || (!query.isPlaceholderData && !query.isFetching && !!query.data),
    sugerido: (cor: string) => query.data?.cores.find((c) => c.cor.trim().toLowerCase() === cor.trim().toLowerCase())?.codigo_sugerido ?? null,
    codigoDe: (chave: string) => query.data?.variacoes.find((v) => v.chave === chave)?.codigo ?? null,
  }
}

// Envio próprio, sem compressão (o bucket "referencias" aceita 20 MB). Não dá para sobrescrever: refazer = arquivo novo.
export async function enviarReferencia(produtoId: string, arquivo: File): Promise<string> {
  const ext = (arquivo.type.split("/")[1] ?? "jpg").replace(/[^a-z0-9]/gi, "").slice(0, 5).toLowerCase() || "jpg"
  const caminho = `cadastro/${produtoId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from("referencias").upload(caminho, arquivo, { contentType: arquivo.type || "image/jpeg", upsert: false })
  if (error) throw new Error(error.message)
  return caminho
}

export type DadosSalvar = {
  id: string
  codigo: string
  nome: string
  categoria: string
  nome_grade: string
  grade_cor: TipoCor
  multiplicador: number
  observacao: string
  detalhes: Record<string, string | number | boolean>
  variacoes: { cor: string | null; codigo_cor: string | null; tamanho: string | null; multiplicador_proprio: number | null }[]
  referencias: string[]
}

export function useSalvarCadastro() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (dados: DadosSalvar) => {
      const { error } = await supabase.rpc("cadastro_salvar", { dados: dados as unknown as Json })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cadastro"] }),
  })
}

export function useExcluirCadastro() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("cadastro_excluir", { p_id: id })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cadastro"] }),
  })
}
