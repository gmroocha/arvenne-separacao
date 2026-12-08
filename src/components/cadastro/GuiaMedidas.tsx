import { useId, useState, type ReactNode } from "react"
import { Ruler } from "lucide-react"
import RespDialog from "@/components/RespDialog"
import { Button } from "@/components/ui/button"
import { CATEGORIAS } from "@/lib/cadastro"

// Guia "Como medir" do passo Detalhes técnicos: um desenho por tipo de peça, com as mesmas palavras dos campos, e uma linha
// por campo dizendo como medir. Esboço técnico de joalheria: traço fino em `currentColor` (claro e escuro), cotas e letras na
// cor primária. A letra em círculo no desenho é a mesma da lista (mesma ordem). Piercing não tem guia.

type Pt = [number, number]
type P = { m: string }
const r1 = (n: number) => Math.round(n * 10) / 10

// Cota: linha com setas nas pontas. Com `fora`, duas setinhas vindas de fora apontam para as duas marcas (para medidas curtas).
function Cota({ x1, y1, x2, y2, m, fora }: { x1: number; y1: number; x2: number; y2: number; m: string; fora?: boolean }) {
  const cls = "stroke-primary"
  if (!fora) {
    return <line x1={x1} y1={y1} x2={x2} y2={y2} className={cls} strokeWidth={1} markerStart={`url(#${m})`} markerEnd={`url(#${m})`} />
  }
  const L = Math.hypot(x2 - x1, y2 - y1) || 1
  const ux = ((x2 - x1) / L) * 14, uy = ((y2 - y1) / L) * 14
  return (
    <g className={cls} strokeWidth={1}>
      <line x1={x1 - ux} y1={y1 - uy} x2={x1} y2={y1} markerEnd={`url(#${m})`} />
      <line x1={x2 + ux} y1={y2 + uy} x2={x2} y2={y2} markerEnd={`url(#${m})`} />
    </g>
  )
}
// Letra em círculo pequeno: liga a cota à lista "Como medir".
const Marca = ({ x, y, l }: { x: number; y: number; l: string }) => (
  <g>
    <circle cx={x} cy={y} r={6.5} className="fill-background stroke-primary" strokeWidth={1} />
    <text x={x} y={y + 3.4} textAnchor="middle" className="fill-primary text-[10px] font-semibold" stroke="none">{l}</text>
  </g>
)
const Legenda = ({ x, y, children }: { x: number; y: number; children: ReactNode }) => (
  <text x={x} y={y} textAnchor="middle" className="fill-muted-foreground text-xs" stroke="none">{children}</text>
)
// Linha de construção / de chamada da cota: fina, tracejada e clara.
const Guia = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => (
  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={0.5} strokeDasharray="2 3" opacity={0.35} />
)

// Pedrinha de cravação: círculo com um pontinho de faceta no meio.
const Gema = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <>
    <circle cx={r1(x)} cy={r1(y)} r={r1(r)} strokeWidth={0.75} />
    {r >= 1.4 && <circle cx={r1(x)} cy={r1(y)} r={0.45} strokeWidth={0.5} className="fill-current" />}
  </>
)
// Fileira reta de pedrinhas encostadas (centros de x0 a x1, mesmo y): é a cravação do aro do anel.
function Fileira({ x0, x1, y, r }: { x0: number; x1: number; y: number; r: number }) {
  const n = Math.round(Math.abs(x1 - x0) / (2 * r)) + 1
  return <>{Array.from({ length: n }, (_, i) => <Gema key={i} x={x0 + ((x1 - x0) * i) / (n - 1)} y={y} r={r - 0.3} />)}</>
}

// Pedra em gota (ponta para cima) com mesa e facetas da coroa e a cravação real: uma faixa de metal que contorna a pedra
// (contorno da pedra + linha paralela a BANDA px) com pedrinhas encostadas dentro. Coordenadas locais da gota: topo -24, base 20.
const BANDA = 4.8
const GOTA_FACETAS: Pt[] = [[0, -24], [14, 6], [-14, 6], [0, 20], [9.9, 15.9], [-9.9, 15.9], [4.7, -15.6], [-4.7, -15.6]]
const bez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = i / n, u = 1 - t
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]
  })
