'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectStack, renderStack, replaceAutoStack, mapWithConcurrency } = require('./update-profile');

test('detects supported JavaScript, database, Python, edge and scheduled-job stacks', () => {
  const detected = detectStack([
    { name: 'package.json', text: JSON.stringify({ dependencies: {
      typescript: '^5', react: '^18', '@supabase/supabase-js': '^2',
      '@libsql/client': '^0.5', '@neondatabase/serverless': '^0.9',
    }, scripts: { cleanup: 'node cleanup.js' } }) },
    { name: 'wrangler.toml', text: 'name = "worker"\n[[d1_databases]]\nbinding = "DB"' },
    { name: 'requirements.txt', text: 'Django>=5.0\nrequests' },
    { name: 'README.md', text: 'A PocketBase and Render deployment with cron jobs.' },
  ]);
  for (const technology of ['JavaScript', 'TypeScript', 'React', 'Supabase', 'Turso', 'Neon',
    'Cloudflare Workers', 'Cloudflare D1', 'Python', 'Django', 'PocketBase', 'Render', 'Cron']) {
    assert.ok(detected.has(technology), `expected ${technology}`);
  }
});

test('detects Go, Dart, Flutter and Vercel from root configuration', () => {
  const detected = detectStack([
    { name: 'go.mod', text: 'module example.org/app' },
    { name: 'pubspec.yaml', text: 'dependencies:\n  flutter:\n    sdk: flutter' },
    { name: 'vercel.json', text: '{"crons": []}' },
  ]);
  for (const technology of ['Go', 'Dart', 'Flutter', 'Vercel', 'Cron']) assert.ok(detected.has(technology));
});

test('only replaces the delimited README region', () => {
  const original = `Custom intro\n<!-- AUTO-STACK:START -->\nold generated text\n<!-- AUTO-STACK:END -->\nCustom footer`;
  const updated = replaceAutoStack(original, 'new generated text');
  assert.match(updated, /^Custom intro/);
  assert.match(updated, /new generated text/);
  assert.match(updated, /Custom footer$/);
  assert.doesNotMatch(updated, /old generated text/);
  assert.throws(() => replaceAutoStack('missing markers', 'replacement'), /must contain exactly one/);
});

test('renders deterministic flat-square Shields badges and repository scan count', () => {
  const result = renderStack(new Set(['Vercel', 'JavaScript']), 2);
  assert.ok(result.indexOf('JavaScript') < result.indexOf('Vercel'));
  assert.match(result, /style=flat-square/);
  assert.match(result, /Scanned 2 owned repositories/);
});

test('maps work items while preserving input order', async () => {
  const result = await mapWithConcurrency([3, 1, 2], 2, async (value) => value * 2);
  assert.deepEqual(result, [6, 2, 4]);
});
