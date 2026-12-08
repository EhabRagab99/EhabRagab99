import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_USERNAME || 'EhabRagab99';
const TOKEN = process.env.GITHUB_TOKEN || '';
const README_PATH = path.resolve(process.cwd(), 'README.md');

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': `${USERNAME}-profile-updater`,
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function fetchJson(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status} for ${url}: ${await response.text()}`);
  }
  return response.json();
}

function replaceBlock(content, marker, replacement) {
  const startTag = `<!-- ${marker}:START -->`;
  const endTag = `<!-- ${marker}:END -->`;
  const pattern = new RegExp(`${startTag}[\\s\\S]*?${endTag}`, 'm');
  if (!pattern.test(content)) {
    throw new Error(`Missing marker block ${startTag} ... ${endTag} in README.md`);
  }
  return content.replace(pattern, `${startTag}\n${replacement}\n${endTag}`);
}

function formatDate(isoString) {
  return isoString ? isoString.slice(0, 10) : '—';
}

function formatActivity(prs, events) {
  const lines = [];

  for (const pr of prs.slice(0, 5)) {
    const repo = pr.repository_url.replace('https://api.github.com/repos/', '');
    const state = pr.pull_request?.merged_at ? 'Merged' : pr.state === 'open' ? 'Open' : 'Closed';
    lines.push(`- **PR (${state})** [${repo}#${pr.number}](${pr.html_url}) — ${pr.title} (${formatDate(pr.updated_at)})`);
  }

  const seenRepos = new Set();
  for (const event of events) {
    if (lines.length >= 7) break;
    const repo = event.repo?.name;
    if (!repo || repo === `${USERNAME}/${USERNAME}` || seenRepos.has(repo)) continue;
    if (event.type === 'PushEvent') {
      seenRepos.add(repo);
      lines.push(`- **Push** to [${repo}](https://github.com/${repo}) (${formatDate(event.created_at)})`);
    } else if (event.type === 'CreateEvent' && event.payload?.ref_type === 'repository') {
      seenRepos.add(repo);
      lines.push(`- **Created** [${repo}](https://github.com/${repo}) (${formatDate(event.created_at)})`);
    }
  }

  if (lines.length === 0) {
    lines.push('- Active across private production repositories and open-source maintenance.');
  }
  return lines.join('\n');
}

function formatStats(user, totalPrCount, todayIso) {
  return [
    '| Metric | Value |',
    '|--------|-------|',
    `| Public Repositories | ${user.public_repos} |`,
    `| Followers | ${user.followers} |`,
    `| Public Pull Requests | ${totalPrCount} |`,
    `| Last Synced | ${todayIso} (UTC) |`,
  ].join('\n');
}

async function main() {
  const [user, prSearch, events] = await Promise.all([
    fetchJson(`https://api.github.com/users/${USERNAME}`),
    fetchJson(`https://api.github.com/search/issues?q=author:${USERNAME}+type:pr+is:public&sort=updated&per_page=5`),
    fetchJson(`https://api.github.com/users/${USERNAME}/events/public?per_page=30`),
  ]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const original = fs.readFileSync(README_PATH, 'utf8');

  let updated = replaceBlock(original, 'AUTO-ACTIVITY', formatActivity(prSearch.items || [], events || []));
  updated = replaceBlock(updated, 'AUTO-STATS', formatStats(user, prSearch.total_count ?? 0, todayIso));

  if (updated !== original) {
    fs.writeFileSync(README_PATH, updated, 'utf8');
    console.log('README.md updated successfully.');
  } else {
    console.log('README.md already up to date.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
