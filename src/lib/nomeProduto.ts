// Padrão de nomes de produto da Olist (decisão de 03/12/2026): só iniciais maiúsculas.
// Porte fiel de titulo() em ~/arvenne-brain/scripts/olist_nomes_titulo_fn.py.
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
    const pre = /^[(["]*/.exec(t)![0]
    saida.push(pre + palavra(t.slice(pre.length), inicio || pre.length > 0))
    inicio = false
  }
  return saida.join('').replace(/\s{2,}/g, ' ')
}
