import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { supabase } from "@/lib/supabase"
import { msgBanco } from "@/lib/api"
import { fotoLeve } from "@/lib/fotoReducao"
import { enviarOriginal, type ResultadoOriginal } from "@/lib/originais"
import type { Json } from "@/lib/gerado/database.types"
import type { DetalhesTexto } from "@/lib/cadastroDetalhes"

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

// Multiplicador digitado: só dígitos e uma vírgula (o ponto vira vírgula), no máximo 2 dígitos antes e 1 depois (99,9). Ao digitar o
// 3º dígito sem vírgula, a vírgula entra sozinha ("302" vira "30,2"). Só o que a pessoa digita passa por aqui: o valor que vem do
// Bling ou do banco não é cortado.
export function mascaraMultiplicador(texto: string): string {
  const limpo = texto.replace(/\./g, ",").replace(/[^\d,]/g, "")
  const i = limpo.indexOf(",")
  let inteiro = i === -1 ? limpo : limpo.slice(0, i)
  let fracao: string | null = i === -1 ? null : limpo.slice(i + 1).replace(/,/g, "")
  if (fracao === null && inteiro.length > 2) { fracao = inteiro.slice(2); inteiro = inteiro.slice(0, 2) }
  inteiro = inteiro.slice(0, 2)
  if (fracao === null) return inteiro
  return `${inteiro || "0"},${fracao.slice(0, 1)}`
}

export const CATEGORIAS = [
  ["ANEL", "Anel"], ["BRINCO", "Brinco"], ["COLAR", "Colar"], ["CORRENTE", "Corrente"], ["PULSEIRA", "Pulseira"],
  ["PINGENTE", "Pingente"], ["BERLOQUE", "Berloque"], ["TORNOZELEIRA", "Tornozeleira"], ["PIERCING", "Piercing"], ["CONJUNTO", "Conjunto"], ["OUTRO", "Outro"],
] as const

// Uma peça varia em até 4 grupos (`MAX_GRUPOS`): Cor e Pedra, as medidas (Tamanho, Comprimento, Espessura, Criança) e quantas
// Personalizadas quiser, com nome livre. Cada grupo fixo entra uma vez; os nomes (inclusive os das personalizadas) não se repetem.
// As variações são o cruzamento de todos os grupos. Cada valor tem um código; o banco monta o código final da variação.
export const MAX_GRUPOS = 4
export type TipoCor = "Cor" | "Pedra"
export type TipoMedida = "Tamanho" | "Comprimento" | "Espessura" | "Tamanho da pedra" | "Criança" | "Personalizada" // Personalizada: nome livre, código obrigatório
export type Tipo = TipoCor | TipoMedida
export const ehTipoCor = (t: Tipo): t is TipoCor => t === "Cor" || t === "Pedra"

export type Opcoes = { todos: string[]; destaque: string[] } // `destaque` aparece de cara; o resto fica em "Mais"
const mm = (...n: number[]) => n.map((x) => `${x}mm`)
const cm = ["40cm", "45cm", "50cm", "60cm", "70cm"]
const ESPESSURA = mm(1, 2, 3, 4, 5, 6, 8)
const anel = Array.from({ length: 15 }, (_, i) => `N°${10 + i}`)
const op = (todos: string[], destaque = todos): Opcoes => ({ todos, destaque })
const LIVRE = op([])

// Tabela aprovada em 08/12/2026 (a mesma que a Olist usa; piercing e guia de medidas também). Conjunto não tem medida (kit com corrente
// fica para o lote de kits).
const PEDRA_MM = op(mm(2, 3, 4, 5, 6, 8, 10, 12), mm(3, 4, 5, 6, 8))
const MEDIDAS: Record<string, Partial<Record<TipoMedida, Opcoes>>> = {
  ANEL: { Tamanho: op(anel, ["N°14", "N°16", "N°18", "N°20", "N°22"]), "Tamanho da pedra": PEDRA_MM },
  BRINCO: { Tamanho: op(mm(4, 6, 8, 10, 12)), "Tamanho da pedra": PEDRA_MM },
  COLAR: { Comprimento: op(cm), "Tamanho da pedra": PEDRA_MM },
  CORRENTE: { Comprimento: op(cm), Espessura: op(ESPESSURA) },
  PULSEIRA: { Espessura: op(ESPESSURA) },
  TORNOZELEIRA: { Espessura: op(ESPESSURA) },
  PINGENTE: { Tamanho: op(["P", "M", "G"]), "Tamanho da pedra": PEDRA_MM, Criança: op(["Menino", "Menina"]) },
  BERLOQUE: { Tamanho: op(["P", "M", "G"]), "Tamanho da pedra": PEDRA_MM, Criança: op(["Menino", "Menina"]) },
  PIERCING: { Espessura: op(["0,8mm", "1mm", "1,2mm"]), Tamanho: op(mm(6, 8, 10)), "Tamanho da pedra": PEDRA_MM },
  CONJUNTO: { "Tamanho da pedra": PEDRA_MM },
  OUTRO: { Tamanho: LIVRE, Comprimento: op(cm), Espessura: op(ESPESSURA), "Tamanho da pedra": PEDRA_MM, Criança: op(["Menino", "Menina"]) },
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
  "Tamanho da pedra": "A pedra muda de tamanho, em mm",
  Criança: "Menino ou menina",
  Personalizada: "Outra variação, com o nome e o código que você escolher",
}

