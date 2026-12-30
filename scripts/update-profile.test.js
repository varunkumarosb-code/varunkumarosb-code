'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectStack, renderStack, replaceAutoStack, mapWithConcurrency, inspectRepository, lastPageFromLink, fetchContributionCalendar, fetchRepositoryMetrics } = require('./update-profile');
const { aggregateMetrics, generateStatsSvg, generateLanguagesSvg, calculateStreaks, generateStreakSvg, todayInTimeZone } = require('./profile-cards');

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
  assert.match(result, /<p align="center">/);
  assert.match(result, /<img src=/);
  assert.equal(result.includes("!["), false);
  assert.match(result, /Scanned 2 owned repositories/);
});

test('skips empty repositories without requesting their contents', async () => {
  let fetchCalled = false;
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    const detected = await inspectRepository(
      { full_name: 'owner/empty', name: 'empty', size: 0 },
      'test-token',
      async () => { fetchCalled = true; return []; },
    );
    assert.deepEqual([...detected], []);
    assert.equal(fetchCalled, false);
    assert.match(warnings[0], /owner\/empty.*repository is empty/);
  } finally {
    console.warn = originalWarn;
  }
});

test('continues scanning after per-repository 404 and 403 inspection errors', async () => {
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (message) => warnings.push(message);
  try {
    const repositories = [
      { full_name: 'owner/empty-now', name: 'empty-now', size: 1 },
      { full_name: 'owner/forbidden', name: 'forbidden', size: 1 },
      { full_name: 'owner/good', name: 'good', size: 1 },
    ];
    const scanned = await mapWithConcurrency(repositories, 3, (repository) => inspectRepository(
      repository,
      'test-token',
      async (repo) => {
        if (repo.name === 'empty-now') throw new Error('GitHub API 404: This repository is empty.');
        if (repo.name === 'forbidden') throw new Error('GitHub API 403: Resource not accessible.');
        return [{ name: 'package.json', text: '{"dependencies":{"react":"^18"}}' }];
      },
    ));
    assert.deepEqual([...scanned[0]], []);
    assert.deepEqual([...scanned[1]], []);
    assert.ok(scanned[2].has('React'));
    assert.ok(warnings.some((message) => /404.*This repository is empty/.test(message)));
    assert.ok(warnings.some((message) => /403.*Resource not accessible/.test(message)));
  } finally {
    console.warn = originalWarn;
  }
});

test('aggregates repository commits, pull requests, stars, and language byte counts', () => {
  const metrics = aggregateMetrics(
    [{ stargazers_count: 4 }, { stargazers_count: 7 }, { stargazers_count: 2, fork: true }],
    [
      { commits: 12, languages: { JavaScript: 300, HTML: 100 } },
      { commits: 3, languages: { JavaScript: 200, Python: 500 } },
      { commits: 50, languages: { Java: 900000, JavaScript: 200000 } },
    ],
    { opened: 8, merged: 5 },
  );
  assert.equal(metrics.totalCommits, 65);
  assert.equal(metrics.pullRequestsOpened, 8);
  assert.equal(metrics.pullRequestsMerged, 5);
  assert.equal(metrics.contributedRepos, 3);
  assert.equal(metrics.stars, 13);
  assert.deepEqual(metrics.languages, { JavaScript: 500, HTML: 100, Python: 500 });
});

