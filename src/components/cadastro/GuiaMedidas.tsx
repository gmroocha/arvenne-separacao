import { useId, useState, type ReactNode } from "react"
import { Ruler } from "lucide-react"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { CATEGORIAS } from "@/lib/cadastro"

// Guia "Como medir" do passo Detalhes técnicos: um desenho por tipo de peça, com as mesmas palavras dos campos, e uma linha
// por campo dizendo como medir. Traço em `currentColor` (claro e escuro), cotas e rótulos na cor primária.

type Seta = "ambas" | "fim" | "nenhuma"

// Linha de cota com seta nas pontas (pelo id do marcador). Rótulo opcional, no ponto (lx, ly).
function Cota({ x1, y1, x2, y2, seta = "ambas", marcador }: { x1: number; y1: number; x2: number; y2: number; seta?: Seta; marcador: string }) {
  return (
    <line
      x1={x1} y1={y1} x2={x2} y2={y2}
      className="stroke-primary" strokeWidth={1.5} strokeLinecap="round"
      markerStart={seta === "ambas" ? `url(#${marcador})` : undefined}
      markerEnd={seta === "nenhuma" ? undefined : `url(#${marcador})`}
    />
  )
}
const Rotulo = ({ x, y, ancora = "start", children }: { x: number; y: number; ancora?: "start" | "middle" | "end"; children: ReactNode }) => (
  <text x={x} y={y} textAnchor={ancora} className="fill-primary text-xs font-medium" stroke="none">{children}</text>
)
const Legenda = ({ x, y, children }: { x: number; y: number; children: ReactNode }) => (
  <text x={x} y={y} textAnchor="middle" className="fill-muted-foreground text-xs" stroke="none">{children}</text>
)
// Risco fino que leva o olho do desenho até a cota.
const Guia = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => (
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={1} strokeDasharray="3 3" opacity={0.45} />
)

type P = { m: string }

function Anel({ m }: P) {
  return (
    <>
      {/* de frente: aro com a pedra no alto */}
      <circle cx={140} cy={112} r={60} /><circle cx={140} cy={112} r={48} />
      <circle cx={140} cy={46} r={13} /><path d="M134 46 L140 40 L146 46 L140 52 Z" />
      <Guia x1={127} y1={32} x2={127} y2={20} /><Guia x1={153} y1={32} x2={153} y2={20} />
      <Cota marcador={m} x1={127} y1={23} x2={153} y2={23} /><Rotulo x={162} y={27}>Tamanho da pedra</Rotulo>
      <Cota marcador={m} x1={80} y1={112} x2={92} y2={112} />
      <Guia x1={84} y1={118} x2={48} y2={168} /><Rotulo x={4} y={182}>Espessura do aro</Rotulo>
      {/* de lado: a faixa do aro */}
      <rect x={240} y={62} width={26} height={100} rx={5} />
      <Guia x1={240} y1={166} x2={240} y2={180} /><Guia x1={266} y1={166} x2={266} y2={180} />
      <Cota marcador={m} x1={240} y1={176} x2={266} y2={176} /><Rotulo x={253} y={194} ancora="middle">Largura do aro</Rotulo>
      <Legenda x={160} y={194}>de frente</Legenda><Legenda x={253} y={50}>de lado</Legenda>
    </>
  )
}

function Brinco({ m }: P) {
  return (
    <>
      <circle cx={150} cy={34} r={6} />
      <path d="M150 40 C192 82 192 138 150 152 C108 138 108 82 150 40 Z" />
      <circle cx={150} cy={108} r={15} />
      <Guia x1={158} y1={28} x2={222} y2={28} /><Guia x1={156} y1={152} x2={222} y2={152} />
      <Cota marcador={m} x1={216} y1={28} x2={216} y2={152} /><Rotulo x={226} y={94}>Altura</Rotulo>
      <Guia x1={111} y1={110} x2={111} y2={172} /><Guia x1={189} y1={110} x2={189} y2={172} />
      <Cota marcador={m} x1={111} y1={168} x2={189} y2={168} /><Rotulo x={150} y={186} ancora="middle">Largura</Rotulo>
    </>
  )
}

