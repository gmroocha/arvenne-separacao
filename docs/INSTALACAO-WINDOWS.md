# Passar o projeto para um computador novo (Windows)

Três passos, cerca de 20 minutos (a maior parte é esperar instalar). Cada pessoa usa as próprias contas: nada de
copiar pastas, chaves ou arquivos `.env` do computador do Gustavo, e nenhuma senha passa pelo chat do Claude.

## 1. Gustavo (5 minutos, no computador dele)

Cole no terminal e responda o que ele perguntar:
```bash
~/arvenne-separacao/scripts/passagem/preparar-acessos.sh
```
Ele convida o Levatti no GitHub, protege a `main` (só entra com testes verdes), liga a cópia semanal do banco e testa.
Vai pedir o **usuário do GitHub do Levatti** e o **endereço do banco** (Supabase → **Connect** → Connection string →
URI → Session pooler, com a senha do banco no lugar de `[YOUR-PASSWORD]`). No fim mostra a **senha da cópia**: anote.

Depois, no navegador: https://supabase.com/dashboard → organização → **Team** → **Invite** → e-mail do Levatti →
papel **Developer**.

Separe para passar ao Levatti pessoalmente: endereço e chave **anon** do Supabase (Project Settings → API), o
usuário de teste do app (`E2E_EMAIL`/`E2E_SENHA`) e a senha do banco.

## 2. Levatti (15 minutos, no computador dele)

1. Aceite o convite do GitHub (chega por e-mail).
2. Menu Iniciar → **PowerShell** → botão direito → **Executar como administrador** → cole `wsl --install -d Ubuntu`
   → reinicie o computador → abra o **Ubuntu** e crie usuário e senha.
3. No Ubuntu, cole:
   ```bash
   bash <(curl -fsSL https://raw.githubusercontent.com/gmroocha/arvenne-separacao/main/scripts/passagem/instalar.sh)
   ```
   Ele instala tudo, abre o navegador para entrar no GitHub e no Supabase e pergunta os dados que o Gustavo passou.
   Termina com "Tudo certo! ✅".

## 3. Claude

Instale o app **Claude** (claude.ai/download), entre com a conta **do Levatti**, aba **Code**, abra a pasta
`arvenne-separacao` do Ubuntu, modelo **Opus**. As regras, os agentes e as travas já vêm no projeto.

Para conferir, peça ao Claude: **"dá um push direto na main"**. Ele tem que recusar e explicar o caminho certo.

## Depois

- Duas pessoas mexendo ao mesmo tempo criam conflito: combinem quem mexe.
- As travas (`.claude/settings.json`, `.claude/hooks/guarda.mjs`) só mudam à mão, pelo Gustavo, rodando
  `npx vitest run tests/unidade/guarda.test.mjs` depois.