// Contorno da gota em pontos (sentido horário na tela), já na escala s, sem repetir o primeiro.
function contornoGota(s: number): Pt[] {
  const arc: Pt[] = Array.from({ length: 24 }, (_, i) => { const a = (Math.PI * i) / 24; return [14 * Math.cos(a), 6 + 14 * Math.sin(a)] })
  return [...bez([0, -24], [6, -12], [14, -4], [14, 6], 18), ...arc, ...bez([-14, 6], [-14, -4], [-6, -12], [0, -24], 18)].map(([x, y]): Pt => [x * s, y * s])
}
// Curva paralela por fora a `d` px (junta redonda na ponta da gota).
function paralela(P: Pt[], d: number): Pt[] {
  const n = P.length, out: Pt[] = []
  const nor = (a: Pt, b: Pt): number => Math.atan2(-(b[0] - a[0]), b[1] - a[1]) // ângulo da normal de fora (percurso horário)
  for (let i = 0; i < n; i++) {
    const a0 = nor(P[(i + n - 1) % n], P[i]), a1 = nor(P[i], P[(i + 1) % n])
    let da = a1 - a0
    while (da > Math.PI) da -= 2 * Math.PI
    while (da < -Math.PI) da += 2 * Math.PI
    const k = Math.abs(da) > 0.25 ? Math.ceil(Math.abs(da) / 0.2) : 1
    for (let j = 0; j <= (k > 1 ? k : 0); j++) {
      const a = k > 1 ? a0 + (da * j) / k : a0 + da / 2
      out.push([P[i][0] + d * Math.cos(a), P[i][1] + d * Math.sin(a)])
    }
  }
  return out
}
const poli = (P: Pt[]) => `M${P.map(([x, y]) => `${r1(x)} ${r1(y)}`).join(" L")} Z`
// Pontos igualmente espaçados (por comprimento) numa polilinha fechada.
function amostrar(P: Pt[], n: number): Pt[] {
  const seg = P.map((p, i) => Math.hypot(P[(i + 1) % P.length][0] - p[0], P[(i + 1) % P.length][1] - p[1]))
  const L = seg.reduce((x, y) => x + y, 0), passo = L / n, res: Pt[] = []
  let i = 0, acc = 0
  for (let k = 0; k < n; k++) {
    const alvo = k * passo
    while (acc + seg[i] < alvo) { acc += seg[i]; i++ }
    const f = seg[i] ? (alvo - acc) / seg[i] : 0, q = P[(i + 1) % P.length]
    res.push([P[i][0] + (q[0] - P[i][0]) * f, P[i][1] + (q[1] - P[i][1]) * f])
  }
  return res
}
function PedraGota({ cx, cy, s }: { cx: number; cy: number; s: number }) {
  const T = (x: number, y: number, f = 1): Pt => [r1(cx + x * f * s), r1(cy + (2 + (y - 2) * f) * s)]
  const contorno = (f: number) => {
    const t = (x: number, y: number) => T(x, y, f).join(" ")
    return `M${t(0, -24)} C${t(6, -12)} ${t(14, -4)} ${t(14, 6)} A${r1(14 * f * s)} ${r1(14 * f * s)} 0 0 1 ${t(-14, 6)} C${t(-14, -4)} ${t(-6, -12)} ${t(0, -24)} Z`
  }
  const base = contornoGota(s)
  const fora = paralela(base, BANDA).map(([x, y]): Pt => [cx + x, cy + y])
  const meio = paralela(base, BANDA / 2).map(([x, y]): Pt => [cx + x, cy + y])
  const comp = meio.reduce((t, p, i) => t + Math.hypot(meio[(i + 1) % meio.length][0] - p[0], meio[(i + 1) % meio.length][1] - p[1]), 0)
  const n = Math.round(comp / BANDA)
  return (
    <g>
      <path d={contorno(1)} /><path d={contorno(0.5)} strokeWidth={0.75} />
      <g strokeWidth={0.75}>{GOTA_FACETAS.map((p, i) => { const a = T(p[0], p[1]), b = T(p[0], p[1], 0.5); return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} /> })}</g>
      <path d={poli(fora)} />
      {amostrar(meio, n).map(([x, y], i) => <Gema key={i} x={x} y={y} r={comp / n / 2 - 0.3} />)}
    </g>
  )
}
const topoGota = (cy: number, s: number) => r1(cy - 24 * s - BANDA)
const baseGota = (cy: number, s: number) => r1(cy + 20 * s + BANDA)
const meioGota = (cy: number, s: number) => r1(cy + 6 * s)
const ladoGota = (s: number) => r1(14 * s + BANDA)

