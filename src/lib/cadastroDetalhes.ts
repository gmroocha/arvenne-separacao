import { atributosSalvos, lerDecimal, tipoDoNome, type Atributo, type CorLista, type LinhaVariacao } from "@/lib/cadastro"
import { numeroParaTexto } from "@/lib/formato"

// Detalhes técnicos do produto (opcionais). As chaves são as que `cadastro_salvar` aceita (cadastro_detalhes_limpar);
// os campos que aparecem dependem do tipo de peça. Medidas e peso: número maior que zero, até 2 casas. A tela guarda tudo
// como texto (as pedras, como lista de nomes) e só converte ao salvar.

export type Campo =
  | { chave: string; rotulo: string; tipo: "numero"; sufixo: "mm" | "cm" | "g" }
  | { chave: string; rotulo: string; tipo: "escolha"; opcoes: string[] }
  | { chave: string; rotulo: string; tipo: "pedras" } // várias; as opções vêm de cadastro_cores (pedra = true), por grupo
  | { chave: string; rotulo: string; tipo: "sim_nao" }

export const MODELOS = ["Veneziana", "Cartier", "Groumet", "Piastrine", "Cordão baiano", "Singapura", "Rabo de rato", "Bolinha", "Elo português"]
export const TIPOS_PIERCING = ["Nostril", "Argola", "Fake"]
const FECHO_CORRENTE = ["Lagosta", "Boia", "Gaveta"]

const n = (chave: string, rotulo: string, sufixo: "mm" | "cm" | "g"): Campo => ({ chave, rotulo, tipo: "numero", sufixo })
const esc = (chave: string, rotulo: string, opcoes: string[]): Campo => ({ chave, rotulo, tipo: "escolha", opcoes })
const PEDRAS_CAMPO: Campo = { chave: "pedras", rotulo: "Pedras", tipo: "pedras" }
const PESO = n("peso_g", "Peso aproximado", "g")

const POR_CATEGORIA: Record<string, Campo[]> = {
  ANEL: [
    n("tamanho_pedra_mm", "Tamanho da pedra", "mm"), n("largura_aro_mm", "Largura do aro", "mm"), n("espessura_aro_mm", "Espessura do aro", "mm"),
    { chave: "ajustavel", rotulo: "Ajustável", tipo: "sim_nao" },
  ],
  BRINCO: [n("altura_mm", "Altura", "mm"), n("largura_mm", "Largura", "mm"), n("tamanho_pedra_mm", "Tamanho da pedra", "mm")],
  COLAR: [
    esc("tipo_corrente", "Tipo de corrente", MODELOS), n("comprimento_cm", "Comprimento", "cm"), n("extensor_cm", "Extensor", "cm"),
    n("pingente_altura_mm", "Pingente: altura", "mm"), n("pingente_largura_mm", "Pingente: largura", "mm"),
    n("pingente_espessura_mm", "Pingente: espessura", "mm"), esc("fecho", "Fecho", FECHO_CORRENTE),
  ],
  CORRENTE: [n("comprimento_cm", "Comprimento", "cm"), n("espessura_mm", "Espessura", "mm"), esc("fecho", "Fecho", FECHO_CORRENTE)],
  PULSEIRA: [n("comprimento_cm", "Comprimento", "cm"), n("extensor_cm", "Extensor", "cm"), n("espessura_mm", "Espessura", "mm"), esc("fecho", "Fecho", FECHO_CORRENTE)],
  PINGENTE: [n("altura_mm", "Altura", "mm"), n("largura_mm", "Largura", "mm"), n("espessura_mm", "Espessura", "mm"), n("passante_mm", "Passante", "mm")],
  PIERCING: [esc("tipo_piercing", "Tipo de piercing", TIPOS_PIERCING)],
  CONJUNTO: [
    n("pingente_altura_mm", "Pingente: altura", "mm"), n("pingente_largura_mm", "Pingente: largura", "mm"), n("brinco_altura_mm", "Brinco: altura", "mm"),
    n("brinco_largura_mm", "Brinco: largura", "mm"),
  ],
  OUTRO: [n("altura_mm", "Altura", "mm"), n("largura_mm", "Largura", "mm"), n("espessura_mm", "Espessura", "mm")],
}
POR_CATEGORIA.TORNOZELEIRA = POR_CATEGORIA.PULSEIRA
POR_CATEGORIA.BERLOQUE = POR_CATEGORIA.PINGENTE

