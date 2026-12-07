#!/usr/bin/env node
/**
 * update-profile.js — Automated Profile README tech-stack scanner
 * ----------------------------------------------------------------
 * Scans every repository owned by the profile user (public + private,
 * when a token is supplied), inspects root manifest / config files,
 * auto-detects the technologies, frameworks and cloud services in use,
 * and rewrites ONLY the region between the AUTO-STACK delimiters in
 * README.md. Everything outside the delimiters (bio, custom sections)
 * is left untouched.
 *
 * Detection sources (per repository, root level):
 *   package.json          TypeScript, JavaScript, Node.js, React, Next.js,
 *                         Vue, Svelte, Angular, Express, NestJS, Tailwind,
 *                         Vite, Prisma, Drizzle, Supabase (@supabase/*),
 *                         Turso / libSQL (@libsql/*), NeonDB
 *                         (@neondatabase/*), Firebase, Redis, AWS SDK,
 *                         PocketBase, Vercel, Cloudflare, GraphQL, …
 *   wrangler.toml/.json   Cloudflare Workers, Cloudflare D1, cron triggers
 *   requirements.txt      Python, Django, Flask, FastAPI, …
 *   Pipfile / pyproject.toml  Python + the same framework signals
 *   go.mod                Go
 *   pubspec.yaml          Dart / Flutter
 *   Cargo.toml            Rust        pom.xml / build.gradle   Java
 *   Gemfile               Ruby        composer.json            PHP
 *   vercel.json           Vercel (+ cron definitions)
 *   render.yaml           Render
 *   docker-compose.*      Docker, PocketBase, Supabase, Redis, Postgres, …
 *   Dockerfile            Docker
 *   .env.example          Supabase / NeonDB / Turso / PocketBase URL hints
 *   .github/workflows/*   GitHub Actions, scheduled cron jobs
 *   /languages API        Fallback language signal when no manifest exists
 *
 * Environment:
 *   METRICS_TOKEN   GitHub token (PAT) — preferred. Falls back to
 *                   GITHUB_TOKEN. Without a token the scan runs
 *                   unauthenticated: public repos only, 60 req/hour.
 *   PROFILE_USERNAME  Account to scan (default: varunkumarosb-code)
 *   README_PATH       Path to README.md (default: ./README.md)
 *
 * Usage:
 *   node scripts/update-profile.js            # update README.md in place
 *   node scripts/update-profile.js --dry-run  # print, do not write
 *
 * Requires Node.js >= 18 (global fetch). Zero npm dependencies.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_USERNAME = 'varunkumarosb-code';
export const START_DELIMITER = '<!-- AUTO-STACK:START -->';
export const END_DELIMITER = '<!-- AUTO-STACK:END -->';
const GITHUB_API = 'https://api.github.com';

/* ------------------------------------------------------------------ */
/* Tech catalogue: key -> Shields.io badge metadata                    */
/* Display order = catalogue order.                                    */
/* ------------------------------------------------------------------ */
export const TECH_CATALOG = {
  typescript:     { label: 'TypeScript',          logo: 'typescript',         color: '3178C6', logoColor: 'white' },
  javascript:     { label: 'JavaScript',          logo: 'javascript',         color: 'F7DF1E', logoColor: 'black' },
  nodejs:         { label: 'Node.js',             logo: 'nodedotjs',          color: '339933', logoColor: 'white' },
  python:         { label: 'Python',              logo: 'python',             color: '3776AB', logoColor: 'white' },
  go:             { label: 'Go',                  logo: 'go',                 color: '00ADD8', logoColor: 'white' },
  dart:           { label: 'Dart',                logo: 'dart',               color: '0175C2', logoColor: 'white' },
  flutter:        { label: 'Flutter',             logo: 'flutter',            color: '02569B', logoColor: 'white' },
  rust:           { label: 'Rust',                logo: 'rust',               color: '000000', logoColor: 'white' },
  java:           { label: 'Java',                logo: 'openjdk',            color: '007396', logoColor: 'white' },
  php:            { label: 'PHP',                 logo: 'php',                color: '777BB4', logoColor: 'white' },
  ruby:           { label: 'Ruby',                logo: 'ruby',               color: 'CC342D', logoColor: 'white' },
  react:          { label: 'React',               logo: 'react',              color: '61DAFB', logoColor: 'black' },
  nextjs:         { label: 'Next.js',             logo: 'nextdotjs',          color: '000000', logoColor: 'white' },
  vue:            { label: 'Vue.js',              logo: 'vuedotjs',           color: '4FC08D', logoColor: 'white' },
  svelte:         { label: 'Svelte',               logo: 'svelte',             color: 'F14139', logoColor: 'white' },
  angular:        { label: 'Angular',             logo: 'angular',            color: 'DD0031', logoColor: 'white' },
  express:        { label: 'Express',             logo: 'express',            color: '000000', logoColor: 'white' },
  nestjs:         { label: 'NestJS',              logo: 'nestjs',             color: 'E0234E', logoColor: 'white' },
  django:         { label: 'Django',              logo: 'django',             color: '092E20', logoColor: 'white' },
  flask:          { label: 'Flask',               logo: 'flask',              color: '000000', logoColor: 'white' },
  fastapi:        { label: 'FastAPI',             logo: 'fastapi',            color: '009688', logoColor: 'white' },
  tailwindcss:    { label: 'Tailwind CSS',        logo: 'tailwindcss',       color: '38B2AC', logoColor: 'white' },
  vite:           { label: 'Vite',                logo: 'vite',               color: '646CFF', logoColor: 'white' },
  graphql:        { label: 'GraphQL',             logo: 'graphql',            color: 'E10098', logoColor: 'white' },
  supabase:       { label: 'Supabase',            logo: 'supabase',           color: '3ECF8E', logoColor: 'black' },
  turso:          { label: 'Turso / libSQL',      logo: 'sqlite',             color: '4FF8D2', logoColor: 'black' },
  neondb:         { label: 'NeonDB',              logo: 'postgresql',       color: '00E5A0', logoColor: 'black' },
  postgresql:     { label: 'PostgreSQL',          logo: 'postgresql',       color: '336791', logoColor: 'white' },
  mysql:          { label: 'MySQL',               logo: 'mysql',              color: '4479A1', logoColor: 'white' },
  mongodb:        { label: 'MongoDB',             logo: 'mongodb',            color: '47A248', logoColor: 'white' },
  redis:          { label: 'Redis',               logo: 'redis',              color: 'DC382D', logoColor: 'white' },
  prisma:         { label: 'Prisma',              logo: 'prisma',             color: '2D3748', logoColor: 'white' },
  drizzle:        { label: 'Drizzle ORM',         logo: 'drizzle',            color: 'C5F74F', logoColor: 'black' },
  firebase:       { label: 'Firebase',            logo: 'firebase',           color: 'FFCA28', logoColor: 'black' },
  pocketbase:     { label: 'PocketBase',          logo: 'pocketbase',         color: '000000', logoColor: 'white' },
  cloudflare:     { label: 'Cloudflare Workers',  logo: 'cloudflare',         color: 'F38020', logoColor: 'white' },
  cloudflared1:   { label: 'Cloudflare D1',       logo: 'cloudflare',         color: 'F38020', logoColor: 'white' },
  vercel:         { label: 'Vercel',              logo: 'vercel',             color: '000000', logoColor: 'white' },
  render:         { label: 'Render',              logo: 'render',             color: '46E3B7', logoColor: 'black' },
  aws:            { label: 'AWS',                 logo: 'amazonaws',          color: 'FF9900', logoColor: 'black' },
  gcp:            { label: 'Google Cloud',        logo: 'googlecloud',        color: '4285F4', logoColor: 'white' },
  azure:          { label: 'Azure',               logo: 'microsoftazure',     color: '0078D4', logoColor: 'white' },
  docker:         { label: 'Docker',              logo: 'docker',             color: '2496ED', logoColor: 'white' },
  kubernetes:     { label: 'Kubernetes',          logo: 'kubernetes',         color: '326CE5', logoColor: 'white' },
  terraform:      { label: 'Terraform',           logo: 'terraform',          color: '7B42BC', logoColor: 'white' },
  githubactions:  { label: 'GitHub Actions',      logo: 'githubactions',      color: '2088FF', logoColor: 'white' },
  cron:           { label: 'Cron Jobs',           logo: 'githubactions',      color: '2088FF', logoColor: 'white' },
};