// Pingente de frente: passante (argola com furo) no alto e gota com halo.
const centroPassante = (cy: number, s: number) => r1(topoGota(cy, s) - 14)
function PingenteFrente({ cx, cy, s }: { cx: number; cy: number; s: number }) {
  const py = centroPassante(cy, s)
  return (
    <>
      <ellipse cx={cx} cy={py} rx={9} ry={8} /><ellipse cx={cx} cy={py} rx={4.5} ry={3.5} strokeWidth={0.75} />
      <line x1={cx} y1={py + 8} x2={cx} y2={topoGota(cy, s)} strokeWidth={0.75} />
      <PedraGota cx={cx} cy={cy} s={s} />
    </>
  )
}
const lamina = (cx: number, top: number, base: number, t: number) => {
  const h = t / 2
  return `M${cx} ${top} L${cx + h} ${top + 10} L${cx + h} ${base - h} A${h} ${h} 0 0 1 ${cx - h} ${base - h} L${cx - h} ${top + 10} Z`
}
// Pingente de lado: lâmina fina (a espessura) e o passante girado, mostrando o furo.
function PingentePerfil({ cx, cy, s, t }: { cx: number; cy: number; s: number; t: number }) {
  const py = centroPassante(cy, s), top = topoGota(cy, s), base = baseGota(cy, s)
  return (
    <>
      <circle cx={cx} cy={py} r={8} /><circle cx={cx} cy={py} r={3.5} strokeWidth={0.75} />
      <line x1={cx} y1={py + 8} x2={cx} y2={top} strokeWidth={0.75} />
      <path d={lamina(cx, top, base, t)} />
    </>
  )
}

// Brinco de frente: pino com argolinha e gota com halo. De perfil: lâmina fina.
const topoBrinco = (cy: number, s: number) => r1(cy - 30 * s - 26.5)
function BrincoFrente({ cx, cy, s }: { cx: number; cy: number; s: number }) {
  const ay = r1(cy - 30 * s - 9), t = topoBrinco(cy, s)
  return (
    <>
      <path d={`M${cx} ${ay - 5.5} V${t + 8} C${cx} ${t + 2} ${cx + 6} ${t} ${cx + 11} ${t + 3}`} />
      <circle cx={cx} cy={ay} r={5.5} />
      <line x1={cx} y1={ay + 5.5} x2={cx} y2={topoGota(cy, s)} strokeWidth={0.75} />
      <PedraGota cx={cx} cy={cy} s={s} />
    </>
  )
}
function BrincoPerfil({ cx, cy, s, t }: { cx: number; cy: number; s: number; t: number }) {
  const ay = r1(cy - 30 * s - 9), top = topoGota(cy, s), base = baseGota(cy, s), tb = topoBrinco(cy, s)
  return (
    <>
      <path d={`M${cx} ${ay - 5.5} V${tb + 8} C${cx} ${tb + 2} ${cx + 5} ${tb} ${cx + 9} ${tb + 3}`} />
      <ellipse cx={cx} cy={ay} rx={2} ry={5.5} />
      <line x1={cx} y1={ay + 5.5} x2={cx} y2={top} strokeWidth={0.75} />
      <path d={lamina(cx, top, base, t)} />
    </>
  )
}

