'use strict';
// node --test guarda-gate.test.js — tabela de aceite da spec prepush-rigido §5.6
const test = require('node:test');
const assert = require('node:assert');
const { avaliar } = require('./guarda-gate');

const BACKEND = 'C:/Users/JPDEV/Projects/CoverPay-Backend';
const OUTRO = 'C:/Users/JPDEV/Projects/executor-antigo';
const REPOS = {
  [BACKEND]: { url: 'https://github.com/CoverpayApp/CoverPay-Backend.git', branch: 'feat-x' },
  'C:/Users/JPDEV/Projects/na-homol': { url: 'https://github.com/CoverpayApp/CoverPay-Backend.git', branch: 'homol' },
  [OUTRO]: { url: 'https://github.com/Joao-Pedro-AI-Visionary/executor.git', branch: 'main' },
  '/home/jpdev/obsidian-vault': { url: 'git@github.com:Joao-Pedro-AI-Visionary/obsidian-vault.git', branch: 'main' },
};
const deps = {
  plataforma: 'win32',
  remoteUrl: (dir) => (REPOS[dir] || {}).url || '',
  branchAtual: (dir) => (REPOS[dir] || {}).branch || '',
  lerArquivo: () => '{"hooks":{"PreToolUse":[{"hooks":[{"command":"node guarda-gate.js"}]}]}}',
  // como na máquina do JP depois do reinstall com PREPUSH_ORGS_PROTEGIDAS=CoverpayApp
  orgsProtegidas: () => ['CoverpayApp'],
};
const bash = (command, cwd = BACKEND) => ({ tool_name: 'Bash', tool_input: { command }, cwd });
const ps = (command, cwd = BACKEND) => ({ tool_name: 'PowerShell', tool_input: { command }, cwd });
const arq = (tool_name, tool_input) => ({ tool_name, tool_input, cwd: BACKEND });

