#!/usr/bin/env node
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {
  aggregateMetrics,
  generateStatsSvg,
  generateLanguagesSvg,
  calculateStreaks,
  generateStreakSvg,
} = require('./profile-cards');

const OWNER = 'varunkumarosb-code';
const README_PATH = path.resolve(__dirname, '..', 'README.md');
const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');
const START_MARKER = '<!-- AUTO-STACK:START -->';
const END_MARKER = '<!-- AUTO-STACK:END -->';
const API_BASE_URL = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');

const BADGES = {
  JavaScript: ['JavaScript', 'F7DF1E', 'javascript'],
  TypeScript: ['TypeScript', '3178C6', 'typescript'],
  Node: ['Node.js', '339933', 'nodedotjs'],
  React: ['React', '61DAFB', 'react'],
  'Next.js': ['Next.js', '000000', 'nextdotjs'],
  Vue: ['Vue.js', '4FC08D', 'vuedotjs'],
  Svelte: ['Svelte', 'FF3E00', 'svelte'],
  Astro: ['Astro', 'BC52EE', 'astro'],
  Vite: ['Vite', '646CFF', 'vite'],
  Python: ['Python', '3776AB', 'python'],
  Django: ['Django', '092E20', 'django'],
  Go: ['Go', '00ADD8', 'go'],
  Dart: ['Dart', '0175C2', 'dart'],
  Flutter: ['Flutter', '02569B', 'flutter'],
  Supabase: ['Supabase', '3FCF8E', 'supabase'],
  Turso: ['Turso', '4FF8D2', 'turso'],
  Neon: ['Neon', '00E599', 'neon'],
  'Cloudflare Workers': ['Cloudflare Workers', 'F38020', 'cloudflareworkers'],
  'Cloudflare D1': ['Cloudflare D1', 'F38020', 'cloudflare'],
  PocketBase: ['PocketBase', 'B8DBE4', 'pocketbase'],
  Render: ['Render', '46E3B7', 'render'],
  Vercel: ['Vercel', '000000', 'vercel'],
  Cron: ['Scheduled Jobs', '555555', 'clockify'],
};

function addIf(condition, set, name) {
  if (condition) set.add(name);
}

function collectDependencyNames(pkg) {
  return new Set([
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
    ...Object.keys(pkg.peerDependencies || {}),
    ...Object.keys(pkg.optionalDependencies || {}),
  ].map((name) => name.toLowerCase()));
}

