import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkSpecialist } from '../tools/check-specialist.mjs';
import { parseSkill, plan, readSkills, syncCatalogue, syncWorker } from '../tools/sync-skills.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const skills = readSkills(root);
const cutoff = '2026-09-10T12:00:00Z';
const PASSING = ['authority', 'evidence', 'scenarios', 'liquidity', 'invalidation']
  .map(id => ({ id, result: 'PASS', evidence: 'Example.', severity: 'low', repair: '' }));
// The smallest valid record of each lane. A skill example is laid over it, so an
// example only has to show the fields its procedure is about.
const BASE = {
  chief: { summary: '', cutoff, thesis: '', unknowns: [] },
  market_regime: { summary: '', classification: 'unknown', cutoff, facts: [], unknowns: [], sources: [] },
  fundamental_onchain: { summary: '', cutoff, thesis: '', facts: [], unknowns: [], sources: [] },
  opportunity_scout: { summary: '', cutoff, candidates: [], unknowns: [], sources: [] },
  quant_portfolio: { summary: '', cutoff, facts: [], unknowns: [], sources: [] },
  risk_officer: { verdict: 'WARN', delivery: 'deliver_with_warning', notes: '', assertions: PASSING },
  run_ledger: { question: 'Example.', mode: 'focused_asset', cutoff, incomplete: false, workers: [], unknowns: [] },
  conflict_ledger: { cutoff, conflicts: [], unknowns: [] },
  freeze: { url: '', canonicalUrl: '', capturedAt: cutoff, sha256: 'a'.repeat(64), bytes: 1 },
};
const FENCE = /```json(?: ([a-z_]+))?\n([\s\S]*?)```/g;

test('every worked JSON example in a skill passes the checker of its lane', () => {
  let examples = 0;
  for (const skill of skills) {
    for (const [, named, text] of skill.body.matchAll(FENCE)) {
      const lane = named ?? skill.lane, shown = JSON.parse(text), example = { ...BASE[lane], ...shown };
      if (lane === 'risk_officer' && shown.assertions) {
        example.assertions = PASSING.map(row => shown.assertions.find(item => item.id === row.id) ?? row);
      }
      assert.deepEqual(checkSpecialist(lane, example).errors, [], skill.id);
      assert.match(text, /EXAMPLE|example-model/, skill.id + ' labels its figures as an example');
      examples++;
    }
  }
  assert.ok(examples >= 35, 'the check still sees the examples');
});

test('a skill that names an npm command says that it needs a clone', () => {
  // A plugin user works in another project, where these scripts do not exist.
  for (const skill of skills) if (skill.body.includes('npm run')) assert.match(skill.body, /clone of this repository/, skill.id);
});

test('every command a skill or source guide names exists', () => {
  const scripts = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts;
  const texts = [...skills.map(skill => [skill.id, skill.body]), ...['docs/SOURCES.md', 'docs/EVAL.md', 'STAND-UP.md', 'README.md', 'examples/desk-run/README.md']
    .map(name => [name, readFileSync(new URL('../' + name, import.meta.url), 'utf8')])];
  for (const [name, text] of texts) {
    for (const [, script] of text.matchAll(/npm run (?:--silent )?([a-z:]+)/g)) assert.ok(Object.hasOwn(scripts, script), name + ' names npm run ' + script);
  }
});

test('spawn files and the catalogue are generated from the skills', () => {
  for (const file of plan(root)) assert.equal(file.current, file.expected, file.name + ': run npm run sync:skills');
});

test('a changed, new or retired skill reaches the spawn file and the catalogue', () => {
  const source = id => '---\nname: ' + id + '\ndescription: Example.\n---\n\n# Title ' + id + '\n\nLane: Quant & portfolio (`quant_portfolio`)\n\nSummary ' + id
    + '.\n\n## Procedure\n\n1. Read [EVAL](../../../docs/EVAL.md).\n\n## Do not\n\n- Skip it\n\n## Authority\n\nResearch.\n';
  const pair = ['kept', 'added'].map(id => parseSkill(id, source(id)));
  const worker = syncWorker('# Lane\n\n## Skills\n\n### Old (`retired`)\nx\n\n### Old (`kept`)\nx\n\n## Spawn\n\ny\n', pair);
  assert.match(worker, /## Skills\n\n### Title kept \(`kept`\)\nSummary kept\.\n\n1\. Read \[EVAL\]\(\.\.\/\.\.\/docs\/EVAL\.md\)\.\n\nDo not:\n- Skip it\n\n### Title added/);
  assert.doesNotMatch(worker, /retired|Authority/);
  assert.match(worker, /\n\n## Spawn\n\ny\n$/);
  const row = id => '| [`' + id + '`](../.agents/skills/' + id + '/SKILL.md) | Old | Old |';
  const catalogue = syncCatalogue('# C\n\n## Quant (`quant_portfolio`)\n\n| a |\n| --- |\n' + row('retired') + '\n' + row('kept') + '\n\n## Isolation\n\n- z\n', pair);
  assert.equal(catalogue, '# C\n\n## Quant (`quant_portfolio`)\n\n| a |\n| --- |\n'
    + '| [`kept`](../.agents/skills/kept/SKILL.md) | Title kept | Summary kept. |\n'
    + '| [`added`](../.agents/skills/added/SKILL.md) | Title added | Summary added. |\n\n## Isolation\n\n- z\n');
  assert.throws(() => parseSkill('kept', source('kept').replace('## Procedure', '## Steps')), /house shape/);
});

test('every lane has a spawn file that carries all of its skills', () => {
  const workers = readdirSync(new URL('../.agents/workers/', import.meta.url)).map(name => name.replace(/\.md$/, ''));
  assert.deepEqual([...new Set(skills.map(skill => skill.lane))].sort(), workers.sort());
  for (const skill of skills) {
    assert.ok(readFileSync(new URL('../.agents/workers/' + skill.lane + '.md', import.meta.url), 'utf8').includes('(`' + skill.id + '`)'), skill.id);
  }
});
