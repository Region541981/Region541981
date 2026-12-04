"use strict";

/**
 * Generates a GitHub stats card (stats.svg) for the profile README.
 *
 * Data source: GitHub REST API v3.
 * Auth: set GITHUB_TOKEN (or GH_TOKEN) to raise the rate limit; the script
 * also works unauthenticated for public data.
 *
 * Run: node generate-stats.js
 */

const fs = require("fs");
const path = require("path");

const USERNAME = "Region541981";
const API = "https://api.github.com";
const OUTPUT = path.join(__dirname, "stats.svg");
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

const HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "Region541981-stats-card",
  "X-GitHub-Api-Version": "2022-11-28",
  ...(TOKEN ? { Authorization: "Bearer " + TOKEN } : {})
};

const LANGUAGE_COLORS = {
  JavaScript: "#f1e05a",
  TypeScript: "#60a5fa",
  PHP: "#8892bf",
  CSS: "#c084fc",
  HTML: "#fb923c",
  Python: "#4b8bbe",
  Vue: "#34d399",
  Svelte: "#ff3e00",
  Shell: "#a3e635",
  Dockerfile: "#38bdf8",
  SCSS: "#f472b6"
};

const FONT = "'Segoe UI', -apple-system, BlinkMacSystemFont, Ubuntu, Roboto, sans-serif";
const MONO = "'JetBrains Mono', 'SFMono-Regular', Consolas, 'Liberation Mono', monospace";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

async function fetchJson(url, attempts = 3) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (res.ok) return await res.json();

      const body = await res.text();
      const message = `GitHub API ${res.status} for ${url}: ${body.slice(0, 240)}`;
      const retryable = res.status === 403 || res.status === 429 || res.status >= 500;
      if (!retryable) throw new Error(message);

      lastError = new Error(message);
      if (res.status === 403 && /rate limit/i.test(body)) {
        const reset = res.headers.get("x-ratelimit-reset");
        if (reset) {
          lastError.message += ` (rate limit resets at ${new Date(Number(reset) * 1000).toISOString()})`;
        }
      }
    } catch (err) {
      lastError = err;
    }
    if (attempt < attempts - 1) await sleep(1000 * (attempt + 1));
  }
  throw lastError;
}

