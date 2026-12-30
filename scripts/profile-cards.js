'use strict';

const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Go: '#00ADD8',
  Dart: '#00B4AB', HTML: '#e34c26', CSS: '#663399', Shell: '#89e051', Rust: '#dea584',
  Java: '#b07219', 'C#': '#178600', 'C++': '#f34b7d', Ruby: '#701516', PHP: '#4F5D95',
  Vue: '#41b883', Kotlin: '#A97BFF', Swift: '#F05138', 'Jupyter Notebook': '#DA5B0B',
};

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character]);
}

function numberLabel(value) {
  if (value === null || value === undefined || value === '') return '—';
  return Number(value || 0).toLocaleString('en-US');
}

function generateStatsSvg(stats = {}) {
  const metrics = [
    { title: 'TOTAL COMMITS', value: numberLabel(stats.totalCommits) },
    { title: 'PULL REQUESTS', value: numberLabel(stats.pullRequestsOpened), detail: `${numberLabel(stats.pullRequestsMerged)} merged · ${numberLabel(stats.pullRequestsOpened)} opened` },
    { title: 'CONTRIBUTED REPOS', value: numberLabel(stats.contributedRepos) },
    { title: 'STARS', value: numberLabel(stats.stars) },
  ];
  const positions = [[18, 80], [258, 80], [18, 166], [258, 166]];
  const tiles = metrics.map((metric, index) => {
    const [x, y] = positions[index];
    return `<g><rect x="${x}" y="${y}" width="219" height="72" rx="8" ry="8" fill="#111820" stroke="#30363d"/>` +
      `<text x="${x + 14}" y="${y + 23}" fill="#f0a23b" font-size="10" font-weight="700" letter-spacing="0.7">${metric.title}</text>` +
      `<text class="metric-number" x="${x + 14}" y="${y + 50}" fill="#f5f7fa" font-size="21" font-weight="700">${metric.value}</text>` +
      (metric.detail ? `<text x="${x + 14}" y="${y + 66}" fill="#8b949e" font-size="9">${metric.detail}</text>` : '') +
      '</g>';
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="260" viewBox="0 0 495 260" role="img" aria-labelledby="title description">\n` +
    '<title id="title">GitHub profile statistics</title>\n' +
    '<desc id="description">Commit, pull request, contributed repository, and star totals across owned repositories.</desc>\n' +
    '<style>@keyframes metric-fade{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}.metric-number{animation:metric-fade .8s ease-out both}@media(prefers-reduced-motion:reduce){.metric-number{animation:none}}</style>\n' +
    '<rect x="0.5" y="0.5" width="494" height="259" rx="10" ry="10" fill="#0d1117" stroke="#30363d"/>\n' +
    '<text x="18" y="34" fill="#f0a23b" font-size="17" font-weight="700">GitHub Overview</text>\n' +
    '<text x="18" y="54" fill="#8b949e" font-size="11">Activity across owned repositories</text>\n' +
    `${tiles}\n</svg>\n`;
}

function generateLanguagesSvg(languageBytes = {}, limit = 8) {
  const languages = Object.entries(languageBytes)
    .map(([name, bytes]) => [name, Math.max(0, Number(bytes) || 0)])
    .filter(([, bytes]) => bytes > 0)
    .sort((first, second) => second[1] - first[1])
    .slice(0, limit);
  const totalBytes = Object.values(languageBytes).reduce((sum, bytes) => sum + Math.max(0, Number(bytes) || 0), 0);
  const height = Math.max(120, 76 + languages.length * 34);
  const rows = languages.map(([name, bytes], index) => {
    const percentage = totalBytes ? (bytes / totalBytes) * 100 : 0;
    const y = 76 + index * 34;
    const barWidth = Math.max(percentage > 0 ? 2 : 0, Math.min(230, (percentage / 100) * 230));
    const color = LANGUAGE_COLORS[name] || '#8b949e';
    return `<g><text x="24" y="${y + 13}" fill="#c9d1d9" font-size="12">${escapeXml(name)}</text>` +
      `<rect x="155" y="${y}" width="230" height="12" rx="6" ry="6" fill="#21262d"/>` +
      `<rect class="language-bar" style="--bar-delay:${index * 90}ms" x="155" y="${y}" width="${barWidth.toFixed(2)}" height="12" rx="6" ry="6" fill="${color}"/>` +
      `<text x="400" y="${y + 11}" fill="#c9d1d9" font-size="11">${percentage.toFixed(1)}%</text></g>`;
  }).join('\n');
  const emptyMessage = languages.length ? '' : '<text x="24" y="91" fill="#8b949e" font-size="13">No language data available yet.</text>';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="${height}" viewBox="0 0 495 ${height}" role="img" aria-labelledby="title description">\n` +
    '<title id="title">Top programming languages</title>\n' +
    '<desc id="description">Language proportions by source bytes in original owned repositories, excluding forks.</desc>\n' +
    '<style>@keyframes language-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}.language-bar{transform-box:fill-box;transform-origin:left center;animation:language-grow .9s cubic-bezier(.2,.7,.2,1) both;animation-delay:var(--bar-delay,0ms)}@media(prefers-reduced-motion:reduce){.language-bar{animation:none}}</style>\n' +
    `<rect x="0.5" y="0.5" width="494" height="${height - 1}" rx="10" ry="10" fill="#0d1117" stroke="#30363d"/>\n` +
    '<text x="24" y="34" fill="#f0a23b" font-size="17" font-weight="700">Top Languages</text>\n' +
    '<text x="24" y="53" fill="#8b949e" font-size="11">Original repositories only · forks excluded</text>\n' +
    `${rows}${emptyMessage}\n</svg>\n`;
}

const STREAK_TIME_ZONE = 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;

function todayInTimeZone(now = new Date(), timeZone = STREAK_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function dateOrdinal(date) {
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(timestamp) ? Math.floor(timestamp / DAY_MS) : NaN;
}

function calculateStreaks(calendar = {}, asOfDate = todayInTimeZone()) {
  const days = (calendar.weeks || [])
    .flatMap((week) => week.contributionDays || [])
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.date) && day.date <= asOfDate && Number.isFinite(dateOrdinal(day.date)))
    .map((day) => ({ date: day.date, count: Math.max(0, Number(day.contributionCount) || 0) }))
    .sort((first, second) => first.date.localeCompare(second.date));
  const uniqueDays = [...new Map(days.map((day) => [day.date, day])).values()];
  const byDate = new Map(uniqueDays.map((day) => [day.date, day.count]));
  const firstDate = uniqueDays[0]?.date || null;
  const lastDate = uniqueDays.at(-1)?.date || null;

  let longestStreak = { count: 0, start: null, end: null };
  let runStart = null;
  let runCount = 0;
  let previousOrdinal = null;
  for (const day of uniqueDays) {
    const ordinal = dateOrdinal(day.date);
    if (day.count > 0) {
      if (runCount === 0 || ordinal !== previousOrdinal + 1) {
        runStart = day.date;
        runCount = 1;
      } else {
        runCount += 1;
      }
      // Keep the earliest range when maximum-length streaks tie.
      if (runCount > longestStreak.count) {
        longestStreak = { count: runCount, start: runStart, end: day.date };
      }
    } else {
      runStart = null;
      runCount = 0;
    }
    previousOrdinal = ordinal;
  }

  const yesterdayOrdinal = dateOrdinal(asOfDate) - 1;
  const yesterday = new Date(yesterdayOrdinal * DAY_MS).toISOString().slice(0, 10);
  const currentEnd = (byDate.get(asOfDate) || 0) > 0
    ? asOfDate
    : (byDate.get(yesterday) || 0) > 0 ? yesterday : null;
  let currentCount = 0;
  let currentStart = null;
  if (currentEnd) {
    let ordinal = dateOrdinal(currentEnd);
    while (true) {
      const date = new Date(ordinal * DAY_MS).toISOString().slice(0, 10);
      if ((byDate.get(date) || 0) <= 0) break;
      currentCount += 1;
      currentStart = date;
      ordinal -= 1;
    }
  }

  const summedContributions = uniqueDays.reduce((sum, day) => sum + day.count, 0);
  const reportedTotal = Number(calendar.totalContributions);
  return {
    totalContributions: Number.isFinite(reportedTotal) ? reportedTotal : summedContributions,
    totalRange: { start: firstDate, end: lastDate },
    currentStreak: { count: currentCount, start: currentStart, end: currentEnd },
    longestStreak,
    timeZone: STREAK_TIME_ZONE,
  };
}

function formatStreakDate(date) {
  if (!date) return '—';
  const parsed = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
  }).format(parsed);
}

