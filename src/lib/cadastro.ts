import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import { msgBanco } from "@/lib/api"
import type { Json } from "@/lib/gerado/database.types"

// Cadastro de produtos (/cadastro). A tela não calcula dinheiro nem código: preço e código de cada variação vêm do
// banco (cadastro_preco, v_cadastro_variacoes). Aqui ficam só as regras da grade (quais variações a pessoa marcou),
// o envio das fotos de referência e as consultas.

export const CATEGORIAS = [
  ["ANEL", "Anel"], ["BRINCO", "Brinco"], ["COLAR", "Colar"], ["CORRENTE", "Corrente"], ["PULSEIRA", "Pulseira"],
  ["PINGENTE", "Pingente"], ["TORNOZELEIRA", "Tornozeleira"], ["CONJUNTO", "Conjunto"], ["OUTRO", "Outro"],
] as const

// Como cada tipo de peça varia (tabela aprovada em 07/12/2026, a mesma que a Olist já usa). `nome_grade` é o nome da variação
// na Olist; `todos` é a ordem dos botões fixos; `destaque` são os que aparecem de cara (o resto fica em "Mais tamanhos").
export type NomeGrade = "Tamanho" | "Espessura" | "CORRENTE" | "Criança"
export type ModoGrade = {
  nome_grade: NomeGrade
  rotulo: string
  todos: string[]
  destaque: string[]
  texto?: Record<string, string> // como o botão se chama, quando é diferente do valor salvo
  base?: string // conjunto: a opção sem corrente, que as outras (com corrente) exigem
}

const anel = Array.from({ length: 15 }, (_, i) => `N°${10 + i}`)
const mm = (...n: number[]) => n.map((x) => `${x}mm`)
const cm = ["40cm", "45cm", "50cm", "60cm", "70cm"]
const modo = (nome_grade: NomeGrade, rotulo: string, todos: string[], extra: Partial<ModoGrade> = {}): ModoGrade => ({ nome_grade, rotulo, todos, destaque: todos, ...extra })

export const SEM_CORRENTE = "Sem Corrente"
const CONJUNTO_MODO = modo("CORRENTE", "Corrente", [SEM_CORRENTE, "V12 40CM", "V12 45CM"], {
  base: SEM_CORRENTE,
  texto: { [SEM_CORRENTE]: "Sem corrente", "V12 40CM": "Com V12 40 cm", "V12 45CM": "Com V12 45 cm" },
})
const ESPESSURA = mm(1, 2, 3, 4, 5, 6, 8)

export const GRADES: Record<string, ModoGrade[]> = {
  ANEL: [modo("Tamanho", "Tamanho", anel, { destaque: ["N°14", "N°16", "N°18", "N°20", "N°22"] })],
  BRINCO: [modo("Tamanho", "Tamanho", mm(4, 6, 8, 10, 12))],
  COLAR: [modo("Tamanho", "Comprimento", cm)],
  CORRENTE: [modo("Tamanho", "Comprimento", cm), modo("Espessura", "Espessura", ESPESSURA)],
  PULSEIRA: [modo("Espessura", "Espessura", ESPESSURA)],
  PINGENTE: [modo("Tamanho", "Tamanho", ["P", "M", "G"]), modo("Criança", "Criança", ["Menino", "Menina"])],
  CONJUNTO: [CONJUNTO_MODO],
  TORNOZELEIRA: [modo("Tamanho", "Tamanho", [])],
  OUTRO: [modo("Tamanho", "Tamanho", [])],
}
const SEM_TIPO = [modo("Tamanho", "Tamanho", [])]

export const modosDe = (categoria: string): ModoGrade[] => GRADES[categoria] ?? SEM_TIPO
export const modoDe = (categoria: string, nomeGrade?: string | null): ModoGrade => {
  const modos = modosDe(categoria)
  return modos.find((m) => m.nome_grade === nomeGrade) ?? modos[0]
}

const FIXOS = new Set(Object.values(GRADES).flatMap((ms) => ms.flatMap((m) => m.todos)))
const mesmo = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// Trocou o tipo (ou o modo): saem os botões fixos que o novo não tem; os escritos à mão (livres) ficam.
export function trocarModo(g: Grade, novo: ModoGrade): Grade {
  return { ...g, tamanhos: g.tamanhos.filter((t) => novo.todos.includes(t) || !FIXOS.has(t)) }
}