export type Item = { valor: string; codigo: string; hex?: string } // codigo vazio = o que o banco sugere (cor, pedra); obrigatório na personalizada; medida não usa
export type Grupo = { tipo: Tipo; nome: string; itens: Item[] } // `nome` só vale na Personalizada
export type Grade = { grupos: Grupo[]; removidas: string[] }
export type Atributo = { grupo: string; valor: string; codigo: string; hex?: string }
export type LinhaVariacao = { id: string; chave: string; atributos: Atributo[] }

export const gradeVazia = (): Grade => ({ grupos: [], removidas: [] })

const semAcento = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
export const nomeDoGrupo = (g: Pick<Grupo, "tipo" | "nome">) => (g.tipo === "Personalizada" ? g.nome.trim() : g.tipo)
const TIPOS_FIXOS: Record<string, Tipo> = { cor: "Cor", pedra: "Pedra", tamanho: "Tamanho", comprimento: "Comprimento", espessura: "Espessura", "tamanho da pedra": "Tamanho da pedra", crianca: "Criança" }
// O nome é de um grupo fixo (sem diferenciar maiúscula nem acento) ou de uma personalizada.
export const tipoDoNome = (nome: string): Tipo => TIPOS_FIXOS[semAcento(nome)] ?? "Personalizada"

// Tipos que ainda cabem na grade: cada tipo fixo uma vez, Personalizada enquanto houver lugar (até 4 grupos), só os da categoria.
export function tiposQueCabem(categoria: string, g: Grade): Tipo[] {
  if (g.grupos.length >= MAX_GRUPOS) return []
  const usados = new Set(g.grupos.map((x) => x.tipo))
  return [...tiposDeCor(categoria), ...tiposDeMedida(categoria)].filter((x) => x === "Personalizada" || !usados.has(x))
}

// Ordem do código e do rótulo da variação (a mesma do banco): Pedra, Cor, personalizadas, medidas. Dentro de cada uma, a ordem da grade.
const RANK: Record<Tipo, number> = { Pedra: 1, Cor: 2, Personalizada: 3, Tamanho: 4, Comprimento: 4, Espessura: 4, "Tamanho da pedra": 4, Criança: 4 }
const emOrdemDeCodigo = <T extends { tipo: Tipo }>(xs: T[]): T[] =>
  xs.map((x, i) => [x, i] as const).sort((a, b) => RANK[a[0].tipo] - RANK[b[0].tipo] || a[1] - b[1]).map(([x]) => x)

// Variação por pedra? Define `grade_cor` do produto (o que a cor da variação guarda nas colunas antigas) e some o campo Pedras dos detalhes.
export const variaPorPedra = (g: Grade) => g.grupos.some((x) => x.tipo === "Pedra")
// Variação por tamanho da pedra: o detalhe "Tamanho da pedra" some (cada variação já diz o seu).
export const variaPorTamanhoPedra = (g: Grade) => g.grupos.some((x) => x.tipo === "Tamanho da pedra")
export const gradeCorDe = (g: Grade): TipoCor => (variaPorPedra(g) && !g.grupos.some((x) => x.tipo === "Cor") ? "Pedra" : "Cor")
// Nome que a Olist usa para a variação: o primeiro grupo que não é cor nem pedra (medida ou personalizada); sem ele, Tamanho.
export const nomeGradeDe = (g: Grade) => nomeDoGrupo(g.grupos.find((x) => !ehTipoCor(x.tipo)) ?? { tipo: "Tamanho", nome: "" }) || "Tamanho"

const FIXOS = new Set(Object.values(MEDIDAS).flatMap((m) => Object.values(m).flatMap((o) => o.todos)))

// Trocou o tipo de peça: saem os grupos que a categoria nova não tem e os botões fixos que ela não oferece; os escritos à mão e as
// personalizadas ficam. Grupo que ficou sem valores sai.
export function trocarCategoria(g: Grade, categoria: string): Grade {
  const grupos: Grupo[] = []
  for (const gr of g.grupos) {
    if (ehTipoCor(gr.tipo)) {
      if (tiposDeCor(categoria).includes(gr.tipo)) grupos.push(gr)
    } else if (gr.tipo === "Personalizada") {
      grupos.push(gr)
    } else if (tiposDeMedida(categoria).includes(gr.tipo)) {
      const o = opcoesDe(categoria, gr.tipo).todos
      const itens = gr.itens.filter((x) => o.includes(x.valor) || !FIXOS.has(x.valor))
      if (itens.length) grupos.push({ ...gr, itens })
    }
  }
  return { ...g, grupos }
}

export const alternarValor = (valores: string[], v: string) => (valores.includes(v) ? valores.filter((x) => x !== v) : [...valores, v])