async function fetchAllRepos() {
  const repos = [];
  for (let page = 1; page <= 10; page += 1) {
    const batch = await fetchJson(`${API}/users/${USERNAME}/repos?per_page=100&page=${page}&sort=pushed`);
    if (!Array.isArray(batch)) throw new Error("Unexpected repositories payload from GitHub API");
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos;
}

function formatPercent(share) {
  const pct = share * 100;
  if (pct >= 10) return Math.round(pct) + "%";
  return (Math.round(pct * 10) / 10).toFixed(1) + "%";
}

function statTile({ x, y, w, h, label, value, icon, accent }) {
  return [
    `<g>`,
    `  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#18181b" stroke="#27272a"/>`,
    `  <rect x="${x}" y="${y}" width="3" height="${h}" rx="1.5" fill="${accent}" opacity="0.85"/>`,
    `  <text x="${x + 18}" y="${y + 25}" fill="#71717a" font-family="${FONT}" font-size="10" font-weight="600" letter-spacing="1.4">${esc(label)}</text>`,
    `  <text x="${x + 18}" y="${y + 62}" fill="#fafafa" font-family="${FONT}" font-size="27" font-weight="700" letter-spacing="-0.5">${esc(value)}</text>`,
    `  <g transform="translate(${x + w - 36} ${y + 18})" fill="none" stroke="${accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9">${icon}</g>`,
    `</g>`
  ].join("\n");
}

async function main() {
  const user = await fetchJson(`${API}/users/${USERNAME}`);
  const repos = await fetchAllRepos();

  const ownRepos = repos.filter((repo) => !repo.fork);
  const stars = ownRepos.reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0);
  const followers = user.followers || 0;
  const publicRepos = user.public_repos ?? ownRepos.length;

  // Aggregate language bytes across owned repositories for a real distribution.
  const languageBytes = {};
  await Promise.all(
    ownRepos.map(async (repo) => {
      try {
        const langs = await fetchJson(`${API}/repos/${USERNAME}/${repo.name}/languages`);
        for (const [lang, bytes] of Object.entries(langs || {})) {
          languageBytes[lang] = (languageBytes[lang] || 0) + bytes;
        }
      } catch (err) {
        console.warn(`Warning: could not read languages for ${repo.name}: ${err.message}`);
        if (repo.language) languageBytes[repo.language] = (languageBytes[repo.language] || 0) + 1;
      }
    })
  );

  let languages = Object.entries(languageBytes)
    .filter(([, bytes]) => bytes > 0)
    .sort((a, b) => b[1] - a[1]);
  const languageCount = languages.length;
  const totalBytes = languages.reduce((sum, [, bytes]) => sum + bytes, 0) || 1;
  languages = languages.slice(0, 4).map(([name, bytes]) => ({ name, share: bytes / totalBytes }));

  if (languages.length === 0) {
    languages = [{ name: "JavaScript", share: 1 }];
  }

  // ---------- layout ----------
  const W = 860;
  const H = 300;
  const PAD = 32;
  const CONTENT = W - PAD * 2;
  const tileGap = 16;
  const tileW = (CONTENT - tileGap * 3) / 4;
  const tileY = 112;
  const tileH = 78;

  const barX = PAD;
  const barY = 240;
  const barW = CONTENT;
  const barH = 12;
  const barGap = 2;
  const available = barW - barGap * (languages.length - 1);

  let cursor = barX;
  let segments = "";
  languages.forEach((lang, index) => {
    const isLast = index === languages.length - 1;
    const width = isLast ? barX + barW - cursor : Math.max(1, available * lang.share);
    const color = LANGUAGE_COLORS[lang.name] || "#10b981";
    segments += `<rect x="${cursor.toFixed(2)}" y="${barY}" width="${width.toFixed(2)}" height="${barH}" fill="${color}"/>`;
    cursor += width + barGap;
  });

  let legend = "";
  const legendCol = CONTENT / 4;
  languages.forEach((lang, index) => {
    const x = PAD + index * legendCol;
    const color = LANGUAGE_COLORS[lang.name] || "#10b981";
    legend +=
      `<circle cx="${(x + 4).toFixed(1)}" cy="271" r="4" fill="${color}"/>` +
      `<text x="${(x + 14).toFixed(1)}" y="275" fill="#d4d4d8" font-family="${FONT}" font-size="12" font-weight="500">` +
      `${esc(lang.name)}<tspan dx="7" fill="#71717a" font-weight="400">${formatPercent(lang.share)}</tspan></text>`;
  });

  const updated = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });

  const icons = {
    repos: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    star: '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"/>',
    followers: '<path d="M17 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    languages: '<path d="M16 18l6-6-6-6"/><path d="M8 6l-6 6 6 6"/>'
  };

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="statsTitle statsDesc">
  <title id="statsTitle">GitHub statistics for ${esc(USERNAME)}</title>
  <desc id="statsDesc">${esc(publicRepos)} public repositories, ${esc(stars)} stars, ${esc(followers)} followers. Top languages: ${esc(languages.map((l) => l.name).join(", "))}.</desc>
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="${W}" y2="${H}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#09090b"/>
      <stop offset="55%" stop-color="#0f0f11"/>
      <stop offset="100%" stop-color="#141417"/>
    </linearGradient>
    <radialGradient id="glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(760 40) rotate(135) scale(420 260)">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="${W}" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.9"/>
      <stop offset="50%" stop-color="#34d399" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="barClip"><rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="${barH / 2}"/></clipPath>
  </defs>

  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="15.25" fill="url(#cardBg)"/>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="15.25" fill="url(#glow)"/>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="15.25" stroke="#27272a" stroke-width="1.5"/>
  <path d="M17 1.5H${W - 17}" stroke="url(#accent)" stroke-width="1.5"/>

  <g>
    <circle cx="${PAD + 4}" cy="33" r="4" fill="#10b981">
      <animate attributeName="opacity" values="1;0.35;1" dur="2.4s" repeatCount="indefinite"/>
    </circle>
    <text x="${PAD + 16}" y="37" fill="#34d399" font-family="${MONO}" font-size="10" font-weight="600" letter-spacing="2">GITHUB STATS</text>
    <text x="${PAD}" y="72" fill="#fafafa" font-family="${FONT}" font-size="28" font-weight="700" letter-spacing="-0.6">${esc(user.name || user.login)}</text>
    <text x="${PAD}" y="92" fill="#71717a" font-family="${FONT}" font-size="12.5">@${esc(user.login)} · Developer &amp; toolmaker</text>

    <text x="${W - PAD}" y="33" text-anchor="end" fill="#52525b" font-family="${MONO}" font-size="10" font-weight="600" letter-spacing="1.6">UPDATED</text>
    <text x="${W - PAD}" y="55" text-anchor="end" fill="#d4d4d8" font-family="${FONT}" font-size="12.5">${esc(updated)}</text>
    <text x="${W - PAD}" y="92" text-anchor="end" fill="#52525b" font-family="${FONT}" font-size="11">auto-refreshed via Actions</text>
  </g>

  <line x1="${PAD}" y1="104" x2="${W - PAD}" y2="104" stroke="#27272a" stroke-width="1"/>

  ${statTile({ x: PAD, y: tileY, w: tileW, h: tileH, label: "REPOSITORIES", value: publicRepos, icon: icons.repos, accent: "#10b981" })}
  ${statTile({ x: PAD + tileW + tileGap, y: tileY, w: tileW, h: tileH, label: "TOTAL STARS", value: stars, icon: icons.star, accent: "#fbbf24" })}
  ${statTile({ x: PAD + (tileW + tileGap) * 2, y: tileY, w: tileW, h: tileH, label: "FOLLOWERS", value: followers, icon: icons.followers, accent: "#38bdf8" })}
  ${statTile({ x: PAD + (tileW + tileGap) * 3, y: tileY, w: tileW, h: tileH, label: "LANGUAGES", value: languageCount, icon: icons.languages, accent: "#a78bfa" })}

  <text x="${PAD}" y="222" fill="#71717a" font-family="${MONO}" font-size="10" font-weight="600" letter-spacing="1.5">LANGUAGE DISTRIBUTION</text>
  <text x="${W - PAD}" y="222" text-anchor="end" fill="#3f3f46" font-family="${MONO}" font-size="10" letter-spacing="1">by code volume</text>

  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="${barH / 2}" fill="#27272a"/>
  <g clip-path="url(#barClip)">${segments}</g>

  ${legend}
</svg>
`;

  fs.writeFileSync(OUTPUT, svg, "utf8");
  console.log(
    `stats.svg generated: ${publicRepos} repos, ${stars} stars, ${followers} followers, ` +
      `${languageCount} languages (${languages.map((l) => `${l.name} ${formatPercent(l.share)}`).join(", ")})`
  );
}

main().catch((err) => {
  console.error("Failed to generate stats.svg:", err.message || err);
  if (!TOKEN) console.error("Hint: set GITHUB_TOKEN to avoid the 60 requests/hour limit.");
  process.exit(1);
});