// Liga ou desliga um tamanho. No conjunto, marcar "com corrente" marca "Sem corrente" junto (o kit é ela + a corrente).
export function alternarTamanho(g: Grade, m: ModoGrade, t: string): Grade {
  if (g.tamanhos.includes(t)) return { ...g, semTamanho: false, tamanhos: g.tamanhos.filter((x) => x !== t) }
  const juntar = m.base && t !== m.base && m.todos.includes(t) && !g.tamanhos.includes(m.base) ? [m.base] : []
  return { ...g, semTamanho: false, tamanhos: [...g.tamanhos, ...juntar, t] }
}

// Conjunto com corrente marcada e sem "Sem corrente": o banco recusa; a tela avisa antes.
export const faltaSemCorrente = (g: Grade, m: ModoGrade) =>
  !!m.base && g.tamanhos.some((t) => t !== m.base && m.todos.includes(t)) && !g.tamanhos.some((t) => mesmo(t, m.base!))

// A opção é uma corrente do kit (e não a "Sem corrente") do conjunto?
export const ehKit = (categoria: string, tamanho: string) => {
  const m = GRADES[categoria]?.[0]
  return categoria === "CONJUNTO" && !!m?.base && !mesmo(tamanho, m.base) && m.todos.some((t) => mesmo(t, tamanho))
}

export const SITUACAO: Record<string, { texto: string; variante: "secondary" | "warning" | "success" | "outline" }> = {
  rascunho: { texto: "Rascunho", variante: "secondary" },
  aguardando_foto: { texto: "Aguardando foto", variante: "warning" },
  foto_pronta: { texto: "Foto pronta", variante: "success" },
  aprovado: { texto: "Aprovado", variante: "success" },
  na_olist: { texto: "Na Olist", variante: "outline" },
}

export type Cor = { cor: string; codigo_cor: string }
export type Extra = Cor & { tamanho: string }
// O que a pessoa marcou na tela: tamanhos x cores (cruzados) + variações personalizadas - as que ela tirou.
export type Grade = { semTamanho: boolean; tamanhos: string[]; cores: Cor[]; extras: Extra[]; removidas: string[] }
export type LinhaVariacao = { chave: string; cor: string; codigo_cor: string; tamanho: string }

export const gradeVazia = (): Grade => ({ semTamanho: false, tamanhos: [], cores: [], extras: [], removidas: [] })

export const chaveVariacao = (cor: string, codigoCor: string, tamanho: string) =>
  [cor, codigoCor, tamanho].map((s) => s.trim().toLowerCase()).join("|")

const aparar = (c: Cor): Cor => ({ cor: c.cor.trim(), codigo_cor: c.codigo_cor.trim() })

// Tamanhos na ordem da lista do tipo (`ordem`) e depois os livres, na ordem em que foram escritos.
export function tamanhosOrdenados(tamanhos: string[], ordem: string[] = []): string[] {
  const lista = [...new Set(tamanhos.map((t) => t.trim()).filter(Boolean))]
  return [...ordem.filter((t) => lista.includes(t)), ...lista.filter((t) => !ordem.includes(t))]
}

export function linhasDaGrade(g: Grade, ordem: string[] = []): LinhaVariacao[] {
  const cores = g.cores.map(aparar).filter((c) => c.cor || c.codigo_cor)
  const grupos = cores.length ? cores : [{ cor: "", codigo_cor: "" }]
  const tamanhos = g.semTamanho ? [""] : tamanhosOrdenados(g.tamanhos, ordem)
  const vistos = new Set<string>()
  const saida: LinhaVariacao[] = []
  const somar = (c: Cor, tamanho: string) => {
    const chave = chaveVariacao(c.cor, c.codigo_cor, tamanho)
    if (vistos.has(chave) || g.removidas.includes(chave)) return
    vistos.add(chave)
    saida.push({ chave, cor: c.cor, codigo_cor: c.codigo_cor, tamanho })
  }
  for (const c of grupos) for (const t of tamanhos) somar(c, t)
  for (const e of g.extras) {
    const tamanho = e.tamanho.trim()
    const c = aparar(e)
    if (tamanho || c.cor || c.codigo_cor) somar(c, tamanho)
  }
  return saida
}

