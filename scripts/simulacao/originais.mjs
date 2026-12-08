// Worker `/api/originais/*` de mentira (fotos originais no R2). Mesmas regras do worker/originais.ts: só logado, imagem, até
// 25 MB, sem sobrescrever (409). Guarda só caminho, tipo e tamanho em memória; nada sai da máquina.
const LIMITE = 25 * 1024 * 1024

export function responderOriginais(req, url, { estado, autenticado, headers }) {
  const erro = (status, texto) => ({ status, json: { erro: texto }, headers })
  const caminho = decodeURIComponent(url.pathname.slice("/api/originais/".length))
  estado.chamadas.push({ metodo: req.method(), caminho })
  if (req.method() === "OPTIONS") return { status: 204, body: "", headers: { ...headers, "access-control-allow-headers": "*", "access-control-allow-methods": "PUT, GET, OPTIONS" } }
  if (!autenticado) return erro(401, "Entre no app para continuar.")
  if (req.method() === "PUT") {
    if (estado.falhar > 0) { estado.falhar -= 1; return erro(500, "Simulação: R2 fora do ar") }
    const tipo = (req.headers()["content-type"] ?? "").split(";")[0].trim()
    const corpo = req.postDataBuffer() ?? Buffer.alloc(0)
    if (!tipo.startsWith("image/")) return erro(415, "Só imagem.")
    if (corpo.length > LIMITE) return erro(413, "A foto passa de 25 MB.")
    if (estado.objetos.has(caminho)) return erro(409, "Esta original já existe.")
    estado.objetos.set(caminho, { tipo, tamanho: corpo.length })
    return { status: 201, body: "", headers }
  }
  if (req.method() === "GET") {
    const o = estado.objetos.get(caminho)
    return o ? { status: 200, body: Buffer.alloc(o.tamanho), headers: { ...headers, "content-type": o.tipo } } : erro(404, "Original não encontrada.")
  }
  return erro(405, "Método não aceito.")
}