function Corrente({ m, comPingente }: P & { comPingente?: boolean }) {
  const elos = Array.from({ length: 12 }, (_, i) => 48 + i * 17)
  return (
    <>
      {/* fecho (lagosta) à esquerda */}
      <path d="M16 60 C16 50 34 50 34 60 C34 70 16 70 16 60 Z" /><circle cx={25} cy={60} r={2} />
      {elos.map((x, i) => (i % 2 === 0 ? <ellipse key={x} cx={x} cy={60} rx={11} ry={6} /> : <ellipse key={x} cx={x} cy={60} rx={7} ry={3.5} />))}
      {/* extensor: três elos e uma gotinha no fim */}
      <ellipse cx={262} cy={60} rx={9} ry={5} /><ellipse cx={278} cy={60} rx={9} ry={5} /><ellipse cx={294} cy={60} rx={9} ry={5} />
      <path d="M303 60 L312 60" /><path d="M312 55 L317 60 L312 65 L307 60" />
      <Cota marcador={m} x1={16} y1={92} x2={316} y2={92} /><Rotulo x={166} y={110} ancora="middle">Comprimento (ponta a ponta, com o fecho)</Rotulo>
      <Guia x1={16} y1={68} x2={16} y2={96} /><Guia x1={316} y1={68} x2={316} y2={96} />
      <Cota marcador={m} x1={253} y1={34} x2={317} y2={34} /><Rotulo x={285} y={26} ancora="middle">Extensor</Rotulo>
      <Guia x1={253} y1={52} x2={253} y2={30} />
      {comPingente ? (
        <>
          {/* pingente pendurado no meio da corrente */}
          <path d="M166 66 L166 124" opacity={0.45} strokeDasharray="3 3" />
          <ellipse cx={166} cy={130} rx={7} ry={5} />
          <rect x={142} y={136} width={48} height={62} rx={12} /><path d="M166 156 l6 6 l-6 10 l-6 -10 z" />
          <Guia x1={158} y1={125} x2={122} y2={125} /><Guia x1={142} y1={198} x2={122} y2={198} />
          <Cota marcador={m} x1={126} y1={125} x2={126} y2={198} /><Rotulo x={118} y={165} ancora="end">Pingente: altura</Rotulo>
          <Guia x1={142} y1={200} x2={142} y2={214} /><Guia x1={190} y1={200} x2={190} y2={214} />
          <Cota marcador={m} x1={142} y1={210} x2={190} y2={210} /><Rotulo x={166} y={228} ancora="middle">Pingente: largura</Rotulo>
        </>
      ) : (
        <>
          {/* elo ampliado */}
          <ellipse cx={86} cy={160} rx={46} ry={28} /><ellipse cx={86} cy={160} rx={30} ry={12} />
          <Cota marcador={m} x1={116} y1={160} x2={132} y2={160} /><Rotulo x={140} y={164}>Espessura</Rotulo>
          <Legenda x={86} y={202}>elo ampliado</Legenda>
        </>
      )}
    </>
  )
}

// Corpo do pingente (vista de frente) em coordenadas locais: centro x = 0, passante no alto.
function PingenteFrente({ m, cotas = true }: P & { cotas?: boolean }) {
  return (
    <>
      <ellipse cx={0} cy={36} rx={10} ry={8} /><ellipse cx={0} cy={36} rx={5} ry={3.5} />
      <rect x={-34} y={46} width={68} height={94} rx={16} />
      <path d="M0 78 l8 8 l-8 14 l-8 -14 z" />
      {cotas && (
        <>
          <Guia x1={-12} y1={28} x2={-60} y2={28} /><Guia x1={-34} y1={140} x2={-60} y2={140} />
          <Cota marcador={m} x1={-56} y1={28} x2={-56} y2={140} /><Rotulo x={-62} y={88} ancora="end">Altura</Rotulo>
          <Guia x1={-34} y1={144} x2={-34} y2={160} /><Guia x1={34} y1={144} x2={34} y2={160} />
          <Cota marcador={m} x1={-34} y1={156} x2={34} y2={156} /><Rotulo x={0} y={174} ancora="middle">Largura</Rotulo>
          <Cota marcador={m} x1={-5} y1={14} x2={5} y2={14} /><Rotulo x={14} y={18}>Passante</Rotulo>
          <Guia x1={-5} y1={32} x2={-5} y2={14} /><Guia x1={5} y1={32} x2={5} y2={14} />
        </>
      )}
    </>
  )
}

function Pingente({ m }: P) {
  return (
    <>
      <g transform="translate(116 0)"><PingenteFrente m={m} /></g>
      <rect x={240} y={46} width={12} height={94} rx={4} /><ellipse cx={246} cy={36} rx={3.5} ry={8} />
      <Cota marcador={m} x1={240} y1={156} x2={252} y2={156} /><Guia x1={240} y1={144} x2={240} y2={160} /><Guia x1={252} y1={144} x2={252} y2={160} />
      <Rotulo x={246} y={174} ancora="middle">Espessura (de perfil)</Rotulo>
      <Legenda x={116} y={196}>de frente</Legenda><Legenda x={246} y={196}>de perfil</Legenda>
    </>
  )
}

