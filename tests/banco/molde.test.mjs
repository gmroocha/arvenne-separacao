import { expect, test } from "vitest"
import { criarBanco } from "./suporte.mjs"

// O molde fica guardado por dias (também no GitHub). A verificação diária gravada nele envelhecia e, depois de 36 h,
// toda tela simulada mostrava "A verificação diária está atrasada": os testes mudavam de resultado sem mudança no código.
test("V118: banco carregado do molde tem a verificação diária de agora, não do dia em que o molde foi montado", async () => {
  await (await criarBanco()).close() // garante que o molde existe
  const antes = Date.now() // depois de o molde existir: a data gravada nele é sempre anterior, sem folga
  const banco = await criarBanco()
  const { rows } = await banco.query("select executada_em from v_vistoria_resumo")
  await banco.close()
  expect(rows).toHaveLength(1)
  expect(new Date(rows[0].executada_em).getTime()).toBeGreaterThanOrEqual(antes)
})
