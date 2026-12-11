/**
 * HTML renderer for `/changelog` (release index) and `/changelog/:slug` (full BLUF release posts).
 * Strict-CSP safe (zero inline scripts or styles).
 */
import { esc } from '../html.ts';
import { INSTALL_GUIDE_PATH } from '../onboarding.ts';
import { EXAMPLES_VERSION } from '../preview.ts';
import { paintCode, paintTerminal } from '../sessions.ts';
import type { PostBlock, PostSection, ReleasePost } from './types.ts';

const REPO = 'https://github.com/leostera/spock';
const LATEST_SLUG = `v${EXAMPLES_VERSION.replace(/\.0$/, '')}`;

const SPOCK_KEYWORDS =
  /\b(type|trait|struct|impl|action|spec|fn|model|const|use|let|require|any|all|exists|choose|as|in|if|else|match|for|self|Self|true|false)\b/g;

function paintSpock(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (line.trimStart().startsWith('//')) return `<span class="c">${esc(line)}</span>`;
      return esc(line).replace(SPOCK_KEYWORDS, '<span class="k">$1</span>');
    })
    .join('\n');
}

/** Render safe inline prose (`code`, **bold**, *italic*), escaping all raw HTML. */
export function inline(text: string): string {
  const codes: string[] = [];
  const stashed = text.replace(/`([^`]+)`/g, (_m, inner: string) => {
    const idx = codes.length;
    codes.push(`<code>${esc(inner)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  const formatted = esc(stashed)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return formatted.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => codes[Number(idx)] ?? '');
}

function shell(opts: {
  title: string;
  description: string;
  ogTitle: string;
  ogUrl: string;
  body: string;
}): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f6f9fa" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0a171b" media="(prefers-color-scheme: dark)">
<meta name="description" content="${esc(opts.description)}">
<meta property="og:title" content="${esc(opts.ogTitle)}">
<meta property="og:description" content="${esc(opts.description)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${esc(opts.ogUrl)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<title>${esc(opts.title)}</title>
</head>
<body>
<header class="topbar">
  <div class="container topbar-inner">
    <a class="wordmark" href="/">
      <img class="mark-sm" src="/spock.svg" width="28" height="28" alt="">
      <span>spock</span>
    </a>
    <nav class="topnav" aria-label="Primary">
      <a href="/try">Playground</a>
      <a href="/learn">Learn</a>
      <a href="/features">Features</a>
      <a href="/research">Research</a>
      <a href="/benchmarks">Benchmarks</a>
      <a href="/changelog" aria-current="page">Changelog</a>
      <a class="topnav-github" href="${REPO}" aria-label="spock on GitHub" title="spock on GitHub"><img src="/github.svg" width="20" height="20" alt=""></a>
    </nav>
  </div>
</header>

<main class="subpage">
${opts.body}
</main>

<footer class="site-footer">
  <div class="container footer-inner">
    <p>made with &lt;3 by <a href="https://github.com/leostera">@leostera</a> at <a href="https://cloudflare.com">@cloudflare</a> · <a href="/changelog/${esc(LATEST_SLUG)}">v${EXAMPLES_VERSION}</a></p>
    <p class="footer-links">
      <a href="${REPO}">GitHub</a>
      <a href="/learn">Learn</a>
      <a href="/features">Features</a>
      <a href="/research">Research</a>
      <a href="/benchmarks">Benchmarks</a>
      <a href="/changelog">Changelog</a>
      <a href="/book">The Little Checker</a>
      <a href="/try">Playground</a>
      <a href="${INSTALL_GUIDE_PATH}">install.md</a>
    </p>
  </div>
</footer>

