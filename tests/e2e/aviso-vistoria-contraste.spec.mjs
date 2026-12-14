import { expect, test } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { criarSimulacao } from "../../scripts/simulacao/banco.mjs"

let sim
test.afterEach(async () => {
  await sim?.fechar()
  sim = null
})

for (const tema of ["light", "dark"]) {
  test(`V118: aviso de verificação atrasada é legível no tema ${tema}`, async ({ context, page, baseURL }, info) => {
    await context.addInitScript((t) => localStorage.setItem("theme", t), tema)
    sim = await criarSimulacao()
    await sim.banco.query("update vistoria_execucoes set executada_em = now() - interval '3 days'")
    await sim.instalar(context, baseURL)
    await page.goto("/")
    await expect(page.getByText("A verificação diária está atrasada.")).toBeVisible()
    await page.waitForLoadState("networkidle")
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2aa"]).analyze()
    await page.screenshot({ path: `capturas/aviso-vistoria-${info.project.name}-${tema}.png`, animations: "disabled" })
    expect(violations.map((v) => v.nodes.map((n) => n.failureSummary))).toEqual([])
  })
}
