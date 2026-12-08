import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import { codigoBase, codigoModelo } from "../../src/lib/codigoBase"

// A mesma tabela de casos que o teste do banco usa para `codigo_base()` (tests/banco/bling-produtos.test.mjs): app e banco calculam igual.
const casos = JSON.parse(readFileSync("tests/dados/codigoBase.json", "utf8")) as [string, string][]

test("codigoBase: a tabela de casos (BRP0091, BRP0091A, BRP0091AM, BRP0091-CR = BRP0091; BRP00910 e códigos curtos ficam como são)", () => {
  expect(casos.length).toBeGreaterThan(15)
  for (const [entrada, base] of casos) expect(codigoBase(entrada), entrada).toBe(base)
})

test("codigoBase: irmãos de BRP0091 têm a mesma base; BRP00910 não", () => {
  const base = codigoBase("BRP0091")
  for (const c of ["BRP0091A", "BRP0091AM", "BRP0091-CR", "brp0091-cr-14"]) expect(codigoBase(c)).toBe(base)
  expect(codigoBase("BRP00910")).not.toBe(base)
  expect(codigoBase("BR1")).not.toBe(codigoBase("BR10"))
})

// V-cadastro 08/12/2026: 32T2-07J (pingente, J = cor) dava a base 32T2 e o card listava 21 produtos do lote (32T2-02, 32T2-03 COLAR LUA...).
const casosModelo = JSON.parse(readFileSync("tests/dados/codigoModelo.json", "utf8")) as [string, string][]
test("codigoModelo: a tabela de casos (32T2-07J = 32T2-07; trecho com letra sai, trecho com número fica)", () => {
  for (const [entrada, modelo] of casosModelo) expect(codigoModelo(entrada), entrada).toBe(modelo)
  expect(codigoModelo("32T2-07J")).not.toBe(codigoModelo("32T2-03L"))
})
