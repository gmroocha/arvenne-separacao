// Detector de código de barras do leitor do cadastro. Usa o BarcodeDetector nativo (Chrome/Android) quando ele lê todos os formatos
// pedidos; senão o polyfill `barcode-detector` (zxing-wasm), carregado só na hora de abrir o leitor (fora do pacote inicial).
// O .wasm sai do próprio site (arquivo do build), sem CDN.
export const FORMATOS_LEITOR = ["code_128", "code_39", "ean_13", "ean_8", "qr_code"] as const

export type DetectorCodigo = { detect: (fonte: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type ConstrutorNativo = { new (opcoes: { formats: string[] }): DetectorCodigo; getSupportedFormats?: () => Promise<string[]> }

declare global {
  interface Window { __detectorFalso?: DetectorCodigo; BarcodeDetector?: ConstrutorNativo }
}

/** Escolhe nativo ou polyfill: puro, para testar sem navegador. */
export function usarNativo(formatosDoNavegador: string[] | null): boolean {
  return !!formatosDoNavegador && FORMATOS_LEITOR.every((f) => formatosDoNavegador.includes(f))
}

export async function criarDetector(): Promise<DetectorCodigo> {
  if (window.__detectorFalso) return window.__detectorFalso // gancho dos testes automáticos
  const Nativo = window.BarcodeDetector
  if (Nativo) {
    const aceitos = await Nativo.getSupportedFormats?.().catch(() => null)
    if (usarNativo(aceitos ?? null)) return new Nativo({ formats: [...FORMATOS_LEITOR] })
  }
  const [{ BarcodeDetector, prepareZXingModule }, wasm] = await Promise.all([
    import("barcode-detector/ponyfill"),
    import("zxing-wasm/reader/zxing_reader.wasm?url"),
  ])
  const url = wasm.default
  prepareZXingModule({ overrides: { locateFile: (caminho: string, prefixo: string) => (caminho.endsWith(".wasm") ? url : prefixo + caminho) }, fireImmediately: true })
  return new BarcodeDetector({ formats: [...FORMATOS_LEITOR] }) as unknown as DetectorCodigo
}