// Piercing: as medidas não aparecem de saída; "Adicionar medida" escolhe quais valem para a peça (só as com valor vão ao banco).
export const MEDIDAS_OPCIONAIS: Record<string, Campo[]> = {
  PIERCING: [
    n("espessura_haste_mm", "Espessura da haste", "mm"), n("comprimento_haste_mm", "Comprimento da haste", "mm"), n("diametro_interno_mm", "Diâmetro interno", "mm"),
    n("altura_mm", "Altura", "mm"), n("largura_mm", "Largura", "mm"), n("tamanho_pedra_mm", "Tamanho da pedra", "mm"),
  ],
}
export const medidasOpcionaisDe = (categoria: string, variaPorTamanhoPedra = false): Campo[] =>
  (MEDIDAS_OPCIONAIS[categoria] ?? []).filter((c) => !(variaPorTamanhoPedra && c.chave === "tamanho_pedra_mm"))

// Todas as peças têm Pedras (some quando a peça varia por Pedra) e Peso aproximado (menos o anel). Sem tipo escolhido ainda, sem campos.
// "Tamanho da pedra" some quando a peça varia por tamanho da pedra.
export function camposDe(categoria: string, variaPorPedra: boolean, variaPorTamanhoPedra = false): Campo[] {
  const proprios = POR_CATEGORIA[categoria]
  if (!proprios) return []
  return [...(variaPorPedra ? [] : [PEDRAS_CAMPO]), ...proprios.filter((c) => !(variaPorTamanhoPedra && c.chave === "tamanho_pedra_mm")), ...(categoria === "ANEL" ? [] : [PESO])]
}

// As pedras da lista do banco por grupo (na ordem da lista): Pedra natural, Pérola, Sintéticas (Zircônia, Moissanite, Vidro e as reconstituídas).
export function gruposDePedras(cores: Pick<CorLista, "nome" | "pedra" | "grupo" | "ordem">[]): { grupo: string; pedras: string[] }[] {
  const saida: { grupo: string; pedras: string[] }[] = []
  for (const c of [...cores].filter((x) => x.pedra).sort((a, b) => a.ordem - b.ordem)) {
    const grupo = c.grupo ?? "Pedra natural"
    const g = saida.find((x) => x.grupo === grupo)
    if (g) g.pedras.push(c.nome)
    else saida.push({ grupo, pedras: [c.nome] })
  }
  return saida
}

export type DetalhesTexto = Record<string, string | string[]> // número como texto; "sim" no booleano; lista de nomes em `pedras`
export const textoDe = (d: DetalhesTexto, chave: string): string => {
  const v = d[chave]
  return typeof v === "string" ? v : ""
}
export const pedrasDe = (d: DetalhesTexto): string[] => {
  const v = d.pedras
  return Array.isArray(v) ? v : []
}

// Detalhes de um produto salvo -> texto da tela. `pedra` (texto, versão anterior) vira uma pedra da lista `pedras`.
export function detalhesParaTela(salvo: Record<string, unknown> | null | undefined): DetalhesTexto {
  const saida: DetalhesTexto = {}
  for (const [k, v] of Object.entries(salvo ?? {})) {
    if (k === "pedras") {
      if (Array.isArray(v)) saida.pedras = v.filter((x): x is string => typeof x === "string" && !!x.trim())
    } else if (k === "pedra") {
      if (typeof v === "string" && v.trim()) saida.pedras = [...new Set([...pedrasDe(saida), v.trim()])]
    } else if (typeof v === "number") saida[k] = numeroParaTexto(v)
    else if (typeof v === "boolean") saida[k] = v ? "sim" : ""
    else if (typeof v === "string" && v.trim()) saida[k] = v
  }
  return saida
}

