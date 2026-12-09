import { CATEGORIAS, CODIGO_PROPRIO_OK, idVariacao, tiposDeCor, tiposDeMedida, type Grade, type Grupo, type Tipo } from "@/lib/cadastro"
import { codigoModelo } from "@/lib/codigoBase"
import type { IrmaoBling } from "@/lib/codigoInfo"

// O fornecedor não tem variante no Bling: cada cor é um código próprio (BRP0091 Cristal, BRP0091A Amarelo, BRP0091R Rosa). Quando o
// código digitado tem irmãos da mesma base no Bling, a tela oferece montar as cores como variações, cada uma com o código do irmão.

const semAcento = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()

// Nome do grupo da variação quando o tipo é "Outra" ("Cor" e "Pedra" são tipos fixos e não podem ser nome de personalizada).
export const GRUPO_DOS_IRMAOS = "Modelo"

// De que as variações são: Cor, Pedra, uma medida da categoria (Tamanho, Comprimento, Espessura, Tamanho da pedra, Criança; o valor de cada irmão é o que
// diferencia o nome) ou "Outra" (a personalizada "Modelo").
export type TipoIrmaos = Exclude<Tipo, "Personalizada"> | "Outra"
export const ehCorOuPedra = (t: TipoIrmaos): t is "Cor" | "Pedra" => t === "Cor" || t === "Pedra"

// Os tipos da categoria: Cor e Pedra (se a peça varia por cor), as medidas dela e Outra. Sem categoria escolhida ainda, Cor, Pedra e Outra.
export function tiposDaCategoria(categoria: string): TipoIrmaos[] {
  const cor: TipoIrmaos[] = categoria ? tiposDeCor(categoria) : ["Cor", "Pedra"]
  const medidas = tiposDeMedida(categoria).filter((t): t is Exclude<typeof t, "Personalizada"> => t !== "Personalizada")
  return [...cor, ...medidas, "Outra"]
}
// Cor ou pedra que a pessoa confirmou como NOVA (não está na lista), por código do irmão. `hex` = bolinha opcional; `codigo` = a sigla
// (2 ou 3 letras) que o banco sugeriu: sem ela o banco recusa a cor nova ao salvar.
export type NovoValor = { valor: string; hex?: string; codigo?: string }

// Texto depois do último " - " do nome do Bling ("ANEL GOTA - AMARELO" -> "AMARELO"); sem " - ", o nome inteiro.
export function fimDoNome(nome: string): string {
  const t = nome.trim()
  const i = t.lastIndexOf(" - ")
  return (i >= 0 ? t.slice(i + 3) : t).trim()
}

const capitalizar = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t)

const TAMANHOS = new Set(["pp", "p", "m", "g", "gg", "eg"])
// Grafias diferentes da mesma cor/pedra (o Bling escreve "apatite"; a lista tem "Apatita"). Decisão do Gustavo, 09/12/2026.
// Também há sinônimos de várias palavras: "quartzo verde" é a "Jade" da lista (decisão do Gustavo, 09/12/2026).
const SINONIMOS: Record<string, string> = { apatite: "apatita" }
const FRASES: { de: string[]; para: string }[] = [{ de: ["quartzo", "verde"], para: "jade" }]
const sinonimo = (palavra: string) => SINONIMOS[palavra] ?? palavra
function trocarFrases(palavras: string[]): string[] {
  const saida: string[] = []
  for (let i = 0; i < palavras.length; i++) {
    const f = FRASES.find((x) => x.de.every((w, k) => palavras[i + k] === w))
    if (f) { saida.push(f.para); i += f.de.length - 1 } else saida.push(palavras[i])
  }
  return saida
}
const palavrasDe = (texto: string) => trocarFrases(semAcento(texto).split(/[^a-z0-9]+/).filter(Boolean).map(sinonimo))
// Ligações que não diferenciam um nome do outro ("ponta de pedra" = "ponta pedra").
const LIGACOES = new Set(["de", "da", "do", "das", "dos"])
const semTamanho = (palavras: string[]) => { const p = [...palavras]; while (p.length > 1 && TAMANHOS.has(p[p.length - 1])) p.pop(); return p }

// A cor ou pedra da lista (`cores` = nomes ativos) que o nome do Bling traz, em QUALQUER posição ("Pingente ponta pedra natural jaspe p" ->
// Jaspe), sem diferenciar maiúscula nem acento, só palavra inteira; o tamanho no fim (PP, P, M, G, GG, EG) é ignorado e a mais longa
// ganha ("quartzo rosa" antes de "quartzo"). Sem nenhuma da lista, null.
export function corDoNomeBling(nome: string, cores: string[]): string | null {
  const alvo = semTamanho(palavrasDe(nome))
  if (!alvo.length) return null
  const tem = (w: string[]) => w.length > 0 && alvo.some((_, i) => w.every((x, k) => alvo[i + k] === x))
  const ordem = [...cores].map((c) => ({ c, w: palavrasDe(c) })).sort((a, b) => b.w.length - a.w.length || b.c.length - a.c.length)
  return ordem.find((o) => tem(o.w))?.c ?? null
}