/** Build a flat-square Shields.io badge URL for a catalogue key. */
export function badgeUrl(key) {
  const tech = TECH_CATALOG[key];
  if (!tech) return '';
  const label = encodeURIComponent(tech.label);
  return `https://img.shields.io/badge/${label}-${tech.color}?style=flat-square&logo=${tech.logo}&logoColor=${tech.logoColor}`;
}

export function badgeMarkdown(key) {
  const tech = TECH_CATALOG[key];
  if (!tech) return '';
  return `![${tech.label}](${badgeUrl(key)})`;
}

/* ------------------------------------------------------------------ */
/* Pure detection helpers (exported for tests)                         */
/* ------------------------------------------------------------------ */

function depKeys(pkg) {
  if (!pkg || typeof pkg !== 'object') return [];
  return [
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
  ];
}

/** Detect technologies from a parsed package.json object. */
export function detectFromPackageJson(pkg) {
  const found = new Set();
  if (!pkg || typeof pkg !== 'object') return found;
  const deps = depKeys(pkg);
  const has = (name) => deps.includes(name);
  const hasPrefix = (prefix) => deps.some((d) => d.startsWith(prefix));

  // Language / runtime
  if (has('typescript') || has('ts-node') || has('@types/node')) found.add('typescript');
  found.add('javascript'); // a package.json implies a JS runtime ecosystem
  if (pkg.engines?.node || has('express') || has('fastify') || has('nestjs') || has('@nestjs/core')) {
    found.add('nodejs');
  }

  // Frameworks / tooling
  if (has('react')) found.add('react');
  if (has('next')) found.add('nextjs');
  if (has('vue') || has('@vue/compiler-sfc')) found.add('vue');
  if (has('svelte')) found.add('svelte');
  if (has('@angular/core')) found.add('angular');
  if (has('express')) found.add('express');
  if (has('@nestjs/core') || hasPrefix('@nestjs/')) found.add('nestjs');
  if (has('tailwindcss')) found.add('tailwindcss');
  if (has('vite')) found.add('vite');
  if (has('graphql') || has('@apollo/client') || has('@apollo/server') || hasPrefix('@graphql-')) found.add('graphql');

  // Databases / BaaS
  if (hasPrefix('@supabase/')) found.add('supabase');
  if (hasPrefix('@libsql/')) found.add('turso');
  if (hasPrefix('@neondatabase/')) found.add('neondb');
  if (has('pg') || has('@prisma/adapter-pg')) found.add('postgresql');
  if (has('mysql2') || has('mysql')) found.add('mysql');
  if (has('mongoose') || has('mongodb')) found.add('mongodb');
  if (has('redis') || has('ioredis') || has('@redis/client')) found.add('redis');
  if (has('@prisma/client') || has('prisma')) found.add('prisma');
  if (has('drizzle-orm')) found.add('drizzle');
  if (has('firebase') || has('firebase-admin') || hasPrefix('@firebase/')) found.add('firebase');
  if (has('pocketbase')) found.add('pocketbase');

  // Cloud / deploy
  if (has('wrangler') || has('@cloudflare/workers-types') || hasPrefix('@cloudflare/')) found.add('cloudflare');
  if (hasPrefix('@vercel/') || has('@vercel/analytics') || has('@vercel/speed-insights')) found.add('vercel');
  if (hasPrefix('@aws-sdk/') || has('aws-sdk')) found.add('aws');
  if (hasPrefix('@google-cloud/') || has('googleapis')) found.add('gcp');
  if (hasPrefix('@azure/')) found.add('azure');

  return found;
}

