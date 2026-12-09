import { useEffect, useState, type CSSProperties } from "react"

// Degradê (mask-image) só no lado da faixa horizontal que ainda tem conteúdo escondido: mostra que dá para arrastar em vez de cortar o
// último item. Devolve `aoMontar` (ref de função: ponha no elemento da faixa), `el` (o elemento, depois de montado), o `style` com a máscara e
// `rola` (true quando há algo para os lados). No PC, clicar e arrastar com o mouse rola a faixa (pedido do Gustavo, 09/12/2026).
export function useSombraRolagem<T extends HTMLElement = HTMLDivElement>() {
  const [el, aoMontar] = useState<T | null>(null)
  const [borda, setBorda] = useState({ esq: false, dir: false })

  useEffect(() => {
    if (!el) return
    const medir = () => {
      const esq = el.scrollLeft > 4
      const dir = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
      setBorda((b) => (b.esq === esq && b.dir === dir ? b : { esq, dir }))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    el.addEventListener("scroll", medir, { passive: true })
    // Mouse: clicar e arrastar rola a faixa (no toque o navegador já faz). Arrastou mais de 4 px: o clique de soltar não vale.
    let inicio: { x: number; rolagem: number } | null = null
    let arrastou = false
    const descer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || el.scrollWidth <= el.clientWidth) return
      inicio = { x: e.clientX, rolagem: el.scrollLeft }
      arrastou = false
    }
    const mover = (e: PointerEvent) => {
      if (!inicio) return
      const dx = e.clientX - inicio.x
      if (!arrastou && Math.abs(dx) < 5) return
      if (!arrastou) {
        arrastou = true
        el.style.scrollSnapType = "none"
        el.style.cursor = "grabbing"
        el.style.userSelect = "none"
      }
      el.scrollLeft = inicio.rolagem - dx
    }
    const soltar = () => {
      if (!inicio) return
      inicio = null
      el.style.scrollSnapType = ""
      el.style.cursor = ""
      el.style.userSelect = ""
    }
    const clicar = (e: MouseEvent) => {
      if (!arrastou) return
      arrastou = false
      e.preventDefault()
      e.stopPropagation()
    }
    el.addEventListener("pointerdown", descer)
    window.addEventListener("pointermove", mover)
    window.addEventListener("pointerup", soltar)
    window.addEventListener("pointercancel", soltar)
    el.addEventListener("click", clicar, true)
    const naoSoltarImagem = (e: DragEvent) => { if (inicio) e.preventDefault() }
    el.addEventListener("dragstart", naoSoltarImagem)
    return () => {
      ro.disconnect()
      el.removeEventListener("scroll", medir)
      el.removeEventListener("pointerdown", descer)
      window.removeEventListener("pointermove", mover)
      window.removeEventListener("pointerup", soltar)
      window.removeEventListener("pointercancel", soltar)
      el.removeEventListener("click", clicar, true)
      el.removeEventListener("dragstart", naoSoltarImagem)
    }
  }, [el])

  const esq = borda.esq ? "transparent 0, #000 28px" : "#000 0, #000 0"
  const dir = borda.dir ? "#000 calc(100% - 28px), transparent 100%" : "#000 100%, #000 100%"
  const mascara = borda.esq || borda.dir ? `linear-gradient(to right, ${esq}, ${dir})` : undefined
  const style: CSSProperties = { maskImage: mascara, WebkitMaskImage: mascara }
  return { aoMontar, el, style, rola: borda.esq || borda.dir }
}
