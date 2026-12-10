#!/usr/bin/env node
// Guarda do projeto: roda ANTES de cada ação do Claude (hook PreToolUse em .claude/settings.json).
// Barra ("deny") ou pede confirmação na tela ("ask") para ações que mexem em dinheiro, banco real, nuvem,
// sistemas externos (Shopify, Bling, Olist, Frenet, Kommo) ou que apagam trabalho. Vale em qualquer modo de
// permissão, inclusive "bypass". O próprio Claude não pode editar esta guarda nem o settings.json.
// Testes: tests/unidade/guarda.test.mjs. Para mudar uma regra: o Gustavo edita à mão e roda os testes.

import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const HORAS_BACKUP = 3

const PROTEGIDOS = /(^|[\s\\/"'=])\.claude[\\/](settings(\.local)?\.json|hooks[\\/])/
const SEGREDOS = /(^|[\s\\/"'=])\.env(\.local|\.[\w-]+\.local)?(\s|$|["'])/
const HOSTS_EXTERNOS =
  /(myshopify\.com|shopify\.com|bling\.com\.br|tiny\.com\.br|olist\.com|frenet\.com\.br|kommo\.com|melhorenvio|correios\.com\.br|supabase\.co|magnific|freepik\.com|cloudflare\.com|workers\.dev)/i

function negar(motivo) {
  return { decisao: "deny", motivo: `🛑 Bloqueado pela guarda do projeto: ${motivo}` }
}
function perguntar(motivo) {
  return { decisao: "ask", motivo: `⚠️ ${motivo}` }
}

/** Divide "cd x && git push; echo ok | cat" em comandos simples. */
function partes(comando) {
  return comando
    .split(/&&|\|\||;|\||\n/)
    .map((p) => p.trim())
    .filter(Boolean)
}

function palavras(parte) {
  return parte.match(/"[^"]*"|'[^']*'|\S+/g)?.map((p) => p.replace(/^["']|["']$/g, "")) ?? []
}

function branchAtual(cwd) {
  try {
    return execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd, encoding: "utf8", timeout: 5000 }).trim()
  } catch {
    return ""
  }
}

function backupRecenteOk() {
  try {
    const saida = execFileSync(
      "gh",
      ["run", "list", "--workflow", "backup.yml", "--status", "success", "--limit", "1", "--json", "createdAt"],
      { encoding: "utf8", timeout: 20000 },
    )
    const [ultimo] = JSON.parse(saida)
    if (!ultimo) return false
    return Date.now() - new Date(ultimo.createdAt).getTime() < HORAS_BACKUP * 3600 * 1000
  } catch {
    return false
  }
}