/** Detect from wrangler.toml / wrangler.json(c) text. */
export function detectFromWrangler(text) {
  const found = new Set(['cloudflare']);
  const t = String(text ?? '');
  if (/\[d1_databases\]|d1_databases|"\s*d1\b|database_id/.test(t)) found.add('cloudflared1');
  if (/crons?\s*=|triggers\s*\{[^}]*cron|"\s*cron\s*"/.test(t)) found.add('cron');
  if (/kv_namespaces|queues|r2_buckets|hyperdrive/.test(t)) found.add('cloudflare');
  return found;
}

/** Detect from requirements.txt / Pipfile / pyproject.toml text. */
export function detectFromPythonManifest(text) {
  const found = new Set(['python']);
  const t = String(text ?? '').toLowerCase();
  if (/^\s*(django|django-)/m.test(t) || t.includes('django')) found.add('django');
  if (/^\s*flask/m.test(t) || t.includes('flask')) found.add('flask');
  if (/^\s*fastapi/m.test(t) || t.includes('fastapi')) found.add('fastapi');
  if (t.includes('psycopg') || t.includes('asyncpg') || t.includes('sqlalchemy')) found.add('postgresql');
  if (t.includes('pymongo')) found.add('mongodb');
  if (t.includes('redis')) found.add('redis');
  if (t.includes('boto3') || t.includes('botocore')) found.add('aws');
  if (t.includes('firebase-admin')) found.add('firebase');
  if (t.includes('supabase')) found.add('supabase');
  return found;
}

/** Detect from go.mod text. */
export function detectFromGoMod(text) {
  return new Set(['go']);
}

/** Detect from pubspec.yaml text. */
export function detectFromPubspec(text) {
  const found = new Set(['dart']);
  const t = String(text ?? '');
  if (/^\s*flutter\s*:/m.test(t) || t.includes('flutter:')) found.add('flutter');
  if (t.includes('firebase_core') || t.includes('cloud_firestore')) found.add('firebase');
  if (t.includes('supabase_flutter') || t.includes('supabase:')) found.add('supabase');
  return found;
}

/** Detect from docker-compose text (service image names). */
export function detectFromDockerCompose(text) {
  const found = new Set(['docker']);
  const t = String(text ?? '').toLowerCase();
  if (t.includes('pocketbase')) found.add('pocketbase');
  if (t.includes('supabase')) found.add('supabase');
  if (t.includes('postgres')) found.add('postgresql');
  if (t.includes('mysql') || t.includes('mariadb')) found.add('mysql');
  if (t.includes('mongo')) found.add('mongodb');
  if (t.includes('redis')) found.add('redis');
  if (t.includes('libsql') || t.includes('turso')) found.add('turso');
  return found;
}

/** Detect from vercel.json text/object. */
export function detectFromVercel(content) {
  const found = new Set(['vercel']);
  const t = typeof content === 'string' ? content : JSON.stringify(content ?? {});
  if (/"crons"\s*:/.test(t)) found.add('cron');
  return found;
}

/** Detect from render.yaml text. */
export function detectFromRenderYaml(text) {
  return new Set(['render']);
}

/** Detect from a GitHub Actions workflow file text. */
export function detectFromWorkflow(text) {
  const found = new Set(['githubactions']);
  const t = String(text ?? '');
  if (/schedule\s*:[\s\S]*?cron\s*:/.test(t) || /^\s*cron\s*:/m.test(t)) found.add('cron');
  return found;
}

/** Detect from .env.example text (service URL hints). */
export function detectFromEnvExample(text) {
  const found = new Set();
  const t = String(text ?? '').toLowerCase();
  if (t.includes('supabase.co') || t.includes('supabase')) found.add('supabase');
  if (t.includes('neon.tech') || t.includes('neondb')) found.add('neondb');
  if (t.includes('turso.io') || t.includes('libsql')) found.add('turso');
  if (t.includes('pocketbase') || t.includes('pb_')) found.add('pocketbase');
  if (t.includes('workers.dev') || t.includes('cloudflare')) found.add('cloudflare');
  if (t.includes('vercel.app')) found.add('vercel');
  if (t.includes('onrender.com')) found.add('render');
  if (t.includes('amazonaws.com')) found.add('aws');
  return found;
}

/** Fallback signal from the GitHub /languages API response. */
export function detectFromLanguages(languages) {
  const found = new Set();
  if (!languages || typeof languages !== 'object') return found;
  const map = {
    TypeScript: 'typescript', JavaScript: 'javascript', Python: 'python',
    Go: 'go', Dart: 'dart', Rust: 'rust', Java: 'java', PHP: 'php',
    Ruby: 'ruby', Vue: 'vue', Svelte: 'svelte',
  };
  for (const lang of Object.keys(languages)) {
    if (map[lang]) found.add(map[lang]);
  }
  if (found.has('dart')) found.add('flutter');
  return found;
}

/** Dispatch detection for a single root file by name. */
export function detectFromFile(filename, text) {
  const name = String(filename ?? '').toLowerCase();
  const found = new Set();
  const merge = (s) => s.forEach((v) => found.add(v));

  if (name === 'package.json') {
    try { merge(detectFromPackageJson(JSON.parse(text))); }
    catch { found.add('javascript'); }
  } else if (name === 'wrangler.toml' || name === 'wrangler.json' || name === 'wrangler.jsonc') {
    merge(detectFromWrangler(text));
  } else if (name === 'requirements.txt' || name === 'pipfile' || name === 'pyproject.toml') {
    merge(detectFromPythonManifest(text));
  } else if (name === 'go.mod') {
    merge(detectFromGoMod(text));
  } else if (name === 'pubspec.yaml' || name === 'pubspec.yml') {
    merge(detectFromPubspec(text));
  } else if (name === 'cargo.toml') {
    found.add('rust');
  } else if (name === 'pom.xml' || name === 'build.gradle' || name === 'build.gradle.kts') {
    found.add('java');
  } else if (name === 'gemfile') {
    found.add('ruby');
  } else if (name === 'composer.json') {
    found.add('php');
  } else if (name === 'dockerfile') {
    found.add('docker');
  } else if (name.startsWith('docker-compose') || name === 'compose.yml' || name === 'compose.yaml') {
    merge(detectFromDockerCompose(text));
  } else if (name === 'vercel.json') {
    merge(detectFromVercel(text));
  } else if (name === 'render.yaml' || name === 'render.yml') {
    merge(detectFromRenderYaml(text));
  } else if (name === '.env.example' || name === '.env.sample') {
    merge(detectFromEnvExample(text));
  } else if (name.endsWith('.yml') || name.endsWith('.yaml')) {
    merge(detectFromWorkflow(text));
  }
  return found;
}

/* ------------------------------------------------------------------ */
/* GitHub API client                                                   */
/* ------------------------------------------------------------------ */

function authHeaders(token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'varunkumarosb-code-profile-updater',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function apiGet(path, token, { raw = false } = {}) {
  const url = path.startsWith('http') ? path : `${GITHUB_API}${path}`;
  const headers = authHeaders(token);
  if (raw) headers.Accept = 'application/vnd.github.raw+json';

  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers });
    if (res.ok) return raw ? res.text() : res.json();
    if (res.status === 404) return null; // file/repo not present — not an error
    if (res.status === 403 || res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 1000 * 2 ** attempt;
      lastError = new Error(`GitHub API ${res.status} for ${path}`);
      if (attempt < 2) await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    throw new Error(`GitHub API ${res.status} for ${path}: ${await res.text().catch(() => '')}`);
  }
  throw lastError ?? new Error(`GitHub API failed for ${path}`);
}

