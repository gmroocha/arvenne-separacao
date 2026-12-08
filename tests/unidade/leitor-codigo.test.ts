import { describe, expect, it } from "vitest"
import { FORMATOS_LEITOR, usarNativo } from "../../src/lib/leitorCodigo"

describe("leitor de código: nativo ou polyfill", () => {
  it("usa o nativo só quando ele lê todos os formatos pedidos", () => {
    expect(usarNativo([...FORMATOS_LEITOR, "upc_a"])).toBe(true)
    expect(usarNativo(["qr_code", "ean_13"])).toBe(false) // falta code_128: polyfill
    expect(usarNativo([])).toBe(false)
  })
  it("sem BarcodeDetector no navegador (iPhone) vai para o polyfill", () => {
    expect(usarNativo(null)).toBe(false)
  })
})