// Tipo sugerido para o grupo: todos os nomes com cor da lista (sem repetir) -> Cor; todos com pedra -> Pedra; mais da metade com cor ou com pedra
// da lista -> esse tipo (o que falta vira cor/pedra nova ao criar); senão Outra.
export function tipoSugerido(nomes: string[], cores: string[], pedras: string[]): TipoIrmaos {
  if (!nomes.length) return "Outra"
  if (reconhecidos(nomes, cores)) return "Cor"
  if (reconhecidos(nomes, pedras)) return "Pedra"
  // Só conta quando nenhum valor se repete (dois "cristal" não dão variações diferentes).
  const conta = (lista: string[]) => {
    const achados = lista.length ? nomes.map((n) => corDoNomeBling(n, lista)).filter((x): x is string => !!x) : []
    return new Set(achados.map(semAcento)).size === achados.length ? achados.length : 0
  }
  const c = conta(cores), p = conta(pedras)
  if (Math.max(c, p) * 2 > nomes.length) return p >= c ? "Pedra" : "Cor"
  return "Outra"
}

// Os valores reconhecidos de cada nome, só quando TODOS foram reconhecidos e nenhum se repete.
export function reconhecidos(nomes: string[], lista: string[]): string[] | null {
  if (!lista.length) return null
  const achados = nomes.map((n) => corDoNomeBling(n, lista))
  return achados.every((n): n is string => !!n) && new Set(achados.map((n) => semAcento(n!))).size === achados.length ? (achados as string[]) : null
}

// Valor de cada irmão no tipo "Outra": o nome tirando as palavras que TODOS os marcados têm em comum e o tamanho do fim. Nunca o nome inteiro;
// se nada sobrar, o código do irmão.
export function valoresDeOutra(lista: { codigo: string; nome: string }[]): string[] {
  const todas = lista.map((i) => i.nome.trim().split(/\s+/).filter((p) => p && p !== "-"))
  const chave = (p: string) => semAcento(p).replace(/[^a-z0-9]/g, "")
  const cortadas = todas.map((ps) => { const q = [...ps]; while (q.length > 1 && TAMANHOS.has(chave(q[q.length - 1]))) q.pop(); return q })
  const comuns = cortadas.length > 1 ? cortadas[0].map(chave).filter((w) => w && cortadas.every((ps) => ps.some((p) => chave(p) === w))) : []
  return cortadas.map((ps, n) => {
    const sobra = cortadas.length > 1 ? ps.filter((p) => !comuns.includes(chave(p))) : []
    while (sobra.length && LIGACOES.has(chave(sobra[0]))) sobra.shift() // "DE TURQUESA" -> "Turquesa"
    while (sobra.length && LIGACOES.has(chave(sobra[sobra.length - 1]))) sobra.pop()
    return capitalizar(sobra.join(" ").slice(0, 40).trim()) || lista[n].codigo
  })
}

// Código da variação personalizada (1 a 6 letras ou números): o que sobra do código do irmão depois da base ("BRP0091A" -> "A").
function sufixo(codigo: string, base: string): string {
  const resto = codigo.toUpperCase().startsWith(base) ? codigo.slice(base.length) : codigo
  return resto.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-6)
}

export type GradeDeIrmaos = { grade: Grade; codigos: Record<string, string> }

// Cor ou pedra de cada irmão (na ordem de `nomes`): a da lista que o nome traz ou a que a pessoa confirmou como nova (`novos`, por código).
// Null quando algum não tem valor ou quando dois ficam com o mesmo.
function valoresDeCorOuPedra(lista: { codigo: string; nome: string }[], nomesDaLista: string[], novosPorCodigo: Record<string, NovoValor>): NovoValor[] | null {
  const novos = Object.fromEntries(Object.entries(novosPorCodigo).map(([c, v]) => [c.trim().toUpperCase(), v]))
  const achados = lista.map((i) => {
    const novo = novos[i.codigo]
    if (novo?.valor.trim()) return { ...novo, valor: novo.valor.trim() }
    const da = nomesDaLista.length ? corDoNomeBling(i.nome, nomesDaLista) : null
    return da ? { valor: da } : null
  })
  if (!achados.every((a): a is NovoValor => !!a)) return null
  return new Set(achados.map((a) => semAcento(a.valor))).size === achados.length ? achados : null
}