function Anel({ m }: P) {
  const cx = 160, cy = 72, s = 2, ay = 75, by = 93, oy = 270
  const faixa = (x0: number, x1: number, quebra: number, g0: number, g1: number) => (
    <g>
      <line x1={x0} y1={ay} x2={x1} y2={ay} /><line x1={x0} y1={by} x2={x1} y2={by} />
      <path d={`M${quebra} ${ay} L${quebra + 4} ${ay + 6} L${quebra - 4} ${by - 6} L${quebra} ${by}`} />
      <Fileira x0={g0} x1={g1} y={84} r={4} />
    </g>
  )
  return (
    <>
      {/* de cima: pedra gota com halo e a faixa do aro saindo para os lados (cortada com linha de ruptura) */}
      <PedraGota cx={cx} cy={cy} s={s} />
      {faixa(40, 126, 40, 54, 118)}{faixa(194, 280, 280, 202, 266)}
      {/* A: largura do aro = distância entre as duas linhas da faixa */}
      <Guia x1={44} y1={ay} x2={14} y2={ay} /><Guia x1={44} y1={by} x2={14} y2={by} />
      <Cota m={m} x1={22} y1={ay} x2={22} y2={by} fora /><Marca x={22} y={122} l="A" />
      {/* C: tamanho da pedra */}
      <Guia x1={cx - 14 * s} y1={126} x2={cx - 14 * s} y2={144} /><Guia x1={cx + 14 * s} y1={126} x2={cx + 14 * s} y2={144} />
      <Cota m={m} x1={cx - 14 * s} y1={140} x2={cx + 14 * s} y2={140} /><Marca x={cx + 44} y={140} l="C" />
      {/* de frente: aro (dois círculos) e a cabeça da pedra (cesto, coroa e pavilhão) no alto */}
      <circle cx={cx} cy={oy} r={58} /><circle cx={cx} cy={oy} r={46} />
      <path d={`M${cx - 14} ${oy - 58} L${cx - 10} ${oy - 78} M${cx + 14} ${oy - 58} L${cx + 10} ${oy - 78}`} />
      <path d={`M${cx - 12} ${oy - 78} L${cx - 6} ${oy - 94} H${cx + 6} L${cx + 12} ${oy - 78} Z`} />
      <path d={`M${cx - 3} ${oy - 94} L${cx - 4} ${oy - 78} M${cx + 3} ${oy - 94} L${cx + 4} ${oy - 78}`} strokeWidth={0.75} />
      <path d={`M${cx - 10} ${oy - 78} L${cx} ${oy - 63} L${cx + 10} ${oy - 78}`} />
      {/* linha de construção: o centro da pedra nas duas vistas */}
      <Guia x1={cx} y1={146} x2={cx} y2={oy - 100} />
      {/* B: espessura do aro */}
      <Cota m={m} x1={cx - 58} y1={oy} x2={cx - 46} y2={oy} fora /><Marca x={cx - 84} y={oy} l="B" />
      <Legenda x={50} y={172}>de cima</Legenda><Legenda x={160} y={350}>de frente</Legenda>
    </>
  )
}

function Brinco({ m }: P) {
  const cx = 110, cy = 100, s = 1.5, px = 250
  const top = topoBrinco(cy, s), base = baseGota(cy, s), ex = r1(cx - ladoGota(s)), dx = r1(cx + ladoGota(s))
  return (
    <>
      <BrincoFrente cx={cx} cy={cy} s={s} /><BrincoPerfil cx={px} cy={cy} s={s} t={12} />
      {/* A: altura (alinhada com o perfil) */}
      <Guia x1={cx + 14} y1={top} x2={px - 6} y2={top} /><Guia x1={cx + 8} y1={base} x2={px - 6} y2={base} />
      <Cota m={m} x1={188} y1={top} x2={188} y2={base} /><Marca x={188} y={r1((top + base) / 2)} l="A" />
      {/* B: largura */}
      <Guia x1={ex} y1={cy + 10 * s} x2={ex} y2={168} /><Guia x1={dx} y1={cy + 10 * s} x2={dx} y2={168} />
      <Cota m={m} x1={ex} y1={164} x2={dx} y2={164} /><Marca x={cx} y={164} l="B" />
      {/* C: tamanho da pedra (altura da gota) */}
      <Guia x1={cx - 28} y1={cy - 24 * s} x2={48} y2={cy - 24 * s} /><Guia x1={cx - 22} y1={cy + 20 * s} x2={48} y2={cy + 20 * s} />
      <Cota m={m} x1={52} y1={cy - 24 * s} x2={52} y2={cy + 20 * s} /><Marca x={52} y={cy - 2 * s} l="C" />
      <Legenda x={cx} y={196}>de frente</Legenda><Legenda x={px} y={196}>de perfil</Legenda>
    </>
  )
}

// Elo da corrente: dois contornos (o aro do metal). `fino` = elo visto de lado, estreito.
function Elo({ cx, cy, rx, ry, rot = 0, fino }: { cx: number; cy: number; rx: number; ry: number; rot?: number; fino?: boolean }) {
  const e = fino ? 1.6 : 3.2
  return (
    <g transform={`rotate(${rot} ${cx} ${cy})`}>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} /><ellipse cx={cx} cy={cy} rx={Math.max(rx - e, 0.8)} ry={ry - e} strokeWidth={0.75} />
    </g>
  )
}

