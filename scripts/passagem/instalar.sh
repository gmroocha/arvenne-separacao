#!/usr/bin/env bash
# Instala o projeto num computador novo (Ubuntu dentro do Windows). O Levatti roda com:
#   bash <(curl -fsSL https://raw.githubusercontent.com/gmroocha/arvenne-separacao/main/scripts/passagem/instalar.sh)
# Pede a senha do Ubuntu (instalar programas), abre o navegador para entrar no GitHub e no Supabase, e pergunta
# os dados de acesso, que ficam só neste computador (.env.local). Pode rodar de novo sem problema.
set -euo pipefail
PASTA="$HOME/arvenne-separacao"

echo "== 1/6 Programas básicos (pede a senha do Ubuntu) =="
sudo apt-get update -qq
sudo apt-get install -y -qq git curl unzip build-essential wget openssl >/dev/null

echo "== 2/6 Node 24 =="
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] || curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash >/dev/null
# shellcheck disable=SC1091
. "$NVM_DIR/nvm.sh"
nvm install 24 >/dev/null && nvm alias default 24 >/dev/null

echo "== 3/6 GitHub =="
if ! command -v gh >/dev/null; then
  sudo mkdir -p -m 755 /etc/apt/keyrings
  wget -qO- https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo tee /etc/apt/keyrings/githubcli-archive-keyring.gpg >/dev/null
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list >/dev/null
  sudo apt-get update -qq && sudo apt-get install -y -qq gh >/dev/null
fi
gh auth status >/dev/null 2>&1 || gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git
if [ -z "$(git config --global user.name || true)" ]; then
  read -rp "Seu nome (aparece nas mudanças): " NOME
  read -rp "Seu e-mail do GitHub: " EMAIL
  git config --global user.name "$NOME"
  git config --global user.email "$EMAIL"
fi

echo "== 4/6 Baixando o projeto (alguns minutos) =="
[ -d "$PASTA/.git" ] || gh repo clone gmroocha/arvenne-separacao "$PASTA"
cd "$PASTA"
git checkout -q main && git pull -q
npm ci --silent
npx playwright install --with-deps chromium >/dev/null

echo "== 5/6 Dados de acesso (ficam só neste computador) =="
if [ ! -f .env.local ]; then
  echo "Peça ao Gustavo estes 4 dados. O que você colar não aparece na tela."
  read -rp "Endereço do Supabase (https://....supabase.co): " URL
  read -rsp "Chave anon do Supabase: " ANON; echo
  read -rp "E-mail do usuário de teste do app: " E2E_EMAIL
  read -rsp "Senha do usuário de teste do app: " E2E_SENHA; echo
  umask 077
  printf 'VITE_SUPABASE_URL=%s\nVITE_SUPABASE_ANON_KEY=%s\nE2E_EMAIL=%s\nE2E_SENHA=%s\n' "$URL" "$ANON" "$E2E_EMAIL" "$E2E_SENHA" > .env.local
fi

echo "== 6/6 Ligando ao banco (abre o navegador; depois pede a senha do banco) =="
REF="$(grep '^VITE_SUPABASE_URL=' .env.local | sed -E 's#.*https://([^.]+)\.supabase\.co.*#\1#')"
npx supabase login
npx supabase link --project-ref "$REF"

echo
echo "Conferindo..."
npm run verificar >/dev/null 2>&1 && echo "Tudo certo! ✅" || echo "A conferência falhou: abra o Claude nesta pasta e peça ajuda."
echo
echo "Último passo: app Claude → aba Code → abrir a pasta $PASTA (modelo Opus)."
