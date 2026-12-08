// Só o que o Worker usa do R2 e dos arquivos estáticos (evita uma dependência de tipos só para isto).
export type R2Like = {
  get(chave: string): Promise<{ body: ReadableStream; size: number; httpMetadata?: { contentType?: string } } | null>
  put(chave: string, valor: ArrayBuffer, opcoes?: { httpMetadata?: { contentType?: string }; onlyIf?: { etagDoesNotMatch?: string } }): Promise<unknown | null>
}
export type AssetsLike = { fetch(req: Request): Promise<Response> }
