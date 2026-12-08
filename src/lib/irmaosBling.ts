import { CODIGO_PROPRIO_OK, idVariacao, type Grade, type Grupo } from "@/lib/cadastro"
import { codigoModelo } from "@/lib/codigoBase"
import type { IrmaoBling } from "@/lib/codigoInfo"

// O fornecedor não tem variante no Bling: cada cor é um código próprio (BRP0091 Cristal, BRP0091A Amarelo, BRP0091R Rosa). Quando o
// código digitado tem irmãos da mesma base no Bling, a tela oferece montar as cores como variações, cada uma com o código do irmão.

const semAcento = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()

// Nome do grupo da variação quando alguma cor não é reconhecida ("Cor" é um tipo fixo e não pode ser nome de personalizada).
export const GRUPO_DOS_IRMAOS = "Cores"

// Texto depois do último " - " do nome do Bling ("ANEL GOTA - AMARELO" -> "AMARELO"); sem " - ", o nome inteiro.
export function fimDoNome(nome: string): string {
  const t = nome.trim()
  const i = t.lastIndexOf(" - ")
  return (i >= 0 ? t.slice(i + 3) : t).trim()
}

const capitalizar = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t)

// A cor da lista (`cores` = nomes das cores ativas) que o nome do Bling traz no fim: o texto depois do último " - " ou as últimas
// 1 a 3 palavras ("Rosa opala"), sem diferenciar maiúscula nem acento. Sem cor reconhecível, null.
export function corDoNomeBling(nome: string, cores: string[]): string | null {
  const achar = (texto: string) => cores.find((c) => semAcento(c) === semAcento(texto)) ?? null
  const fim = fimDoNome(nome)
  const direto = achar(fim)
  if (direto) return direto
  const palavras = nome.trim().split(/\s+/).filter((p) => p !== "-")
  for (let n = Math.min(3, palavras.length); n >= 1; n--) {
    const achada = achar(palavras.slice(-n).join(" "))
    if (achada) return achada
  }
  return null
}

// Código da variação personalizada (1 a 6 letras ou números): o que sobra do código do irmão depois da base ("BRP0091A" -> "A").
function sufixo(codigo: string, base: string): string {
  const resto = codigo.toUpperCase().startsWith(base) ? codigo.slice(base.length) : codigo
  return resto.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-6)
}

export type GradeDeIrmaos = { grade: Grade; codigos: Record<string, string> }

// Uma variação por irmão do Bling, cada uma com o CÓDIGO PRÓPRIO do irmão. Se todos os nomes trazem uma cor da lista (e nenhuma repete),
// o grupo é "Cor"; senão é a personalizada "Cores" com o fim do nome do Bling. `pai` = código do produto na tela (nunca vira variação:
// o banco não aceita variação com o código do produto). Sem irmão aproveitável, null.
export function gradeDeIrmaos(irmaos: IrmaoBling[], pai: string, cores: string[], pedras: string[] = []): GradeDeIrmaos | null {
  const dono = pai.trim().toUpperCase()
  const base = codigoModelo(dono)
  const vistos = new Set<string>()
  const lista = irmaos
    .map((i) => ({ codigo: i.codigo.trim().toUpperCase(), nome: i.nome ?? "" }))
    .filter((i) => i.codigo !== dono && CODIGO_PROPRIO_OK.test(i.codigo) && !vistos.has(i.codigo) && !!vistos.add(i.codigo))
  if (lista.length === 0) return null

  // Todas reconhecidas e sem repetir: grupo Cor; se não, todas pedras da lista (32T2-07J "PINGENTE GOTA JADE"): grupo Pedra.
  const reconhecidas = (lista2: string[]) => {
    const nomes = lista.map((i) => corDoNomeBling(i.nome, lista2))
    return nomes.every((n): n is string => !!n) && new Set(nomes.map((n) => semAcento(n!))).size === nomes.length ? (nomes as string[]) : null
  }
  const porCor = reconhecidas(cores)
  const porPedra = porCor ? null : pedras.length ? reconhecidas(pedras) : null
  const codigos: Record<string, string> = {}
  let grupo: Grupo
  if (porCor || porPedra) {
    const tipo = porCor ? "Cor" : "Pedra"
    const nomes = (porCor ?? porPedra)!
    grupo = { tipo, nome: "", itens: lista.map((_, n) => ({ valor: nomes[n], codigo: "" })) }
    lista.forEach((i, n) => { codigos[idVariacao([{ grupo: tipo, valor: nomes[n] }])] = i.codigo })
  } else {
    const usadosValor = new Set<string>()
    const usadosCodigo = new Set<string>()
    const itens = lista.map((i, n) => {
      let valor = capitalizar(fimDoNome(i.nome).slice(0, 40)) || i.codigo
      if (usadosValor.has(semAcento(valor))) valor = `${valor} ${i.codigo}`.slice(0, 40)
      usadosValor.add(semAcento(valor))
      let codigo = sufixo(i.codigo, base) || `V${n + 1}`
      for (let k = 2; usadosCodigo.has(codigo); k++) codigo = `${codigo.slice(0, 4)}${k}`
      usadosCodigo.add(codigo)
      codigos[idVariacao([{ grupo: GRUPO_DOS_IRMAOS, valor }])] = i.codigo
      return { valor, codigo }
    })
    grupo = { tipo: "Personalizada", nome: GRUPO_DOS_IRMAOS, itens }
  }
  return { grade: { grupos: [grupo], removidas: [] }, codigos }
}