const minusculo = (x: string) => x.trim().toLowerCase()
// Chave da prévia do banco: 'grupo=valor' em minúsculas, sem espaço nas pontas, unidos por '|', na ordem enviada. Peça sem variação: ''.
// É a mesma conta de cadastro_chave_texto/cadastro_previa (testada igual nos dois lados).
export const chaveVariacao = (atributos: Pick<Atributo, "grupo" | "valor">[]) => atributos.map((a) => `${minusculo(a.grupo)}=${minusculo(a.valor)}`).join("|")
// Identidade estável da variação: não muda quando a pessoa edita o código nem a ordem dos grupos. Serve para tirar e para multiplicador próprio.
export const idVariacao = (atributos: Pick<Atributo, "grupo" | "valor">[]) => atributos.map((a) => `${minusculo(a.grupo)}=${minusculo(a.valor)}`).sort().join("|")
// Fotos (09/12/2026): grupos "de aparência" (Cor, Pedra, Personalizada, Tamanho da pedra e Criança) mudam como a peça é e pedem foto; grupos "de medida"
// (Tamanho, Comprimento e Espessura) não. Variações com a mesma aparência (Jaspe·P, Jaspe·M, Jaspe·G) dividem as mesmas 3 fotos.
// `tipo` aceita o nome do grupo como está nos atributos (a Personalizada tem o nome que a pessoa deu).
export const ehGrupoDeAparencia = (tipo: string): boolean => { const t = tipoDoNome(tipo); return t === "Cor" || t === "Pedra" || t === "Personalizada" || t === "Tamanho da pedra" || t === "Criança" }
const soAparencia = (l: Pick<LinhaVariacao, "atributos">) => l.atributos.filter((a) => ehGrupoDeAparencia(a.grupo))
// Chave das fotos de uma variação: idVariacao só dos atributos de aparência ('' quando não há nenhum, ex.: anel só com números).
export const chaveAparencia = (l: Pick<LinhaVariacao, "atributos">): string => idVariacao(soAparencia(l))
export type GrupoAparencia = { chave: string; rotulo: string; atributos: Atributo[]; linhas: LinhaVariacao[] }
// Agrupa as linhas pela aparência, na ordem em que aparecem na grade.
export function agruparPorAparencia(linhas: LinhaVariacao[]): GrupoAparencia[] {
  const mapa = new Map<string, GrupoAparencia>()
  for (const l of linhas) {
    const chave = chaveAparencia(l)
    const g = mapa.get(chave)
    if (g) g.linhas.push(l)
    else { const atributos = soAparencia(l); mapa.set(chave, { chave, rotulo: atributos.map((a) => a.valor).filter(Boolean).join(" · ") || "Única", atributos, linhas: [l] }) }
  }
  return [...mapa.values()]
}
// Fotos só de uma variação (09/12/2026): por padrão Jaspe·P usa as 3 fotos de Jaspe; no chip P dá para tirar fotos só dela, que passam na frente.
export const chaveFotoPropria = (l: Pick<LinhaVariacao, "id">) => `so:${l.id}`
// Caminhos que a variação leva: os próprios, se tiver algum; senão os da aparência.
export function caminhosDaVariacao(fotos: Record<string, ({ caminho?: string | null } | null)[]>, l: Pick<LinhaVariacao, "id" | "atributos">): string[] {
  const de = (k: string) => (fotos[k] ?? []).flatMap((f) => (f?.caminho ? [f.caminho] : []))
  const proprias = de(chaveFotoPropria(l))
  return proprias.length ? proprias : de(chaveAparencia(l))
}
// Ao reabrir um produto salvo: em cada aparência, as fotos que mais se repetem são as da aparência; a variação com fotos diferentes ganha fotos próprias.
export function separarFotosSalvas(vars: { id: string; aparencia: string; referencias: string[] }[]): Record<string, string[]> {
  const contagem = new Map<string, Map<string, { n: number; refs: string[] }>>()
  for (const v of vars) {
    if (!v.referencias.length) continue
    const porAparencia = contagem.get(v.aparencia) ?? new Map()
    contagem.set(v.aparencia, porAparencia)
    const k = v.referencias.join("\n")
    const atual = porAparencia.get(k)
    if (atual) atual.n++
    else porAparencia.set(k, { n: 1, refs: v.referencias })
  }
  const r: Record<string, string[]> = {}
  for (const [aparencia, conjuntos] of contagem) {
    let maior: { n: number; refs: string[] } | null = null
    for (const c of conjuntos.values()) if (!maior || c.n > maior.n) maior = c
    r[aparencia] = maior!.refs
  }
  for (const v of vars) {
    if (v.referencias.length && v.id !== v.aparencia && v.referencias.join("\n") !== r[v.aparencia]?.join("\n")) r[chaveFotoPropria(v)] = v.referencias
  }
  return r
}
// Parte das medidas de uma variação ("P", "N°14 · 2 mm"); vazio quando só há aparência.
export const rotuloMedida = (l: Pick<LinhaVariacao, "atributos">) => l.atributos.filter((a) => !ehGrupoDeAparencia(a.grupo)).map((a) => a.valor).filter(Boolean).join(" · ")
// Começo comum de códigos finais (32T2-07J-14 e 32T2-07J-16 -> 32T2-07J), cortado numa divisória; um código só vale inteiro.
export function prefixoComum(codigos: string[]): string {
  const l = codigos.filter(Boolean)
  if (!l.length) return ""
  if (l.every((c) => c === l[0])) return l[0]
  let i = 0
  while (l.every((c) => c[i] !== undefined && c[i] === l[0][i])) i++
  const comum = l[0].slice(0, i)
  const corte = comum.lastIndexOf("-")
  return corte > 0 ? comum.slice(0, corte) : comum
}
// "Safira · Redondo · N°14" (a ordem do código).
export const rotuloVariacao = (l: Pick<LinhaVariacao, "atributos">) => l.atributos.map((a) => a.valor).filter(Boolean).join(" · ") || "Única"

