import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const params = JSON.parse(readFileSync(process.env.POC_PARAMS, 'utf8'));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const root = git('rev-parse', '--show-toplevel');
const inputs = ['check-tasks.mjs', 'check-tasks.test.mjs', 'workspace.mjs', 'package.json'];
const files = inputs.map(name => path.join(params.scope, name));

function snapshot(ref) {
  const revision = git('rev-parse', '--verify', ref + '^{commit}');
  const blobs = git('rev-parse', ...files.map(file => revision + ':' + file)).split('\n');
  return { revision, entries: Object.fromEntries(files.map((file, i) => [file, blobs[i]])) };
}

function workingTree() {
  return Object.fromEntries(files.map(file => [file, git('hash-object', path.join(root, file))]));
}

function check(target, evidence) {
  if (!evidence) return { accepted: false, reason: 'missing' };
  const changed = files.filter(file => !target[file] || target[file] !== evidence.inputs[file]);
  return { accepted: evidence.exit === 0 && changed.length === 0, changed };
}

const base = snapshot(params.base);
const target = snapshot(params.target);
const before = workingTree();
const result = spawnSync(process.execPath, ['--test', '--test-reporter=spec', 'check-tasks.test.mjs'], {
  cwd: path.join(root, params.scope), stdio: 'inherit',
});
if (result.error) throw result.error;
const evidence = { inputs: before, exit: result.status };
const partial = { ...before };
delete partial[files[0]];
const checks = {
  working: check(workingTree(), evidence),
  target: check(target.entries, evidence),
  base: check(base.entries, evidence),
  missingEvidence: check(before, null),
  missingInput: check(partial, evidence),
};
console.log(JSON.stringify({ node: process.version, git: git('--version'), base, target, evidence, checks }, null, 2));
if (!checks.working.accepted || !checks.target.accepted || checks.base.accepted ||
    checks.missingEvidence.accepted || checks.missingInput.accepted) process.exitCode = 1;
