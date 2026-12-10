import { expect, test } from 'vitest'
import { criarListaFotos } from '../../src/lib/listaFotos'

// Três fotos sobem juntas e terminam quase ao mesmo tempo. A tela de fora devolve as listas com atraso de um desenho.
// Antes, a lista velha devolvida substituía a nova: a foto 1, já enviada, voltava a "Enviando" e ficava presa
// (cadastro-v3 "pingente 7 pedras" falhava assim no GitHub, que é mais lento).
type F = { n: number; enviando: boolean } | null
const enviando = (n: number): F => ({ n, enviando: true })
const pronta = (n: number): F => ({ n, enviando: false })

test('eco atrasado de uma lista nossa não desfaz um envio que já terminou', () => {
  const lista = criarListaFotos<F>([null, null, null])
  lista.trocar(0, enviando(0))
  lista.trocar(1, enviando(1))
  const comTres = lista.trocar(2, enviando(2))
  lista.receber(comTres)
  const fotoUmPronta = lista.trocar(0, pronta(0))
  lista.trocar(1, pronta(1))
  lista.receber(fotoUmPronta) // desenho atrasado: ainda não tem a foto 2 pronta
  const final = lista.trocar(2, pronta(2))
  expect(final).toEqual([pronta(0), pronta(1), pronta(2)])
})

test('lista que vem de fora (rascunho, "Usar as de ...") substitui a nossa', () => {
  const lista = criarListaFotos<F>([null, null, null])
  lista.trocar(0, pronta(0))
  const vazia: F[] = [null, null, null]
  lista.receber(vazia)
  expect(lista.atual()).toBe(vazia)
  expect(lista.trocar(1, pronta(1))).toEqual([null, pronta(1), null])
})