// Valores na ordem da lista do tipo e depois os livres, na ordem em que foram escritos.
export function valoresOrdenados(valores: string[], ordem: string[] = []): string[] {
  const lista = [...new Set(valores.map((x) => x.trim()).filter(Boolean))]
  return [...ordem.filter((x) => lista.includes(x)), ...lista.filter((x) => !ordem.includes(x))]
}

// Itens do grupo na ordem de exibição: as medidas fixas seguem a lista da categoria; o resto, a ordem em que foram marcados.
export function itensOrdenados(categoria: string, g: Grupo): Item[] {
  const ordem = g.tipo === "Personalizada" || ehTipoCor(g.tipo) ? [] : opcoesDe(categoria, g.tipo).todos
  const vistos = new Set<string>()
  const limpos: Item[] = []
  for (const x of g.itens) {
    const valor = x.valor.trim()
    if (!valor || vistos.has(valor.toLowerCase())) continue
    vistos.add(valor.toLowerCase())
    limpos.push({ valor, codigo: x.codigo.trim(), ...(x.hex ? { hex: x.hex } : {}) })
  }
  return valoresOrdenados(limpos.map((x) => x.valor), ordem).map((v) => limpos.find((x) => x.valor === v)!)
}

// O cruzamento dos grupos, menos as variações tiradas. Os grupos já ficam na ordem do código (é a ordem em que vão ao banco).
export function linhasDaGrade(g: Grade, categoria = ""): LinhaVariacao[] {
  const grupos = emOrdemDeCodigo(g.grupos).filter((x) => nomeDoGrupo(x) && x.itens.some((i) => i.valor.trim()))
  let linhas: Atributo[][] = [[]]
  for (const gr of grupos) {
    const itens = itensOrdenados(categoria, gr)
    const comCodigo = gr.tipo === "Cor" || gr.tipo === "Pedra" || gr.tipo === "Personalizada"
    linhas = linhas.flatMap((base) => itens.map((i) => [...base, { grupo: nomeDoGrupo(gr), valor: i.valor, codigo: comCodigo ? i.codigo : "", ...(i.hex ? { hex: i.hex } : {}) }]))
  }
  const vistos = new Set<string>()
  const saida: LinhaVariacao[] = []
  for (const atributos of linhas) {
    const id = idVariacao(atributos)
    if (vistos.has(id) || g.removidas.includes(id)) continue
    vistos.add(id)
    saida.push({ id, chave: chaveVariacao(atributos), atributos })
  }
  return saida
}

// Código completo escrito pela pessoa para uma variação (ex. BRP0091A): vale no lugar do montado (pai-SIGLA). Mesma regra do banco.
export const CODIGO_PROPRIO_OK = /^[A-Z0-9-]{2,40}$/
export const soCodigoProprio = (t: string) => t.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40)
// Códigos próprios que o banco recusaria, por variação (id -> mensagem): formato, igual ao do produto, repetido entre as variações
// (compara com o código final de cada uma: o próprio ou o montado). Vazio = sem código próprio.
export function errosDosCodigosProprios(linhas: LinhaVariacao[], proprios: Record<string, string>, pai: string, codigoDe: (chave: string) => string | null): Record<string, string> {
  const dono = pai.trim().toUpperCase()
  const final = (l: LinhaVariacao) => proprios[l.id]?.trim().toUpperCase() || codigoDe(l.chave)?.toUpperCase() || ""
  const erros: Record<string, string> = {}
  for (const l of linhas) {
    const c = proprios[l.id]?.trim().toUpperCase()
    if (!c) continue
    if (!CODIGO_PROPRIO_OK.test(c)) erros[l.id] = "Use de 2 a 40 letras, números ou hífen."
    else if (c === dono) erros[l.id] = "Não pode ser igual ao código do produto."
    else if (linhas.some((o) => o.id !== l.id && final(o) === c)) erros[l.id] = "Este código já é de outra variação."
  }
  return erros
}

// Código próprio que continua valendo quando a peça ganha outro grupo (ex.: pedra=jaspe com código 32T2-07J; a pessoa soma Tamanho e a linha vira
// pedra=jaspe|tamanho=n°14). Sem ele o banco montaria 32T2-07-J-14; o certo é o código do irmão + o resto do montado: 32T2-07J-14.
// Para cada linha SEM código próprio exato, procura um código próprio de um começo dos atributos dela (a ordem é a do código: pedra, cor,
// personalizadas, medidas), do mais longo ao mais curto, e troca o prefixo montado (`pai-SIGLA`) por ele. O prefixo vem da prévia do banco
// (`codigoDe` da chave do começo, quando essa linha existe) ou, sem ela, de `pai` + a sigla de cada atributo (`sigla`). Sem como achar o
// prefixo no montado, a linha segue com o montado. Devolve só as linhas derivadas (id -> código); quem já tem código próprio não entra.
export function codigosDerivados(
  linhas: LinhaVariacao[], proprios: Record<string, string>, pai: string,
  codigoDe: (chave: string) => string | null, sigla: (a: Atributo) => string | null,
): Record<string, string> {
  const dono = pai.trim().toUpperCase()
  const saida: Record<string, string> = {}
  for (const l of linhas) {
    if (proprios[l.id]?.trim()) continue
    const montado = codigoDe(l.chave)?.toUpperCase()
    if (!montado) continue
    for (let k = l.atributos.length - 1; k >= 1; k--) {
      const comeco = l.atributos.slice(0, k)
      const proprio = proprios[idVariacao(comeco)]?.trim().toUpperCase()
      if (!proprio) continue
      const siglas = comeco.map(sigla)
      const prefixo = (codigoDe(chaveVariacao(comeco)) ?? (dono && siglas.every((x): x is string => !!x) ? `${dono}-${siglas.join("-")}` : null))?.toUpperCase()
      if (!prefixo || !montado.startsWith(`${prefixo}-`)) continue
      saida[l.id] = proprio + montado.slice(prefixo.length)
      break
    }
  }
  return saida
}