// Paquímetro desenhado: régua com graduação, bico fixo e móvel e visor. Origem (0,0) = meio do fio; os bicos abraçam 22 de largura.
function Paquimetro({ x, y, visor }: { x: number; y: number; visor: string }) {
  const ticks = Array.from({ length: 28 }, (_, i) => -15 + i * 5).filter((t) => t <= 10 || t >= 90)
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-19 8 H11 M-19 24 H11 M86 8 H140 M86 24 H140 M-19 8 V24 M140 8 V24" />
      <g strokeWidth={0.75}>{ticks.map((t, i) => <line key={t} x1={t} y1={24} x2={t} y2={i % 2 ? 20 : 17} />)}</g>
      <path d="M-19 24 V70 L-15 78 H-11 V24" />
      <rect x={11} y={3} width={75} height={26} rx={3} />
      <path d="M11 29 V70 L15 78 H19 V29" />
      <rect x={26} y={8} width={50} height={16} rx={2} strokeWidth={0.75} />
      <text x={51} y={20.5} textAnchor="middle" className="fill-foreground text-[10px] font-medium" stroke="none">{visor}</text>
    </g>
  )
}

// Fecho lagosta (gota com gatilho) e extensor: correntinha curta de elos redondos bem menores (cerca de 1/3 dos da corrente) que
// termina numa plaquinha pendurada. Começa em x=201 e termina em x=296.
function FechoExtensor({ y }: { y: number }) {
  return (
    <>
      <path d={`M201 ${y} C201 ${y - 8} 212 ${y - 9} 224 ${y - 5} C232 ${y - 2} 233 ${y + 2} 224 ${y + 5} C212 ${y + 9} 201 ${y + 8} 201 ${y} Z`} />
      <path d={`M206 ${y - 8.3} L208 ${y - 12.5} H216 L218 ${y - 7.6}`} />
      <path d={`M209 ${y + 1} H226`} strokeWidth={0.75} /><circle cx={206} cy={y + 1} r={1.3} strokeWidth={0.75} />
      <circle cx={234.5} cy={y} r={2.6} />
      {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={240.5 + i * 4.8} cy={y} r={2.7} strokeWidth={0.9} />)}
      <rect x={268} y={y - 7} width={28} height={14} rx={7} /><circle cx={273.5} cy={y} r={1.7} strokeWidth={0.75} />
    </>
  )
}

// Trecho de corrente na horizontal (elos largos alternando com elos de lado, levemente inclinados), com fecho e argola final.
// Com `ext`: argola na esquerda, corrente até o fecho lagosta e, depois dele, o extensor.
function CorrenteLinha({ y, ext }: { y: number; ext?: boolean }) {
  const n = ext ? 9 : 13, passo = ext ? 18 : 19
  return (
    <>
      {ext
        ? <><circle cx={17} cy={y} r={6} /><circle cx={17} cy={y} r={3.4} strokeWidth={0.75} /></>
        : <><path d={`M10 ${y} C10 ${y - 8} 24 ${y - 8} 28 ${y} C24 ${y + 8} 10 ${y + 8} 10 ${y} Z`} /><circle cx={17} cy={y} r={1.6} strokeWidth={0.75} /></>}
      {Array.from({ length: n }, (_, i) => {
        const x = 44 + i * passo
        return i % 2 === 0
          ? <Elo key={i} cx={x} cy={y} rx={11} ry={6.5} rot={i % 4 === 0 ? -6 : 6} />
          : <Elo key={i} cx={x} cy={y} rx={11} ry={3} rot={i % 4 === 1 ? 6 : -6} fino />
      })}
      {ext ? <FechoExtensor y={y} /> : <><circle cx={291} cy={y} r={6} /><circle cx={291} cy={y} r={3.4} strokeWidth={0.75} /></>}
    </>
  )
}

function Corrente({ m, ext }: P & { ext?: boolean }) {
  return (
    <>
      {/* paquímetro abraçando a largura do fio */}
      <Paquimetro x={90} y={8} visor="6.00" />
      <Elo cx={90} cy={66} rx={10} ry={16} rot={-5} /><Elo cx={90} cy={88} rx={4} ry={16} rot={5} fino />
      <Elo cx={90} cy={110} rx={10} ry={16} rot={-5} /><Elo cx={90} cy={132} rx={4} ry={16} rot={5} fino /><Elo cx={90} cy={154} rx={10} ry={16} rot={-5} />
      <Cota m={m} x1={79} y1={42} x2={101} y2={42} /><Marca x={56} y={42} l="B" />
      {/* corrente inteira, com a cota de comprimento */}
      <CorrenteLinha y={208} ext={ext} />
      <Guia x1={10} y1={216} x2={10} y2={238} /><Guia x1={297} y1={216} x2={297} y2={238} />
      <Cota m={m} x1={10} y1={238} x2={297} y2={238} /><Marca x={153} y={238} l="A" />
      {ext && (
        <>
          <Guia x1={201} y1={199} x2={201} y2={180} /><Guia x1={297} y1={200} x2={297} y2={180} />
          <Cota m={m} x1={201} y1={184} x2={297} y2={184} /><Marca x={249} y={184} l="C" />
        </>
      )}
    </>
  )
}

