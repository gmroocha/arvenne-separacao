// scripts/passagem/preparar-acessos.sh pode rodar de novo sem enfraquecer a proteção da main nem trocar a senha da cópia.
// Roda uma cópia do script numa pasta temporária com um "gh" de mentira: nada chega ao GitHub.
import { spawnSync } from "node:child_process"
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test } from "vitest"

const pastas = []
afterEach(() => {
  while (pastas.length) rmSync(pastas.pop(), { recursive: true, force: true })
})

function rodar({ segredos = [], listaFalha = false, env = {} } = {}) {
  const pasta = mkdtempSync(join(tmpdir(), "preparar-acessos-"))
  pastas.push(pasta)
  for (const p of ["scripts/passagem", ".claude/hooks", "bin"]) mkdirSync(join(pasta, p), { recursive: true })
  copyFileSync("scripts/passagem/preparar-acessos.sh", join(pasta, "scripts/passagem/preparar-acessos.sh"))
  copyFileSync(".claude/hooks/guarda.mjs", join(pasta, ".claude/hooks/guarda.mjs"))
  const falso = (nome, corpo) => {
    writeFileSync(join(pasta, "bin", nome), `#!/usr/bin/env bash\n${corpo}\n`)
    chmodSync(join(pasta, "bin", nome), 0o755)
  }
  falso("sleep", "exit 0")
  falso(
    "gh",
    `echo "$*" >> "${pasta}/chamadas.txt"
case "$*" in
  *protection*) cat > "${pasta}/protecao.json" ;;
  "secret list"*) ${listaFalha ? "exit 1" : `printf '%s\\n' ${segredos.join(" ")}`} ;;
  "run list"*) echo 1 ;;
esac`,
  )
  const r = spawnSync("bash", [join(pasta, "scripts/passagem/preparar-acessos.sh")], {
    input: "pessoa-teste\n",
    encoding: "utf8",
    env: { ...process.env, TROCAR_SEGREDOS: "", ...env, PATH: `${join(pasta, "bin")}:${process.env.PATH}` },
  })
  return {
    codigo: r.status,
    saida: r.stdout,
    gravados: readFileSync(join(pasta, "chamadas.txt"), "utf8")
      .split("\n")
      .filter((l) => l.startsWith("secret set"))
      .map((l) => l.split(" ")[2]),
    protecao: JSON.parse(readFileSync(join(pasta, "protecao.json"), "utf8")),
  }
}

const OS_DOIS = ["SUPABASE_DB_URL", "BACKUP_SENHA"]

test("os testes obrigatórios são os do GitHub: testar e as 3 partes de telas", () => {
  const { codigo, protecao } = rodar({ segredos: OS_DOIS })
  expect(codigo).toBe(0)
  expect(protecao.required_status_checks.contexts).toEqual([
    "testar",
    "telas (parte 1 de 3)",
    "telas (parte 2 de 3)",
    "telas (parte 3 de 3)",
  ])
})

test("rodar de novo não troca os segredos da cópia", () => {
  const { codigo, gravados, saida } = rodar({ segredos: OS_DOIS })
  expect(codigo).toBe(0)
  expect(gravados).toEqual([])
  expect(saida).not.toContain("SENHA DA CÓPIA DO BANCO:")
})

test("na primeira vez, ou com TROCAR_SEGREDOS=1, grava os dois", () => {
  expect(rodar().gravados).toEqual(OS_DOIS)
  expect(rodar({ segredos: OS_DOIS, env: { TROCAR_SEGREDOS: "1" } }).gravados).toEqual(OS_DOIS)
})

test("se o GitHub não lista os segredos, para sem gravar nada", () => {
  const { codigo, gravados } = rodar({ segredos: OS_DOIS, listaFalha: true })
  expect(codigo).not.toBe(0)
  expect(gravados).toEqual([])
})
