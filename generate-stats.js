const fs = require('fs');

const USERNAME = 'Region541981';

async function main() {
  const headers = {
    'User-Agent': 'Region54-Stats-Generator',
    ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {})
  };

  const userRes = await fetch(`https://github.com{USERNAME}`, { headers });
  const user = await userRes.json();

  const reposRes = await fetch(`https://github.com{USERNAME}/repos?per_page=100`, { headers });
  const repos = await reposRes.json();

  const totalStars = Array.isArray(repos)
    ? repos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0)
    : 0;

  const langCounts = {};
  if (Array.isArray(repos)) {
    for (const repo of repos) {
      if (repo.language && !repo.fork) {
        langCounts[repo.language] = (langCounts[repo.language] || 0) + 1;
      }
    }
  }

  const langColors = {
    JavaScript: '#f1e05a',
    PHP: '#4F5D95',
    HTML: '#e34c26',
    CSS: '#563d7c',
    TypeScript: '#3178c6',
    Python: '#3572A5',
    Shell: '#89e051'
  };

  const sortedLangs = Object.entries(langCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const totalLangRepos = sortedLangs.reduce((s, [, count]) => s + count, 0) || 1;

  let barX = 0;
  const barWidth = 432;
  const langBars = sortedLangs.map(([lang, count]) => {
    const w = Math.max(8, Math.round((count / totalLangRepos) * barWidth));
    const color = langColors[lang] || '#10b981';
    const rect = `<rect x="${barX}" y="0" width="${w}" height="10" fill="${color}" />`;
    barX += w;
    return rect;
  }).join('');

  const langLabels = sortedLangs.map(([lang, count], i) => {
    const pct = Math.round((count / totalLangRepos) * 100);
    const color = langColors[lang] || '#10b981';
    const x = (i % 2) * 215;
    const y = Math.floor(i / 2) * 24;
    return `
      <g transform="translate(${x}, ${y})">
        <circle cx="5" cy="6" r="5" fill="${color}" />
        <text x="16" y="10" fill="#e4e4e7" font-family="Segoe UI, Ubuntu, sans-serif" font-size="13">${lang} <tspan fill="#a1a1aa">${pct}%</tspan></text>
      </g>`;
  }).join('');

  const updated = new Date().toISOString().slice(0, 10);

  const svg = `<svg width="480" height="230" viewBox="0 0 480 230" fill="none" xmlns="http://w3.org">
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="480" y2="230" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#18181b"/>
      <stop offset="100%" stop-color="#09090b"/>
    </linearGradient>
    <clipPath id="barClip">
      <rect x="0" y="0" width="${barWidth}" height="10" rx="5"/>
    </clipPath>
  </defs>

  <rect x="0.5" y="0.5" width="479" height="229" rx="14" fill="url(#cardBg)" stroke="#27272a"/>
  <rect x="24" y="22" width="4" height="22" rx="2" fill="#10b981"/>
  <text x="38" y="39" fill="#ffffff" font-family="Segoe UI, Ubuntu, sans-serif" font-size="18" font-weight="700">Region54 • GitHub Stats</text>
  <text x="456" y="38" text-anchor="end" fill="#71717a" font-family="monospace" font-size="11">upd: ${updated}</text>

  <g transform="translate(24, 62)">
    <rect width="136" height="58" rx="10" fill="#27272a" fill-opacity="0.6" stroke="#3f3f46" stroke-opacity="0.5"/>
    <text x="14" y="23" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="12">Репозитории</text>
    <text x="14" y="46" fill="#10b981" font-family="Segoe UI, Ubuntu, sans-serif" font-size="22" font-weight="700">${user.public_repos ?? 0}</text>

    <rect x="148" width="136" height="58" rx="10" fill="#27272a" fill-opacity="0.6" stroke="#3f3f46" stroke-opacity="0.5"/>
    <text x="162" y="23" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="12">Звёзды</text>
    <text x="162" y="46" fill="#fbbf24" font-family="Segoe UI, Ubuntu, sans-serif" font-size="22" font-weight="700">${totalStars}</text>

    <rect x="296" width="136" height="58" rx="10" fill="#27272a" fill-opacity="0.6" stroke="#3f3f46" stroke-opacity="0.5"/>
    <text x="310" y="23" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="12">Подписчики</text>
    <text x="310" y="46" fill="#38bdf8" font-family="Segoe UI, Ubuntu, sans-serif" font-size="22" font-weight="700">${user.followers ?? 0}</text>
  </g>

  <text x="24" y="146" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="12" font-weight="600">ОСНОВНЫЕ ЯЗЫКИ</text>
  <g transform="translate(24, 155)" clip-path="url(#barClip)">
    <rect width="${barWidth}" height="10" fill="#27272a"/>
    ${langBars}
  </g>

  <g transform="translate(24, 178)">
    ${langLabels}
  </g>
</svg>`;

  fs.writeFileSync('stats.svg', svg, 'utf8');
  console.log('stats.svg generated successfully');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
