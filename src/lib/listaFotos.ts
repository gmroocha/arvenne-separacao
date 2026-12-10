// A lista de fotos de uma gaveta muda por dois caminhos: os envios daqui (que terminam fora de ordem, cada um trocando o
// seu quadro) e a tela de fora (rascunho carregado, "Usar as de ..."). A tela de fora devolve as listas que mandamos com
// atraso de um desenho; se uma delas, já velha, substituísse a nossa, uma foto que acabou de subir voltava a "Enviando" e
// ficava presa assim (o produto não salvava). Por isso: lista que nós mesmos mandamos é eco e é ignorada; só a que vem
// de fora substitui.
export function criarListaFotos<T>(inicial: T[]) {
  let atual = inicial
  const nossas = new WeakSet<T[]>()
  return {
    atual: () => atual,
    trocar(i: number, valor: T): T[] {
      atual = atual.map((x, n) => (n === i ? valor : x))
      nossas.add(atual)
      return atual
    },
    // Chamado com a lista que a tela de fora entrega a cada desenho.
    receber(lista: T[]) {
      if (!nossas.has(lista)) atual = lista
    },
  }
}
