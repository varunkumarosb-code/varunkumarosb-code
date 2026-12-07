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
  const positions = [[28, 80], [346, 80], [28, 166], [346, 166]];
  const tiles = metrics.map((metric, index) => {
    const [x, y] = positions[index];
    return `<g><rect x="${x}" y="${y}" width="306" height="72" rx="8" fill="#111820" stroke="#30363d"/>` +
      `<text x="${x + 16}" y="${y + 23}" fill="#f0a23b" font-size="11" font-weight="700" letter-spacing="1">${metric.title}</text>` +
      `<text x="${x + 16}" y="${y + 51}" fill="#f5f7fa" font-size="22" font-weight="700">${metric.value}</text>` +
      (metric.detail ? `<text x="${x + 16}" y="${y + 66}" fill="#8b949e" font-size="10">${metric.detail}</text>` : '') +
      '</g>';
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="260" viewBox="0 0 680 260" role="img" aria-labelledby="title description">\n` +
    '<title id="title">GitHub profile statistics</title>\n' +
    '<desc id="description">Commit, pull request, contributed repository, and star totals across owned repositories.</desc>\n' +
    '<rect x="0.5" y="0.5" width="679" height="259" rx="12" fill="#0d1117" stroke="#30363d"/>\n' +
    '<text x="28" y="34" fill="#f0a23b" font-size="17" font-weight="700">GitHub Overview</text>\n' +
    '<text x="28" y="54" fill="#8b949e" font-size="11">Activity across owned repositories</text>\n' +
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
    const barWidth = Math.max(percentage > 0 ? 2 : 0, Math.min(300, (percentage / 100) * 300));
    const color = LANGUAGE_COLORS[name] || '#8b949e';
    return `<g><text x="24" y="${y + 13}" fill="#c9d1d9" font-size="12">${escapeXml(name)}</text>` +
      `<rect x="170" y="${y}" width="300" height="12" rx="6" fill="#21262d"/>` +
      `<rect x="170" y="${y}" width="${barWidth.toFixed(2)}" height="12" rx="6" fill="${color}"/>` +
      `<text x="488" y="${y + 11}" fill="#c9d1d9" font-size="11">${percentage.toFixed(1)}%</text></g>`;
  }).join('\n');
  const emptyMessage = languages.length ? '' : '<text x="24" y="91" fill="#8b949e" font-size="13">No language data available yet.</text>';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="530" height="${height}" viewBox="0 0 530 ${height}" role="img" aria-labelledby="title description">\n` +
    '<title id="title">Top programming languages</title>\n' +
    '<desc id="description">Language proportions based on byte counts across owned repositories.</desc>\n' +
    `<rect x="0.5" y="0.5" width="529" height="${height - 1}" rx="12" fill="#0d1117" stroke="#30363d"/>\n` +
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