function detectStack(files, repository = {}) {
  const found = new Set();
  const byName = new Map(files.map((file) => [file.name.toLowerCase(), file]));
  const contents = (name) => byName.get(name.toLowerCase())?.text || '';
  const rootText = [...files].map((file) => file.text || '').join('\n').toLowerCase();
  const packageText = contents('package.json');
  let dependencies = new Set();
  let packageJson = {};

  if (packageText) {
    try {
      packageJson = JSON.parse(packageText);
      dependencies = collectDependencyNames(packageJson);
    } catch (error) {
      throw new Error(`Could not parse ${repository.full_name || 'repository'} package.json: ${error.message}`);
    }
    found.add('JavaScript');
    found.add('Node');
    addIf(dependencies.has('typescript') || byName.has('tsconfig.json'), found, 'TypeScript');
    addIf(dependencies.has('react') || dependencies.has('react-dom'), found, 'React');
    addIf(dependencies.has('next'), found, 'Next.js');
    addIf(dependencies.has('vue'), found, 'Vue');
    addIf(dependencies.has('svelte'), found, 'Svelte');
    addIf(dependencies.has('astro'), found, 'Astro');
    addIf(dependencies.has('vite'), found, 'Vite');
    addIf([...dependencies].some((name) => name.startsWith('@supabase/')), found, 'Supabase');
    addIf([...dependencies].some((name) => name.startsWith('@libsql/') || name.startsWith('@tursodatabase/')), found, 'Turso');
    addIf([...dependencies].some((name) => name.startsWith('@neondatabase/')), found, 'Neon');
  }

  const hasPythonManifest = byName.has('requirements.txt') || byName.has('pipfile');
  addIf(hasPythonManifest, found, 'Python');
  addIf(/(^|\n)\s*django(?:[<>=~!;\s]|$)/im.test(`${contents('requirements.txt')}\n${contents('pipfile')}`), found, 'Django');
  addIf(byName.has('go.mod'), found, 'Go');
  if (byName.has('pubspec.yaml')) {
    found.add('Dart');
    addIf(/(^|\n)\s*(flutter|flutter_test)\s*:/i.test(contents('pubspec.yaml')), found, 'Flutter');
  }

  const wrangler = contents('wrangler.toml') || contents('wrangler.json') || contents('wrangler.jsonc');
  const hasWrangler = [...byName.keys()].some((name) => /^wrangler\.(toml|json|jsonc)$/.test(name));
  addIf(hasWrangler || /cloudflare workers|cloudflareworker|\bworkers_dev\b/i.test(rootText), found, 'Cloudflare Workers');
  addIf(/\bd1_databases\b|\btype\s*[:=]\s*["']?d1\b/i.test(wrangler), found, 'Cloudflare D1');

  addIf(/pocketbase|pocketbase\.sqlite/i.test(rootText) || [...byName.keys()].some((name) => name.includes('pocketbase')), found, 'PocketBase');
  addIf(byName.has('render.yaml') || /\brender\b/i.test(rootText), found, 'Render');
  addIf(byName.has('vercel.json') || /\bvercel\b/i.test(rootText), found, 'Vercel');
  addIf(/\bcron\b|schedule:\s*['"]?\*|"crons"\s*:/i.test(rootText) || /\bcron\b/i.test(JSON.stringify(packageJson.scripts || {})), found, 'Cron');

  // GitHub's language summary can identify languages even in repos without a root manifest.
  const language = (repository.language || '').toLowerCase();
  addIf(language === 'javascript', found, 'JavaScript');
  addIf(language === 'typescript', found, 'TypeScript');
  addIf(language === 'python', found, 'Python');
  addIf(language === 'go', found, 'Go');
  addIf(language === 'dart', found, 'Dart');

  return found;
}

function badgeHtml(name) {
  const [label, color, logo] = BADGES[name];
  const url = `https://img.shields.io/badge/${encodeURIComponent(label)}-${color}?style=flat-square&logo=${encodeURIComponent(logo)}&logoColor=white`;
  return `<img src="${url.replace(/&/g, '&amp;')}" alt="${label}" />`;
}

function renderStack(technologies, repositoryCount) {
  const ordered = Object.keys(BADGES).filter((name) => technologies.has(name));
  const badges = ordered.length
    ? ordered.map(badgeHtml).join(' ')
    : '<span>No supported stack markers found yet.</span>';
  return `<h3>Automatically detected stack</h3>\n\n<p align="center">${badges}</p>\n\n<p align="center">Scanned ${repositoryCount} owned repositories (including private repositories accessible to the configured token).</p>`;
}

function replaceAutoStack(readme, replacement) {
  const startCount = readme.split(START_MARKER).length - 1;
  const endCount = readme.split(END_MARKER).length - 1;
  if (startCount !== 1 || endCount !== 1) {
    throw new Error(`README.md must contain exactly one ${START_MARKER} and one ${END_MARKER} marker.`);
  }
  const start = readme.indexOf(START_MARKER) + START_MARKER.length;
  const end = readme.indexOf(END_MARKER);
  if (end < start) throw new Error('README.md auto-stack markers are out of order.');
  return `${readme.slice(0, start)}\n\n${replacement}\n\n${readme.slice(end)}`;
}

async function githubGet(url, token) {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'varunkumarosb-code-profile-updater',
    },
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub API ${response.status} for ${url}: ${body.slice(0, 500)}`);
  }
  return response;
}

async function fetchOwnedRepositories(token) {
  const repositories = [];
  let url = `${API_BASE_URL}/user/repos?visibility=all&affiliation=owner&per_page=100&sort=full_name`;
  while (url) {
    const response = await githubGet(url, token);
    const page = await response.json();
    repositories.push(...page.filter((repo) => repo.owner?.login?.toLowerCase() === OWNER));
    const link = response.headers.get('link') || '';
    const next = link.split(',').find((part) => /rel="next"/.test(part));
    url = next ? next.match(/<([^>]+)>/)?.[1] || null : null;
  }
  return repositories;
}

function decodeContent(entry) {
  if (entry.encoding === 'base64') return Buffer.from(entry.content.replace(/\n/g, ''), 'base64').toString('utf8');
  return entry.content || '';
}

async function fetchRootFiles(repository, token) {
  const url = `${API_BASE_URL}/repos/${encodeURIComponent(OWNER)}/${encodeURIComponent(repository.name)}/contents/`;
  const response = await githubGet(url, token);
  const entries = await response.json();
  const selected = new Set([
    'package.json', 'tsconfig.json', 'wrangler.toml', 'wrangler.json', 'wrangler.jsonc',
    'requirements.txt', 'pipfile', 'go.mod', 'pubspec.yaml', 'vercel.json', 'render.yaml',
    'readme.md', 'procfile', 'docker-compose.yml', 'docker-compose.yaml',
  ]);
  const files = entries.filter((entry) => entry.type === 'file');
  const fetchable = files.filter((entry) => selected.has(entry.name.toLowerCase()) ||
    (/pocketbase|render|vercel|cron/i.test(entry.name) && /\.(json|toml|ya?ml|md|txt|js|ts|mjs|cjs|sh|conf)$/i.test(entry.name)));
  const contentByName = new Map(await Promise.all(fetchable.map(async (entry) => {
    const fileResponse = await githubGet(entry.url, token);
    const detail = await fileResponse.json();
    return [entry.name.toLowerCase(), decodeContent(detail)];
  })));
  // Keep all root filenames for configuration-name detection without downloading every file.
  return files.map((entry) => ({ name: entry.name, text: contentByName.get(entry.name.toLowerCase()) || '' }));
}

async function mapWithConcurrency(items, limit, mapper) {
  const output = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      output[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return output;
}

function lastPageFromLink(link, fallback) {
  const last = (link || '').match(/<([^>]+)>;\s*rel="last"/);
  if (!last) return fallback;
  const page = Number(new URL(last[1]).searchParams.get('page'));
  return Number.isFinite(page) && page >= 0 ? page : fallback;
}

async function fetchRepositoryCommitCount(repository, token) {
  const url = `${API_BASE_URL}/repos/${encodeURIComponent(OWNER)}/${encodeURIComponent(repository.name)}/commits?author=${encodeURIComponent(OWNER)}&per_page=1`;
  const response = await githubGet(url, token);
  const firstPage = await response.json();
  return lastPageFromLink(response.headers.get('link'), firstPage.length);
}

async function fetchRepositoryLanguages(repository, token) {
  const url = `${API_BASE_URL}/repos/${encodeURIComponent(OWNER)}/${encodeURIComponent(repository.name)}/languages`;
  const response = await githubGet(url, token);
  return response.json();
}

async function fetchRepositoryMetrics(repository, token) {
  if (repository.size === 0) return { commits: 0, languages: {} };
  const [commitResult, languageResult] = await Promise.allSettled([
    fetchRepositoryCommitCount(repository, token),
    repository.fork ? Promise.resolve({}) : fetchRepositoryLanguages(repository, token),
  ]);
  if (commitResult.status === 'rejected') {
    console.warn(`[warn] Could not count commits in ${repository.full_name}: ${commitResult.reason.message}`);
  }
  if (languageResult.status === 'rejected') {
    console.warn(`[warn] Could not fetch language data for ${repository.full_name}: ${languageResult.reason.message}`);
  }
  return {
    commits: commitResult.status === 'fulfilled' ? commitResult.value : 0,
    languages: languageResult.status === 'fulfilled' ? languageResult.value : {},
  };
}

async function fetchPullRequestCount(query, token, label) {
  const url = `${API_BASE_URL}/search/issues?q=${encodeURIComponent(query)}&per_page=1`;
  try {
    const response = await githubGet(url, token);
    const result = await response.json();
    return Number(result.total_count) || 0;
  } catch (error) {
    console.warn(`[warn] Could not fetch ${label} pull request count: ${error.message}`);
    return 0;
  }
}

async function fetchPullRequestTotals(token) {
  const ownedAuthoredPrs = `user:${OWNER} is:pr author:${OWNER}`;
  const [opened, merged] = await Promise.all([
    fetchPullRequestCount(ownedAuthoredPrs, token, 'opened'),
    fetchPullRequestCount(`${ownedAuthoredPrs} is:merged`, token, 'merged'),
  ]);
  return { opened, merged };
}

async function fetchContributionCalendar(token, username = OWNER) {
  const headers = {
    Authorization: `Bearer ${token}`,
    'User-Agent': 'Profile-Streak-Updater',
    'Content-Type': 'application/json',
  };
  const calendarSelection = `contributionsCollection {
    contributionCalendar {
      totalContributions
      weeks {
        contributionDays {
          contributionCount
          date
        }
      }
    }
  }`;

  async function queryGraphQL(query, variables = {}) {
    const response = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
    });
    console.log(`[info] GitHub GraphQL HTTP status: ${response.status}`);
    if (!response.ok) {
      const body = await response.text();
      try {
        const errorPayload = JSON.parse(body);
        if (errorPayload.errors?.length) {
          console.log('[warn] GitHub GraphQL errors:', JSON.stringify(errorPayload.errors));
        }
      } catch {
        // Non-JSON HTTP error bodies are still reported in the thrown status message.
      }
      throw new Error(`GitHub GraphQL API ${response.status}: ${body.slice(0, 500)}`);
    }
    const result = await response.json();
    if (result.errors?.length) {
      console.log('[warn] GitHub GraphQL errors:', JSON.stringify(result.errors));
    }
    return result;
  }

  const viewerResult = await queryGraphQL(`query ProfileViewerContributionCalendar {\n  viewer {\n    ${calendarSelection}\n  }\n}`);
  const viewerCalendar = viewerResult.data?.viewer?.contributionsCollection?.contributionCalendar;
  if (viewerCalendar) return viewerCalendar;

  console.log(`[info] GraphQL viewer calendar unavailable; falling back to user(login: ${username}).`);
  const userResult = await queryGraphQL(
    `query ProfileUserContributionCalendar($login: String!) {\n  user(login: $login) {\n    ${calendarSelection}\n  }\n}`,
    { login: username },
  );
  const userCalendar = userResult.data?.user?.contributionsCollection?.contributionCalendar;
  if (!userCalendar) throw new Error(`No contribution calendar returned for viewer or user ${username}.`);
  return userCalendar;
}

async function writeIfChanged(filePath, contents) {
  try {
    if (await fs.readFile(filePath, 'utf8') === contents) return false;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await fs.writeFile(filePath, contents);
  return true;
}

async function inspectRepository(repository, token, rootFileFetcher = fetchRootFiles) {
  const fullName = repository.full_name || `${OWNER}/${repository.name}`;
  if (repository.size === 0) {
    console.warn(`[warn] Skipping ${fullName}: repository is empty (size is 0).`);
    return new Set();
  }

  try {
    const files = await rootFileFetcher(repository, token);
    return detectStack(files, repository);
  } catch (error) {
    // A single inaccessible or concurrently emptied repository must not block the profile refresh.
    console.warn(`[warn] Skipping ${fullName}: could not inspect repository: ${error.message}`);
    return new Set();
  }
}

async function updateProfile() {
  const token = process.env.METRICS_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error('Set METRICS_TOKEN (recommended) or GITHUB_TOKEN with access to the repositories to scan.');

  const repositories = await fetchOwnedRepositories(token);
  const [scannedStacks, repositoryMetrics, pullRequests, contributionCalendar] = await Promise.all([
    mapWithConcurrency(repositories, 6, (repository) => inspectRepository(repository, token)),
    mapWithConcurrency(repositories, 6, (repository) => fetchRepositoryMetrics(repository, token)),
    fetchPullRequestTotals(token),
    fetchContributionCalendar(token),
  ]);
  const technologies = new Set(scannedStacks.flatMap((stack) => [...stack]));
  const metrics = aggregateMetrics(repositories, repositoryMetrics, pullRequests);
  const streaks = calculateStreaks(contributionCalendar);
  const readme = await fs.readFile(README_PATH, 'utf8');
  const updatedReadme = replaceAutoStack(readme, renderStack(technologies, repositories.length));
  await fs.mkdir(ASSETS_DIR, { recursive: true });
  const [readmeChanged, statsChanged, languagesChanged, streakChanged] = await Promise.all([
    writeIfChanged(README_PATH, updatedReadme),
    writeIfChanged(path.join(ASSETS_DIR, 'stats.svg'), generateStatsSvg(metrics)),
    writeIfChanged(path.join(ASSETS_DIR, 'languages.svg'), generateLanguagesSvg(metrics.languages)),
    writeIfChanged(path.join(ASSETS_DIR, 'streak.svg'), generateStreakSvg(streaks)),
  ]);

  if (!readmeChanged && !statsChanged && !languagesChanged && !streakChanged) {
    console.log(`README.md and profile cards are already up to date (${repositories.length} owned repositories scanned).`);
    return false;
  }
  console.log(`Updated profile README and SVG cards from ${repositories.length} owned repositories; detected ${technologies.size} technologies.`);
  return true;
}

if (require.main === module) {
  updateProfile().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  detectStack,
  renderStack,
  replaceAutoStack,
  mapWithConcurrency,
  inspectRepository,
  fetchRepositoryMetrics,
  lastPageFromLink,
  fetchPullRequestTotals,
  fetchContributionCalendar,
  updateProfile,
};
