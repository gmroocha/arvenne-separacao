// Regra da foto leve do cadastro: no máximo 2000 px no lado maior, JPEG 0,85. Foto que já é pequena (lado <= 2000 px e < 800 KB)
// sobe como está. A parte pura (planoReducao) é testada em tests/unidade/fotoReducao.test.ts.
export const LADO_MAXIMO = 2000
export const QUALIDADE_JPEG = 0.85
export const BYTES_SEM_REDUZIR = 800 * 1024

export type PlanoReducao = { reduzir: boolean; largura: number; altura: number }

export function planoReducao(largura: number, altura: number, bytes: number): PlanoReducao {
  const maior = Math.max(largura, altura)
  if (!(largura > 0 && altura > 0)) return { reduzir: false, largura, altura }
  if (maior <= LADO_MAXIMO && bytes < BYTES_SEM_REDUZIR) return { reduzir: false, largura, altura }
  const f = maior > LADO_MAXIMO ? LADO_MAXIMO / maior : 1
  return { reduzir: true, largura: Math.max(1, Math.round(largura * f)), altura: Math.max(1, Math.round(altura * f)) }
}

// Devolve a foto leve (JPEG) ou o próprio arquivo quando não precisa reduzir, quando a leve não ficou menor ou quando o
// navegador não consegue decodificar (aí sobe como está).
export async function fotoLeve(arquivo: File): Promise<File> {
  try {
    const img = await createImageBitmap(arquivo, { imageOrientation: "from-image" })
    const plano = planoReducao(img.width, img.height, arquivo.size)
    if (!plano.reduzir) { img.close(); return arquivo }
    const tela = document.createElement("canvas")
    tela.width = plano.largura
    tela.height = plano.altura
    const ctx = tela.getContext("2d")
    if (!ctx) { img.close(); return arquivo }
    ctx.fillStyle = "#fff" // PNG com transparência vira JPEG sobre fundo branco
    ctx.fillRect(0, 0, tela.width, tela.height)
    ctx.drawImage(img, 0, 0, plano.largura, plano.altura)
    img.close()
    const blob = await new Promise<Blob | null>((ok) => tela.toBlob(ok, "image/jpeg", QUALIDADE_JPEG))
    if (!blob || blob.size >= arquivo.size) return arquivo
    return new File([blob], arquivo.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" })
  } catch {
    return arquivo
  }
}
