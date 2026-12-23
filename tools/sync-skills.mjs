import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The skill files are the only place a lane procedure is written. This tool copies them into
// the spawn files (.agents/workers) and the catalogue tables (docs/SKILLS.md), in the order
// each file already lists them. --check reports drift without writing.
const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const UMBRELLA = 'crypto-fund-research';
const ROW = /^\| \[`([^`]+)`\]\(\.\.\/\.agents\/skills\/[^/]+\/SKILL\.md\) \|/;

export function parseSkill(id, text) {
  const match = /^---\nname: (\S+)\ndescription: (.+)\n---\n\n# (.+)\n\nLane: .+ \(`([a-z_]+)`\)\n\n(.+)\n\n(## Procedure\n[\s\S]*?)\n## Authority\n/.exec(text);
  if (!match || match[1] !== id) throw new Error('Skill ' + id + ' does not have the house shape.');
  return { id, title: match[3], lane: match[4], summary: match[5], body: match[6].trimEnd() };
}

export function readSkills(root) {
  const directory = join(root, '.agents', 'skills');
  return readdirSync(directory).filter(id => id !== UMBRELLA).sort()
    .map(id => parseSkill(id, readFileSync(join(directory, id, 'SKILL.md'), 'utf8')));
}

// Skills listed first keep their place; a new skill joins the end of its lane.
const ordered = (listed, skills) => [...listed.filter(id => skills.some(skill => skill.id === id)),
  ...skills.map(skill => skill.id).filter(id => !listed.includes(id))].map(id => skills.find(skill => skill.id === id));

// A skill sits one directory deeper than a spawn file, and its headings become plain labels there.
const attached = skill => '### ' + skill.title + ' (`' + skill.id + '`)\n' + skill.summary + '\n\n'
  + skill.body.replaceAll('../../../', '../../').replace(/^## Procedure\n\n/, '').replace(/^## (.+)\n\n/gm, '$1:\n') + '\n';

export function syncWorker(text, skills) {
  const [head, rest] = text.split(/^## Skills\n/m);
  const tail = rest.slice(rest.search(/^## Spawn\n/m));
  const listed = [...rest.matchAll(/^### .*\(`([^`]+)`\)$/gm)].map(match => match[1]);
  return head + '## Skills\n\n' + ordered(listed, skills).map(attached).join('\n') + '\n' + tail;
}

export function syncCatalogue(text, skills) {
  return text.split(/^(?=## )/m).map(section => {
    const lane = /^## .+ \(`([a-z_]+)`\)\n/.exec(section)?.[1];
    if (!lane) return section;
    const lines = section.split('\n'), first = lines.findIndex(line => ROW.test(line));
    const rows = lines.filter(line => ROW.test(line));
    const next = ordered(rows.map(line => ROW.exec(line)[1]), skills.filter(skill => skill.lane === lane))
      .map(skill => '| [`' + skill.id + '`](../.agents/skills/' + skill.id + '/SKILL.md) | ' + skill.title + ' | ' + skill.summary + ' |');
    lines.splice(first, rows.length, ...next);
    return lines.join('\n');
  }).join('');
}

// Returns every generated file with its current and its expected text.
export function plan(root = projectRoot) {
  const skills = readSkills(root), workers = join(root, '.agents', 'workers');
  const files = readdirSync(workers).filter(name => name.endsWith('.md')).sort().map(name => {
    const path = join(workers, name), current = readFileSync(path, 'utf8');
    return { name: '.agents/workers/' + name, path, current, expected: syncWorker(current, skills.filter(skill => skill.lane === name.slice(0, -3))) };
  });
  const path = join(root, 'docs', 'SKILLS.md'), current = readFileSync(path, 'utf8');
  return [...files, { name: 'docs/SKILLS.md', path, current, expected: syncCatalogue(current, skills) }];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv[2] === '--check';
  const stale = plan().filter(file => file.current !== file.expected);
  if (!check) for (const file of stale) writeFileSync(file.path, file.expected);
  if (!stale.length) process.stdout.write('Spawn files and catalogue match the skills.\n');
  else if (!check) process.stdout.write('Updated ' + stale.map(file => file.name).join(', ') + '.\n');
  else {
    process.stderr.write('Out of date with .agents/skills: ' + stale.map(file => file.name).join(', ') + '. Run npm run sync:skills.\n');
    process.exitCode = 1;
  }
}
