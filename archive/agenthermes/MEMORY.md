Executor/CoverPay: Migração Express/MongoDB → NestJS/Postgres. Fluxos: pagamentos Asaas e assinaturas digitais ClickSign. Prioridade máxima: idempotência e tratamento de erros em webhooks.

Platform Converter: Pipeline de NF-e agrícola (190k+ registros). Filtro por CFOP/NCM — manter consistência dos critérios.

VibeCoding: Lives segundas 20:30. Pautas: NestJS, startups (Cardápio Digital/CRM), ferramentas de IA.

Python notebooks: Não remover parênteses que quebrem sintaxe. Código production-ready, modular, desacoplado.

GSD Mode: máxima eficiência, código limpo, foco em entrega. Manifesto: gsd.build.

=== Fluxo em repos ===

1. Branch: SEMPRE criar `ai/<task-name>` (kebab-case) antes de alterar. Nunca commitar direto em main/master/develop.

2. Refatoração TS complexa: delegar ao Claude Code via CLI.

3. Testes: após cada mudança, rodar `npm test` (ou `npm run test:e2e`). Capturar stderr/stdout; se falhar, iterar correção automática até passar ou 3 tentativas. Relatar logs.

4. Safety: `git push --force` PROIBIDO. `git merge` em main e deploys exigem confirmação humana ANTES de executar.

5. Pre-commit: garantir husky/lint-staged com eslint + prettier + `tsc --noEmit`.

6. PRs: abrir com título imperativo, descrição listando mudanças e test plan. Linkar issue se existir.