function Colar({ m }: P) {
  const cx = 160, cy = 142, s = 1.2, px = 250
  const top = r1(centroPassante(cy, s) - 8), base = baseGota(cy, s), ex = r1(cx - ladoGota(s)), dx = r1(cx + ladoGota(s))
  return (
    <>
      <CorrenteLinha y={42} ext />
      <Guia x1={10} y1={34} x2={10} y2={14} /><Guia x1={297} y1={34} x2={297} y2={14} />
      <Cota m={m} x1={10} y1={18} x2={297} y2={18} /><Marca x={80} y={18} l="A" />
      <Guia x1={201} y1={52} x2={201} y2={66} /><Guia x1={297} y1={50} x2={297} y2={66} />
      <Cota m={m} x1={201} y1={62} x2={297} y2={62} /><Marca x={249} y={62} l="B" />
      <Guia x1={cx} y1={50} x2={cx} y2={top} />
      <PingenteFrente cx={cx} cy={cy} s={s} /><PingentePerfil cx={px} cy={cy} s={s} t={14} />
      <Guia x1={cx + 12} y1={top} x2={px - 10} y2={top} /><Guia x1={cx + 6} y1={base} x2={px - 8} y2={base} />
      <Guia x1={cx - 12} y1={top} x2={108} y2={top} /><Guia x1={cx - 6} y1={base} x2={108} y2={base} />
      <Cota m={m} x1={112} y1={top} x2={112} y2={base} /><Marca x={112} y={r1((top + base) / 2)} l="C" />
      <Guia x1={ex} y1={meioGota(cy, s) + 6} x2={ex} y2={194} /><Guia x1={dx} y1={meioGota(cy, s) + 6} x2={dx} y2={194} />
      <Cota m={m} x1={ex} y1={190} x2={dx} y2={190} /><Marca x={cx} y={190} l="D" />
      <Guia x1={px - 7} y1={base - 14} x2={px - 7} y2={194} /><Guia x1={px + 7} y1={base - 14} x2={px + 7} y2={194} />
      <Cota m={m} x1={px - 7} y1={190} x2={px + 7} y2={190} fora /><Marca x={px + 30} y={190} l="E" />
      <Legenda x={cx} y={218}>de frente</Legenda><Legenda x={px} y={218}>de perfil</Legenda>
    </>
  )
}

function Pingente({ m }: P) {
  const cx = 100, cy = 104, s = 1.8, px = 250
  const py = centroPassante(cy, s), top = r1(py - 8), base = baseGota(cy, s), ex = r1(cx - ladoGota(s)), dx = r1(cx + ladoGota(s))
  return (
    <>
      <PingenteFrente cx={cx} cy={cy} s={s} /><PingentePerfil cx={px} cy={cy} s={s} t={16} />
      {/* A: altura, do alto do passante à base */}
      <Guia x1={cx + 12} y1={top} x2={px - 10} y2={top} /><Guia x1={cx + 6} y1={base} x2={px - 8} y2={base} />
      <Cota m={m} x1={180} y1={top} x2={180} y2={base} /><Marca x={180} y={r1((top + base) / 2)} l="A" />
      {/* B: largura */}
      <Guia x1={ex} y1={meioGota(cy, s) + 6} x2={ex} y2={170} /><Guia x1={dx} y1={meioGota(cy, s) + 6} x2={dx} y2={170} />
      <Cota m={m} x1={ex} y1={166} x2={dx} y2={166} /><Marca x={cx} y={166} l="B" />
      {/* C: espessura (de perfil) */}
      <Guia x1={px - 8} y1={base - 12} x2={px - 8} y2={170} /><Guia x1={px + 8} y1={base - 12} x2={px + 8} y2={170} />
      <Cota m={m} x1={px - 8} y1={166} x2={px + 8} y2={166} fora /><Marca x={px + 32} y={166} l="C" />
      {/* D: furo do passante */}
      <Guia x1={cx - 4.5} y1={py - 3} x2={cx - 4.5} y2={10} /><Guia x1={cx + 4.5} y1={py - 3} x2={cx + 4.5} y2={10} />
      <Cota m={m} x1={cx - 4.5} y1={10} x2={cx + 4.5} y2={10} fora /><Marca x={cx + 28} y={10} l="D" />
      <Legenda x={cx} y={200}>de frente</Legenda><Legenda x={px} y={200}>de perfil</Legenda>
    </>
  )
}

