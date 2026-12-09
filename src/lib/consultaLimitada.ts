// Contagens da barra lateral (selos) são lidas em toda tela e invalidadas a cada gravação de pedido (a nossa e a dos
// outros aparelhos). Cada leitura roda no banco gratuito; ler a cada clique pesava à toa. Este limitador deixa passar
// a primeira leitura na hora e, se outra for pedida antes de `minMs`, devolve o último valor e agenda UMA releitura
// para quando o prazo acabar (nunca fica com o selo velho). Sem valor guardado ainda, sempre lê.
export function consultaLimitada<T>(
  minMs: number,
  buscar: () => Promise<T>,
  guardado: () => T | undefined,
  repetir: () => void,
  agora: () => number = Date.now,
) {
  let ultima = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined
  return async (): Promise<T> => {
    const resta = ultima + minMs - agora()
    const atual = guardado()
    if (atual !== undefined && resta > 0) {
      timer ??= setTimeout(() => { timer = undefined; repetir() }, resta + 25)
      return atual
    }
    clearTimeout(timer)
    timer = undefined
    ultima = agora()
    return buscar()
  }
}