type Envio = Record<string, string | number | boolean | string[]>

// Converte os campos dados (texto da tela) no que vai ao banco; vazio fica de fora. `onde` (ex.: " em P") entra na mensagem de erro.
function converter(campos: Campo[], texto: DetalhesTexto, onde = ""): { envio: Envio; erro: string | null } {
  const envio: Envio = {}
  let erro: string | null = null
  for (const c of campos) {
    if (c.tipo === "pedras") {
      const p = pedrasDe(texto)
      if (p.length) envio[c.chave] = p
      continue
    }
    const v = textoDe(texto, c.chave).trim()
    if (!v) continue
    if (c.tipo === "numero") {
      const x = lerDecimal(v)
      if (x == null || x <= 0) erro ??= `Confira ${c.rotulo.toLowerCase()}${onde}: número maior que zero, até 2 casas.`
      else envio[c.chave] = x
    } else if (c.tipo === "sim_nao") envio[c.chave] = true
    else envio[c.chave] = v
  }
  return { envio, erro }
}

// Texto da tela -> o que vai para o banco (só os campos que valem para a categoria; vazio fica de fora).
export function detalhesParaEnvio(categoria: string, variaPorPedra: boolean, texto: DetalhesTexto, variaPorTamanhoPedra = false): { envio: Envio; erro: string | null } {
  return converter([...camposDe(categoria, variaPorPedra, variaPorTamanhoPedra), ...medidasOpcionaisDe(categoria, variaPorTamanhoPedra)], texto)
}

// ---------------------------------------------------------------------------------------------------------------------
// Detalhes por medida. Quando a peça varia por Tamanho, Tamanho da pedra, Espessura ou Comprimento (só esses; Cor, Pedra, Criança
// e personalizadas não dividem), os campos de medida (os numéricos: altura, largura, peso...) ficam por valor dessas medidas: a
// chave é "P" ou "45cm · 3mm" (os valores na ordem dos grupos). Variações com a mesma chave (cores diferentes) têm os mesmos
// detalhes. O que não é medida (tipo de corrente, fecho, modelo, ajustável, pedras) fica uma vez só no produto.

const TIPOS_QUE_DIVIDEM = ["Tamanho", "Tamanho da pedra", "Espessura", "Comprimento"]
export const dividePorMedida = (grupo: string) => TIPOS_QUE_DIVIDEM.includes(tipoDoNome(grupo))
export const ehCampoDeMedida = (c: Campo) => c.tipo === "numero"

// Chave de medida de uma variação ("" = a peça não varia por medida).
export const chaveMedida = (atributos: Pick<Atributo, "grupo" | "valor">[]): string =>
  atributos.filter((a) => dividePorMedida(a.grupo) && a.valor.trim()).map((a) => a.valor.trim()).join(" · ")

// As chaves que existem na grade, sem repetir, na ordem das variações. Vazio = os detalhes não se dividem.
export const chavesDeMedida = (linhas: Pick<LinhaVariacao, "atributos">[]): string[] =>
  [...new Set(linhas.map((l) => chaveMedida(l.atributos)).filter(Boolean))]

// Campos de medida da categoria (com as medidas opcionais do piercing) e os campos que ficam no produto.
export const camposDeMedida = (categoria: string, variaPorTamanhoPedra = false): Campo[] =>
  [...camposDe(categoria, false, variaPorTamanhoPedra).filter(ehCampoDeMedida), ...medidasOpcionaisDe(categoria, variaPorTamanhoPedra)]
export const camposGerais = (categoria: string, variaPorPedra: boolean): Campo[] => camposDe(categoria, variaPorPedra).filter((c) => !ehCampoDeMedida(c))