function Piercing({ m }: P) {
  return (
    <>
      <circle cx={80} cy={80} r={46} /><circle cx={80} cy={80} r={38} />
      <Cota marcador={m} x1={42} y1={80} x2={118} y2={80} />
      <Rotulo x={80} y={66} ancora="middle">Diâmetro</Rotulo><Rotulo x={80} y={102} ancora="middle">interno</Rotulo>
      <Cota marcador={m} x1={80} y1={134} x2={80} y2={126} seta="ambas" /><Cota marcador={m} x1={80} y1={134} x2={80} y2={148} seta="nenhuma" />
      <Rotulo x={80} y={164} ancora="middle">Espessura da haste</Rotulo>
      <Legenda x={80} y={196}>argola</Legenda>
      {/* labret: disco chato de um lado, bolinha do outro */}
      <path d="M190 62 L190 98" strokeWidth={3} /><path d="M190 80 L268 80" strokeWidth={3} /><circle cx={278} cy={80} r={9} />
      <Guia x1={190} y1={104} x2={190} y2={132} /><Guia x1={268} y1={88} x2={268} y2={132} />
      <Cota marcador={m} x1={190} y1={128} x2={268} y2={128} /><Rotulo x={229} y={148} ancora="middle">Comprimento da haste</Rotulo>
      <Legenda x={235} y={196}>labret</Legenda>
    </>
  )
}

function Conjunto({ m }: P) {
  return (
    <>
      <g transform="translate(86 0) scale(0.78) translate(0 12)"><PingenteFrente m={m} cotas={false} /></g>
      <Guia x1={80} y1={31} x2={22} y2={31} /><Guia x1={59} y1={119} x2={22} y2={119} />
      <Cota marcador={m} x1={26} y1={31} x2={26} y2={119} /><Rotulo x={20} y={78} ancora="end">Altura</Rotulo>
      <Guia x1={59} y1={123} x2={59} y2={146} /><Guia x1={113} y1={123} x2={113} y2={146} />
      <Cota marcador={m} x1={59} y1={142} x2={113} y2={142} /><Rotulo x={86} y={160} ancora="middle">Largura</Rotulo>
      <Legenda x={86} y={188}>pingente</Legenda>
      <circle cx={238} cy={34} r={6} />
      <path d="M238 40 C276 78 276 126 238 138 C200 126 200 78 238 40 Z" /><circle cx={238} cy={98} r={13} />
      <Guia x1={246} y1={34} x2={296} y2={34} /><Guia x1={244} y1={138} x2={296} y2={138} />
      <Cota marcador={m} x1={292} y1={34} x2={292} y2={138} /><Rotulo x={296} y={62} ancora="end">Altura</Rotulo>
      <Guia x1={200} y1={100} x2={200} y2={156} /><Guia x1={276} y1={100} x2={276} y2={156} />
      <Cota marcador={m} x1={200} y1={152} x2={276} y2={152} /><Rotulo x={238} y={170} ancora="middle">Largura</Rotulo>
      <Legenda x={238} y={188}>brinco</Legenda>
    </>
  )
}

function Outro({ m }: P) {
  return (
    <>
      <rect x={80} y={70} width={120} height={80} />
      <path d="M80 70 L110 45 L230 45 L200 70 M230 45 L230 125 L200 150" />
      <Cota marcador={m} x1={58} y1={70} x2={58} y2={150} /><Rotulo x={52} y={114} ancora="end">Altura</Rotulo>
      <Guia x1={78} y1={70} x2={58} y2={70} /><Guia x1={78} y1={150} x2={58} y2={150} />
      <Cota marcador={m} x1={80} y1={172} x2={200} y2={172} /><Rotulo x={140} y={190} ancora="middle">Largura</Rotulo>
      <Cota marcador={m} x1={210} y1={162} x2={240} y2={137} /><Rotulo x={216} y={186}>Espessura</Rotulo>
    </>
  )
}

type Guiado = { desenho: (p: P) => ReactNode; altura: number; campos: [string, string][] }
const CORRENTE_CAMPOS: [string, string][] = [
  ["Comprimento", "estique a peça e meça de uma ponta à outra, com o fecho, com fita ou régua (em cm)."],
  ["Espessura", "meça a largura de um elo com o paquímetro (em mm)."],
  ["Extensor", "é a correntinha extra depois do fecho; meça só ela (em cm)."],
]
const PINGENTE_CAMPOS: [string, string][] = [
  ["Altura", "do alto do passante até a base da peça (em mm)."],
  ["Largura", "no ponto mais largo, de um lado ao outro (em mm)."],
  ["Espessura", "de perfil, o quanto a peça é grossa (em mm)."],
  ["Passante", "a argolinha onde passa a corrente: meça o furo por dentro (em mm)."],
]

