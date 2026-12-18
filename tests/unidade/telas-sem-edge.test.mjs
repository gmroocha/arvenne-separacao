import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

// O GitHub pula os testes de tela quando a mudança é só em função Edge ou teste de unidade (.github/workflows/testes.yml).
// Isso só é seguro enquanto o app, os testes de tela e o simulador não usam código dessas pastas.
const arquivos = (pasta) => readdirSync(pasta, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && /\.(m?[jt]sx?)$/.test(d.name)).map((d) => join(d.parentPath, d.name))
const USA = /(?:from\s*|import\s*\(?\s*|require\s*\(\s*|readFile(?:Sync)?\s*\(\s*)["'`][^"'`]*(?:supabase\/functions|tests\/unidade|\/unidade\/)/

test('app, testes de tela e simulador não importam função Edge nem teste de unidade', () => {
  const lista = [...arquivos('src'), ...arquivos('tests/e2e'), ...arquivos('scripts')]
  expect(lista.length).toBeGreaterThan(100)
  expect(lista.filter((a) => USA.test(readFileSync(a, 'utf8')))).toEqual([])
})
test('a conferência pega um import de verdade', () => {
  expect(USA.test('import { x } from "../../supabase/functions/_shared/bling.ts"')).toBe(true)
})
