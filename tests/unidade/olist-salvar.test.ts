import { beforeEach, expect, test, vi } from "vitest"
import { conferirComTabela, type RespostaTabela } from "../../supabase/functions/_shared/olist-tabela.ts"
import { esquecerCatalogo, URL_PESQUISA, type FetchFn } from "../../supabase/functions/_shared/olist.ts"

// Salvar o cadastro era lento: a conferência final ia 100% ao vivo (36 códigos = 36 chamadas à Olist, limite de 60 por minuto, mais o catálogo
// inteiro). Agora o app não força o ao vivo ao salvar: com a tabela local fresca só o código do produto vai à Olist.
const mocks = vi.hoisted(() => ({ chamarFuncao: vi.fn(), rpc: vi.fn() }))
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: mocks.rpc }, chamarFuncao: mocks.chamarFuncao }))

const resp = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } })
const sem = { retorno: { status: "Erro", status_processamento: 2, codigo_erro: 20, erros: [{ erro: "A consulta não retornou registros" }] } }
const nada = async () => {}
const AGORA = new Date("2026-12-11T10:30:00Z").getTime()
const codigos = ["32T2-07", ...Array.from({ length: 36 }, (_, i) => `32T2-07-${String.fromCharCode(65 + (i % 26))}${i}`)]

function olistContando() {
  const chamadas: string[] = []
  const f: FetchFn = async (url, init) => {
    expect(url).toBe(URL_PESQUISA)
    chamadas.push(new URLSearchParams(String(init?.body)).get("pesquisa") ?? "")
    return resp(sem)
  }
  return { f, chamadas }
}
const tabela = (r: RespostaTabela) => async () => r

beforeEach(() => { esquecerCatalogo(); mocks.chamarFuncao.mockReset(); mocks.rpc.mockReset() })

test("ao salvar com a tabela fresca: 36 variações + o pai saem em no máximo 2 chamadas ao vivo (só o pai)", async () => {
  const { f, chamadas } = olistContando()
  const r = await conferirComTabela(f, "t", codigos, ["32T2-07"], tabela({ encontrados: [], sincronizado_em: "2026-12-11T10:25:00Z" }), { esperar: nada, agora: AGORA })
  expect(r).toEqual({ encontrados: [], falhas: [] })
  expect(chamadas.length).toBeLessThanOrEqual(2)
  expect(chamadas).toEqual(["32T2-07"])
})

test("ao salvar com a tabela velha ou ausente: confere tudo ao vivo, como antes (nunca vira 'não existe')", async () => {
  for (const t of [tabela({ encontrados: [], sincronizado_em: "2026-12-11T09:00:00Z" }), tabela({ encontrados: [], sincronizado_em: null }), async () => { throw new Error("banco fora") }]) {
    esquecerCatalogo()
    const { f, chamadas } = olistContando()
    await conferirComTabela(f, "t", codigos, ["32T2-07"], t, { esperar: nada, agora: AGORA })
    expect(chamadas.length).toBeGreaterThanOrEqual(codigos.length)
  }
})

test("cliente: `aoSalvar` ignora a memória e a cópia do app e pede à função SEM forçar ao vivo; o `aoVivo` antigo continua forçando", async () => {
  const { conferirNaOlist, esquecerConferenciasOlist } = await import("../../src/lib/olist")
  esquecerConferenciasOlist()
  mocks.chamarFuncao.mockResolvedValue({ ok: true, encontrados: [], falhas: [] })
  await conferirNaOlist(["A1", "A2"], ["A1"], { aoSalvar: true })
  await conferirNaOlist(["A1", "A2"], ["A1"], { aoSalvar: true }) // a memória do primeiro não vale
  expect(mocks.chamarFuncao).toHaveBeenCalledTimes(2)
  expect(mocks.chamarFuncao.mock.calls[0][1]).toMatchObject({ acao: "conferir_codigos", codigos: ["A1", "A2"], familias: ["A1"] })
  expect(mocks.chamarFuncao.mock.calls[0][1]).not.toHaveProperty("ao_vivo")
  expect(mocks.rpc).not.toHaveBeenCalled() // não pergunta à cópia do app: o produto tem de ir ao vivo na função
  await conferirNaOlist(["A1", "A2"], ["A1"], { aoVivo: true })
  expect(mocks.chamarFuncao.mock.calls[2][1]).toMatchObject({ ao_vivo: true })
})
