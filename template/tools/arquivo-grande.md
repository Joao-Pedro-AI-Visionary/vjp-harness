# Arquivo grande (R10): detalhe

Regra resumida em `core/30-execucao.md`, R10. Este arquivo tem o detalhe e o uso do verificador.

## Limite
- Arquivo de código tem no máximo **1500 linhas**. Passou disso, divida por responsabilidade antes de acrescentar mais.
- Nenhum agente lê inteiro um arquivo com mais de 1500 linhas ou 100 KB (código, HTML, JSON, log). Procure com `rg -n` e leia só o intervalo com offset e limit.
- Saída montada (HTML final, bundle, relatório gerado) se edita na fonte e se confere por `rg`, hash ou print. Nunca se abre inteira.
- O spec de delegação diz o arquivo e o intervalo que o executor pode ler.

## Legado
- Arquivo antigo já acima do limite entra em `.harness/arquivo-grande-legado.txt`, um caminho por linha (linhas com `#` e vazias são ignoradas).
- Um arquivo do legado pode existir acima do limite, mas não pode crescer: o verificador compara com `origin/main`.

## Verificador

```bash
node .harness/tools/arquivo-grande.js                    # base origin/main, limite 1500
node .harness/tools/arquivo-grande.js --base origin/main --limite 1500 --legado .harness/arquivo-grande-legado.txt
```

- Confere só arquivos novos (`A`) ou alterados (`M`) em `<base>...HEAD`, com extensão de código. Ignora `.md`, `node_modules/`, `dist/`, `build/`, `vendor/`, `.min.`, `*.lock` e `*-lock.json`.
- Conta linhas no HEAD. Acima do limite e fora do legado: `BLOQUEADO <caminho>: <n> linhas (limite <limite>)`.
- No legado acima do limite: `BLOQUEADO <caminho>: legado cresceu de <a> para <b> linhas` se cresceu em relação à base.
- Saída: `OK arquivo-grande: <k> arquivos conferidos` com código 0; código 1 se houver qualquer BLOQUEADO; código 2 para erro de uso.