function analisarGitPush(args, ctx) {
  const resto = args.filter((a) => !a.startsWith("-"))
  const opcoes = args.filter((a) => a.startsWith("-"))
  if (opcoes.some((o) => /^(-f|--force|--force-with-lease.*|--mirror|--delete|-d|--all|--prune)$/.test(o)))
    return negar("push forçado, em massa ou que apaga branch no GitHub. Isso pode destruir trabalho publicado.")
  const refspecs = resto.slice(1)
  if (refspecs.some((r) => r.startsWith(":"))) return negar("push que apaga branch no GitHub.")
  const atual = ctx.branchAtual()
  const destinos = refspecs.length ? refspecs : [atual]
  for (const r of destinos) {
    const destino = (r.includes(":") ? r.split(":")[1] : r).replace(/^\+/, "").replace(/^refs\/heads\//, "")
    if (r.startsWith("+")) return negar("push forçado (+).")
    if (destino === "main" || destino === "master" || (destino === "HEAD" && (atual === "main" || atual === "master")))
      return negar(
        "push direto na main. A main publica o app na hora. Envie um branch, abra um PR e espere os testes do GitHub ficarem verdes (veja 'Como uma mudança vai para o ar' no CLAUDE.md).",
      )
  }
  return null
}

function analisarSupabase(args, ctx) {
  const s = args.join(" ")
  const remoto = /--remote|--linked|--db-url|--project-ref/.test(s)
  if (/^secrets\b/.test(s) && !/^secrets\s+list\b/.test(s))
    return negar("segredos (chaves de API) só são gravados à mão no painel do Supabase, nunca pelo Claude.")
  if (/^db\s+reset\b/.test(s)) return negar("'db reset' apaga o banco inteiro.")
  if (/^migration\s+(repair|squash)\b/.test(s))
    return negar("'migration repair/squash' reescreve o histórico de migrations do banco real. Só com o Gustavo.")
  if (/^(config\s+push|projects\s+delete|branches\s+delete|orgs\b|storage\s+(rm|mv|cp))/.test(s))
    return negar("comando que altera a configuração, os arquivos ou a existência do projeto Supabase.")
  if (/^db\s+push\b/.test(s)) {
    if (/--dry-run/.test(s)) return null
    if (!ctx.backupRecenteOk())
      return negar(
        `aplicar migration exige uma cópia do banco feita nas últimas ${HORAS_BACKUP} horas. Rode 'gh workflow run backup.yml', espere terminar com sucesso ('gh run watch') e tente de novo.`,
      )
    return perguntar(
      "VAI MUDAR O BANCO REAL (pedidos, dinheiro, permissões). Cópia do banco recente: OK. Só aprove se o Claude já explicou a mudança, o teste (--dry-run) passou e você disse 'sim' na conversa.",
    )
  }
  if (/^db\s+query\b/.test(s) && remoto && !/--read-only/.test(s))
    return perguntar("comando que pode GRAVAR no banco real. Só aprove se o Claude explicou exatamente o que muda.")
  if (/^db\s+(dump|pull|diff|lint)\b/.test(s)) return null
  if (/^functions\s+(deploy|delete)\b/.test(s))
    return perguntar(
      "publica ou apaga uma função do servidor (as que falam com Shopify, Bling, Olist). Só aprove se os testes passaram e você disse 'sim'.",
    )
  return null
}

function analisarGh(args) {
  const s = args.join(" ")
  if (/^pr\s+merge\b/.test(s)) {
    if (/--admin/.test(s)) return negar("'--admin' pula os testes obrigatórios do GitHub.")
    return perguntar(
      "VAI PUBLICAR NO APP que a equipe usa. Só aprove se o PR está com os testes verdes e você viu as capturas.",
    )
  }
  if (/^(repo\s+(delete|edit|rename|archive)|secret\b|variable\b|ruleset\b|workflow\s+(disable|enable)|release\s+delete)/.test(s))
    return negar("altera a configuração do repositório, regras de proteção ou segredos do GitHub.")
  if (/^api\b/.test(s)) {
    if (/protection|rulesets|collaborators|\/hooks|\/keys|secrets/.test(s))
      return negar("mexe em proteção, acessos, chaves ou segredos do repositório.")
    if (/(-X|--method)\s*(POST|PUT|PATCH|DELETE)|\s-f\s|\s-F\s|--field|--raw-field|--input/i.test(` ${s} `))
      return perguntar("escrita na API do GitHub.")
  }
  return null
}

function analisarRede(parte) {
  if (!/\b(curl|wget|http|https|xh|Invoke-WebRequest|fetch\()/.test(parte) && !/node\s+-e/.test(parte)) return null
  if (!HOSTS_EXTERNOS.test(parte)) return null
  const escrita = /(-X\s*(POST|PUT|PATCH|DELETE)|--request\s*(POST|PUT|PATCH|DELETE)|\s-d\s|--data|--json|-F\s|--form|method:\s*["'](POST|PUT|PATCH|DELETE))/i
  if (escrita.test(parte))
    return negar(
      "escrita direta num sistema externo (Shopify, Bling, Olist, Frenet, Kommo, Supabase...). Isso pode criar pedido, mudar produto ou preço de verdade. Faça pelo app, com o login de alguém.",
    )
  return perguntar("chamada direta a um sistema externo da empresa. Só leitura? Confira antes de aprovar.")
}

function analisarParte(parte, ctx) {
  const w = palavras(parte)
  if (!w.length) return null

  // Travas e segredos
  if (PROTEGIDOS.test(parte) && /(>|\b(sed\s+-i|rm|mv|cp|tee|chmod|truncate|perl\s+-i|git\s+(checkout|restore|rm|mv))\b)/.test(parte))
    return negar("as travas de segurança (.claude/settings.json e .claude/hooks) só são alteradas pelo Gustavo, à mão.")
  if (SEGREDOS.test(` ${parte} `) && !/\.env\.example/.test(parte) && /\b(cat|less|more|head|tail|grep|rg|sed|awk|cp|mv|source|\.|bat|type|strings|base64|xxd|od|nl|cut|sort)\b/.test(parte))
    return negar("arquivos .env guardam chaves de acesso e não podem ser lidos ou copiados pelo Claude.")

  // Deploy só pelo caminho oficial (main + CI)
  if (/\bwrangler\s+(deploy|publish|secret|delete|rollback|versions|kv|r2|d1|pages)\b/.test(parte))
    return negar("o app só é publicado pelo GitHub (PR aprovado com testes verdes), nunca direto pelo wrangler.")

  // git
  const iGit = w.indexOf("git")
  if (iGit >= 0) {
    let i = iGit + 1
    while (w[i] && w[i].startsWith("-")) i += w[i] === "-C" || w[i] === "-c" ? 2 : 1
    const sub = w[i]
    const args = w.slice(i + 1)
    if (sub === "push") {
      const r = analisarGitPush(args, ctx)
      if (r) return r
    }
    if (sub === "reset" && args.includes("--hard")) return perguntar("'git reset --hard' descarta mudanças sem volta.")
    if (sub === "clean" && args.some((a) => /^-\w*f/.test(a))) return perguntar("'git clean' apaga arquivos sem volta.")
    if (sub === "branch" && args.some((a) => a === "-D" || a === "--delete")) return perguntar("apaga um branch local.")
    if ((sub === "checkout" || sub === "restore") && args.includes("."))
      return perguntar("descarta mudanças ainda não salvas em commit.")
    if (sub === "stash" && (args[0] === "drop" || args[0] === "clear")) return perguntar("apaga mudanças guardadas no stash.")
    if (sub === "filter-branch" || sub === "filter-repo") return negar("reescreve o histórico do repositório.")
    if (sub === "remote" && ["set-url", "remove", "rm", "add"].includes(args[0]))
      return negar("altera para onde o código é enviado.")
  }

  // supabase (npx supabase ..., supabase ...)
  const iSb = w.findIndex((p) => p === "supabase" || /[\\/]supabase$/.test(p))
  if (iSb >= 0) {
    const r = analisarSupabase(w.slice(iSb + 1), ctx)
    if (r) return r
  }

  // psql direto no banco real
  if (/\bpsql\b/.test(parte) && /(supabase\.(co|com)|pooler|postgres(ql)?:\/\/)/.test(parte))
    return perguntar("conexão direta ao banco real, que pode gravar. Só aprove se o Claude explicou o que vai rodar.")

  // gh
  const iGh = w.indexOf("gh")
  if (iGh >= 0) {
    const r = analisarGh(w.slice(iGh + 1))
    if (r) return r
  }

  // rede
  const rede = analisarRede(parte)
  if (rede) return rede

  // rm -rf fora das pastas descartáveis
  if (w[0] === "rm" || w.includes("rm")) {
    const iRm = w.indexOf("rm")
    const args = w.slice(iRm + 1)
    const recursivo = args.some((a) => /^-\w*[rR]/.test(a) || a === "--recursive")
    const alvos = args.filter((a) => !a.startsWith("-"))
    const descartavel = /^(\.\/)?(capturas|test-results|playwright-report|dist|node_modules|\.claude\/worktrees|\/tmp)(\/|$)/
    if (recursivo && alvos.some((a) => !descartavel.test(a) && !a.includes("/tmp/claude")))
      return perguntar(`apaga pastas inteiras (${alvos.join(", ")}).`)
  }
  return null
}

const GRAVIDADE = { deny: 2, ask: 1 }

export function avaliar(entrada, ctx = {}) {
  const contexto = {
    branchAtual: ctx.branchAtual ?? (() => branchAtual(entrada.cwd)),
    backupRecenteOk: ctx.backupRecenteOk ?? backupRecenteOk,
  }
  const ferramenta = entrada.tool_name ?? ""
  const input = entrada.tool_input ?? {}

  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(ferramenta)) {
    const alvo = input.file_path ?? input.notebook_path ?? ""
    if (PROTEGIDOS.test(alvo))
      return negar("as travas de segurança (.claude/settings.json e .claude/hooks) só são alteradas pelo Gustavo, à mão.")
    if (SEGREDOS.test(` ${alvo} `) && !alvo.endsWith(".env.example"))
      return negar("arquivos .env guardam chaves de acesso: quem grava é uma pessoa, à mão.")
    return null
  }
  if (ferramenta === "Read") {
    const alvo = input.file_path ?? ""
    if (SEGREDOS.test(` ${alvo} `) && !alvo.endsWith(".env.example"))
      return negar("arquivos .env guardam chaves de acesso e não podem ser lidos pelo Claude.")
    return null
  }
  if (ferramenta.startsWith("mcp__")) {
    const sistema = /(supabase|shopify|bling|olist|tiny|kommo|frenet|cloudflare|github|stripe|postgres)/i.test(ferramenta)
    const escreve = /(apply_migration|execute_sql|deploy|delete|drop|reset|create|update|pause|restore|refund|cancel|merge|push|write|set_)/i
    if (/(apply_migration|execute_sql)/i.test(ferramenta) || (sistema && escreve.test(ferramenta)))
      return perguntar(`a ferramenta ${ferramenta} pode alterar um sistema real. Só aprove se o Claude explicou o que vai mudar.`)
    return null
  }
  if (ferramenta !== "Bash") return null

  let pior = null
  for (const parte of partes(input.command ?? "")) {
    const r = analisarParte(parte, contexto)
    if (r && (!pior || GRAVIDADE[r.decisao] > GRAVIDADE[pior.decisao])) pior = r
  }
  return pior
}

async function principal() {
  let bruto = ""
  for await (const pedaco of process.stdin) bruto += pedaco
  let entrada
  try {
    entrada = JSON.parse(bruto)
  } catch {
    return
  }
  const r = avaliar(entrada)
  if (!r) return
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: r.decisao, permissionDecisionReason: r.motivo },
    }),
  )
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) principal()
