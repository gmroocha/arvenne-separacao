import { expect, test } from "vitest"
import { planoReducao } from "@/lib/fotoReducao"

test("foto grande: lado maior vira 2000 px e a proporção se mantém", () => {
  expect(planoReducao(4000, 3000, 5_000_000)).toEqual({ reduzir: true, largura: 2000, altura: 1500 })
  expect(planoReducao(3024, 4032, 2_200_000)).toEqual({ reduzir: true, largura: 1500, altura: 2000 })
})

test("foto pequena e leve sobe como está", () => {
  expect(planoReducao(1200, 900, 300_000).reduzir).toBe(false)
  expect(planoReducao(2000, 1500, 799 * 1024).reduzir).toBe(false)
})

test("até 2000 px mas pesada (800 KB ou mais): recomprime sem mudar as dimensões", () => {
  expect(planoReducao(1800, 1200, 800 * 1024)).toEqual({ reduzir: true, largura: 1800, altura: 1200 })
})

test("dimensão inválida não reduz", () => {
  expect(planoReducao(0, 0, 10_000_000).reduzir).toBe(false)
})