test('skips language API requests for forks while retaining their commit activity', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    return {
      ok: true,
      headers: { get: () => null },
      json: async () => [{ sha: 'commit' }],
    };
  };
  try {
    const metrics = await fetchRepositoryMetrics({
      name: 'upstream-fork', full_name: 'varunkumarosb-code/upstream-fork', fork: true, size: 128,
    }, 'test-token');
    assert.equal(metrics.commits, 1);
    assert.deepEqual(metrics.languages, {});
    assert.equal(requests.length, 1);
    assert.match(requests[0], /\/commits\\?/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('generates a self-contained dark stats SVG with requested totals', () => {
  const svg = generateStatsSvg({
    totalCommits: 1234, pullRequestsOpened: 24, pullRequestsMerged: 17, contributedRepos: 6, stars: 89,
  });
  assert.match(svg, /<svg[^>]+width="495"/);
  assert.match(svg, /rx="10" ry="10" fill="#0d1117" stroke="#30363d"/);
  assert.match(svg, /@keyframes metric-fade/);
  assert.match(svg, /fill="#f0a23b"/);
  assert.match(svg, />1,234</);
  assert.match(svg, />24</);
  assert.match(svg, /17 merged · 24 opened/);
  assert.match(svg, />6</);
  assert.match(svg, />89</);
  assert.equal(svg.includes("https://"), false);
});

test('generates language SVGs with proportional bars, colors, and escaped labels', () => {
  const svg = generateLanguagesSvg({ JavaScript: 750, Python: 250, 'C&Plus': 1 });
  assert.match(svg, /<svg[^>]+width="495"/);
  assert.match(svg, /rx="10" ry="10" fill="#0d1117" stroke="#30363d"/);
  assert.match(svg, /@keyframes language-grow/);
  assert.match(svg, /Original repositories only · forks excluded/);
  assert.match(svg, /JavaScript/);
  assert.match(svg, /74\.9%/);
  assert.match(svg, /Python/);
  assert.match(svg, /25\.0%/);
  assert.match(svg, /fill="#f1e05a"/);
  assert.match(svg, /C&amp;Plus/);
  assert.match(generateLanguagesSvg({}), /No language data available yet/);
});

test('reads commit totals from the last page of a REST pagination link', () => {
  assert.equal(lastPageFromLink('<https://api.github.com/repos/a/b/commits?per_page=1&page=42>; rel="last"', 1), 42);
  assert.equal(lastPageFromLink('', 1), 1);
});

test('calculates current and longest contribution streaks including yesterday cutoff', () => {
  const calendar = {
    totalContributions: 1507,
    weeks: [
      { contributionDays: [
        { date: '2026-12-01', contributionCount: 2 },
        { date: '2026-12-02', contributionCount: 1 },
        { date: '2026-12-03', contributionCount: 0 },
        { date: '2026-12-04', contributionCount: 1 },
        { date: '2026-12-05', contributionCount: 4 },
        { date: '2026-12-06', contributionCount: 2 },
        { date: '2026-12-07', contributionCount: 0 },
      ] },
    ],
  };
  const streaks = calculateStreaks(calendar, '2026-12-07');
  assert.equal(streaks.totalContributions, 1507);
  assert.deepEqual(streaks.totalRange, { start: '2026-12-01', end: '2026-12-07' });
  assert.deepEqual(streaks.currentStreak, { count: 3, start: '2026-12-04', end: '2026-12-06' });
  assert.deepEqual(streaks.longestStreak, { count: 3, start: '2026-12-04', end: '2026-12-06' });
});

test('calculates streaks against Asia/Kolkata calendar date and resets after inactive yesterday', () => {
  assert.equal(todayInTimeZone(new Date('2026-12-07T20:00:00Z')), '2026-12-08');
  const days = [
    { date: '2026-12-06', contributionCount: 0 },
    { date: '2026-12-07', contributionCount: 5 },
    { date: '2026-12-08', contributionCount: 1 },
    { date: '2026-12-09', contributionCount: 25 },
  ];
  assert.deepEqual(calculateStreaks({ weeks: [{ contributionDays: days }] }, '2026-12-08').currentStreak,
    { count: 2, start: '2026-12-07', end: '2026-12-08' });
  assert.equal(calculateStreaks({ weeks: [{ contributionDays: days }] }, '2026-12-08').longestStreak.count, 2);
  assert.deepEqual(calculateStreaks({ weeks: [{ contributionDays: days }] }, '2026-12-11').currentStreak,
    { count: 0, start: null, end: null });
});

test('generates a native dark streak SVG with totals, ranges, flame, and animation', () => {
  const svg = generateStreakSvg({
    totalContributions: 1507,
    totalRange: { start: '2026-01-01', end: '2026-12-31' },
    currentStreak: { count: 12, start: '2026-12-01', end: '2026-12-12' },
    longestStreak: { count: 27, start: '2026-05-01', end: '2026-05-27' },
  });
  assert.match(svg, /<svg[^>]+width="495" height="195" viewBox="0 0 495 195"/);
  assert.match(svg, /rx="10" ry="10" fill="#0d1117" stroke="#30363d"/);
  assert.match(svg, /1,507/);
  assert.match(svg, /12 days/);
  assert.match(svg, /27/);
  assert.match(svg, /Jan 1, 2026 – Dec 31, 2026/);
  assert.match(svg, /May 1, 2026 – May 27, 2026/);
  assert.match(svg, /#fc6d26/);
  assert.match(svg, /#ffa657/);
  assert.match(svg, /@keyframes flame-pulse/);
  assert.match(svg, /<path d=/);
});

test('requests the authenticated viewer contribution calendar first', async () => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const requests = [];
  const logs = [];
  console.log = (...args) => logs.push(args.join(' '));
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      status: 200,
      ok: true,
      json: async () => ({ data: { viewer: { contributionsCollection: { contributionCalendar: {
        totalContributions: 1513, weeks: [],
      } } } } }),
    };
  };
  try {
    const calendar = await fetchContributionCalendar('private-aware-token', 'varunkumarosb-code');
    assert.equal(calendar.totalContributions, 1513);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://api.github.com/graphql');
    assert.equal(requests[0].options.method, 'POST');
    assert.equal(requests[0].options.headers.Authorization, 'Bearer private-aware-token');
    assert.equal(requests[0].options.headers['User-Agent'], 'Profile-Streak-Updater');
    assert.equal(requests[0].options.headers['Content-Type'], 'application/json');
    const payload = JSON.parse(requests[0].options.body);
    assert.match(payload.query, /viewer\s*\{/);
    assert.match(payload.query, /contributionCalendar/);
    assert.match(payload.query, /totalContributions/);
    assert.match(payload.query, /contributionCount/);
    assert.ok(logs.some((line) => line.includes('HTTP status: 200')));
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }
});

test('logs GraphQL errors and falls back from viewer data to user login', async () => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const requests = [];
  const logs = [];
  console.log = (...args) => logs.push(args.join(' '));
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    const responseData = requests.length === 1
      ? { errors: [{ message: 'viewer field unavailable' }], data: { viewer: null } }
      : { data: { user: { contributionsCollection: { contributionCalendar: {
        totalContributions: 1513, weeks: [],
      } } } } };
    return { status: 200, ok: true, json: async () => responseData };
  };
  try {
    const calendar = await fetchContributionCalendar('private-aware-token', 'varunkumarosb-code');
    assert.equal(calendar.totalContributions, 1513);
    assert.equal(requests.length, 2);
    assert.ok(JSON.parse(requests[0].options.body).query.includes('viewer {'));
    const fallback = JSON.parse(requests[1].options.body);
    assert.match(fallback.query, /user\(login: \$login\)/);
    assert.equal(fallback.variables.login, 'varunkumarosb-code');
    assert.ok(logs.some((line) => line.includes('viewer field unavailable')));
    assert.ok(logs.filter((line) => line.includes('HTTP status: 200')).length === 2);
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }
});

test('logs GraphQL error arrays returned with non-success HTTP statuses', async () => {
  const originalFetch = globalThis.fetch;
  const originalLog = console.log;
  const logs = [];
  console.log = (...args) => logs.push(args.join(' '));
  globalThis.fetch = async () => ({
    status: 401,
    ok: false,
    text: async () => JSON.stringify({ errors: [{ message: 'Bad credentials' }] }),
  });
  try {
    await assert.rejects(fetchContributionCalendar('invalid-token'), /GitHub GraphQL API 401/);
    assert.ok(logs.some((line) => line.includes('HTTP status: 401')));
    assert.ok(logs.some((line) => line.includes('Bad credentials')));
  } finally {
    globalThis.fetch = originalFetch;
    console.log = originalLog;
  }
});

test('maps work items while preserving input order', async () => {
  const result = await mapWithConcurrency([3, 1, 2], 2, async (value) => value * 2);
  assert.deepEqual(result, [6, 2, 4]);
});