const GUIAS: Record<string, Guiado> = {
  ANEL: {
    desenho: (p) => <Anel {...p} />, altura: 204,
    campos: [
      ["Largura do aro", "olhando o anel de lado, de uma borda à outra da faixa, com paquímetro (em mm)."],
      ["Espessura do aro", "olhando de frente, a grossura do metal do aro (em mm)."],
      ["Tamanho da pedra", "de ponta a ponta da pedra, na parte mais larga (em mm)."],
    ],
  },
  BRINCO: {
    desenho: (p) => <Brinco {...p} />, altura: 195,
    campos: [["Altura", "do alto, onde passa a haste, até a ponta de baixo (em mm)."], ["Largura", "no ponto mais largo da peça (em mm)."], ["Tamanho da pedra", "de ponta a ponta da pedra (em mm)."]],
  },
  COLAR: {
    desenho: (p) => <Corrente {...p} comPingente />, altura: 236,
    campos: [
      ...CORRENTE_CAMPOS.filter((c) => c[0] !== "Espessura"),
      ["Pingente: altura", "do alto da argolinha até a base do pingente (em mm)."],
      ["Pingente: largura", "no ponto mais largo do pingente (em mm)."],
      ["Pingente: espessura", "de perfil, o quanto o pingente é grosso (em mm)."],
    ],
  },
  CORRENTE: { desenho: (p) => <Corrente {...p} />, altura: 210, campos: CORRENTE_CAMPOS.filter((c) => c[0] !== "Extensor") },
  PULSEIRA: { desenho: (p) => <Corrente {...p} />, altura: 210, campos: CORRENTE_CAMPOS },
  PINGENTE: { desenho: (p) => <Pingente {...p} />, altura: 205, campos: PINGENTE_CAMPOS },
  BERLOQUE: { desenho: (p) => <Pingente {...p} />, altura: 205, campos: PINGENTE_CAMPOS },
  PIERCING: {
    desenho: (p) => <Piercing {...p} />, altura: 205,
    campos: [
      ["Diâmetro interno", "argola: meça por dentro, de lado a lado (em mm)."],
      ["Espessura da haste", "a grossura do fio ou da barra (em mm)."],
      ["Comprimento da haste", "labret e barbell: da base até o fim da haste, sem a bolinha (em mm)."],
    ],
  },
  CONJUNTO: {
    desenho: (p) => <Conjunto {...p} />, altura: 198,
    campos: [["Pingente: altura e largura", "meça só o pingente: altura do alto à base, largura no ponto mais largo (em mm)."], ["Brinco: altura e largura", "meça um brinco só, do mesmo jeito (em mm)."]],
  },
  OUTRO: { desenho: (p) => <Outro {...p} />, altura: 198, campos: [["Altura", "da base ao ponto mais alto (em mm)."], ["Largura", "de um lado ao outro, no ponto mais largo (em mm)."], ["Espessura", "o quanto a peça é grossa, de perfil (em mm)."]] },
}
GUIAS.TORNOZELEIRA = GUIAS.PULSEIRA

// Desenho + lista. Exportado à parte para o teste e as capturas.
export function GuiaDesenho({ categoria }: { categoria: string }) {
  const id = useId().replace(/:/g, "")
  const g = GUIAS[categoria]
  if (!g) return null
  const marcador = `seta-${id}`
  const nome = CATEGORIAS.find(([v]) => v === categoria)?.[1] ?? categoria
  return (
    <div className="flex flex-col gap-4">
      <svg
        viewBox={`0 0 320 ${g.altura}`} role="img" aria-label={`Desenho de como medir: ${nome}`}
        className="mx-auto h-auto w-full max-w-sm text-foreground" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
      >
        <defs>
          <marker id={marcador} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
            <path d="M0 1 L10 5 L0 9 z" className="fill-primary stroke-none" />
          </marker>
        </defs>
        {g.desenho({ m: marcador })}
      </svg>
      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Como medir</h4>
        <ul className="flex flex-col gap-1.5 text-sm">
          {g.campos.map(([campo, como]) => (
            <li key={campo}><span className="font-medium">{campo}:</span> <span className="text-muted-foreground">{como}</span></li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Medidas pequenas em mm, com paquímetro ou régua; correntes em cm, com fita.</p>
      </div>
    </div>
  )
}

export default function GuiaMedidas({ categoria }: { categoria: string }) {
  const [aberto, setAberto] = useState(false)
  if (!GUIAS[categoria]) return null
  const nome = CATEGORIAS.find(([v]) => v === categoria)?.[1] ?? categoria
  return (
    <>
      <Button type="button" variant="ghost" size="sm" className="font-normal" onClick={() => setAberto(true)}>
        <Ruler /> Como medir
      </Button>
      <RespDialog aberto={aberto} aoMudar={setAberto} titulo={`Como medir: ${nome}`} descricao="Desenho com as medidas que o cadastro pede.">
        <GuiaDesenho categoria={categoria} />
      </RespDialog>
    </>
  )
}