async function fetchAllRepos(username, token) {
  const repos = new Map();
  const addPage = (items) => {
    for (const repo of items ?? []) {
      if (!repo || !repo.full_name) continue;
      // Only repos owned by the target user; skip forks (they don't
      // reflect the owner's own stack) and the profile repo itself.
      if (String(repo.owner?.login ?? '').toLowerCase() !== username.toLowerCase()) continue;
      if (repo.fork) continue;
      if (String(repo.name).toLowerCase() === username.toLowerCase()) continue;
      repos.set(repo.full_name, repo);
    }
  };

  // Authenticated path: /user/repos includes private repos of the token owner.
  let usedAuthenticated = false;
  if (token) {
    try {
      for (let page = 1; ; page++) {
        const items = await apiGet(`/user/repos?affiliation=owner&per_page=100&page=${page}`, token);
        if (!Array.isArray(items) || items.length === 0) break;
        addPage(items);
        if (items.length < 100) break;
      }
      usedAuthenticated = repos.size > 0;
    } catch (err) {
      console.warn(`[warn] /user/repos failed (${err.message}); falling back to public listing.`);
    }
  }

  // Public fallback (also covers the no-token case).
  if (!usedAuthenticated) {
    for (let page = 1; ; page++) {
      const items = await apiGet(`/users/${encodeURIComponent(username)}/repos?type=owner&per_page=100&page=${page}`, token);
      if (!Array.isArray(items) || items.length === 0) break;
      addPage(items);
      if (items.length < 100) break;
    }
  }
  return [...repos.values()];
}