const CODIGO_OK = /^[A-Z0-9]{1,6}$/
// O que falta para a grade valer: grupo sem valores, personalizada sem nome ou com valor sem código, nome repetido.
export function faltaNaGrade(g: Grade): string | null {
  const nomes = new Set<string>()
  for (const gr of g.grupos) {
    const nome = nomeDoGrupo(gr)
    if (gr.tipo === "Personalizada" && !nome) return "Dê um nome à variação personalizada."
    if (nomes.has(semAcento(nome))) return `A variação "${nome}" aparece mais de uma vez.`
    nomes.add(semAcento(nome))
    if (gr.tipo === "Personalizada" && tipoDoNome(nome) !== "Personalizada") return `"${nome}" já é uma variação da lista: escolha-a lá ou use outro nome.`
    if (gr.itens.length === 0) return `Escolha ao menos ${gr.tipo === "Pedra" ? "uma pedra" : gr.tipo === "Cor" ? "uma cor" : `um valor em ${nome}`} (ou tire a variação).`
    if (gr.tipo === "Personalizada") {
      const sem = gr.itens.find((i) => !i.codigo.trim())
      if (sem) return `Dê um código a "${sem.valor}" em ${nome}.`
      const codigos = gr.itens.map((i) => i.codigo.trim().toUpperCase())
      const ruim = gr.itens.find((_, n) => !CODIGO_OK.test(codigos[n]))
      if (ruim) return `O código de "${ruim.valor}" só aceita letras e números (até 6).`
      const repetido = codigos.find((c, n) => codigos.indexOf(c) !== n)
      if (repetido) return `O código ${repetido} aparece duas vezes em ${nome}.`
    }
  }
  return null
}

// Faz o caminho de volta, ao abrir um produto salvo: reconstrói os grupos a partir dos `atributos` gravados (e as variações tiradas).
// Produto salvo com cor/tamanho e sem atributos usa as colunas antigas (grade_cor e nome_grade dão os nomes dos grupos).
// Limite: variações salvas que não formam um cruzamento completo (grupos diferentes entre elas) voltam como o cruzamento.
type VariacaoSalva = { cor: string | null; codigo_cor: string | null; tamanho: string | null; atributos?: Atributo[] | null }
export function atributosSalvos(v: VariacaoSalva, produto: { nome_grade?: string | null; grade_cor?: string | null }): Atributo[] {
  if (Array.isArray(v.atributos) && v.atributos.length) return v.atributos.map((a) => ({ grupo: a.grupo, valor: a.valor, codigo: a.codigo ?? "" }))
  const saida: Atributo[] = []
  if (v.cor?.trim()) saida.push({ grupo: produto.grade_cor === "Pedra" ? "Pedra" : "Cor", valor: v.cor.trim(), codigo: v.codigo_cor ?? "" })
  if (v.tamanho?.trim()) saida.push({ grupo: (produto.nome_grade ?? "").trim() || "Tamanho", valor: v.tamanho.trim(), codigo: "" })
  return saida
}

export function gradeDeVariacoes(vars: VariacaoSalva[], produto: { categoria: string; nome_grade?: string | null; grade_cor?: string | null }): Grade {
  const lidas = vars.map((v) => atributosSalvos(v, produto))
  const grupos: Grupo[] = []
  for (const atributos of lidas) {
    for (const a of atributos) {
      const tipo = tipoDoNome(a.grupo)
      let gr = grupos.find((x) => x.tipo === tipo && (tipo !== "Personalizada" || semAcento(x.nome) === semAcento(a.grupo)))
      if (!gr) {
        gr = { tipo, nome: tipo === "Personalizada" ? a.grupo : "", itens: [] }
        grupos.push(gr)
      }
      if (!gr.itens.some((i) => minusculo(i.valor) === minusculo(a.valor))) gr.itens.push({ valor: a.valor, codigo: tipo === "Tamanho" || tipo === "Comprimento" || tipo === "Espessura" || tipo === "Tamanho da pedra" || tipo === "Criança" ? "" : a.codigo })
    }
  }
  const base: Grade = { grupos, removidas: [] }
  const salvas = new Set(lidas.map((a) => idVariacao(a)))
  base.removidas = linhasDaGrade(base, produto.categoria).map((l) => l.id).filter((id) => !salvas.has(id))
  return base
}

