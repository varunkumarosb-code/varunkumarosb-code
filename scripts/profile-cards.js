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
    '<desc id="description">Language proportions based on byte counts across owned repositories.</desc>\n' +
    '<style>@keyframes language-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}.language-bar{transform-box:fill-box;transform-origin:left center;animation:language-grow .9s cubic-bezier(.2,.7,.2,1) both;animation-delay:var(--bar-delay,0ms)}@media(prefers-reduced-motion:reduce){.language-bar{animation:none}}</style>\n' +
    `<rect x="0.5" y="0.5" width="494" height="${height - 1}" rx="10" ry="10" fill="#0d1117" stroke="#30363d"/>\n` +
    '<text x="24" y="34" fill="#f0a23b" font-size="17" font-weight="700">Top Languages</text>\n' +
    '<text x="24" y="53" fill="#8b949e" font-size="11">Share of detected source bytes</text>\n' +
    `${rows}${emptyMessage}\n</svg>\n`;
}

function aggregateMetrics(repositories, repositoryMetrics, pullRequests = {}) {
  const languages = {};
  let totalCommits = 0;
  let contributedRepos = 0;
  for (const metrics of repositoryMetrics) {
    const commits = Math.max(0, Number(metrics.commits) || 0);
    totalCommits += commits;
    if (commits > 0) contributedRepos += 1;
    for (const [language, bytes] of Object.entries(metrics.languages || {})) {
      languages[language] = (languages[language] || 0) + Math.max(0, Number(bytes) || 0);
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

module.exports = { LANGUAGE_COLORS, escapeXml, generateStatsSvg, generateLanguagesSvg, aggregateMetrics };
