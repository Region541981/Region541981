"use strict";

/**
 * Generates a GitHub stats card (stats.svg) for the profile README.
 *
 * Data source: GitHub GraphQL API v4. When the token can see private
 * repositories, they are included in the repository, star, commit and
 * language totals.
 *
 * Auth: GH_TOKEN (preferred) or GITHUB_TOKEN with `repo` scope.
 *
 * Run: node generate-stats.js
 */

const fs = require("fs");
const path = require("path");

const USERNAME = "Region541981";
const GRAPHQL_URL = "https://api.github.com/graphql";
const OUTPUT = path.join(__dirname, "stats.svg");
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";
const USING_FALLBACK_TOKEN = !process.env.GH_TOKEN && Boolean(process.env.GITHUB_TOKEN);

// === Настройки плавной неоновой подсветки рамки ===
const NEON_SPEED = "12s";      // Скорость полного оборота ("12s" — плавно, "18s" — медленнее, "7s" — быстрее)
const NEON_DIRECTION = "ccw";  // Направление: "ccw" — против часовой стрелки, "cw" — по часовой стрелке

const PROFILE_QUERY = `
query ProfileStats($login: String!, $after: String) {
  user(login: $login) {
    login
    name
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
    }
    repositories(
      ownerAffiliations: OWNER
      isFork: false
      first: 100
      after: $after
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}`;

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

async function fetchGraphQL(query, variables, attempts = 3) {
  if (!TOKEN) {
    throw new Error(
      "GitHub token is missing. Set GH_TOKEN (preferred) or GITHUB_TOKEN with `repo` scope."
    );
  }

  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(GRAPHQL_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          Accept: "application/json",
          "Content-Type": "application/json",
          "User-Agent": "Region541981-stats-card"
        },
        body: JSON.stringify({ query, variables })
      });

      const raw = await res.text();
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        throw new Error(`GitHub GraphQL returned invalid JSON (HTTP ${res.status}): ${raw.slice(0, 240)}`);
      }

      if (Array.isArray(payload.errors) && payload.errors.length > 0) {
        const details = payload.errors.map((err) => err.message).join("; ");
        const error = new Error(`GitHub GraphQL error (HTTP ${res.status}): ${details}`);
        error.retryable = res.status === 403 || res.status === 429 || res.status >= 500;
        throw error;
      }
      if (!res.ok) {
        const apiMessage = payload.message ? ` — ${payload.message}` : "";
        const error = new Error(`GitHub GraphQL HTTP ${res.status}${apiMessage}: ${raw.slice(0, 240)}`);
        error.retryable = res.status === 403 || res.status === 429 || res.status >= 500;
        throw error;
      }
      if (!payload.data) {
        throw new Error("GitHub GraphQL returned no data");
      }

      return payload.data;
    } catch (err) {
      lastError = err;
      if (err.retryable === false) throw err;
      if (attempt < attempts - 1) await sleep(1000 * (attempt + 1));
    }
  }

  throw lastError;
}

async function fetchProfile() {
  let login = USERNAME;
  let name = "";
  let repositoryCount = 0;
  let stars = 0;
  let commitCount = 0;
  const languageBytes = new Map();
  let after = null;

  for (let page = 0; page < 20; page += 1) {
    const data = await fetchGraphQL(PROFILE_QUERY, { login: USERNAME, after });
    const user = data && data.user;
    if (!user) {
      throw new Error(
        `GitHub user "${USERNAME}" was not found. Check that the token is valid and has access to the account.`
      );
    }

    login = user.login || login;
    name = user.name || name;

    const contributions = user.contributionsCollection || {};
    commitCount =
      (contributions.totalCommitContributions || 0) + (contributions.restrictedContributionsCount || 0);

    const repositories = user.repositories;
    if (!repositories) break;

    repositoryCount = repositories.totalCount || repositoryCount;

    for (const repo of repositories.nodes || []) {
      stars += repo.stargazerCount || 0;
      for (const edge of (repo.languages && repo.languages.edges) || []) {
        const language = edge.node && edge.node.name;
        if (!language) continue;
        const entry = languageBytes.get(language) || { bytes: 0, color: null };
        entry.bytes += edge.size || 0;
        entry.color = entry.color || (edge.node.color || null);
        languageBytes.set(language, entry);
      }
    }

    if (!repositories.pageInfo || !repositories.pageInfo.hasNextPage) break;
    after = repositories.pageInfo.endCursor;
  }

  return { login, name, repositoryCount, stars, commitCount, languageBytes };
}

