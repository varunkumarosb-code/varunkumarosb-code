/**
 * Unit tests for the pure detection / generation helpers.
 * Run with:  node --test scripts/update-profile.test.js
 * (No network, no token required.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  badgeUrl,
  buildStackSection,
  detectFromDockerCompose,
  detectFromEnvExample,
  detectFromLanguages,
  detectFromPackageJson,
  detectFromPubspec,
  detectFromPythonManifest,
  detectFromWorkflow,
  detectFromWrangler,
  replaceStackSection,
  START_DELIMITER,
  END_DELIMITER,
} from './update-profile.js';

test('package.json: Supabase + Turso + NeonDB + TypeScript + React', () => {
  const found = detectFromPackageJson({
    dependencies: {
      react: '^18.0.0',
      '@supabase/supabase-js': '^2.0.0',
      '@libsql/client': '^0.14.0',
      '@neondatabase/serverless': '^0.9.0',
    },
    devDependencies: { typescript: '^5.0.0', vite: '^5.0.0' },
  });
  for (const key of ['typescript', 'javascript', 'react', 'supabase', 'turso', 'neondb', 'vite']) {
    assert.ok(found.has(key), `expected ${key}`);
  }
});

test('package.json: Next.js + Prisma + Tailwind', () => {
  const found = detectFromPackageJson({
    dependencies: { next: '14.0.0', '@prisma/client': '^5.0.0', tailwindcss: '^3.0.0' },
  });
  assert.ok(found.has('nextjs'));
  assert.ok(found.has('prisma'));
  assert.ok(found.has('tailwindcss'));
});

test('wrangler.toml: Workers + D1 + cron', () => {
  const found = detectFromWrangler(`
name = "api"
[[d1_databases]]
binding = "DB"
[triggers]
crons = ["0 0 * * *"]
`);
  assert.ok(found.has('cloudflare'));
  assert.ok(found.has('cloudflared1'));
  assert.ok(found.has('cron'));
});

test('requirements.txt: Django + Python', () => {
  const found = detectFromPythonManifest('Django==5.0\npsycopg[binary]==3.1\n');
  assert.ok(found.has('python'));
  assert.ok(found.has('django'));
  assert.ok(found.has('postgresql'));
});

test('pubspec.yaml: Flutter', () => {
  const found = detectFromPubspec('name: app\ndependencies:\n  flutter:\n    sdk: flutter\n  supabase_flutter: ^2.0.0\n');
  assert.ok(found.has('dart'));
  assert.ok(found.has('flutter'));
  assert.ok(found.has('supabase'));
});

test('docker-compose: PocketBase + Postgres', () => {
  const found = detectFromDockerCompose('services:\n  pb:\n    image: pocketbase/pocketbase\n  db:\n    image: postgres:16\n');
  assert.ok(found.has('docker'));
  assert.ok(found.has('pocketbase'));
  assert.ok(found.has('postgresql'));
});

test('workflow: scheduled cron job', () => {
  const found = detectFromWorkflow('on:\n  schedule:\n    - cron: "0 0 * * *"\n');
  assert.ok(found.has('githubactions'));
  assert.ok(found.has('cron'));
});

test('.env.example: NeonDB + Supabase hints', () => {
  const found = detectFromEnvExample('DATABASE_URL=postgresql://x@ep-foo.neon.tech/db\nSUPABASE_URL=https://x.supabase.co\n');
  assert.ok(found.has('neondb'));
  assert.ok(found.has('supabase'));
});

test('languages fallback: TypeScript + Python', () => {
  const found = detectFromLanguages({ TypeScript: 12000, Python: 3000, Shell: 500 });
  assert.ok(found.has('typescript'));
  assert.ok(found.has('python'));
});

test('badgeUrl produces a flat-square shields.io URL', () => {
  const url = badgeUrl('typescript');
  assert.match(url, /^https:\/\/img\.shields\.io\/badge\/TypeScript-3178C6\?style=flat-square&logo=typescript&logoColor=white$/);
});

test('replaceStackSection only rewrites between delimiters', () => {
  const readme = `# Hi\n\n${START_DELIMITER}\nOLD\n${END_DELIMITER}\n\nCustom bio stays.\n`;
  const section = buildStackSection({ username: 'varunkumarosb-code', techKeys: ['typescript'], repoCount: 3 });
  const out = replaceStackSection(readme, section);
  assert.ok(out.includes('Custom bio stays.'));
  assert.ok(!out.includes('OLD'));
  assert.ok(out.includes('TypeScript'));
  assert.ok(out.includes('komarev.com/ghpvc/?username=varunkumarosb-code'));
  assert.ok(out.includes('streak-stats.demolab.com/?user=varunkumarosb-code'));
  assert.ok(out.includes('github-readme-stats.vercel.app/api?username=varunkumarosb-code'));
  assert.ok(out.includes('top-langs'));
});

test('replaceStackSection appends when delimiters are missing', () => {
  const section = buildStackSection({ username: 'u', techKeys: [], repoCount: 0 });
  const out = replaceStackSection('# Hi\n', section);
  assert.ok(out.startsWith('# Hi\n'));
  assert.ok(out.includes(START_DELIMITER));
  assert.ok(out.includes(END_DELIMITER));
});
