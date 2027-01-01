import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const selector = fileURLToPath(new URL('../scripts/autopilot-logic.jq', import.meta.url));

function issue(number, fields = {}) {
  return { number, author_association: 'OWNER', state: 'open', labels: [], body: null, ...fields };
}

function select(issues, associated = [], closed = []) {
  return execFileSync('jq', [
    '-r', '--argjson', 'associated', JSON.stringify(associated),
    '--argjson', 'closed', JSON.stringify(closed), '-f', selector,
  ], { input: JSON.stringify(issues), encoding: 'utf8' }).trim();
}

const issues = [
  issue(31),
  issue(15, { body: 'Dépend de #3\nDépend de #4' }),
  issue(12, { labels: [{ name: 'bloqué' }] }),
  issue(10),
  issue(5, { pull_request: {} }),
  issue(2, { state: 'closed' }),
  issue(20),
];

assert.equal(select(issues, [10], [3, 4]), '15');
assert.equal(select(issues, [10], [3]), '20');
assert.equal(select(issues, [], [3, 4]), '10');
assert.equal(select(issues.slice(1, -1), [10], []), '');
console.log('PASS : sélection par numéro, dépendances, PR associée et label bloqué.');

const excludedIssues = [
  issue(1, { author_association: 'NONE' }),
  issue(2, { author_association: 'CONTRIBUTOR' }),
  issue(3, { author_association: undefined }),
];
assert.equal(select(excludedIssues), '');
assert.equal(select([...excludedIssues, issue(5), issue(4)]), '4');

const dependencies = excludedIssues.map(issue => ({ ...issue, state: 'closed' }));
const closedNumbers = dependencies.map(issue => issue.number);
const dependentIssue = issue(4, { body: 'Dépend de #1\nDépend de #2\nDépend de #3' });
assert.equal(select([...dependencies, dependentIssue], [], closedNumbers), '4');
console.log('PASS : seules les issues OWNER sont candidates, quel que soit l’auteur des dépendances fermées.');

const workflow = readFileSync(new URL('../docs/issue-315/codex-autopilot.yml', import.meta.url), 'utf8');
const retryScript = workflow.match(/^[ ]+if node scripts\/tests-courts\.mjs[\s\S]*?(?=^[ ]+' bash "\$sha")/m);
assert.ok(retryScript);

const temp = mkdtempSync(join(tmpdir(), 'autopilot-logic-'));
try {
  const fakeNode = `
    node() {
      printf '%s\\n' "$*" >> "$TEST_TMP/calls-$RETRY_EXIT"
      case "$*" in
        scripts/tests-courts.mjs)
          printf '%s\\n' 'route-rapide.mjs : KO (0.1 s)' 'ai-carte-agrandie.mjs : KO (1.0 s)' 'autopilot-logic.mjs : OK (0.1 s)'
          printf '%s\\n' 'premier passage sous charge' >&2
          return 1
          ;;
        tests/route-rapide.mjs)
          return 0
          ;;
        'tests/ai-carte-agrandie.mjs --short')
          if [[ "$1" == tests/ai-carte-agrandie.mjs ]] && [[ "$#" == 2 ]]; then
            printf '%s\\n' 'résultat de la relance' >&2
            return "$RETRY_EXIT"
          fi
          ;;
      esac
      printf 'appel inattendu : %s\\n' "$*" >&2
      return 99
    }
  `;
  const script = fakeNode + retryScript[0].replaceAll('/tmp/', '"$TEST_TMP"/');
  for (const retryExit of ['0', '1']) {
    const result = spawnSync('bash', ['-euo', 'pipefail', '-c', script], {
      encoding: 'utf8',
      env: { ...process.env, TEST_TMP: temp, RETRY_EXIT: retryExit },
    });
    assert.equal(readFileSync(join(temp, `calls-${retryExit}`), 'utf8'), [
      'scripts/tests-courts.mjs',
      'tests/route-rapide.mjs',
      'tests/ai-carte-agrandie.mjs --short',
      '',
    ].join('\n'));
    assert.equal(result.status, retryExit === '0' ? 0 : 10, result.stderr);
    assert.equal(result.stderr, retryExit === '0' ? '' : 'résultat de la relance\n');
    if (retryExit === '1') {
      assert.equal(result.stdout, 'ai-carte-agrandie.mjs : KO\n');
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
console.log('PASS : relances isolées et signalement des seuls échecs confirmés.');

const pullFilter = workflow.match(/done < <\(jq -r '([^']+)' <<< "\$pulls"\)/g);
assert.equal(pullFilter?.length, 2);
const pulls = [
  { number: 178, labels: [{ name: 'bloqué' }], head: { ref: 'codex/issue-100', sha: 'blocked' } },
  { number: 316, labels: [], head: { ref: 'codex/issue-315', sha: 'ready' } },
];
const listPulls = (line) => {
  const filter = line.split("'")[1];
  return execFileSync('jq', ['-r', filter], {
    input: JSON.stringify(pulls),
    encoding: 'utf8',
  }).trim();
};
assert.equal(listPulls(pullFilter[0]), '178\tcodex/issue-100\n316\tcodex/issue-315');
assert.equal(listPulls(pullFilter[1]), '316\tready');
console.log('PASS : PR bloquée exclue des tests et conservée pour le comptage.');