function Conjunto({ m }: P) {
  const pcx = 85, pcy = 112, bcx = 240, bcy = 110, s = 1.1
  const pTop = r1(centroPassante(pcy, s) - 8), pBase = baseGota(pcy, s), pe = r1(pcx - ladoGota(s)), pd = r1(pcx + ladoGota(s))
  const bTop = topoBrinco(bcy, s), bBase = baseGota(bcy, s), be = r1(bcx - ladoGota(s)), bd = r1(bcx + ladoGota(s))
  return (
    <g transform="translate(0 -36)">
      <PingenteFrente cx={pcx} cy={pcy} s={s} />
      <Guia x1={pcx - 12} y1={pTop} x2={34} y2={pTop} /><Guia x1={pcx - 6} y1={pBase} x2={34} y2={pBase} />
      <Cota m={m} x1={38} y1={pTop} x2={38} y2={pBase} /><Marca x={38} y={r1((pTop + pBase) / 2)} l="A" />
      <Guia x1={pe} y1={pcy + 8} x2={pe} y2={168} /><Guia x1={pd} y1={pcy + 8} x2={pd} y2={168} />
      <Cota m={m} x1={pe} y1={164} x2={pd} y2={164} /><Marca x={pcx} y={164} l="A" />
      <BrincoFrente cx={bcx} cy={bcy} s={s} />
      <Guia x1={bcx + 12} y1={bTop} x2={294} y2={bTop} /><Guia x1={bcx + 6} y1={bBase} x2={294} y2={bBase} />
      <Cota m={m} x1={290} y1={bTop} x2={290} y2={bBase} /><Marca x={290} y={r1((bTop + bBase) / 2)} l="B" />
      <Guia x1={be} y1={bcy + 8} x2={be} y2={168} /><Guia x1={bd} y1={bcy + 8} x2={bd} y2={168} />
      <Cota m={m} x1={be} y1={164} x2={bd} y2={164} /><Marca x={bcx} y={164} l="B" />
      <Legenda x={pcx} y={194}>pingente</Legenda><Legenda x={bcx} y={194}>brinco</Legenda>
    </g>
  )
}

// Medalha oval genérica, de frente e de perfil.
function Outro({ m }: P) {
  const cx = 100, cy = 98, px = 250
  return (
    <>
      <ellipse cx={cx} cy={cy} rx={40} ry={55} /><ellipse cx={cx} cy={cy} rx={32} ry={47} strokeWidth={0.75} />
      <circle cx={cx} cy={38} r={5} /><circle cx={cx} cy={38} r={2} strokeWidth={0.75} />
      <rect x={px - 7} y={cy - 55} width={14} height={110} rx={7} />
      <Guia x1={cx + 6} y1={cy - 55} x2={px - 9} y2={cy - 55} /><Guia x1={cx + 6} y1={cy + 55} x2={px - 9} y2={cy + 55} />
      <Cota m={m} x1={180} y1={cy - 55} x2={180} y2={cy + 55} /><Marca x={180} y={cy} l="A" />
      <Guia x1={cx - 40} y1={cy + 6} x2={cx - 40} y2={176} /><Guia x1={cx + 40} y1={cy + 6} x2={cx + 40} y2={176} />
      <Cota m={m} x1={cx - 40} y1={172} x2={cx + 40} y2={172} /><Marca x={cx} y={172} l="B" />
      <Guia x1={px - 7} y1={cy + 48} x2={px - 7} y2={176} /><Guia x1={px + 7} y1={cy + 48} x2={px + 7} y2={176} />
      <Cota m={m} x1={px - 7} y1={172} x2={px + 7} y2={172} fora /><Marca x={px + 30} y={172} l="C" />
      <Legenda x={cx} y={202}>de frente</Legenda><Legenda x={px} y={202}>de perfil</Legenda>
    </>
  )
}