function streakDateRange(range) {
  if (!range?.start || !range?.end) return 'No date range available';
  return `${formatStreakDate(range.start)} – ${formatStreakDate(range.end)}`;
}

function generateStreakSvg(streaks = {}) {
  const total = numberLabel(streaks.totalContributions);
  const currentCount = Number(streaks.currentStreak?.count) || 0;
  const longestCount = Number(streaks.longestStreak?.count) || 0;
  const currentRange = currentCount ? streakDateRange(streaks.currentStreak) : 'No active streak';
  const longestRange = longestCount ? streakDateRange(streaks.longestStreak) : 'No streak yet';
  const totalRange = streakDateRange(streaks.totalRange);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="195" viewBox="0 0 495 195" role="img" aria-labelledby="title description">\n` +
    '<title id="title">GitHub contribution streak</title>\n' +
    '<desc id="description">' + escapeXml(`${total} contributions from ${totalRange}; current streak ${currentCount} days; longest streak ${longestCount} days from ${longestRange}.`) + '</desc>\n' +
    '<style>@keyframes flame-pulse{0%,100%{filter:drop-shadow(0 0 1px #fc6d26);transform:scale(1)}50%{filter:drop-shadow(0 0 6px #ffa657);transform:scale(1.06)}}@keyframes number-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:translateY(0)}}.flame{transform-box:fill-box;transform-origin:center;animation:flame-pulse 2.4s ease-in-out infinite}.streak-number{animation:number-in .75s ease-out both}@media(prefers-reduced-motion:reduce){.flame,.streak-number{animation:none}}</style>\n' +
    '<rect x="0.5" y="0.5" width="494" height="194" rx="10" ry="10" fill="#0d1117" stroke="#30363d"/>\n' +
    '<line x1="165" y1="22" x2="165" y2="173" stroke="#30363d"/><line x1="330" y1="22" x2="330" y2="173" stroke="#30363d"/>\n' +
    '<text x="82.5" y="34" text-anchor="middle" fill="#ffa657" font-size="10" font-weight="700" letter-spacing="1">TOTAL CONTRIBUTIONS</text>\n' +
    `<text class="streak-number" x="82.5" y="92" text-anchor="middle" fill="#f5f7fa" font-size="36" font-weight="700">${escapeXml(total)}</text>\n` +
    `<text x="82.5" y="122" text-anchor="middle" fill="#8b949e" font-size="8">${escapeXml(totalRange)}</text>\n` +
    '<g class="flame"><path d="M247.5 43c-2 13-15 17-15 33 0 10 6 18 15 18s15-8 15-18c0-9-5-15-10-21 0 8-3 11-6 13 2-10 0-18 1-25Z" fill="#fc6d26"/><path d="M247.5 74c-4 5-7 9-7 14a7 7 0 0 0 14 0c0-5-3-9-7-14Z" fill="#ffa657"/></g>\n' +
    '<text x="247.5" y="119" text-anchor="middle" fill="#ffa657" font-size="10" font-weight="700" letter-spacing="1">CURRENT STREAK</text>\n' +
    `<text class="streak-number" x="247.5" y="151" text-anchor="middle" fill="#f5f7fa" font-size="25" font-weight="700">${currentCount} days</text>\n` +
    `<text x="247.5" y="169" text-anchor="middle" fill="#8b949e" font-size="8">${escapeXml(currentRange)}</text>\n` +
    '<text x="412.5" y="34" text-anchor="middle" fill="#ffa657" font-size="10" font-weight="700" letter-spacing="1">LONGEST STREAK</text>\n' +
    `<text class="streak-number" x="412.5" y="92" text-anchor="middle" fill="#f5f7fa" font-size="36" font-weight="700">${longestCount}</text>\n` +
    '<text x="412.5" y="112" text-anchor="middle" fill="#8b949e" font-size="10">days</text>\n' +
    `<text x="412.5" y="137" text-anchor="middle" fill="#8b949e" font-size="8">${escapeXml(longestRange)}</text>\n` +
    '</svg>\n';
}

function aggregateMetrics(repositories, repositoryMetrics, pullRequests = {}) {
  const languages = {};
  let totalCommits = 0;
  let contributedRepos = 0;
  for (const [index, metrics] of repositoryMetrics.entries()) {
    const repository = repositories[index] || {};
    const commits = Math.max(0, Number(metrics.commits) || 0);
    totalCommits += commits;
    if (commits > 0) contributedRepos += 1;

    // Forks can duplicate huge upstream codebases and distort the profile's language mix.
    // Keep them in activity totals, but only count languages from original repositories.
    if (!repository.fork) {
      for (const [language, bytes] of Object.entries(metrics.languages || {})) {
        languages[language] = (languages[language] || 0) + Math.max(0, Number(bytes) || 0);
      }
    }
  }
  return {
    totalCommits,
    pullRequestsOpened: Math.max(0, Number(pullRequests.opened) || 0),
    pullRequestsMerged: Math.max(0, Number(pullRequests.merged) || 0),
    contributedRepos,
    stars: repositories.reduce((sum, repository) => sum + Math.max(0, Number(repository.stargazers_count) || 0), 0),
    languages,
  };
}

module.exports = {
  LANGUAGE_COLORS, escapeXml, generateStatsSvg, generateLanguagesSvg, aggregateMetrics,
  STREAK_TIME_ZONE, todayInTimeZone, calculateStreaks, generateStreakSvg,
};
