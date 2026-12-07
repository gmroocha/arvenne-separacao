import { describe, expect, it } from "vitest"
import { removidasVisiveis } from "@/lib/itens"

// Caso ARV-1341: depois do "Reiniciar pedido", as peças que tinham entrado por troca continuavam em "Removidas".
describe("peças removidas visíveis na Separação", () => {
  const itens = [
    { sku: "AN3715-14", status: "pendente", observacao: null },
    { sku: "AN3715-20", status: "removido", observacao: "troca de AN3715-14" },
    { sku: "AN3628-14", status: "removido", observacao: "troca de AN3628-16" },
    { sku: "GRP051", status: "removido", observacao: "removida na venda" },
    { sku: "BR2304", status: "removido", observacao: null },
    { sku: "ANF289-16", status: "removido", observacao: "crédito R$ 27,88" },
  ]

  it("esconde a peça que entrou por troca e saiu, e a tirada na venda", () => {
    expect(removidasVisiveis(itens).map((i) => i.sku)).toEqual(["BR2304", "ANF289-16"])
  })
})