export const SITUACAO: Record<string, { texto: string; variante: "secondary" | "warning" | "success" | "outline" }> = {
  rascunho: { texto: "Sem fotos", variante: "secondary" }, // produto salvo com menos de 3 fotos (só os antigos); não confundir com o rascunho do formulário
  aguardando_foto: { texto: "Cadastrado", variante: "success" }, // para quem cadastra, acabou; a foto de IA vem depois (o valor no banco segue aguardando_foto)
  foto_pronta: { texto: "Foto IA pronta", variante: "success" },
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
  localizacao: string | null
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
  atributos: Atributo[]
  preco_venda: number | null
  preco_proprio: boolean
  kit: boolean
  corrente_codigo: string | null
  multiplicador: number
  multiplicador_proprio: number | null
  detalhes: Record<string, unknown> | null // medidas desta variação e, na peça por pedra, a pedra (`pedras`)
  referencias: string[] // fotos desta variação (caminhos no bucket "referencias"); vazio = vale a foto do produto
  codigo_proprio: boolean // o código completo foi escrito pela pessoa (o fornecedor não tem variante: cada cor é um código)
}

// Quem pode editar e excluir (a regra de verdade é do banco; a tela só esconde o que não vale).
export const podeEditarProduto = (p: Pick<ProdutoCadastro, "criado_por" | "situacao">, gestor: boolean, meuId: string | null | undefined) =>
  gestor || (!!meuId && p.criado_por === meuId && ["rascunho", "aguardando_foto", "foto_pronta"].includes(p.situacao))
export const podeExcluirProduto = (p: Pick<ProdutoCadastro, "criado_por" | "situacao">, gestor: boolean, meuId: string | null | undefined) =>
  gestor || (!!meuId && p.criado_por === meuId && ["rascunho", "aguardando_foto"].includes(p.situacao))

export const POR_PAGINA = 30
export type FiltroLista = { busca: string; situacao: string; categoria?: string; limite: number }

// Lista de produtos (mais novos primeiro), busca por código ou nome, filtro de situação, "Ver mais" de 30 em 30.
export function useListaCadastros({ busca, situacao, categoria = "", limite }: FiltroLista) {
  return useQuery({
    queryKey: ["cadastro", "lista", busca, situacao, categoria, limite],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase.from("v_cadastro_produtos").select("*").order("criado_em", { ascending: false }).limit(limite + 1)
      if (situacao) q = q.eq("situacao", situacao)
      if (categoria) q = q.eq("categoria", categoria)
      const termo = busca.trim().replace(/[,()%*\\]/g, " ").trim()
      if (termo) q = q.or(`codigo.ilike.%${termo}%,nome.ilike.%${termo}%,localizacao.ilike.${termo}`)
      const { data, error } = await q
      if (error) throw new Error(msgBanco(error))
      const todos = (data ?? []) as unknown as ProdutoCadastro[]
      return { itens: todos.slice(0, limite), temMais: todos.length > limite }
    },
  })
}

