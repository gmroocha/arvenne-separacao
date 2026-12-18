---
name: publicar
description: Passo a passo para levar uma mudança do Arvenne Separação para o ar (branch, PR, testes do GitHub, merge), aplicar migration no banco real com cópia antes, e desfazer uma publicação que deu problema. Use sempre antes de push, gh pr create, gh pr merge, supabase db push ou revert.
---

# Como uma mudança vai para o ar

A `main` publica o app sozinha (Cloudflare). Por isso ninguém envia direto para ela (a trava barra).

1. Trabalhe num branch (`mudanca/<assunto-curto>`), com os testes da medida da mudança (seção Testes do CLAUDE.md).
2. **Revise antes de enviar e envie uma vez só:** commit local → `revisor` (só no que precisa de "sim") → correções → push. Cada envio
   novo cancela e recomeça os testes do GitHub. Depois `git push -u origin <branch>` e `gh pr create` (título e descrição em português simples, com as capturas descritas).
3. O GitHub roda "Proteções do app": **testar** e **telas** (3 partes), **todos obrigatórios** desde 10/12/2026: o
   GitHub não deixa entrar sem tudo verde. Teste falhou? Descubra se é o app ou o teste e corrija; nunca enfraqueça o
   teste para passar. Com tudo verde: `gh pr merge --squash --delete-branch` (é a hora em que vai para o ar;
   não peça "sim" para isso). Depois `git checkout main && git pull`.
   - Mudança só em documentação (`.md`, `docs/`) pula os testes sozinha. Só função Edge (`supabase/functions/`), teste de unidade e
     documentação: roda **testar** e pula **telas** (decisão de 18/12/2026). Qualquer outra roda a suíte inteira (decisão de
     10/12/2026: escolher testes "pelo que mudou" deixa passar efeito em outra tela).
   - Leva ~4 min ("testar") e ~8 min ("telas", em paralelo). Para ler falha de teste, filtre o log (✓/✘/Error) ou mande
     um subagente resumir; não traga o log inteiro para a conversa.
4. Se a mudança depende de migration: aplique a migration **antes** do merge (passos abaixo), nunca depois.
5. **Deu problema depois de publicado?** `gh pr list --state merged` → `git revert` do commit do PR num branch novo →
   PR → testes → merge. Explique a quem pediu o que aconteceu. Migration não se desfaz com revert: crie uma migration nova
   que volte o que precisar (com "sim", como toda migration).

## Aplicar migration (banco real)

1. `npm test` completo local.
2. `gh workflow run backup.yml` e `gh run watch` até terminar com sucesso (cópia cifrada do banco, guardada 90 dias no
   GitHub). A trava barra migration sem cópia das últimas 3 horas.
3. `npx supabase db push --remote --dry-run` e mostrar a quem pediu, em português, o que vai mudar.
4. Com o "sim" dele, `npx supabase db push --remote --yes` (a trava pede a segunda confirmação).
5. Conferir no banco com uma leitura (`npx supabase db query --remote --read-only "..."`) e anotar "migration aplicada
   em <data>" no `docs/ESTADO-ATUAL.md`.

## Junto com agentes

O Opus junta os branches dos agentes num branch `mudanca/...`, abre o PR, aplica migration e faz o merge, com o
"sim" de quem pediu só para a migration. Revisão do `revisor` é obrigatória no que precisa de "sim" (lista no CLAUDE.md).
