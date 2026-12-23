import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { readSkills } from '../tools/sync-skills.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const text = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const plugin = JSON.parse(text('.claude-plugin/plugin.json'));
const marketplace = JSON.parse(text('.claude-plugin/marketplace.json'));
const frontMatter = source => Object.fromEntries(source.split('---\n')[1].trim().split('\n')
  .map(line => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]));

test('front matter is plain YAML that a strict parser accepts', () => {
  const files = [...plugin.agents.map(path => path.slice(2)), ...readdirSync(new URL('../.agents/skills/', import.meta.url)).map(id => '.agents/skills/' + id + '/SKILL.md')];
  for (const name of files) {
    for (const line of text(name).split('---\n')[1].trim().split('\n')) {
      const value = /^[a-z_-]+: (\S.*)$/.exec(line)?.[1];
      assert.ok(value, name + ': ' + line);
      // An unquoted value may not hold ': ' or ' #', end with a colon, or open with an indicator.
      if (!/^"(?:[^"\\]|\\.)*"$|^'(?:[^']|'')*'$/.test(value)) assert.doesNotMatch(value, /: | #|:$|^[-?:,[\]{}#&*!|>'"%@`]/, name);
    }
  }
});

test('the marketplace serves this repository under the documented name', () => {
  assert.deepEqual(marketplace.plugins.map(entry => [entry.name, entry.source]), [[plugin.name, './']]);
  const install = '/plugin install ' + plugin.name + ' --marketplace EauDoon/crypto-research-desk';
  for (const name of ['README.md', 'STAND-UP.md']) assert.ok(text(name).includes(install), name + ' shows the install line');
  assert.ok(text('STAND-UP.md').includes('/plugin install ' + plugin.name + '@' + marketplace.name));
});

test('the plugin lists the umbrella skill and every Chief skill, once', () => {
  const chief = readSkills(root).filter(skill => skill.lane === 'chief').map(skill => skill.id);
  const listed = plugin.skills.map(path => path.replace('./.agents/skills/', ''));
  assert.deepEqual([...listed].sort(), ['crypto-fund-research', ...chief].sort());
  for (const path of plugin.skills) assert.ok(existsSync(new URL('../' + path + '/SKILL.md', import.meta.url)), path);
});

test('the plugin lists all five specialists and none of them can write, run or spawn', () => {
  const specialists = readdirSync(new URL('../.agents/workers/', import.meta.url)).filter(name => name.endsWith('.md') && !['chief.md', 'README.md'].includes(name));
  assert.equal(specialists.length, 5);
  assert.deepEqual(plugin.agents.map(path => path.replace('./.agents/workers/', '')).sort(), specialists.sort());
  for (const path of plugin.agents) {
    const agent = frontMatter(text(path.slice(2)));
    assert.equal(agent.name + '.md', path.split('/').at(-1));
    assert.deepEqual(agent.tools.split(', '), ['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch'], agent.name);
  }
});