// O nome do Bling traz uma cor: uma da lista ou um " - COR" no fim ("BRINCO GOTA - AMARELO"). "BRINCO GOTA" sozinho é o produto, sem cor.
export function nomeTemCor(nome: string, cores: string[]): boolean {
  return corDoNomeBling(nome, cores) !== null || fimDoNome(nome) !== nome.trim()
}

export type CoresDoBling = GradeDeIrmaos & { pai: string }

// "Criar as cores como variações" (decisão do Gustavo, 08/12/2026, opção A): junta o código digitado (se ele existe no Bling) e os
// irmãos; o produto passa a ter o código do MODELO (32T2-07J -> 32T2-07; BRP0091A -> BRP0091). Quando o modelo também é uma cor no
// Bling (BRP0091 = "BRINCO GOTA - CRISTAL"), ele entra como variação com o próprio código e o produto ganha MODELO-PAI, o mesmo padrão
// da Olist. Modelo sem cor no nome continua sendo o código do produto. `blingDoCodigo` = o produto do Bling com o código digitado
// (null quando não existe). `escolhidos`: só esses códigos viram variação (a pessoa marca no card quais são desta peça).
export function coresDoBling(codigo: string, blingDoCodigo: { nome: string } | null, irmaos: IrmaoBling[], cores: string[],
  { pedras = [], escolhidos }: { pedras?: string[]; escolhidos?: string[] } = {}): CoresDoBling | null {
  const digitado = codigo.trim().toUpperCase()
  const base = codigoModelo(digitado)
  if (!base) return null
  const marcados = escolhidos ? new Set(escolhidos.map((c) => c.trim().toUpperCase())) : null
  const familia = [...(blingDoCodigo ? [{ codigo: digitado, nome: blingDoCodigo.nome ?? "" }] : []), ...irmaos]
    .filter((i) => !marcados || marcados.has(i.codigo.trim().toUpperCase()))
  const daBase = familia.find((i) => i.codigo.trim().toUpperCase() === base)
  const pai = daBase && nomeTemCor(daBase.nome ?? "", [...cores, ...pedras]) ? `${base}-PAI` : base
  const r = gradeDeIrmaos(familia.filter((i) => i.codigo.trim().toUpperCase() !== `${base}-PAI`), pai, cores, pedras)
  return r ? { ...r, pai } : null
}

// O "miolo" do nome do Bling: sem acento, sem o que vem depois do último " - ", sem as cores e pedras da lista e sem tamanho (PP, P,
// M, G, GG). "PINGENTE GOTA - JADE" e "Pingente gota quartzo rosa" dão "pingente gota"; "PINGENTE MEIA LUA P" dá "pingente meia lua".
export function nucleoDoNome(nome: string, coresEPedras: string[]): string {
  const t = fimDoNome(nome) !== nome.trim() ? nome.trim().slice(0, nome.trim().lastIndexOf(" - ")) : nome
  let x = ` ${semAcento(t).replace(/[^a-z0-9]+/g, " ")} `
  for (const c of [...coresEPedras].sort((a, b) => b.length - a.length)) {
    const w = semAcento(c).replace(/[^a-z0-9]+/g, " ").trim()
    if (w) x = x.split(` ${w} `).join(" ")
  }
  return x.replace(/ (pp|p|m|g|gg|eg) /g, " ").replace(/ (pp|p|m|g|gg|eg) /g, " ").replace(/\s+/g, " ").trim()
}

export type CandidatoBling = IrmaoBling & { desta: boolean; marcado: boolean; digitado?: boolean }

// O que o card mostra: o código digitado (quando está no Bling) e os irmãos. `desta` = mesmo modelo do código (32T2-07, 32T2-07Q para
// 32T2-07J); o resto é só do mesmo lote (32T2-02, 32T2-03L) e começa desmarcado. Dos que são do modelo, começa marcado quem tem o
// mesmo miolo de nome do código digitado (sem nome para comparar, todos do modelo).
export function candidatosBling(codigo: string, blingDoCodigo: { nome: string } | null, irmaos: IrmaoBling[], coresEPedras: string[]): CandidatoBling[] {
  const digitado = codigo.trim().toUpperCase()
  const modelo = codigoModelo(digitado)
  const ref = blingDoCodigo?.nome ? nucleoDoNome(blingDoCodigo.nome, coresEPedras) : ""
  const lista = [...(blingDoCodigo ? [{ codigo: digitado, nome: blingDoCodigo.nome ?? "", digitado: true }] : []), ...irmaos.filter((i) => i.codigo.trim().toUpperCase() !== digitado)]
  return lista.map((i) => {
    const desta = codigoModelo(i.codigo) === modelo
    const nucleo = nucleoDoNome(i.nome ?? "", coresEPedras)
    return { ...i, desta, marcado: desta && (!ref || !nucleo || nucleo === ref) }
  }).sort((a, b) => Number(b.desta) - Number(a.desta))
}