const CHAVES_DE_MEDIDA = new Set(
  [...Object.values(POR_CATEGORIA).flat(), ...Object.values(MEDIDAS_OPCIONAIS).flat(), PESO].filter(ehCampoDeMedida).map((c) => c.chave),
)
// Só as medidas de um texto de detalhes. Aba que ainda não foi mexida começa com as medidas já digitadas no produto (nada se perde ao
// acrescentar uma variação por tamanho depois de preencher os detalhes).
export const medidasDe = (texto: DetalhesTexto): DetalhesTexto => Object.fromEntries(Object.entries(texto).filter(([k]) => CHAVES_DE_MEDIDA.has(k)))

const pedraDaLinha = (l: Pick<LinhaVariacao, "atributos">) => l.atributos.find((a) => a.grupo === "Pedra")?.valor.trim() ?? ""

// Tudo o que `cadastro_salvar` recebe de detalhes: os do produto e os de cada variação (na ordem de `linhas`).
// Sem medida que divide: os detalhes ficam todos no produto (como sempre) e a variação só leva a pedra dela, se a peça varia por Pedra.
// Com medida que divide: o produto leva só o que não é medida, e cada variação leva as medidas da sua chave (+ a pedra).
export function detalhesDaPeca(a: {
  categoria: string
  linhas: Pick<LinhaVariacao, "atributos">[]
  variaPorPedra: boolean
  variaPorTamanhoPedra: boolean
  geral: DetalhesTexto
  porMedida: Record<string, DetalhesTexto>
}): { produto: Envio; variantes: Envio[]; erro: string | null } {
  const chaves = chavesDeMedida(a.linhas)
  const dePedra = (l: Pick<LinhaVariacao, "atributos">): Envio => {
    const p = a.variaPorPedra ? pedraDaLinha(l) : ""
    return p ? { pedras: [p] } : {}
  }
  if (chaves.length === 0) {
    const r = detalhesParaEnvio(a.categoria, a.variaPorPedra, a.geral, a.variaPorTamanhoPedra)
    return { produto: r.envio, variantes: a.linhas.map(dePedra), erro: r.erro }
  }
  const gerais = converter(camposDe(a.categoria, a.variaPorPedra, a.variaPorTamanhoPedra).filter((c) => !ehCampoDeMedida(c)), a.geral)
  let erro = gerais.erro
  const medidas = camposDeMedida(a.categoria, a.variaPorTamanhoPedra)
  const porChave = new Map<string, Envio>()
  for (const k of chaves) {
    const r = converter(medidas, a.porMedida[k] ?? medidasDe(a.geral), ` em ${k}`)
    erro ??= r.erro
    porChave.set(k, r.envio)
  }
  return { produto: gerais.envio, variantes: a.linhas.map((l) => ({ ...porChave.get(chaveMedida(l.atributos)), ...dePedra(l) })), erro }
}

// Ao abrir um produto salvo: os detalhes do produto e, por chave de medida, os da primeira variação com aquela chave (sem as pedras,
// que vêm da variação). Produto salvo antes desta regra (variações sem detalhes) leva as medidas que estavam no produto para cada chave.
export function detalhesAoAbrir(
  produto: { detalhes: Record<string, unknown> | null; nome_grade?: string | null; grade_cor?: string | null },
  variacoes: { cor: string | null; codigo_cor: string | null; tamanho: string | null; atributos?: Atributo[] | null; detalhes?: Record<string, unknown> | null }[],
): { geral: DetalhesTexto; porMedida: Record<string, DetalhesTexto> } {
  const geral = detalhesParaTela(produto.detalhes)
  const legado = medidasDe(geral)
  const porMedida: Record<string, DetalhesTexto> = {}
  for (const v of variacoes) {
    const k = chaveMedida(atributosSalvos(v, produto))
    if (!k || porMedida[k]) continue
    const proprios = medidasDe(detalhesParaTela(v.detalhes))
    porMedida[k] = Object.keys(proprios).length ? proprios : { ...legado }
  }
  return { geral, porMedida }
}

// Localização no armazém: gaveteiro A a O + gaveta 1 a 12 (ex.: C7), como o banco confere.
export const localizacaoCompleta = (v: string) => /^[A-O]([1-9]|1[0-2])$/.test(v)
