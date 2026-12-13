---
paths:
  - "**/.git/**"
  - "**/*"
---

<!-- GERADO por sync-rules.js a partir de core/checklists/53-antes-do-push.md — não edite aqui: edite core/ e rode sync-rules. -->

## Checklist — antes do push
- [ ] Há autorização explícita do João para este push/PR/merge (R8).
- [ ] Rodei `/prepush`: fetch+rebase na base, sem segredo/`.env`/caminho pessoal, estático e suíte completa verdes.
- [ ] Revalidei depois de integrar o remoto. Nenhum check pendente ou falho.
- [ ] Sem force push, `reset --hard` ou limpeza de branch compartilhada.