const MANIFEST_FILES = [
  'package.json', 'wrangler.toml', 'wrangler.json', 'wrangler.jsonc',
  'requirements.txt', 'Pipfile', 'pyproject.toml', 'go.mod',
  'pubspec.yaml', 'pubspec.yml', 'Cargo.toml', 'pom.xml',
  'build.gradle', 'build.gradle.kts', 'Gemfile', 'composer.json',
  'Dockerfile', 'docker-compose.yml', 'docker-compose.yaml',
  'compose.yml', 'compose.yaml', 'vercel.json', 'render.yaml',
  'render.yml', '.env.example', '.env.sample',
];

/** Scan one repository and return the set of detected tech keys. */
async function scanRepo(repo, token) {
  const found = new Set();
  const merge = (s) => s.forEach((v) => found.add(v));
  const [owner, name] = repo.full_name.split('/');

  // 1) List root files (single call) so we only fetch manifests that exist.
  let rootFiles = null;
  try {
    const listing = await apiGet(`/repos/${owner}/${name}/contents?ref=${encodeURIComponent(repo.default_branch ?? 'main')}`, token);
    if (Array.isArray(listing)) rootFiles = listing.filter((f) => f.type === 'file').map((f) => f.name);
  } catch { /* fall through to probing */ }

  const candidates = rootFiles
    ? MANIFEST_FILES.filter((f) => rootFiles.includes(f))
    : MANIFEST_FILES; // probe all; 404s are cheap and handled

  for (const file of candidates) {
    try {
      const text = await apiGet(`/repos/${owner}/${name}/contents/${encodeURIComponent(file)}?ref=${encodeURIComponent(repo.default_branch ?? 'main')}`, token, { raw: true });
      if (typeof text === 'string' && text.length > 0) merge(detectFromFile(file, text));
    } catch { /* ignore per-file failures */ }
  }

  // 2) GitHub Actions workflows (cron / actions signals).
  try {
    const wfListing = await apiGet(`/repos/${owner}/${name}/contents/.github/workflows?ref=${encodeURIComponent(repo.default_branch ?? 'main')}`, token);
    if (Array.isArray(wfListing)) {
      for (const wf of wfListing.filter((f) => f.type === 'file' && /\.ya?ml$/i.test(f.name)).slice(0, 20)) {
        const text = await apiGet(`/repos/${owner}/${name}/contents/.github/workflows/${encodeURIComponent(wf.name)}?ref=${encodeURIComponent(repo.default_branch ?? 'main')}`, token, { raw: true });
        if (typeof text === 'string') merge(detectFromWorkflow(text));
      }
    }
  } catch { /* no workflows dir — fine */ }

  // 3) Language fallback when no manifest produced a signal.
  if (found.size === 0) {
    try {
      const languages = await apiGet(`/repos/${owner}/${name}/languages`, token);
      merge(detectFromLanguages(languages));
    } catch { /* ignore */ }
  }
  return found;
}

