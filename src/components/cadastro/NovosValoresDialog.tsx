import { useCallback, useEffect, useState } from "react"
import { BolinhaCor } from "@/components/cadastro/BolinhaCor"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { useSiglaSugerida } from "@/lib/cadastro"
import type { NovoValor } from "@/lib/irmaosBling"

// Cor ou pedra que o nome do Bling traz mas que não está na lista: "Turmalina não está na lista de pedras. Adicionar como pedra nova?".
// Um diálogo só para todos os valores que faltam (nome editável, já preenchido com o que diferencia o nome; bolinha de cor opcional).
// Confirmar devolve o valor novo de cada irmão (o banco cria a cor ou pedra na lista ao salvar a peça); cancelar não cria nada.
export type Faltante = { codigo: string; texto: string }

const semAcento = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()
const primeiraMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

type Estado = { nome: string; hex: string }

function Linha({ faltante, estado, aoMudar, usadas, aoSigla, erro }: {
  faltante: Faltante
  estado: Estado
  aoMudar: (e: Estado) => void
  usadas: string[]
  aoSigla: (codigo: string, sigla: string | null | undefined) => void
  erro: string | null
}) {
  const nome = primeiraMaiuscula(estado.nome.trim())
  const q = useSiglaSugerida(nome, usadas)
  const sigla = nome.length < 2 ? null : q.isFetching ? undefined : (q.data ?? null)
  useEffect(() => { aoSigla(faltante.codigo, sigla) }, [aoSigla, faltante.codigo, sigla])
  const id = `novo-${faltante.codigo}`
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="font-mono text-xs text-muted-foreground">{faltante.codigo}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} className="h-11 min-w-0 flex-1 text-base lg:h-9 lg:text-sm" autoComplete="off" maxLength={30} aria-invalid={!!erro}
          value={estado.nome} onChange={(e) => aoMudar({ ...estado, nome: e.target.value })} />
        {sigla && <span className="font-mono text-xs text-muted-foreground">{sigla}</span>}
        <label className="relative flex min-h-11 min-w-11 cursor-pointer items-center justify-center" title="Cor da bolinha (opcional)">
          <BolinhaCor hex={estado.hex} className="size-6" />
          <span className="sr-only">Cor da bolinha de {nome || faltante.codigo}</span>
          <input type="color" aria-label={`Cor da bolinha de ${nome || faltante.codigo}`} className="absolute inset-0 size-full cursor-pointer opacity-0"
            value={estado.hex || "#cccccc"} onChange={(e) => aoMudar({ ...estado, hex: e.target.value.toUpperCase() })} />
        </label>
      </div>
      {erro && <p className="text-xs text-destructive">{erro}</p>}
    </div>
  )
}

export default function NovosValoresDialog({ aberto, aoMudar, tipo, faltantes, daLista, outraLista, reservados, aoConfirmar }: {
  aberto: boolean
  aoMudar: (aberto: boolean) => void
  tipo: "Cor" | "Pedra"
  faltantes: Faltante[]
  daLista: string[] // nomes ativos da lista deste tipo (escrever um deles usa o da lista)
  outraLista: string[] // nomes ativos da outra lista (cor x pedra): o banco recusa
  reservados: string[] // valores que as outras variações já têm
  aoConfirmar: (novos: Record<string, NovoValor>) => void
}) {
  const [estados, setEstados] = useState<Record<string, Estado>>({})
  const [siglas, setSiglas] = useState<Record<string, string | null | undefined>>({})
  const pedra = tipo === "Pedra"
  const lista = pedra ? "pedras" : "cores"
  const estadoDe = (f: Faltante): Estado => estados[f.codigo] ?? { nome: f.texto, hex: "" }
  const aoSigla = useCallback((codigo: string, sigla: string | null | undefined) => setSiglas((s) => (s[codigo] === sigla && codigo in s ? s : { ...s, [codigo]: sigla })), [])

  const nomes = faltantes.map((f) => primeiraMaiuscula(estadoDe(f).nome.trim()))
  const erros = faltantes.map((_, i) => {
    const n = semAcento(nomes[i])
    if (n.length < 2) return "Escreva o nome (2 letras ou mais)."
    if (outraLista.some((x) => semAcento(x) === n)) return `${nomes[i]} já está na lista de ${pedra ? "cores" : "pedras"}.`
    if (reservados.some((x) => semAcento(x) === n) || nomes.some((x, j) => j !== i && semAcento(x) === n)) return "Outra variação já usa este nome."
    return null
  })
  const naLista = (n: string) => daLista.find((x) => semAcento(x) === semAcento(n))
  const carregando = faltantes.some((f, i) => !naLista(nomes[i]) && siglas[f.codigo] === undefined && nomes[i].length >= 2)
  const pode = erros.every((e) => !e) && !carregando

  const confirmar = () => {
    if (!pode) return
    const novos: Record<string, NovoValor> = {}
    faltantes.forEach((f, i) => {
      const existente = naLista(nomes[i])
      const e = estadoDe(f)
      novos[f.codigo] = existente ? { valor: existente } : { valor: nomes[i], ...(e.hex ? { hex: e.hex } : {}), ...(siglas[f.codigo] ? { codigo: siglas[f.codigo]! } : {}) }
    })
    setEstados({})
    setSiglas({})
    aoConfirmar(novos)
  }
  const fechar = (a: boolean) => { if (!a) { setEstados({}); setSiglas({}) } aoMudar(a) }

  const um = faltantes.length === 1
  const titulo = um
    ? `${nomes[0] || faltantes[0].texto} não está na lista de ${lista}. Adicionar como ${pedra ? "pedra nova" : "cor nova"}?`
    : `${faltantes.length} valores não estão na lista de ${lista}. Adicionar como ${pedra ? "pedras novas" : "cores novas"}?`
  return (
    <RespDialog aberto={aberto} aoMudar={fechar} teclado titulo={titulo} descricao="Confira o nome. A bolinha de cor é opcional; a pedra ou cor entra na lista ao salvar o produto.">
      <div className="flex flex-col gap-4">
        {faltantes.map((f, i) => (
          <Linha key={f.codigo} faltante={f} estado={estadoDe(f)} erro={erros[i]}
            aoMudar={(e) => setEstados((m) => ({ ...m, [f.codigo]: e }))}
            usadas={faltantes.slice(0, i).map((x) => siglas[x.codigo]).filter((x): x is string => !!x)} aoSigla={aoSigla} />
        ))}
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
          <Button type="button" size="toque" disabled={!pode} onClick={confirmar}>
            {carregando && <Spinner />} {um ? "Adicionar e criar" : `Adicionar ${faltantes.length} e criar`}
          </Button>
          <Button type="button" variant="outline" size="toque" onClick={() => fechar(false)}>Cancelar</Button>
        </div>
      </div>
    </RespDialog>
  )
}
