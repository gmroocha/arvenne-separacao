#!/usr/bin/env bash
# Roda UMA VEZ no computador do Gustavo (dono das contas). Dá ao Levatti acesso ao código, protege a main e liga
# a cópia semanal do banco. Tudo pelo terminal; o único passo no navegador é o convite do Supabase, no fim.
set -euo pipefail
REPO="gmroocha/arvenne-separacao"
cd "$(dirname "$0")/../.."

echo "== 1/5 Ajuste da trava de segurança =="
python3 - <<'PY'
from pathlib import Path
p = Path(".claude/hooks/guarda.mjs"); s = p.read_text()
antes = r"""if (/\bwrangler\b/.test(parte) && /\b(deploy|publish|secret|delete|rollback|versions\s+deploy|kv|r2|d1)\b/.test(parte))"""
depois = r"""if (/\bwrangler\s+(deploy|publish|secret|delete|rollback|versions|kv|r2|d1|pages)\b/.test(parte))"""
if depois not in s:
    assert antes in s, "trecho da trava não encontrado"
    p.write_text(s.replace(antes, depois))
print("ok")
PY

echo
echo "== 2/5 Levatti no GitHub =="
read -rp "Usuário do GitHub do Levatti (ex.: levatti123): " USUARIO
gh api -X PUT "repos/$REPO/collaborators/$USUARIO" -f permission=push >/dev/null
echo "Convite enviado. Ele aceita pelo e-mail do GitHub ou em https://github.com/$REPO/invitations"

echo
echo "== 3/5 Proteção da main (só entra com testes verdes) =="
gh api -X PUT "repos/$REPO/branches/main/protection" --input - >/dev/null <<'JSON'
{
  "required_status_checks": { "strict": false, "contexts": ["testar"] },
  "enforce_admins": false,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null
}
JSON
echo "ok"

echo
echo "== 4/5 Cópia semanal do banco =="
echo "Cole o endereço do banco (Supabase → Connect → Connection string → URI → Session pooler,"
echo "com a senha do banco no lugar de [YOUR-PASSWORD]). Não aparece na tela ao colar; aperte Enter."
gh secret set SUPABASE_DB_URL --repo "$REPO"
SENHA="$(openssl rand -base64 24)"
gh secret set BACKUP_SENHA --repo "$REPO" --body "$SENHA"
echo
echo "  >>> SENHA DA CÓPIA DO BANCO: $SENHA"
echo "  >>> Anote num lugar seguro (sem ela a cópia não abre) e passe ao Levatti pessoalmente."
echo

echo "== 5/5 Testando a cópia (uns 2 minutos) =="
gh workflow run backup.yml --repo "$REPO"
sleep 8
ID="$(gh run list --repo "$REPO" --workflow backup.yml --limit 1 --json databaseId -q '.[0].databaseId')"
gh run watch "$ID" --repo "$REPO" --exit-status && echo "Cópia OK." || echo "A cópia FALHOU: mostre esta tela ao Claude."

echo
echo "Falta só 1 passo no navegador: https://supabase.com/dashboard → sua organização → Team → Invite"
echo "→ e-mail do Levatti → papel Developer."
