import { deflateSync } from "node:zlib"

// Storage de mentira, só o bucket privado `referencias` (cadastro de produtos). Nada sai da máquina: os envios ficam em
// `estado.objetos` (caminho -> tamanho e tipo) e a leitura devolve sempre uma imagem gerada aqui. Segue as regras do bucket
// de verdade: só quem está logado, só imagem, até 20 MB, sem sobrescrever (409) e sem apagar. O resto do Storage continua
// com a barreira (rede.mjs).

const crcTabela = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTabela[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const bloco = (tipo, dados) => {
  const t = Buffer.from(tipo, "latin1")
  const len = Buffer.alloc(4)
  len.writeUInt32BE(dados.length)
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc(Buffer.concat([t, dados])))
  return Buffer.concat([len, t, dados, sum])
}

// PNG válido de verdade (para a miniatura aparecer nas capturas): degradê vertical de `topo` a `base` ([r,g,b]).
export function png(largura = 120, altura = 160, topo = [226, 214, 196], base = [150, 132, 110]) {
  const linhas = []
  for (let y = 0; y < altura; y++) {
    const f = y / Math.max(1, altura - 1)
    const cor = topo.map((t, i) => Math.round(t + (base[i] - t) * f))
    const linha = Buffer.alloc(1 + largura * 3)
    for (let x = 0; x < largura; x++) linha.set(cor, 1 + x * 3)
    linhas.push(linha)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(largura, 0)
  ihdr.writeUInt32BE(altura, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", ihdr), bloco("IDAT", deflateSync(Buffer.concat(linhas))), bloco("IEND", Buffer.alloc(0))])
}

export const criarEstadoStorage = () => ({ objetos: new Map(), chamadas: [], imagem: png() })

const LIMITE = 20 * 1024 * 1024

// Devolve a resposta do bucket `referencias`, ou null para qualquer outra coisa (a barreira decide).
export function responderStorage(req, url, { estado, autenticado, headers }) {
  const m = url.pathname.match(/^\/storage\/v1\/(object(?:\/sign)?)\/referencias(?:\/(.*))?$/)
  if (!m) return null
  const cors = { ...headers, "access-control-allow-headers": "*", "access-control-allow-methods": "POST, GET, OPTIONS" }
  if (req.method() === "OPTIONS") return { status: 204, body: "", headers: cors }
  const erro = (status, message) => ({ status, json: { statusCode: String(status), error: message, message }, headers: cors })
  const caminho = m[2] ? decodeURIComponent(m[2]) : null
  estado.chamadas.push({ metodo: req.method(), tipo: m[1], caminho })

  // Envio: POST /object/referencias/<caminho> (multipart).
  if (req.method() === "POST" && m[1] === "object" && caminho) {
    if (!autenticado) return erro(403, "new row violates row-level security policy")
    const corpo = req.postDataBuffer() ?? Buffer.alloc(0)
    const tipo = corpo.toString("latin1", 0, Math.min(corpo.length, 2000)).match(/filename="[^"]*"\r\nContent-Type: ([^\r\n]+)/i)?.[1] ?? ""
    if (!tipo.startsWith("image/")) return erro(415, "mime type " + tipo + " is not supported")
    if (corpo.length > LIMITE) return erro(413, "The object exceeded the maximum allowed size")
    if (estado.objetos.has(caminho)) return erro(409, "The resource already exists")
    estado.objetos.set(caminho, { tipo, tamanho: corpo.length })
    return { status: 200, json: { Id: crypto.randomUUID(), Key: `referencias/${caminho}` }, headers: cors }
  }
  // Link assinado de vários arquivos: POST /object/sign/referencias { expiresIn, paths }.
  if (req.method() === "POST" && m[1] === "object/sign" && !caminho) {
    if (!autenticado) return erro(403, "Unauthorized")
    const { paths = [] } = req.postDataJSON?.() ?? {}
    return { status: 200, json: paths.map((p) => ({ error: null, path: p, signedURL: `/object/sign/referencias/${p}?token=simulacao` })), headers: cors }
  }
  // Link assinado de um arquivo: POST /object/sign/referencias/<caminho>.
  if (req.method() === "POST" && m[1] === "object/sign" && caminho)
    return autenticado ? { status: 200, json: { signedURL: `/object/sign/referencias/${caminho}?token=simulacao` }, headers: cors } : erro(403, "Unauthorized")
  // Leitura pelo link assinado (a imagem da miniatura).
  if (req.method() === "GET" && m[1] === "object/sign" && url.searchParams.get("token") === "simulacao")
    return { status: 200, body: estado.imagem, headers: { ...cors, "content-type": "image/png" } }
  return null
}