<div class="live-toast" role="status" aria-live="polite" hidden></div>
</body>
</html>
`;
}

function renderBlock(block: PostBlock): string {
  switch (block.kind) {
    case 'p':
      return `<p class="cl-p">${inline(block.text)}</p>`;
    case 'bullets':
      return `<ul class="cl-items">
        ${block.items.map((item) => `<li>${inline(item)}</li>`).join('\n        ')}
      </ul>`;
    case 'code': {
      const painted =
        block.lang === 'terminal'
          ? paintTerminal(block.code)
          : block.lang === 'spock'
            ? paintSpock(block.code)
            : paintCode(block.code);
      const cls = block.lang === 'terminal' ? 'cl-code cl-code-term' : 'cl-code';
      const head = block.caption
        ? `<figcaption class="cl-code-bar"><span>${inline(block.caption)}</span><span class="cl-code-lang">${esc(block.lang)}</span></figcaption>`
        : '';
      return `<figure class="${cls}">
        ${head}
        <pre tabindex="0"><code>${painted}</code></pre>
      </figure>`;
    }
    case 'table': {
      const numSet = new Set(block.numericCols ?? []);
      const head = block.headers
        .map((h, i) => `<th scope="col"${numSet.has(i) ? ' class="cl-num"' : ''}>${esc(h)}</th>`)
        .join('');
      const rows = block.rows
        .map(
          (row) =>
            `<tr>${row
              .map((cell, i) =>
                i === 0
                  ? `<th scope="row">${esc(cell)}</th>`
                  : `<td${numSet.has(i) ? ' class="cl-num"' : ''}>${esc(cell)}</td>`,
              )
              .join('')}</tr>`,
        )
        .join('\n          ');
      const cap = block.caption ? `<figcaption class="cl-table-cap">${esc(block.caption)}</figcaption>` : '';
      return `<figure class="cl-table-fig">
        <div class="table-card cl-table-wrap">
          <table class="cl-table">
            <thead><tr>${head}</tr></thead>
            <tbody>
              ${rows}
            </tbody>
          </table>
        </div>
        ${cap}
      </figure>`;
    }
    case 'callout':
      return `<aside class="cl-callout">
        <p class="cl-callout-title">${esc(block.title)}</p>
        <p class="cl-callout-body">${inline(block.text)}</p>
      </aside>`;
    case 'links':
      return `<p class="cl-group-links">${block.items
        .map((l) => `<a class="inline-link" href="${esc(l.href)}">${esc(l.label)}</a>`)
        .join(' · ')}</p>`;
  }
}

function renderSection(sec: PostSection): string {
  return `<section class="cl-post-sec" id="${esc(sec.id)}" aria-labelledby="sec-${esc(sec.id)}">
    <h2 id="sec-${esc(sec.id)}">${esc(sec.heading)}</h2>
    ${sec.blocks.map(renderBlock).join('\n    ')}
  </section>`;
}

export function changelogIndex(posts: readonly ReleasePost[]): string {
  const rows = posts
    .map((p) => {
      const pills = p.highlights.map((h) => `<span class="cl-chip">${esc(h)}</span>`).join('');
      const diffLink = p.prevTag
        ? `<a class="paper-btn" href="${REPO}/compare/${esc(p.prevTag)}...${esc(p.tag)}">diff</a>`
        : '';
      return `<article class="cl-index-row" id="${esc(p.slug)}" aria-labelledby="idx-${esc(p.slug)}">
        <div class="cl-head">
          <div class="cl-meta">
            <a class="cl-ver" href="/changelog/${esc(p.slug)}">${esc(p.tag)}</a>
            ${p.badge ? `<span class="cl-badge">${esc(p.badge)}</span>` : ''}
            <time class="cl-date" datetime="${esc(p.date)}">${esc(p.date)}</time>
            <span class="cl-readtime">${p.readingMinutes} min read</span>
          </div>
          <div class="cl-actions">
            <a class="paper-btn paper-btn-primary" href="/changelog/${esc(p.slug)}">read post</a>
            <a class="paper-btn" href="${REPO}/releases/tag/${esc(p.tag)}">release</a>
            ${diffLink}
          </div>
        </div>
        <h2 id="idx-${esc(p.slug)}"><a href="/changelog/${esc(p.slug)}">${esc(p.title)}</a></h2>
        <p class="cl-summary">${esc(p.excerpt)}</p>
        <div class="cl-chips" aria-label="Highlights">${pills}</div>
        <p class="cl-index-cta"><a class="inline-link" href="/changelog/${esc(p.slug)}">Read the ${esc(p.tag)} release post →</a></p>
      </article>`;
    })
    .join('\n\n');

  return shell({
    title: 'Changelog — spock',
    ogTitle: 'Changelog — spock',
    ogUrl: 'https://spock.leostera.dev/changelog',
    description:
      'Release posts for Spock: Metal GPU speedups, Lean-proved COI & POR reductions, generics & linear traits, deterministic simulation testing, and tooling.',
    body: `  <section class="subpage-hero" aria-labelledby="changelog-title">
    <div class="container subpage-narrow">
      <h1 id="changelog-title">Changelog</h1>
      <p class="subpage-lede">
        Release posts explaining what shipped in each version of Spock, why we built it, and the measured impact. Every tag and archive also lives on <a class="inline-link" href="${REPO}/releases">GitHub Releases</a>.
      </p>
    </div>
  </section>

  <section class="subpage-band" aria-label="Release posts">
    <div class="container subpage-narrow">
      <div class="cl-index-list">
        ${rows}
      </div>
    </div>
  </section>`,
  });
}

export function changelogPost(
  post: ReleasePost,
  older: ReleasePost | undefined,
  newer: ReleasePost | undefined,
): string {
  const diffLink = post.prevTag
    ? `<a class="paper-btn" href="${REPO}/compare/${esc(post.prevTag)}...${esc(post.tag)}">diff</a>`
    : '';

  const toc =
    post.sections.length > 1
      ? `<nav class="jump-bar" aria-label="In this release">
        ${post.sections.map((s) => `<a class="jump-pill" href="#${esc(s.id)}">${esc(s.navLabel)}</a>`).join('\n        ')}
      </nav>`
      : '';

  const statsHtml = post.stats
    ? `<dl class="cl-stats" aria-label="Spock ${esc(post.version)} headline numbers">
        ${post.stats
          .map(
            (s) => `<div class="cl-stat">
          <dt>${esc(s.label)}</dt>
          <dd class="cl-stat-val">${esc(s.value)}</dd>
          ${s.note ? `<dd class="cl-stat-note">${esc(s.note)}</dd>` : ''}
        </div>`,
          )
          .join('\n        ')}
      </dl>`
    : '';

  const upgradeHtml = post.upgrade?.length
    ? `<div class="cl-upgrade-list" aria-label="Install commands">
        ${post.upgrade
          .map(
            (u) => `<div class="cl-upgrade">
          <span class="cl-upgrade-label">${esc(u.label)}</span>
          <code>${esc(u.command)}</code>
          <button type="button" class="paper-btn" data-copy="${esc(u.command)}" data-toast="Copied ${esc(u.label)} command">copy</button>
        </div>`,
          )
          .join('\n        ')}
      </div>`
    : '';

  const pager =
    older || newer
      ? `<nav class="cl-pager" aria-label="Adjacent releases">
        ${
          older
            ? `<a class="cl-pager-card" href="/changelog/${esc(older.slug)}">
          <span class="cl-pager-kicker">← Previous release</span>
          <strong>${esc(older.tag)}</strong>
          <small>${esc(older.title)}</small>
        </a>`
            : '<span></span>'
        }
        ${
          newer
            ? `<a class="cl-pager-card cl-pager-next" href="/changelog/${esc(newer.slug)}">
          <span class="cl-pager-kicker">Next release →</span>
          <strong>${esc(newer.tag)}</strong>
          <small>${esc(newer.title)}</small>
        </a>`
            : ''
        }
      </nav>`
      : '';

  return shell({
    title: `${post.tag} — Changelog — spock`,
    ogTitle: post.title,
    ogUrl: `https://spock.leostera.dev/changelog/${post.slug}`,
    description: post.bluf,
    body: `  <article class="cl-post" aria-labelledby="post-title">
    <header class="subpage-hero">
      <div class="container subpage-narrow">
        <p class="cl-crumb"><a class="inline-link" href="/changelog">← All releases</a></p>
        <div class="cl-head">
          <div class="cl-meta">
            <span class="cl-ver">${esc(post.tag)}</span>
            ${post.badge ? `<span class="cl-badge">${esc(post.badge)}</span>` : ''}
            <time class="cl-date" datetime="${esc(post.date)}">${esc(post.date)}</time>
            <span class="cl-readtime">${post.readingMinutes} min read</span>
          </div>
          <div class="cl-actions">
            <a class="paper-btn paper-btn-primary" href="${REPO}/releases/tag/${esc(post.tag)}">GitHub release</a>
            <a class="paper-btn" href="${REPO}/tree/${esc(post.tag)}">tree</a>
            ${diffLink}
          </div>
        </div>
        <h1 id="post-title">${esc(post.title)}</h1>
        <p class="cl-bluf">${inline(post.bluf)}</p>
        ${toc}
      </div>
    </header>

    <div class="subpage-band">
      <div class="container subpage-narrow">
        ${statsHtml}
        <div class="cl-post-body">
          ${post.sections.map(renderSection).join('\n\n          ')}
        </div>
        ${upgradeHtml}
        ${pager}
      </div>
    </div>
  </article>`,
  });
}

export function changelogNotFound(pathname: string): string {
  return shell({
    title: 'Release not found — spock',
    ogTitle: 'Release not found — spock',
    ogUrl: `https://spock.leostera.dev${pathname}`,
    description: 'That Spock release post does not exist.',
    body: `  <section class="subpage-hero">
    <div class="container subpage-narrow">
      <p class="cl-crumb"><a class="inline-link" href="/changelog">← All releases</a></p>
      <h1>Release not found</h1>
      <p class="subpage-lede">There is no release post at <code>${esc(pathname)}</code>. Browse every published Spock release on the <a class="inline-link" href="/changelog">changelog index</a>.</p>
    </div>
  </section>`,
  });
}