// Números do alto da lista (sempre do total, não mudam com filtro). Tudo é contado no banco (`cadastro_resumo`): "variantes" não conta
// o número do anel; `por_pessoa` vem para toda a equipe.
export type ResumoCadastro = {
  produtos: number
  variantes: number
  por_categoria: { categoria: string; produtos: number; variantes: number }[]
  por_pessoa: { membro_id: string; nome: string; produtos: number; variantes: number; hoje: number }[] | null
}
export function useResumoCadastro() {
  return useQuery({
    queryKey: ["cadastro", "resumo"],
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cadastro_resumo")
      if (error) throw new Error(msgBanco(error))
      return data as unknown as ResumoCadastro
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

export type ProdutoAberto = { produto: ProdutoCadastro; variacoes: VariacaoCadastro[]; referencias: { caminho: string; url: string }[]; urls: Record<string, string> }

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
      const variacoes = (v.data ?? []) as unknown as VariacaoCadastro[]
      const urls = await assinar([...new Set([...caminhos, ...variacoes.flatMap((x) => x.referencias ?? [])])])
      return { produto, variacoes, referencias: caminhos.map((caminho) => ({ caminho, url: urls[caminho] ?? "" })), urls }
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

// Cores e pedras ativas da lista do banco, com a sigla (2 ou 3 letras). `pedra` separa as duas listas; `grupo` agrupa as pedras
// (Pedra natural, Pérola, Sintéticas) e é null nas cores.
export type CorLista = { id: string; nome: string; sigla: string; pedra: boolean; ordem: number; grupo: string | null; hex: string | null; efeito: "furta_cor" | null }
export function useCores() {
  return useQuery({
    queryKey: ["cadastro", "cores"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("cadastro_cores").select("id,nome,sigla,pedra,ordem,grupo,hex,efeito").eq("ativo", true).order("ordem", { ascending: true })
      if (error) throw new Error(msgBanco(error))
      return (data ?? []) as CorLista[]
    },
  })
}

// Grupos de variação personalizada já salvos (ex.: "Formato da pedra" com Redondo = RD, Gota = GT), para usar em outros produtos.
export type GrupoPersonalizado = { id: string; nome: string; valores: { id: string; valor: string; codigo: string; ordem: number }[] }
export function useGruposPersonalizados() {
  return useQuery({
    queryKey: ["cadastro", "personalizadas"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<GrupoPersonalizado[]> => {
      const [g, v] = await Promise.all([
        supabase.from("cadastro_grupos_personalizados").select("id,nome,criado_em").order("criado_em", { ascending: true }),
        supabase.from("cadastro_valores_personalizados").select("id,grupo_id,valor,codigo,ordem").order("ordem", { ascending: true }),
      ])
      for (const r of [g, v]) if (r.error) throw new Error(msgBanco(r.error))
      return (g.data ?? []).map((x) => ({ id: x.id, nome: x.nome, valores: (v.data ?? []).filter((y) => y.grupo_id === x.id).map((y) => ({ id: y.id, valor: y.valor, codigo: y.codigo, ordem: y.ordem })) }))
    },
  })
}

// Sigla livre que o banco sugere para uma cor ou pedra nova (prévia do chip "+ Nome"). `usadas`: siglas já reservadas a outros nomes novos.
export function useSiglaSugerida(nome: string, usadas: string[] = []) {
  const texto = nome.trim()
  return useQuery({
    queryKey: ["cadastro", "sigla", texto, usadas.join(",")],
    enabled: texto.length >= 2,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cadastro_sigla_sugerida", { nome: texto, usadas })
      if (error) throw new Error(msgBanco(error))
      return (data ?? null) as string | null
    },
  })
}

// Prévia dos códigos (não grava nada): o banco devolve, para cada cor ou pedra, a sigla sugerida (na lista, ou livre se for nova),
// para cada personalizada o código já salvo e, para cada variação, o código final (null = falta algum código).
export type Previa = {
  cores: { grupo: "Cor" | "Pedra"; valor: string; codigo_sugerido: string | null; na_lista: boolean }[]
  personalizadas: { grupo: string; valor: string; codigo_salvo: string | null }[]
  variacoes: { chave: string; codigo: string | null }[]
}
export type AtributoEnvio = { grupo: string; valor: string; codigo?: string; grupo_pedra?: string; hex?: string }
export type EntradaPrevia = { codigo: string; categoria: string; variacoes: { atributos: AtributoEnvio[] }[] }
// Código vazio não vai (o banco usa o da lista ou o já salvo). A chave de cada variação na resposta é `linha.chave`.
export const atributosParaEnvio = (l: LinhaVariacao, gruposDePedra: Record<string, string> = {}): AtributoEnvio[] =>
  l.atributos.map((a) => {
    const base: AtributoEnvio = a.codigo.trim() ? { grupo: a.grupo, valor: a.valor, codigo: a.codigo.trim().toUpperCase() } : { grupo: a.grupo, valor: a.valor }
    const gp = a.grupo === "Pedra" ? gruposDePedra[minusculo(a.valor)] : undefined
    const comHex = a.hex && (a.grupo === "Cor" || a.grupo === "Pedra") ? { ...base, hex: a.hex.toUpperCase() } : base // só vale para cor ou pedra nova
    return gp ? { ...comHex, grupo_pedra: gp } : comHex
  })
export const entradaPrevia = (codigo: string, categoria: string, linhas: LinhaVariacao[], gruposDePedra: Record<string, string> = {}): EntradaPrevia => ({
  codigo: codigo.trim().toUpperCase(),
  categoria,
  variacoes: linhas.map((l) => ({ atributos: atributosParaEnvio(l, gruposDePedra) })),
})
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
      return (data ?? { cores: [], personalizadas: [], variacoes: [] }) as unknown as Previa
    },
  })
  return {
    ...query,
    // Os dados valem para a grade de agora (e não para a anterior, enquanto a nova ainda carrega).
    atual: entrada.variacoes.length === 0 || (!query.isPlaceholderData && !query.isFetching && !!query.data),
    // Sigla sugerida de uma cor ou pedra (`grupo` 'Cor' ou 'Pedra'); vale também para a nova ainda fora da lista.
    sugerido: (grupo: string, valor: string) => query.data?.cores?.find((c) => c.grupo === grupo && minusculo(c.valor) === minusculo(valor))?.codigo_sugerido ?? null,
    codigoSalvo: (grupo: string, valor: string) => query.data?.personalizadas?.find((p) => minusculo(p.grupo) === minusculo(grupo) && minusculo(p.valor) === minusculo(valor))?.codigo_salvo ?? null,
    codigoDe: (chave: string) => query.data?.variacoes.find((v) => v.chave === chave)?.codigo ?? null,
  }
}

// Envio da foto de referência. A versão leve (até 2000 px, JPEG 0,85) vai para o bucket "referencias" do Supabase; a original
// (arquivo intacto) vai em paralelo, com o mesmo caminho, para o R2 pelo Worker (src/lib/originais.ts). Falha do R2 não perde
// a foto: `original` resolve "falhou" e a tela oferece "Tentar de novo". Não dá para sobrescrever: refazer = arquivo novo.
export async function enviarReferencia(produtoId: string, arquivo: File): Promise<{ caminho: string; original: Promise<ResultadoOriginal> }> {
  const leve = await fotoLeve(arquivo)
  const ext = (leve.type.split("/")[1] ?? "jpg").replace(/[^a-z0-9]/gi, "").slice(0, 5).toLowerCase() || "jpg"
  const caminho = `cadastro/${produtoId}/${crypto.randomUUID()}.${ext}`
  const original = enviarOriginal(caminho, arquivo)
  const { error } = await supabase.storage.from("referencias").upload(caminho, leve, { contentType: leve.type || "image/jpeg", upsert: false })
  if (error) throw new Error(error.message)
  return { caminho, original }
}

