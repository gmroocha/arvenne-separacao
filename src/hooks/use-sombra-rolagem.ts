import { useEffect, useState, type CSSProperties } from "react"

// Degradê (mask-image) só no lado da faixa horizontal que ainda tem conteúdo escondido: mostra que dá para arrastar em vez de cortar o
// último item. Devolve `aoMontar` (ref de função: ponha no elemento da faixa), `el` (o elemento, depois de montado), o `style` com a máscara e
// `rola` (true quando há algo para os lados).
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
    return () => {
      ro.disconnect()
      el.removeEventListener("scroll", medir)
    }
  }, [el])

  const esq = borda.esq ? "transparent 0, #000 28px" : "#000 0, #000 0"
  const dir = borda.dir ? "#000 calc(100% - 28px), transparent 100%" : "#000 100%, #000 100%"
  const mascara = borda.esq || borda.dir ? `linear-gradient(to right, ${esq}, ${dir})` : undefined
  const style: CSSProperties = { maskImage: mascara, WebkitMaskImage: mascara }
  return { aoMontar, el, style, rola: borda.esq || borda.dir }
}