/** Run async tasks with a concurrency limit. */
async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index++;
      results[current] = await fn(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/* ------------------------------------------------------------------ */
/* README generation                                                   */
/* ------------------------------------------------------------------ */

export function buildStackSection({ username, techKeys, repoCount, now = new Date() }) {
  const ordered = Object.keys(TECH_CATALOG).filter((k) => techKeys.includes(k));
  const badges = ordered.map(badgeMarkdown).join(' ');
  const stamp = now.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

  const stackBlock = ordered.length > 0
    ? badges
    : '_No technologies detected yet — add a manifest file (e.g. `package.json`, `wrangler.toml`) to any repository and this section will populate automatically._';

  return [
    START_DELIMITER,
    '',
    '### 🛠️ Auto-Detected Tech Stack',
    '',
    `> 🤖 Auto-generated by [scripts/update-profile.js](scripts/update-profile.js) · scanned **${repoCount}** repositor${repoCount === 1 ? 'y' : 'ies'} · last updated ${stamp}`,
    '',
    stackBlock,
    '',
    '#### 📊 GitHub Activity',
    '',
    '<p align="left">',
    `  <img src="https://komarev.com/ghpvc/?username=${username}&style=flat-square&color=0e75b6" alt="Profile views" />`,
    '</p>',
    '',
    '<p align="left">',
    `  <img src="https://streak-stats.demolab.com/?user=${username}&theme=radical&hide_border=true" alt="GitHub streak" />`,
    `  <img src="https://github-readme-stats.vercel.app/api?username=${username}&show_icons=true&theme=radical&hide_border=true&include_all_commits=true&count_private=true" alt="GitHub stats" />`,
    '</p>',
    '',
    '<p align="left">',
    `  <img src="https://github-readme-stats.vercel.app/api/top-langs/?username=${username}&layout=compact&theme=radical&hide_border=true" alt="Top languages" />`,
    '</p>',
    '',
    END_DELIMITER,
  ].join('\n');
}

/** Replace only the delimited region; append the block if delimiters are missing. */
export function replaceStackSection(readme, section) {
  const start = readme.indexOf(START_DELIMITER);
  const end = readme.indexOf(END_DELIMITER);
  if (start !== -1 && end !== -1 && end > start) {
    return readme.slice(0, start) + section + readme.slice(end + END_DELIMITER.length);
  }
  const sep = readme.endsWith('\n') ? '\n' : '\n\n';
  return readme + sep + section + '\n';
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

function parseArgs(argv) {
  const args = { dryRun: false, username: process.env.PROFILE_USERNAME ?? DEFAULT_USERNAME, readmePath: process.env.README_PATH ?? 'README.md' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--user' && argv[i + 1]) args.username = argv[++i];
    else if (argv[i] === '--readme' && argv[i + 1]) args.readmePath = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const token = process.env.METRICS_TOKEN ?? process.env.GITHUB_TOKEN ?? '';
  if (!token) {
    console.warn('[warn] No METRICS_TOKEN/GITHUB_TOKEN set — scanning public repos only (unauthenticated, rate-limited).');
  }

  console.log(`[info] Fetching repositories for ${args.username} …`);
  const repos = await fetchAllRepos(args.username, token);
  console.log(`[info] Found ${repos.length} repositories to scan.`);

  const perRepo = await mapWithConcurrency(repos, 8, async (repo) => {
    const tech = await scanRepo(repo, token);
    console.log(`[scan] ${repo.full_name}: ${[...tech].join(', ') || '(no signal)'}`);
    return tech;
  });

  const techKeys = [...new Set(perRepo.flatMap((s) => [...s]))];
  console.log(`[info] Detected ${techKeys.length} technologies: ${techKeys.join(', ')}`);

  const section = buildStackSection({ username: args.username, techKeys, repoCount: repos.length });

  const readmePath = resolve(dirname(fileURLToPath(import.meta.url)), '..', args.readmePath);
  const original = await readFile(readmePath, 'utf8').catch(() => '# Hi there 👋\n');
  const updated = replaceStackSection(original, section);

  if (args.dryRun) {
    console.log('\n--- DRY RUN: generated AUTO-STACK section ---\n');
    console.log(section);
    console.log('\n--- (README.md not modified) ---');
    return;
  }

  if (updated === original) {
    console.log('[info] README.md unchanged (stack identical).');
  } else {
    await writeFile(readmePath, updated, 'utf8');
    console.log(`[info] README.md updated: ${readmePath}`);
  }
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((err) => {
    console.error(`[error] ${err.message}`);
    process.exitCode = 1;
  });
}
