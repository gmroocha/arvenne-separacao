// Sincronizações (Olist, Bling, catálogo do site) só gravam o que mudou: cada linha gravada vira uma versão nova no Postgres
// (e uma linha no WAL que o Realtime lê), então regravar milhares de linhas iguais a cada rodada pesava o banco para nada.

// Valores do banco e da API chegam em formatos parecidos (numeric vem como número ou texto): compara sem confundir "10.50" com 10.5.
export function mesmoValor(a: unknown, b: unknown): boolean {
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true
  if (a === null || a === undefined || b === null || b === undefined) return false
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b)
  return a === b
}

// Devolve só as linhas novas ou com algum dos `campos` diferente do que já está no banco. `existente(l)` devolve a linha
// guardada (ou undefined se não existe); `extra(e)` deixa o chamador forçar a gravação (ex.: linha que estava como "sumiu").
export function soAlteradas<L extends Record<string, unknown>, E extends Record<string, unknown>>(
  linhas: L[], existente: (l: L) => E | undefined, campos: readonly (keyof L & keyof E & string)[], extra?: (e: E) => boolean,
): L[] {
  return linhas.filter((l) => {
    const e = existente(l)
    if (!e) return true
    if (extra?.(e)) return true
    return campos.some((c) => !mesmoValor(l[c], e[c]))
  })
}
