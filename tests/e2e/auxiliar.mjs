import { expect } from "@playwright/test"
import { png } from "../../scripts/simulacao/storage.mjs"

// Foto de teste (PNG válido) para o cadastro; `n` muda a cor para as fotos não serem iguais.
export const fotoDeTeste = (n = 1) => ({ name: `ref-${n}.png`, mimeType: "image/png", buffer: png(120, 160, [220 - n * 20, 205, 190], [140, 120 + n * 10, 100]) })

// Produto novo precisa de foto: liga "Uma foto serve para todas" (se a peça tem variações) e manda uma foto pela galeria.
export async function umaFotoDoProduto(page) {
  const chave = page.getByRole("switch", { name: "Uma foto serve para todas" })
  // Sem o campo da galeria o interruptor (dentro de Variações) ainda está aparecendo: espera um pouco.
  if (!(await page.getByLabel("Escolher fotos da galeria").count())) await chave.waitFor({ timeout: 3000 }).catch(() => {})
  if ((await chave.count()) && (await chave.getAttribute("aria-checked")) === "false") await chave.click()
  const galeria = page.getByLabel("Escolher fotos da galeria")
  if (await galeria.count()) await galeria.setInputFiles([fotoDeTeste(1)]) // sem o campo, as 3 vagas já estão cheias
  await expect(page.getByRole("button", { name: "Abrir foto 1" })).toBeVisible()
  await expect(page.getByRole("status", { name: "Enviando a foto 1" })).toHaveCount(0)
}

// Depois de qualquer avanço de etapa o pedido mostra "Etapa X concluída → agora Y". Os testes que andam pela esteira
// tocam em "Continuar" (sem isso o aviso cobre a tela e os botões de baixo ficam inalcançáveis).
export async function continuarAviso(page, de, agora) {
  const aviso = page.getByRole("dialog", { name: de ? `Etapa ${de} concluída` : /conclu/ })
  await expect(aviso, `aviso de etapa concluída${de ? ` (${de})` : ""}`).toBeVisible()
  if (agora) await expect(aviso).toContainText(agora === "Concluído" ? "pedido concluído" : `agora ${agora}`)
  await aviso.getByRole("button", { name: "Continuar", exact: true }).click()
  await expect(aviso).toBeHidden()
}

// Capturas para conferir o visual no escuro e no claro (a pasta capturas/ não vai para o git).
export async function capturarTemas(page, nome, info, opcoes = {}) {
  const { mkdirSync } = await import("node:fs")
  mkdirSync("capturas", { recursive: true })
  for (const tema of ["dark", "light"]) {
    await page.emulateMedia({ colorScheme: tema })
    await page.screenshot({ path: `capturas/${nome}-${tema === "dark" ? "escuro" : "claro"}-${info.project.name}.png`, animations: "disabled", ...opcoes })
  }
  await page.emulateMedia({ colorScheme: "dark" })
}
