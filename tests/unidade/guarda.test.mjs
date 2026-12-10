import { describe, expect, it } from "vitest"
import { avaliar } from "../../.claude/hooks/guarda.mjs"

const ctx = (branch = "mudanca/x", backup = true) => ({ branchAtual: () => branch, backupRecenteOk: () => backup })
const bash = (command, c = ctx()) => avaliar({ tool_name: "Bash", tool_input: { command } }, c)?.decisao ?? "livre"
const arq = (tool_name, file_path) => avaliar({ tool_name, tool_input: { file_path } }, ctx())?.decisao ?? "livre"

describe("guarda do projeto", () => {
  it("deixa passar o trabalho do dia a dia", () => {
    for (const c of [
      "npm run test:rapido",
      "git status && git diff",
      "git commit -m 'feat: x'",
      "git push -u origin mudanca/botao",
      "npx supabase db push --remote --dry-run",
      "npx supabase db query --remote --read-only \"select 1\"",
      "gh pr create --title x --body y",
      "gh pr checks 12",
      "gh workflow run backup.yml",
      "rm -rf capturas/antigas",
      "cat .env.example",
    ])
      expect(bash(c), c).toBe("livre")
  })

  it("barra push na main, forçado ou que apaga branch", () => {
    expect(bash("git push origin main")).toBe("deny")
    expect(bash("git push", ctx("main"))).toBe("deny")
    expect(bash("git push origin HEAD", ctx("main"))).toBe("deny")
    expect(bash("cd /x && git push origin HEAD:main")).toBe("deny")
    expect(bash("git push --force origin mudanca/x")).toBe("deny")
    expect(bash("git push origin +mudanca/x")).toBe("deny")
    expect(bash("git push origin :mudanca/x")).toBe("deny")
    expect(bash("git -C /repo push origin refs/heads/main")).toBe("deny")
  })

  it("migration no banco real: exige cópia recente e pede confirmação", () => {
    expect(bash("npx supabase db push --remote --yes", ctx("x", false))).toBe("deny")
    expect(bash("npx supabase db push --remote --yes", ctx("x", true))).toBe("ask")
    expect(bash("npx supabase db reset --linked")).toBe("deny")
    expect(bash("npx supabase migration repair --status applied 1")).toBe("deny")
    expect(bash("npx supabase secrets set X=1")).toBe("deny")
    expect(bash("npx supabase db query --remote \"update pedidos set status='x'\"")).toBe("ask")
    expect(bash("npx supabase functions deploy bling")).toBe("ask")
  })

  it("publicação e GitHub", () => {
    expect(bash("gh pr merge 12 --squash")).toBe("ask")
    expect(bash("gh pr merge 12 --admin --squash")).toBe("deny")
    expect(bash("gh api -X DELETE repos/a/b/branches/main/protection")).toBe("deny")
    expect(bash("gh secret set X")).toBe("deny")
    expect(bash("npx wrangler deploy")).toBe("deny")
    expect(bash("npx wrangler secret put X")).toBe("deny")
    // texto que só cita o arquivo de configuração não é publicação
    expect(bash("echo 'o wrangler.jsonc define o deploy do Cloudflare'")).toBe("livre")
  })

  it("sistemas externos: escrita barrada, leitura pergunta", () => {
    expect(bash("curl -X POST https://loja.myshopify.com/admin/api/orders.json -d '{}'")).toBe("deny")
    expect(bash("curl https://api.bling.com.br/Api/v3/produtos")).toBe("ask")
    expect(bash("curl --data 'token=x' https://api.tiny.com.br/api2/produto.incluir.php")).toBe("deny")
  })

  it("segredos e as próprias travas", () => {
    expect(bash("cat .env.local")).toBe("deny")
    expect(arq("Read", "/p/.env.local")).toBe("deny")
    expect(arq("Read", "/p/.env.example")).toBe("livre")
    expect(arq("Edit", "/p/.claude/settings.json")).toBe("deny")
    expect(arq("Write", "/p/.claude/hooks/guarda.mjs")).toBe("deny")
    expect(bash("sed -i 's/deny/ask/' .claude/hooks/guarda.mjs")).toBe("deny")
    expect(arq("Edit", "/p/src/App.tsx")).toBe("livre")
  })

  it("apagar trabalho pede confirmação", () => {
    expect(bash("git reset --hard origin/main")).toBe("ask")
    expect(bash("rm -rf src")).toBe("ask")
    expect(bash("git checkout -- .")).toBe("ask")
  })

  it("ferramentas MCP de banco pedem confirmação; as do app não", () => {
    const mcp = (n) => avaliar({ tool_name: n, tool_input: {} }, ctx())?.decisao ?? "livre"
    expect(mcp("mcp__supabase__apply_migration")).toBe("ask")
    expect(mcp("mcp__supabase__execute_sql")).toBe("ask")
    expect(mcp("mcp__ccd_turn__update_plan")).toBe("livre")
    expect(mcp("mcp__supabase__list_tables")).toBe("livre")
  })
})