// Uma variação por irmão do Bling, cada uma com o CÓDIGO PRÓPRIO do irmão. `tipo` (escolhido na tela; sem ele, o sugerido): Cor ou Pedra usam a
// cor/pedra da lista que o nome traz (ou a nova que a pessoa confirmou em `novos`; só quando todas têm valor e nenhuma repete); uma medida da
// categoria (Tamanho, Comprimento...) e Outra usam o que diferencia cada nome (Outra vira a personalizada "Modelo"). `pai` = código do produto
// na tela (nunca vira variação: o banco não aceita variação com o código do produto). Sem irmão aproveitável, null.
export function gradeDeIrmaos(irmaos: IrmaoBling[], pai: string, cores: string[], pedras: string[] = [], tipo?: TipoIrmaos, novos: Record<string, NovoValor> = {}): GradeDeIrmaos | null {
  const dono = pai.trim().toUpperCase()
  const base = codigoModelo(dono)
  const vistos = new Set<string>()
  const lista = irmaos
    .map((i) => ({ codigo: i.codigo.trim().toUpperCase(), nome: i.nome ?? "" }))
    .filter((i) => i.codigo !== dono && CODIGO_PROPRIO_OK.test(i.codigo) && !vistos.has(i.codigo) && !!vistos.add(i.codigo))
  if (lista.length === 0) return null

  const nomes = lista.map((i) => i.nome)
  const pedido = tipo ?? tipoSugerido(nomes, cores, pedras)
  const achados = ehCorOuPedra(pedido) ? valoresDeCorOuPedra(lista, pedido === "Cor" ? cores : pedras, novos) : null
  const codigos: Record<string, string> = {}
  let grupo: Grupo
  if (achados && ehCorOuPedra(pedido)) {
    grupo = { tipo: pedido, nome: "", itens: achados.map((a) => ({ valor: a.valor, codigo: a.codigo ?? "", ...(a.hex ? { hex: a.hex } : {}) })) }
    lista.forEach((i, n) => { codigos[idVariacao([{ grupo: pedido, valor: achados[n].valor }])] = i.codigo })
  } else {
    // Medida da categoria: o grupo é fixo e cada irmão é um valor, sem código por item (a medida tem código próprio no banco).
    const medida = pedido !== "Outra" && !ehCorOuPedra(pedido) ? pedido : null
    const nomeDoGrupo = medida ?? GRUPO_DOS_IRMAOS
    const usadosValor = new Set<string>()
    const usadosCodigo = new Set<string>()
    const valores = valoresDeOutra(lista)
    const itens = lista.map((i, n) => {
      let valor = valores[n]
      if (usadosValor.has(semAcento(valor))) valor = `${valor} ${i.codigo}`.slice(0, 40)
      usadosValor.add(semAcento(valor))
      let codigo = ""
      if (!medida) {
        codigo = sufixo(i.codigo, base) || `V${n + 1}`
        for (let k = 2; usadosCodigo.has(codigo); k++) codigo = `${codigo.slice(0, 4)}${k}`
        usadosCodigo.add(codigo)
      }
      codigos[idVariacao([{ grupo: nomeDoGrupo, valor }])] = i.codigo
      return { valor, codigo }
    })
    grupo = medida ? { tipo: medida, nome: "", itens } : { tipo: "Personalizada", nome: GRUPO_DOS_IRMAOS, itens }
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
  { pedras = [], escolhidos, tipo, novos }: { pedras?: string[]; escolhidos?: string[]; tipo?: TipoIrmaos; novos?: Record<string, NovoValor> } = {}): CoresDoBling | null {
  const digitado = codigo.trim().toUpperCase()
  const base = codigoModelo(digitado)
  if (!base) return null
  const marcados = escolhidos ? new Set(escolhidos.map((c) => c.trim().toUpperCase())) : null
  const familia = [...(blingDoCodigo ? [{ codigo: digitado, nome: blingDoCodigo.nome ?? "" }] : []), ...irmaos]
    .filter((i) => !marcados || marcados.has(i.codigo.trim().toUpperCase()))
  const daBase = familia.find((i) => i.codigo.trim().toUpperCase() === base)
  const pai = daBase && nomeTemCor(daBase.nome ?? "", [...cores, ...pedras]) ? `${base}-PAI` : base
  const r = gradeDeIrmaos(familia.filter((i) => i.codigo.trim().toUpperCase() !== `${base}-PAI`), pai, cores, pedras, tipo, novos)
  return r ? { ...r, pai } : null
}

// O "miolo" do nome do Bling: sem acento, sem o que vem depois do último " - ", sem as cores e pedras da lista e sem tamanho (PP, P,
// M, G, GG). "PINGENTE GOTA - JADE" e "Pingente gota quartzo rosa" dão "pingente gota"; "PINGENTE MEIA LUA P" dá "pingente meia lua".
export function nucleoDoNome(nome: string, coresEPedras: string[]): string {
  const t = fimDoNome(nome) !== nome.trim() ? nome.trim().slice(0, nome.trim().lastIndexOf(" - ")) : nome
  let x = ` ${palavrasDe(t).join(" ")} `
  for (const c of [...coresEPedras].sort((a, b) => b.length - a.length)) {
    const w = palavrasDe(c).join(" ")
    if (w) x = x.split(` ${w} `).join(" ")
  }
  // "ponta de pedra" e "ponta pedra" são o mesmo miolo: as ligações saem (depois das cores, que podem ter "de" no nome: "olho de tigre").
  return x.replace(/ (pp|p|m|g|gg|eg) /g, " ").replace(/ (pp|p|m|g|gg|eg) /g, " ").replace(/ (de|da|do|das|dos) /g, " ").replace(/ (de|da|do|das|dos) /g, " ").replace(/\s+/g, " ").trim()
}

export type CandidatoBling = IrmaoBling & { desta: boolean; marcado: boolean; digitado?: boolean }

// O que o card mostra: o código digitado (quando está no Bling) e os irmãos. `desta` = mesmo modelo do código (32T2-07, 32T2-07Q para
// 32T2-07J); o resto é só do mesmo lote (32T2-02, 32T2-03L) e começa desmarcado. Dos que são do modelo, começa marcado quem tem o
// mesmo miolo de nome do código digitado, ou o dele seguido de mais palavras (a pedra que não está na lista: "... natural turmalina");
// sem nome para comparar, todos do modelo.
export function candidatosBling(codigo: string, blingDoCodigo: { nome: string } | null, irmaos: IrmaoBling[], coresEPedras: string[]): CandidatoBling[] {
  const digitado = codigo.trim().toUpperCase()
  const modelo = codigoModelo(digitado)
  const ref = blingDoCodigo?.nome ? nucleoDoNome(blingDoCodigo.nome, coresEPedras) : ""
  const lista = [...(blingDoCodigo ? [{ codigo: digitado, nome: blingDoCodigo.nome ?? "", digitado: true }] : []), ...irmaos.filter((i) => i.codigo.trim().toUpperCase() !== digitado)]
  return lista.map((i) => {
    const desta = codigoModelo(i.codigo) === modelo
    const nucleo = nucleoDoNome(i.nome ?? "", coresEPedras)
    return { ...i, desta, marcado: desta && (!ref || !nucleo || nucleo === ref || nucleo.startsWith(`${ref} `)) }
  }).sort((a, b) => Number(b.desta) - Number(a.desta))
}

// Tipo de peça pela primeira palavra do nome do Bling ("Pingente ponta..." / "PINGENTES" -> PINGENTE, "Brincos" -> BRINCO). Sem correspondência, null.
export function categoriaDoNome(nome: string): string | null {
  const w = palavrasDe(nome)[0]
  if (!w) return null
  for (const [valor] of CATEGORIAS) {
    if (valor === "OUTRO") continue
    const s = semAcento(valor)
    if (w === s || w === `${s}s` || w === `${s}es` || (s === "anel" && w === "aneis")) return valor
  }
  return null
}

const umaCasa = (n: number | undefined) => { if (n == null || !Number.isFinite(n)) return null; const r = Math.round(n * 10) / 10; return r > 0 && r <= 99.9 ? r : null }

// Multiplicador a partir do preço do Bling (o `preco` de lá é o multiplicador). O produto fica com o preço mais comum entre os marcados (empate:
// o do código digitado, depois o primeiro); a variação com preço diferente ganha multiplicador próprio. Arredonda a 1 casa (até 99,9); preço
// fora disso ou zero é ignorado. `codigosPorVariacao` = idVariacao -> código do irmão.
export function multiplicadoresDosIrmaos(precos: Record<string, number>, digitado: string, codigosPorVariacao: Record<string, string>): { produto: number | null; proprios: Record<string, number> } {
  const preco = (c: string) => umaCasa(precos[c.trim().toUpperCase()])
  const itens = Object.entries(codigosPorVariacao).map(([id, c]) => ({ id, p: preco(c) })).filter((x): x is { id: string; p: number } => x.p != null)
  if (!itens.length) return { produto: null, proprios: {} }
  const conta = new Map<number, number>()
  for (const x of itens) conta.set(x.p, (conta.get(x.p) ?? 0) + 1)
  const maior = Math.max(...conta.values())
  const empatados = [...conta].filter(([, n]) => n === maior).map(([p]) => p)
  const doDigitado = preco(digitado)
  const produto = doDigitado != null && empatados.includes(doDigitado) ? doDigitado : empatados[0]
  return { produto, proprios: Object.fromEntries(itens.filter((x) => x.p !== produto).map((x) => [x.id, x.p])) }
}