// Faz o caminho de volta, ao abrir um produto salvo: reconstrói cores, tamanhos, personalizadas e as variações tiradas.
export function gradeDeVariacoes(vars: { cor: string | null; codigo_cor: string | null; tamanho: string | null }[], ordem: string[] = []): Grade {
  const lidas = vars.map((v) => ({ cor: v.cor ?? "", codigo_cor: v.codigo_cor ?? "", tamanho: v.tamanho ?? "" }))
  const cores: Cor[] = []
  for (const v of lidas) {
    if (!(v.cor || v.codigo_cor)) continue
    if (!cores.some((c) => chaveVariacao(c.cor, c.codigo_cor, "") === chaveVariacao(v.cor, v.codigo_cor, ""))) cores.push({ cor: v.cor, codigo_cor: v.codigo_cor })
  }
  // Com cores, só as variações com cor formam a grade; as sem cor (ex.: uma personalizada) voltam como personalizadas.
  const daGrade = cores.length ? lidas.filter((v) => v.cor || v.codigo_cor) : lidas
  const semTamanho = daGrade.length > 0 && daGrade.every((v) => !v.tamanho)
  const tamanhos = semTamanho ? [] : tamanhosOrdenados(daGrade.map((v) => v.tamanho), ordem)
  const base: Grade = { semTamanho, tamanhos, cores, extras: [], removidas: [] }
  const grade = linhasDaGrade(base, ordem)
  const salvas = new Set(lidas.map((v) => chaveVariacao(v.cor, v.codigo_cor, v.tamanho)))
  const naGrade = new Set(grade.map((l) => l.chave))
  base.removidas = (semTamanho ? [""] : tamanhos).flatMap((t) =>
    (cores.length ? cores : [{ cor: "", codigo_cor: "" }]).map((c) => chaveVariacao(c.cor, c.codigo_cor, t))).filter((k) => !salvas.has(k))
  base.extras = lidas.filter((v) => !naGrade.has(chaveVariacao(v.cor, v.codigo_cor, v.tamanho)))
  return base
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
}

// Quem pode editar e excluir (a regra de verdade é do banco; a tela só esconde o que não vale).
export const podeEditarProduto = (p: Pick<ProdutoCadastro, "criado_por" | "situacao">, gestor: boolean, meuId: string | null | undefined) =>
  gestor || (!!meuId && p.criado_por === meuId && ["rascunho", "aguardando_foto", "foto_pronta"].includes(p.situacao))
export const podeExcluirProduto = (p: Pick<ProdutoCadastro, "criado_por" | "situacao">, gestor: boolean, meuId: string | null | undefined) =>
  gestor || (!!meuId && p.criado_por === meuId && ["rascunho", "aguardando_foto"].includes(p.situacao))

export function useCadastradasHoje() {
  return useQuery({
    queryKey: ["cadastro", "hoje"],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const inicio = new Date()
      inicio.setHours(0, 0, 0, 0)
      const { data, error } = await supabase.from("v_cadastro_produtos").select("*").gte("criado_em", inicio.toISOString()).order("criado_em", { ascending: false }).limit(200)
      if (error) throw new Error(msgBanco(error))
      return (data ?? []) as unknown as ProdutoCadastro[]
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
    queryFn: async () => {
      const { data, error } = await supabase.from("cadastro_fotos").select("produto_id,caminho,ordem").eq("tipo", "referencia").in("produto_id", ids).order("ordem", { ascending: true })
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
        supabase.from("cadastro_fotos").select("caminho,ordem").eq("produto_id", id!).eq("tipo", "referencia").order("ordem", { ascending: true }),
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

// Venda e custo vêm do banco (cadastro_preco); a tela só mostra.
export function usePrecoPrevia(multiplicador: number | null) {
  return useQuery({
    queryKey: ["cadastro", "preco", multiplicador],
    enabled: multiplicador != null && multiplicador > 0,
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cadastro_preco", { multiplicador: multiplicador! })
      if (error) throw new Error(msgBanco(error))
      return data?.[0] ?? null
    },
  })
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
  multiplicador: number
  observacao: string
  variacoes: { cor: string | null; codigo_cor: string | null; tamanho: string | null; preco_venda_proprio: number | null }[]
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