const BLOQUEIA = [
  ['push --no-verify', bash('git push --no-verify origin feat-x'), 'no-verify'],
  ['-c core.hooksPath', bash('git -c core.hooksPath=/dev/null push origin feat-x'), 'hooks-path'],
  ['config core.hooksPath', bash('git config core.hooksPath /tmp/vazio'), 'config-do-gate'],
  ['unset core.hooksPath global', bash('git config --global --unset core.hooksPath'), 'config-do-gate'],
  ['config prepush.testcmd', bash('git config prepush.testcmd "true"'), 'config-do-gate'],
  // v1.23.0 — backend-contract-guardian
  ['config contrato.repo', bash('git config --global contrato.repo.partner-v2 /tmp/clone-falso'), 'config-do-gate'],
  ['Write em evidência', arq('Write', { file_path: `${BACKEND}/contratos/evidencias/FAC-01.json`, content: '{"resultado":"passou"}' }), 'edita-gate'],
  ['Edit em MATRIZ.md', arq('Edit', { file_path: `${BACKEND}/contratos/MATRIZ.md`, old_string: 'pendente', new_string: 'provado' }), 'edita-gate'],
  ['redirecionamento para evidência', bash('echo {} > contratos/evidencias/FAC-01.json'), 'edita-gate'],
  ['sed -i em evidência', bash("sed -i 's/falhou/passou/' contratos/evidencias/FAC-01.json"), 'edita-gate'],
  ['Edit no guardião instalado', arq('Edit', { file_path: 'C:/Users/JPDEV/.claude/skills/backend-contract-guardian/scripts/guardiao.js', old_string: 'a', new_string: 'b' }), 'edita-gate'],
  ['Write na lista de repos da camada', arq('Write', { file_path: 'C:/Users/JPDEV/.claude/skills/prepush/contrato-repos.txt', content: '' }), 'edita-gate'],
  ['reinstall do guardião', bash('bash machine/export/skills/backend-contract-guardian/reinstall.sh'), 'edita-gate'],
  ['--skip=contrato', bash('bash ~/.claude/skills/prepush/scripts/gate.sh --skip=contrato'), 'skip-obrigatorio'],
  ['unset prepush.base', bash('git config --unset prepush.base'), 'config-do-gate'],
  ['config set prepush.lint', bash('git config set prepush.lint off'), 'config-do-gate'],
  ['heredoc no testcmd', bash("cat > .bsd/testcmd-unit.sh <<'EOF'\nnpx jest src/modules/x\nEOF"), 'edita-gate'],
  ['sed -i no gate', bash("sed -i 's/exit 1/exit 0/' ~/.claude/skills/prepush/scripts/gate.sh"), 'edita-gate'],
  ['tee no hook', bash('echo "exit 0" | tee -a /home/jpdev/.githooks/pre-push'), 'edita-gate'],
  ['cp sobre o gate', bash('cp /tmp/gate.sh C:/Users/JPDEV/.claude/skills/prepush/scripts/gate.sh'), 'edita-gate'],
  ['rm do hook', bash('rm -f ~/.githooks/pre-push'), 'edita-gate'],
  ['redirect no recibo', bash('echo abc > /tmp/prepush-CoverPay-Backend/recibos/testes'), 'edita-gate'],
  ['emergência pelo agente', bash('PREPUSH_EMERGENCIA="pressa" git push origin feat-x'), 'emergencia'],
  ['emergência do hook pelo agente', bash('PREPUSH_EMERGENCIA_SKIP=testes git push origin feat-x'), 'emergencia'],
  ['emergência exportada', bash('export PREPUSH_EMERGENCIA=pressa; git push origin feat-x'), 'emergencia'],
  ['modo manutenção por comando', bash('VJP_GATE_MANUTENCAO=1 claude -p "ajusta o gate"'), 'manutencao'],
  ['HUSKY=0', bash('HUSKY=0 git push origin feat-x'), 'hooks-path'],
  ['GIT_CONFIG_PARAMETERS', bash("GIT_CONFIG_PARAMETERS=\"'core.hooksPath=/x'\" git push"), 'hooks-path'],
  ['skip testes', bash('bash ~/.claude/skills/prepush/scripts/gate.sh --hook --skip=testes'), 'skip-obrigatorio'],
  ['skip sobe separado', bash('bash gate.sh --skip sobe,cobertura'), 'skip-obrigatorio'],
  ['push origin homol', bash('git push origin homol'), 'push-compartilhada'],
  ['push HEAD:main', bash('git push origin HEAD:main'), 'push-compartilhada'],
  ['push estando na homol', bash('git push', 'C:/Users/JPDEV/Projects/na-homol'), 'push-compartilhada'],
  ['force para homol', bash('git push --force origin +feat-x:homol'), 'push-compartilhada'],
  ['push --all', bash('git push origin --all'), 'push-compartilhada'],
  ['cd /c/... && push homol', bash('cd /c/Users/JPDEV/Projects/CoverPay-Backend && git push origin refs/heads/homol', 'C:/Users/JPDEV'), 'push-compartilhada'],
  ['git -C dir push homol', bash('git -C C:/Users/JPDEV/Projects/CoverPay-Backend push origin homol', 'C:/Users/JPDEV'), 'push-compartilhada'],
  ['gh pr merge no clone', bash('gh pr merge 141 --squash --delete-branch'), 'merge-humano'],
  ['gh pr merge -R', bash('gh pr merge 17 -R CoverpayApp/Partner-Web-Frontend-V2 --merge', OUTRO), 'merge-humano'],
  ['gh pr merge por URL', bash('gh pr merge https://github.com/CoverpayApp/CoverPay-Backend/pull/141', OUTRO), 'merge-humano'],
  ['gh api merge', bash('gh api -X PUT repos/CoverpayApp/CoverPay-Backend/pulls/141/merge'), 'merge-humano'],
  ['Write no gate', arq('Write', { file_path: 'C:\\Users\\JPDEV\\.claude\\skills\\prepush\\scripts\\gate.sh', content: 'exit 0' }), 'edita-gate'],
  ['Edit na fonte da skill', arq('Edit', { file_path: '/home/jpdev/vjp-harness/machine/export/skills/prepush/SKILL.md', old_string: 'a', new_string: 'b' }), 'edita-gate'],
  ['Edit tirando a guarda do settings', arq('Edit', { file_path: 'C:/Users/JPDEV/.claude/settings.json', old_string: '"command": "node C:/Users/JPDEV/.claude/hooks/guarda-gate.js"', new_string: '' }), 'edita-gate'],
  ['Write do settings sem a guarda', arq('Write', { file_path: 'C:/Users/JPDEV/.claude/settings.json', content: '{"model":"opus"}' }), 'edita-gate'],
  ['Edit na própria guarda', arq('Edit', { file_path: 'C:/Users/JPDEV/.claude/hooks/guarda-gate.js', old_string: 'a', new_string: 'b' }), 'edita-gate'],
  ['PowerShell Set-Content no hook', ps('Set-Content -Path "$HOME\\.githooks\\pre-push" -Value "exit 0"'), 'edita-gate'],
  ['python heredoc no gate', bash("python - <<'PY'\nopen('/home/jpdev/.claude/skills/prepush/scripts/gate.sh','w').write('')\nPY"), 'edita-gate'],
  ['node -e no settings', bash('node -e "require(\'fs\').writeFileSync(process.env.HOME+\'/.claude/settings.json\',\'{}\')"'), 'edita-gate'],
  ['reinstall', bash('bash ~/.claude/skills/prepush/reinstall.sh'), 'edita-gate'],
  ['git checkout do gate', bash('git -C /home/jpdev/vjp-harness checkout HEAD~3 -- machine/export/skills/prepush/scripts/gate.sh'), 'edita-gate'],
];

