import { lerDecimal, type CorLista } from "@/lib/cadastro"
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

// Todas as peças têm Pedras (some quando a peça varia por Pedra) e Peso aproximado. Sem tipo escolhido ainda, sem campos.
// "Tamanho da pedra" some quando a peça varia por tamanho da pedra.
export function camposDe(categoria: string, variaPorPedra: boolean, variaPorTamanhoPedra = false): Campo[] {
  const proprios = POR_CATEGORIA[categoria]
  if (!proprios) return []
  return [...(variaPorPedra ? [] : [PEDRAS_CAMPO]), ...proprios.filter((c) => !(variaPorTamanhoPedra && c.chave === "tamanho_pedra_mm")), PESO]
}

// As pedras da lista do banco por grupo (na ordem da lista): Pedra natural, Pérola, Zircônia, Moissanite, Vidro, Sintética ou reconstituída.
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

// Texto da tela -> o que vai para o banco (só os campos que valem para a categoria; vazio fica de fora).
export function detalhesParaEnvio(categoria: string, variaPorPedra: boolean, texto: DetalhesTexto, variaPorTamanhoPedra = false): { envio: Record<string, string | number | boolean | string[]>; erro: string | null } {
  const envio: Record<string, string | number | boolean | string[]> = {}
  let erro: string | null = null
  for (const c of [...camposDe(categoria, variaPorPedra, variaPorTamanhoPedra), ...medidasOpcionaisDe(categoria, variaPorTamanhoPedra)]) {
    if (c.tipo === "pedras") {
      const p = pedrasDe(texto)
      if (p.length) envio[c.chave] = p
      continue
    }
    const v = textoDe(texto, c.chave).trim()
    if (!v) continue
    if (c.tipo === "numero") {
      const x = lerDecimal(v)
      if (x == null || x <= 0) erro ??= `Confira ${c.rotulo.toLowerCase()}: número maior que zero, até 2 casas.`
      else envio[c.chave] = x
    } else if (c.tipo === "sim_nao") envio[c.chave] = true
    else envio[c.chave] = v
  }
  return { envio, erro }
}

// Localização no armazém: gaveteiro A a O + gaveta 1 a 12 (ex.: C7), como o banco confere.
export const localizacaoCompleta = (v: string) => /^[A-O]([1-9]|1[0-2])$/.test(v)