// O que `cadastro_salvar` recebe. Cada variação manda seus `atributos` na ordem do código; `codigo` vazio = o banco usa o da lista
// (cor, pedra) ou o já salvo (personalizada). `grupo_pedra` só vale para pedra nova (padrão 'Pedra natural'). `localizacao` vazia = sem.
export type DadosSalvar = {
  id: string
  codigo: string
  nome: string
  categoria: string
  nome_grade: string
  grade_cor: TipoCor
  multiplicador: number
  localizacao: string
  observacao: string
  detalhes: Record<string, string | number | boolean | string[]>
  variacoes: { atributos: AtributoEnvio[]; codigo?: string; multiplicador_proprio: number | null; detalhes: Record<string, string | number | boolean | string[]>; referencias?: string[] }[]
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

// ---------------------------------------------------------------------------------------------------------------------
// Rascunho do formulário (botão "Rascunho"): o formulário inteiro em JSON na tabela cadastro_rascunhos, sem exigir nada. Fotos vão como
// caminhos no bucket "referencias" (as URLs são assinadas ao abrir). Rascunho não é produto: não conta nos números e não reserva o código.
// Quem vê: quem fez e o gestor. Ao salvar o produto pronto com o mesmo id, o banco esconde o rascunho sozinho.

export type DadosRascunho = {
  fotos: (string | null)[]
  fotosVar: Record<string, (string | null)[]>
  umaFoto: boolean
  codigo: string
  nome: string
  categoria: string
  observacao: string
  grade: Grade
  mult: string
  proprios: Record<string, string>
  codigosProprios: Record<string, string>
  detalhes: DetalhesTexto
  porMedida: Record<string, DetalhesTexto>
  localizacao: string
}
export type RascunhoCadastro = { id: string; codigo: string | null; nome: string | null; criado_por: string | null; atualizado_em: string; dados: DadosRascunho }
export type RascunhoDaLista = RascunhoCadastro & { mini: string | null }

// A primeira foto que o rascunho tem (a do produto ou a da primeira aparência): serve de miniatura.
export const primeiraFotoDoRascunho = (d: Partial<DadosRascunho> | null | undefined): string | null =>
  (d?.fotos ?? []).find((c): c is string => !!c) ?? Object.values(d?.fotosVar ?? {}).flat().find((c): c is string => !!c) ?? null
const caminhosDoRascunho = (d: Partial<DadosRascunho>): string[] => [...new Set([...(d.fotos ?? []), ...Object.values(d.fotosVar ?? {}).flat()].filter((c): c is string => !!c))]

const COLUNAS_RASCUNHO = "id,codigo,nome,criado_por,atualizado_em,dados"

// Rascunhos de quem está logado (o gestor vê os de todos), do mexido mais recentemente para o mais antigo, com a miniatura já assinada.
export function useRascunhos() {
  return useQuery({
    queryKey: ["cadastro", "rascunhos"],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<RascunhoDaLista[]> => {
      const { data, error } = await supabase.from("cadastro_rascunhos").select(COLUNAS_RASCUNHO).is("excluido_em", null).order("atualizado_em", { ascending: false }).limit(100)
      if (error) throw new Error(msgBanco(error))
      const itens = (data ?? []) as unknown as RascunhoCadastro[]
      const primeiras = itens.map((r) => primeiraFotoDoRascunho(r.dados))
      const urls = await assinar([...new Set(primeiras.filter((c): c is string => !!c))]).catch(() => ({}) as Record<string, string>)
      return itens.map((r, i) => ({ ...r, mini: primeiras[i] ? urls[primeiras[i]!] ?? null : null }))
    },
  })
}

export type RascunhoAberto = { rascunho: RascunhoCadastro; urls: Record<string, string> }
export function useRascunhoAberto(id: string | null) {
  return useQuery({
    queryKey: ["cadastro", "rascunho", id],
    enabled: !!id,
    gcTime: 0,
    queryFn: async (): Promise<RascunhoAberto> => {
      const { data, error } = await supabase.from("cadastro_rascunhos").select(COLUNAS_RASCUNHO).eq("id", id!).is("excluido_em", null).limit(1)
      if (error) throw new Error(msgBanco(error))
      const rascunho = (data ?? [])[0] as unknown as RascunhoCadastro | undefined
      if (!rascunho) throw new Error("Rascunho não encontrado (já foi salvo como produto ou descartado).")
      return { rascunho, urls: await assinar(caminhosDoRascunho(rascunho.dados)) }
    },
  })
}

export function useSalvarRascunho() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, dados }: { id: string; dados: DadosRascunho }) => {
      const { error } = await supabase.rpc("cadastro_rascunho_salvar", { p_id: id, p_dados: dados as unknown as Json })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cadastro"] }),
  })
}

export function useDescartarRascunho() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("cadastro_rascunho_descartar", { p_id: id })
      if (error) throw new Error(msgBanco(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cadastro"] }),
  })
}

// O código está no rascunho de outra pessoa? Devolve o nome dela (o rascunho não reserva o código: é só um aviso). `ignorarId`: o rascunho aberto.
export async function codigoEmRascunho(codigo: string, ignorarId?: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("cadastro_codigo_em_rascunho", { p_codigo: codigo.trim().toUpperCase(), p_ignorar: ignorarId })
  if (error) throw new Error(msgBanco(error))
  return (data as string | null) ?? null
}
