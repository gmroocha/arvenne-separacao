import { readFileSync } from "node:fs"
import { expect, test } from "vitest"
import { codigoBase } from "../../src/lib/codigoBase"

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
