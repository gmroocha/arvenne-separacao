// Padrão de nomes de produto da Olist (decisão de 03/12/2026): só iniciais maiúsculas.
// Porte de titulo() em ~/arvenne-brain/scripts/olist_nomes_titulo_fn.py, com uma diferença de propósito: a pontuação colada
// na palavra (parênteses, vírgula, ponto, dois-pontos) é separada antes de classificar a palavra e devolvida depois.
//   - palavrinhas (de, da, com, para...) ficam minúsculas, menos a primeira do nome e a primeira depois de " - + / | –";
//   - siglas e letras soltas (CO P M G PP GG XG ABC LR PVD AAA U V Y T X C B D S L N R LED PU) ficam maiúsculas;
//   - medidas ficam minúsculas (10MM vira 10mm), menos o K de quilate (18K);
//   - palavra com número vira maiúscula (código/tamanho), menos as que começam com N° (N°14 fica como veio).

const MIN = new Set(['ou', 'c/', 'de', 'da', 'do', 'das', 'dos', 'e', 'com', 'em', 'na', 'no', 'nas', 'nos', 'para', 'por', 'sem', 'ao', 'aos', 'a', 'o', 'as', 'os', 'à'])
const SIGLA = new Set(['CO', 'P', 'M', 'G', 'PP', 'GG', 'XG', 'ABC', 'LR', 'PVD', 'AAA', 'U', 'V', 'Y', 'T', 'X', 'C', 'B', 'D', 'S', 'L', 'N', 'R', 'LED', 'PU'])
const UNIDADE = /^([\d.,xX/]*\d)(MM|CM|M|G|K|MT|ML)$/i
const SEPARADORES = new Set(['-', '+', '/', '|', '–'])
const maiuscula1 = (p: string) => p.slice(0, 1).toUpperCase() + p.slice(1).toLowerCase()

function palavra(w: string, inicio: boolean): string {
  if (!w) return w
  const m = UNIDADE.exec(w)
  if (m) {
    const u = m[2].toUpperCase()
    return m[1].toLowerCase() + (u === 'K' ? 'K' : u.toLowerCase())
  }
  if (/\d/.test(w)) return w.toUpperCase().startsWith('N°') ? w : w.toUpperCase()
  const up = w.toUpperCase()
  if (SIGLA.has(up) && w.length <= 3 && /^\p{L}+$/u.test(w) && !['A', 'O', 'E'].includes(up)) return up
  if (MIN.has(w.toLowerCase()) && !inicio) return w.toLowerCase()
  return w.split('-').map(maiuscula1).join('-')
}

export function nomePadrao(s: string): string {
  const partes = s.trim().split(/(\s+)/)
  const saida: string[] = []
  let inicio = true
  for (const t of partes) {
    if (t === '' || /^\s+$/.test(t)) { saida.push(t); continue }
    if (SEPARADORES.has(t)) { saida.push(t); inicio = true; continue }
    // Pontuação colada sai antes de classificar a palavra e volta depois: "(10MM)" vira "(10mm)", "(PU)" fica "(PU)", "45CM," vira "45cm,".
    const pre = /^[(["]*/.exec(t)![0]
    const resto = t.slice(pre.length)
    const suf = /[)\]",.:;]*$/.exec(resto)![0]
    const miolo = resto.slice(0, resto.length - suf.length)
    saida.push(miolo ? pre + palavra(miolo, inicio || pre.length > 0) + suf : t)
    inicio = false
  }
  return saida.join('').replace(/\s{2,}/g, ' ')
}

// Valores de variação escritos no nome do produto ("Pingente Ponta Pedra Natural Jaspe P" com Jaspe e P nas variações): o nome do Bling costuma vir
// de uma variação e a pessoa não percebe. Palavra inteira, sem diferença de maiúscula e acento; devolve na ordem dos valores, sem repetir.
const semAcento = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export function variacoesNoNome(nome: string, valores: string[]): string[] {
  const n = ` ${semAcento(nome).replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  const achados: string[] = []
  const vistos = new Set<string>()
  for (const v of valores) {
    const k = semAcento(v).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (!k || vistos.has(k)) continue
    vistos.add(k)
    if (n.includes(` ${k} `)) achados.push(v.trim())
  }
  return achados
}