function formatPercent(share) {
  const pct = share * 100;
  if (pct >= 10) return Math.round(pct) + "%";
  return (Math.round(pct * 10) / 10).toFixed(1) + "%";
}

function statTile({ x, y, w, h, label, value, icon, accent }) {
  const gradId = `card-grad-${Math.round(x)}-${Math.round(y)}`;
  return [
    `<g>`,
    `  <defs>`,
    `    <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="0%">`,
    `      <stop offset="0%" stop-color="${accent}" stop-opacity="1"/>`,
    `      <stop offset="28%" stop-color="${accent}" stop-opacity="0.65"/>`,
    `      <stop offset="55%" stop-color="#303036" stop-opacity="1"/>`,
    `      <stop offset="100%" stop-color="#303036" stop-opacity="1"/>`,
    `    </linearGradient>`,
    `  </defs>`,
    `  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="#18181b" stroke="url(#${gradId})" stroke-width="1.4"/>`,
    `  <text x="${x + 18}" y="${y + 25}" fill="#71717a" font-family="${FONT}" font-size="10" font-weight="600" letter-spacing="1.4">${esc(label)}</text>`,
    `  <text x="${x + 18}" y="${y + 62}" fill="#fafafa" font-family="${FONT}" font-size="27" font-weight="700" letter-spacing="-0.5">${esc(value)}</text>`,
    `  <g transform="translate(${x + w - 36} ${y + 18})" fill="none" stroke="${accent}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.9">${icon}</g>`,
    `</g>`
  ].join("\n");
}