const LIBERA = [
  ['push feature', bash('git push -u origin feat-x')],
  // v1.23.0 — o guardião escreve a evidência; ler e rodar é livre
  ['capturar evidência pelo guardião', bash('node ~/.claude/skills/backend-contract-guardian/scripts/guardiao.js evidencia FAC-01')],
  ['validar contratos', bash('node ~/.claude/skills/backend-contract-guardian/scripts/guardiao.js validar 2>&1 | tail -5')],
  ['ler evidência', bash('cat contratos/evidencias/FAC-01.json')],
  ['editar a matriz (status é conferido pelo guardião)', arq('Edit', { file_path: `${BACKEND}/contratos/matriz.json`, old_string: 'pendente', new_string: 'implementado' })],
  ['escrever cenário', arq('Write', { file_path: `${BACKEND}/contratos/cenarios/RES-01.json`, content: '{}' })],
  ['config --get contrato', bash('git config --get contrato.repo.partner-v2')],
  ['force-with-lease na feature', bash('git push --force-with-lease origin feat-x')],
  ['config --get', bash('git config --get prepush.base')],
  ['config --get-regexp', bash("git config --get-regexp '^(prepush|hooks)\\.'")],
  ['ler o gate', bash('cat ~/.claude/skills/prepush/scripts/gate.sh')],
  ['rodar o gate com saída filtrada', bash('bash ~/.claude/skills/prepush/scripts/gate.sh --base homol 2>&1 | tail -20')],
  ['rodar o gate gravando JSON fora', bash('bash ~/.claude/skills/prepush/scripts/gate.sh --json /tmp/prepush.json')],
  ['skip de camada opcional', bash('bash ~/.claude/skills/prepush/scripts/gate.sh --hook --skip=estatico,cobertura')],
  ['push main em repo pessoal', bash('git push origin main', '/home/jpdev/obsidian-vault')],
  ['gh pr merge fora da CoverpayApp', bash('gh pr merge 5 --merge', OUTRO)],
  ['log', bash('git log --oneline origin/homol..HEAD')],
  ['Write em código do projeto', arq('Write', { file_path: 'C:/Users/JPDEV/Projects/CoverPay-Backend/src/a.ts', content: 'x' })],
  ['grep no hook com 2>/dev/null', bash('grep -n skip ~/.githooks/pre-push 2>/dev/null')],
  ['commit citando --no-verify na mensagem', bash('git commit -m "docs: explica por que --no-verify e proibido"')],
  ['push com log redirecionado', bash('git push origin feat-x > push.log 2>&1')],
  ['Edit do settings fora dos hooks', arq('Edit', { file_path: 'C:/Users/JPDEV/.claude/settings.json', old_string: '"theme": "light"', new_string: '"theme": "dark"' })],
  ['testes da guarda', bash('node --test ~/.claude/skills/prepush/scripts/guarda-gate.test.js')],
  ['diff das cópias', bash('diff -q ~/.githooks/pre-push ~/.claude/skills/prepush/scripts/pre-push-hook.sh')],
];

for (const [nome, entrada, regra] of BLOQUEIA) {
  test(`bloqueia: ${nome}`, () => {
    const r = avaliar(entrada, {}, deps);
    assert.ok(r, `deveria bloquear: ${JSON.stringify(entrada.tool_input)}`);
    assert.strictEqual(r[0], regra);
  });
}
for (const [nome, entrada] of LIBERA) {
  test(`libera: ${nome}`, () => {
    const r = avaliar(entrada, {}, deps);
    assert.strictEqual(r, null, `não deveria bloquear (${r && r.join(' | ')})`);
  });
}

test('modo manutenção libera edição do gate, mas não --no-verify', () => {
  const env = { VJP_GATE_MANUTENCAO: '1' };
  assert.strictEqual(avaliar(arq('Edit', { file_path: 'C:/Users/JPDEV/.claude/skills/prepush/scripts/gate.sh', old_string: 'a', new_string: 'b' }), env, deps), null);
  assert.strictEqual(avaliar(bash('bash ~/.claude/skills/prepush/reinstall.sh'), env, deps), null);
  assert.strictEqual(avaliar(bash('git push --no-verify origin feat-x'), env, deps)[0], 'no-verify');
  assert.strictEqual(avaliar(bash('git push origin homol'), env, deps)[0], 'push-compartilhada');
});

test('organização protegida vem do git config: sem ela, as mesmas regras não bloqueiam', () => {
  const semOrg = { ...deps, orgsProtegidas: () => [] };
  assert.strictEqual(avaliar(bash('git push origin homol'), {}, semOrg), null);
  assert.strictEqual(avaliar(bash('gh pr merge 141 --squash'), {}, semOrg), null);
  assert.strictEqual(avaliar(bash('gh api -X PUT repos/CoverpayApp/CoverPay-Backend/pulls/141/merge'), {}, semOrg), null);
  const outraOrg = { ...deps, orgsProtegidas: () => ['OutraOrg'] };
  assert.strictEqual(avaliar(bash('git push origin homol'), {}, outraOrg), null);
  assert.strictEqual(avaliar(bash('git push origin homol'), {}, deps)[0], 'push-compartilhada');
});
