import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { consultaLimitada } from "../../src/lib/consultaLimitada.ts"

// Selos da barra lateral: dezenas de invalidações seguidas viram poucas leituras, e o selo nunca fica velho.
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function montar(minMs = 15_000) {
  let guardado: number | undefined
  let leituras = 0
  const repetir = vi.fn()
  const consulta = consultaLimitada(minMs, async () => { leituras++; guardado = 100 + leituras; return guardado }, () => guardado, repetir, () => Date.now())
  return { consulta, repetir, leituras: () => leituras }
}

test("sem valor guardado lê sempre; depois, 30 pedidos em 5 s viram 1 leitura e uma releitura agendada", async () => {
  const { consulta, repetir, leituras } = montar()
  expect(await consulta()).toBe(101)
  for (let i = 0; i < 30; i++) { vi.advanceTimersByTime(150); expect(await consulta()).toBe(101) } // devolve o que tem
  expect(leituras()).toBe(1)
  expect(repetir).not.toHaveBeenCalled()
  vi.advanceTimersByTime(11_000) // fim do prazo: pede UMA releitura (o selo não fica velho)
  expect(repetir).toHaveBeenCalledTimes(1)
  expect(await consulta()).toBe(102) // a releitura passa
  expect(leituras()).toBe(2)
})

test("passado o prazo, a leitura passa na hora e cancela a releitura agendada", async () => {
  const { consulta, repetir, leituras } = montar()
  await consulta()
  await consulta() // dentro do prazo: agenda
  vi.setSystemTime(Date.now() + 16_000)
  expect(await consulta()).toBe(102)
  vi.advanceTimersByTime(60_000)
  expect(repetir).not.toHaveBeenCalled()
  expect(leituras()).toBe(2)
})

test("erro na leitura sobe (a tela mostra) e não trava as próximas", async () => {
  let falhar = true
  let guardado: number | undefined
  const c = consultaLimitada(15_000, async () => { if (falhar) throw new Error("fora"); guardado = 7; return 7 }, () => guardado, () => {})
  await expect(c()).rejects.toThrow("fora")
  falhar = false
  expect(await c()).toBe(7)
})