async function main() {
  if (!TOKEN) {
    console.error("GH_TOKEN / GITHUB_TOKEN is not set.");
    console.error("Set one of them to a token with `repo` scope, then run the script again.");
    process.exit(1);
  }
  if (USING_FALLBACK_TOKEN) {
    console.warn(
      "GH_TOKEN is not set — falling back to GITHUB_TOKEN. Private repositories may not be visible."
    );
  }

  const profile = await fetchProfile();
  const { login, name, repositoryCount, stars, commitCount } = profile;

  let languages = [...profile.languageBytes.entries()]
    .filter(([, entry]) => entry.bytes > 0)
    .sort((a, b) => b[1].bytes - a[1].bytes);
  const languageCount = languages.length;
  const totalBytes = languages.reduce((sum, [, entry]) => sum + entry.bytes, 0) || 1;
  languages = languages.slice(0, 9).map(([languageName, entry]) => ({
    name: languageName,
    share: entry.bytes / totalBytes,
    color: LANGUAGE_COLORS[languageName] || entry.color || "#3d8fc4"
  }));

  if (languages.length === 0) {
    languages = [{ name: "JavaScript", share: 1, color: "#3d8fc4" }];
  }

  // ---------- layout ----------
  const W = 860;
  const H = 340;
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
  languages.forEach((language, index) => {
    const isLast = index === languages.length - 1;
    const width = isLast ? barX + barW - cursor : Math.max(1, available * language.share);
    segments += `<rect x="${cursor.toFixed(2)}" y="${barY}" width="${width.toFixed(2)}" height="${barH}" fill="${language.color}"/>`;
    cursor += width + barGap;
  });

  let legend = "";
  const legendCols = 3;
  const legendCol = CONTENT / legendCols;
  const legendRowGap = 22;
  languages.forEach((language, index) => {
    const col = index % legendCols;
    const row = Math.floor(index / legendCols);
    const x = PAD + col * legendCol;
    const y = 273 + row * legendRowGap;
    legend +=
      `<circle cx="${(x + 4).toFixed(1)}" cy="${y - 4}" r="4" fill="${language.color}"/>` +
      `<text x="${(x + 14).toFixed(1)}" y="${y}" fill="#d4d4d8" font-family="${FONT}" font-size="12" font-weight="500">` +
      `${esc(language.name)}<tspan dx="7" fill="#71717a" font-weight="400">${formatPercent(language.share)}</tspan></text>`;
  });

  const updated = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });

  const icons = {
    repos: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    commits: '<circle cx="12" cy="12" r="4"/><path d="M1.5 12H8M16 12h6.5"/>',
    star: '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"/>',
    languages: '<path d="M16 18l6-6-6-6"/><path d="M8 6l-6 6 6 6"/>'
  };

  const topLanguagesText = languages
    .map((language) => `${language.name} ${formatPercent(language.share)}`)
    .join(", ");

  const rotFrom = NEON_DIRECTION === "ccw" ? "360 0.5 0.5" : "0 0.5 0.5";
  const rotTo = NEON_DIRECTION === "ccw" ? "0 0.5 0.5" : "360 0.5 0.5";

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="statsTitle statsDesc">
  <title id="statsTitle">GitHub statistics for ${esc(USERNAME)}</title>
  <desc id="statsDesc">${esc(repositoryCount)} repositories (public and private), ${esc(commitCount)} commits in the last year, ${esc(stars)} stars. Top languages: ${esc(topLanguagesText)}.</desc>
  <defs>
    <linearGradient id="cardBg" x1="0" y1="0" x2="${W}" y2="${H}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#09090b"/>
      <stop offset="55%" stop-color="#0f0f11"/>
      <stop offset="100%" stop-color="#141417"/>
    </linearGradient>
    <radialGradient id="outerGlow" cx="12%" cy="0%" r="55%" fx="12%" fy="0%">
      <stop offset="0%" stop-color="#ea580c" stop-opacity="0.18"/>
      <stop offset="55%" stop-color="#ea580c" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="#141417" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="frameStroke" x1="0%" y1="0%" x2="55%" y2="35%">
      <stop offset="0%" stop-color="#f97316" stop-opacity="0.95"/>
      <stop offset="30%" stop-color="#ea580c" stop-opacity="0.45"/>
      <stop offset="62%" stop-color="#303036" stop-opacity="1"/>
      <stop offset="100%" stop-color="#303036" stop-opacity="1"/>
    </linearGradient>
    <linearGradient id="frameSweep" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fb923c" stop-opacity="0"/>
      <stop offset="32%" stop-color="#fb923c" stop-opacity="0"/>
      <stop offset="39%" stop-color="#fb923c" stop-opacity="0.35"/>
      <stop offset="44%" stop-color="#fbbf24" stop-opacity="0.8"/>
      <stop offset="48%" stop-color="#a78bfa" stop-opacity="0.95"/>
      <stop offset="50%" stop-color="#fff7ed" stop-opacity="1"/>
      <stop offset="53%" stop-color="#38bdf8" stop-opacity="0.95"/>
      <stop offset="57%" stop-color="#a3e635" stop-opacity="0.8"/>
      <stop offset="62%" stop-color="#a3e635" stop-opacity="0.25"/>
      <stop offset="68%" stop-color="#a3e635" stop-opacity="0"/>
      <stop offset="100%" stop-color="#a3e635" stop-opacity="0"/>
      <animateTransform attributeName="gradientTransform" type="rotate"
        from="${rotFrom}" to="${rotTo}" dur="${NEON_SPEED}" repeatCount="indefinite"/>
    </linearGradient>
    <clipPath id="barClip">
      <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="${barH / 2}"/>
    </clipPath>
  </defs>

  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="15.25" fill="url(#cardBg)"/>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="15.25" fill="url(#outerGlow)"/>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="15.25" stroke="url(#frameStroke)" stroke-width="1.5"/>
  <rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="15.25" stroke="url(#frameSweep)" stroke-width="2" opacity="0.95"/>

  <g>
    <circle cx="${PAD + 4}" cy="33" r="4" fill="#C15F3C">
      <animate attributeName="opacity" values="1;0.35;1" dur="2.4s" repeatCount="indefinite"/>
    </circle>
    <text x="${PAD + 16}" y="37" fill="#C15F3C" font-family="${MONO}" font-size="10" font-weight="600" letter-spacing="2">GITHUB STATS</text>
    <text x="${PAD}" y="72" fill="#fafafa" font-family="${FONT}" font-size="28" font-weight="700" letter-spacing="-0.6">${esc(name || login)}</text>
    <text x="${PAD}" y="92" fill="#71717a" font-family="${FONT}" font-size="12.5">@${esc(login)} · Developer &amp; toolmaker</text>

    <text x="${W - PAD}" y="33" text-anchor="end" fill="#52525b" font-family="${MONO}" font-size="10" font-weight="600" letter-spacing="1.6">UPDATED</text>
    <text x="${W - PAD}" y="55" text-anchor="end" fill="#d4d4d8" font-family="${FONT}" font-size="12.5">${esc(updated)}</text>
    <text x="${W - PAD}" y="92" text-anchor="end" fill="#52525b" font-family="${FONT}" font-size="11">auto-refreshed via Actions</text>
  </g>

  <line x1="${PAD}" y1="104" x2="${W - PAD}" y2="104" stroke="#27272a" stroke-width="1"/>

  ${statTile({ x: PAD, y: tileY, w: tileW, h: tileH, label: "REPOSITORIES", value: repositoryCount, icon: icons.repos, accent: "#A3E635" })}
  ${statTile({ x: PAD + tileW + tileGap, y: tileY, w: tileW, h: tileH, label: "COMMITS (1Y)", value: commitCount, icon: icons.commits, accent: "#38bdf8" })}
  ${statTile({ x: PAD + (tileW + tileGap) * 2, y: tileY, w: tileW, h: tileH, label: "TOTAL STARS", value: stars, icon: icons.star, accent: "#fbbf24" })}
  ${statTile({ x: PAD + (tileW + tileGap) * 3, y: tileY, w: tileW, h: tileH, label: "LANGUAGES", value: languageCount, icon: icons.languages, accent: "#a78bfa" })}

  <text x="${PAD}" y="222" fill="#71717a" font-family="${MONO}" font-size="10" font-weight="600" letter-spacing="1.5">LANGUAGE DISTRIBUTION</text>
  <text x="${W - PAD}" y="222" text-anchor="end" fill="#3f3f46" font-family="${MONO}" font-size="10" letter-spacing="1">public + private</text>

  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="${barH / 2}" fill="#27272a"/>
  <g clip-path="url(#barClip)">${segments}</g>

  ${legend}
</svg>
`;

  fs.writeFileSync(OUTPUT, svg, "utf8");
  console.log(
    `stats.svg generated: ${repositoryCount} repos, ${commitCount} commits (1y), ${stars} stars, ` +
      `${languageCount} languages (${topLanguagesText})`
  );
}

main().catch((err) => {
  console.error("Failed to generate stats.svg:", err.message || err);
  if (!TOKEN) {
    console.error("Hint: set GH_TOKEN (preferred) or GITHUB_TOKEN with \`repo\` scope.");
  } else {
    console.error("Hint: make sure the token has \`repo\` scope to include private repositories.");
  }
  process.exit(1);
});