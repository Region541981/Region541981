const fs = require("fs");

const USERNAME = "Region541981";
const HEADERS = { "User-Agent": "Region54-Stats-Generator" };

async function main() {
  const userRes = await fetch("https://github.com" + USERNAME, { headers: HEADERS });
  const user = await userRes.json();

  const reposRes = await fetch("https://github.com" + USERNAME + "/repos?per_page=100", { headers: HEADERS });
  const repos = await reposRes.json();

  let stars = 0;
  const langCount = {};

  if (Array.isArray(repos)) {
    for (const repo of repos) {
      stars += repo.stargazers_count || 0;
      if (repo.language) {
        langCount[repo.language] = (langCount[repo.language] || 0) + 1;
      }
    }
  }

  const totalLangs = Object.values(langCount).reduce((a, b) => a + b, 0) || 1;
  const topLangs = Object.entries(langCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const colors = {
    JavaScript: "#f1e05a",
    PHP: "#4F5D95",
    HTML: "#e34c26",
    CSS: "#563d7c",
    TypeScript: "#3178c6",
    Python: "#3572A5"
  };

  let barX = 32;
  const barWidth = 420;
  let progressRects = "";
  let legendItems = "";

  topLangs.forEach(([lang, count], idx) => {
    const pct = Math.round((count / totalLangs) * 100);
    const w = Math.max(8, Math.round((count / totalLangs) * barWidth));
    const color = colors[lang] || "#10b981";
    progressRects += '<rect x="' + barX + '" y="138" width="' + w + '" height="10" fill="' + color + '" rx="2" />';
    barX += w + 2;

    const lx = 32 + (idx % 2) * 215;
    const ly = 170 + Math.floor(idx / 2) * 22;
    legendItems +=
      '<circle cx="' + (lx + 5) + '" cy="' + (ly - 4) + '" r="5" fill="' + color + '" />' +
      '<text x="' + (lx + 16) + '" y="' + ly + '" fill="#d4d4d8" font-family="Segoe UI, Ubuntu, sans-serif" font-size="13">' +
      lang + " (" + pct + "%)</text>";
  });

  if (topLangs.length === 0) {
    progressRects = '<rect x="32" y="138" width="420" height="10" fill="#10b981" rx="5" />';
    legendItems = '<text x="32" y="170" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="13">JavaScript • PHP • HTML/CSS</text>';
  }

  const publicRepos = user.public_repos || 0;
  const followers = user.followers || 0;

  const svg = [
    '<svg width="495" height="210" viewBox="0 0 495 210" fill="none" xmlns="http://w3.org">',
    '  <defs>',
    '    <linearGradient id="cardBg" x1="0" y1="0" x2="495" y2="210" gradientUnits="userSpaceOnUse">',
    '      <stop offset="0%" stop-color="#09090b"/>',
    '      <stop offset="100%" stop-color="#18181b"/>',
    '    </linearGradient>',
    '  </defs>',
    '  <rect x="1" y="1" width="493" height="208" rx="14" fill="url(#cardBg)" stroke="#10b981" stroke-opacity="0.45" stroke-width="1.5"/>',
    '  <text x="32" y="38" fill="#10b981" font-family="Segoe UI, Ubuntu, sans-serif" font-size="18" font-weight="700">Статистика GitHub • Region54</text>',
    '  <g transform="translate(32, 62)">',
    '    <rect width="132" height="54" rx="8" fill="#27272a" stroke="#3f3f46"/>',
    '    <text x="66" y="24" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Ubuntu, sans-serif" font-size="18" font-weight="700">' + publicRepos + '</text>',
    '    <text x="66" y="42" text-anchor="middle" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="12">Репозитории</text>',
    '  </g>',
    '  <g transform="translate(178, 62)">',
    '    <rect width="132" height="54" rx="8" fill="#27272a" stroke="#3f3f46"/>',
    '    <text x="66" y="24" text-anchor="middle" fill="#10b981" font-family="Segoe UI, Ubuntu, sans-serif" font-size="18" font-weight="700">' + stars + '</text>',
    '    <text x="66" y="42" text-anchor="middle" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="12">Всего звёзд</text>',
    '  </g>',
    '  <g transform="translate(324, 62)">',
    '    <rect width="132" height="54" rx="8" fill="#27272a" stroke="#3f3f46"/>',
    '    <text x="66" y="24" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Ubuntu, sans-serif" font-size="18" font-weight="700">' + followers + '</text>',
    '    <text x="66" y="42" text-anchor="middle" fill="#a1a1aa" font-family="Segoe UI, Ubuntu, sans-serif" font-size="12">Подписчики</text>',
    '  </g>',
    '  ' + progressRects,
    '  ' + legendItems,
    '</svg>'
  ].join("\n");

  fs.writeFileSync("stats.svg", svg, "utf8");
  console.log("stats.svg generated successfully");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