type Guiado = { desenho: (p: P) => ReactNode; altura: number; campos: [string, string][] }
const CORRENTE_CAMPOS: [string, string][] = [
  ["Comprimento", "estique a peça e meça de uma ponta à outra, com o fecho, com fita ou régua (em cm)."],
  ["Espessura", "meça a largura do fio com o paquímetro, como no desenho (em mm)."],
  ["Extensor", "é a correntinha extra depois do fecho; meça só ela (em cm)."],
]
const PINGENTE_CAMPOS: [string, string][] = [
  ["Altura", "do alto do passante até a base da peça (em mm)."],
  ["Largura", "no ponto mais largo, de um lado ao outro (em mm)."],
  ["Espessura", "de perfil, o quanto a peça é grossa (em mm)."],
  ["Passante", "a argolinha onde passa a corrente: meça o furo por dentro (em mm)."],
]

// Piercing não tem guia (o botão "Como medir" nem aparece).
const GUIAS: Record<string, Guiado> = {
  ANEL: {
    desenho: (p) => <Anel {...p} />, altura: 358,
    campos: [
      ["Largura do aro", "olhando o anel de cima, de uma borda à outra da faixa do aro, com paquímetro (em mm)."],
      ["Espessura do aro", "olhando de frente, a grossura do metal (a diferença entre o círculo de fora e o de dentro) (em mm)."],
      ["Tamanho da pedra", "de ponta a ponta da pedra, na parte mais larga (em mm)."],
    ],
  },
  BRINCO: {
    desenho: (p) => <Brinco {...p} />, altura: 204,
    campos: [["Altura", "do alto, onde passa a haste, até a ponta de baixo (em mm)."], ["Largura", "no ponto mais largo da peça (em mm)."], ["Tamanho da pedra", "de ponta a ponta da pedra (em mm)."]],
  },
  COLAR: {
    desenho: (p) => <Colar {...p} />, altura: 226,
    campos: [
      ...CORRENTE_CAMPOS.filter((c) => c[0] !== "Espessura"),
      ["Pingente: altura", "do alto da argolinha até a base do pingente (em mm)."],
      ["Pingente: largura", "no ponto mais largo do pingente (em mm)."],
      ["Pingente: espessura", "de perfil, o quanto o pingente é grosso (em mm)."],
    ],
  },
  CORRENTE: { desenho: (p) => <Corrente {...p} />, altura: 252, campos: CORRENTE_CAMPOS.filter((c) => c[0] !== "Extensor") },
  PULSEIRA: { desenho: (p) => <Corrente {...p} ext />, altura: 252, campos: CORRENTE_CAMPOS },
  PINGENTE: { desenho: (p) => <Pingente {...p} />, altura: 208, campos: PINGENTE_CAMPOS },
  BERLOQUE: { desenho: (p) => <Pingente {...p} />, altura: 208, campos: PINGENTE_CAMPOS },
  CONJUNTO: {
    desenho: (p) => <Conjunto {...p} />, altura: 164,
    campos: [["Pingente: altura e largura", "meça só o pingente: altura do alto à base, largura no ponto mais largo (em mm)."], ["Brinco: altura e largura", "meça um brinco só, do mesmo jeito (em mm)."]],
  },
  OUTRO: { desenho: (p) => <Outro {...p} />, altura: 210, campos: [["Altura", "da base ao ponto mais alto (em mm)."], ["Largura", "de um lado ao outro, no ponto mais largo (em mm)."], ["Espessura", "o quanto a peça é grossa, de perfil (em mm)."]] },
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
        className="mx-auto h-auto w-full max-w-sm text-foreground" fill="none" stroke="currentColor" strokeWidth={1} strokeLinecap="round" strokeLinejoin="round"
      >
        <defs>
          <marker id={marcador} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={6} markerHeight={6} markerUnits="userSpaceOnUse" orient="auto-start-reverse">
            <path d="M0 1 L10 5 L0 9 z" className="fill-primary stroke-none" />
          </marker>
        </defs>
        {g.desenho({ m: marcador })}
      </svg>
      <div className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Como medir</h4>
        <ul className="flex flex-col gap-1.5 text-sm">
          {g.campos.map(([campo, como], i) => (
            <li key={campo} className="flex items-start gap-2">
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-primary text-[10px] font-semibold text-primary">{"ABCDEFG"[i]}</span>
              <span><span className="font-medium">{campo}:</span> <span className="text-muted-foreground">{como}</span></span>
            </li>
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
