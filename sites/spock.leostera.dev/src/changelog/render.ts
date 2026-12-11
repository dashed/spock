/**
 * HTML renderer for `/changelog` (index) and `/changelog/:slug` (clean editorial release posts).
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

/** Render safe inline prose (`code`, [label](href), **bold**, *italic*), escaping all raw HTML. */
export function inline(text: string): string {
  const slots: string[] = [];
  const stash = (html: string): string => {
    const idx = slots.length;
    slots.push(html);
    return `\u0000SLOT${idx}\u0000`;
  };
  const withCode = text.replace(/`([^`]+)`/g, (_m, inner: string) => stash(`<code>${esc(inner)}</code>`));
  const withLinks = withCode.replace(
    /\[([^\]]+)\]\(((?:https:\/\/|\/)[^)\s]+)\)/g,
    (_m, label: string, href: string) => stash(`<a class="inline-link" href="${esc(href)}">${esc(label)}</a>`),
  );
  const formatted = esc(withLinks)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return formatted.replace(/\u0000SLOT(\d+)\u0000/g, (_m, idx: string) => slots[Number(idx)] ?? '');
}

function shell(opts: {
  title: string;
  description: string;
  ogTitle: string;
  ogUrl: string;
  body: string;
  extraScripts?: readonly string[];
}): string {
  const scripts = (opts.extraScripts ?? [])
    .map((src) => `\n<script src="${esc(src)}" defer></script>`)
    .join('');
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
<script src="/site.js" defer></script>${scripts}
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
      return `<figure class="cl-table-fig cl-breakout">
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
    case 'viz':
      return `<figure class="cl-viz-fig cl-breakout" data-viz="${esc(block.viz)}">
        <div class="cl-viz-card">
          <div class="cl-viz-top">
            <span class="cl-viz-title">Interactive: Cone-of-Influence projection</span>
            <span class="cl-viz-count" data-coi-count>12 states</span>
          </div>
          <div class="cl-viz-stage">
            <canvas role="img" aria-label="Animated state graph showing 12 states across val and retries collapsing into 3 states when retries is outside the invariant's cone of influence"></canvas>
          </div>
          <p class="cl-viz-status" data-coi-status aria-live="polite">Without projection, every logical value of val is multiplied by every value of retries (3 × 4 = 12 states).</p>
          <div class="cl-viz-controls">
            <div class="cl-viz-phases" role="group" aria-label="Animation step">
              <button type="button" class="cl-viz-btn" data-coi-phase="0" aria-pressed="true">1. Full graph</button>
              <button type="button" class="cl-viz-btn" data-coi-phase="1" aria-pressed="false">2. Trace cone</button>
              <button type="button" class="cl-viz-btn" data-coi-phase="2" aria-pressed="false">3. Collapse</button>
              <button type="button" class="cl-viz-btn" data-coi-play aria-pressed="true">Pause</button>
            </div>
            <button type="button" class="cl-viz-btn cl-viz-toggle" data-coi-retries aria-pressed="false">Invariant reads retries: OFF</button>
          </div>
        </div>
        ${block.caption ? `<figcaption class="cl-table-cap">${esc(block.caption)}</figcaption>` : ''}
      </figure>`;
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
    .map(
      (p) => `<article class="cl-index-row" id="${esc(p.slug)}" aria-labelledby="idx-${esc(p.slug)}">
        <p class="cl-byline"><time datetime="${esc(p.date)}">${esc(p.dateLabel)}</time> · ${esc(p.tag)}</p>
        <h2 id="idx-${esc(p.slug)}"><a href="/changelog/${esc(p.slug)}">${esc(p.title)}</a></h2>
        <p class="cl-summary">${esc(p.summary)}</p>
      </article>`,
    )
    .join('\n\n');

  return shell({
    title: 'Changelog — spock',
    ogTitle: 'Changelog — spock',
    ogUrl: 'https://spock.leostera.dev/changelog',
    description: 'Release announcements for Spock.',
    body: `  <section class="subpage-hero" aria-labelledby="changelog-title">
    <div class="container subpage-narrow">
      <h1 id="changelog-title">Changelog</h1>
      <p class="subpage-lede">Release announcements for Spock. Full commit history and binary archives live on <a class="inline-link" href="${REPO}/releases">GitHub Releases</a>.</p>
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
  _older: ReleasePost | undefined,
  _newer: ReleasePost | undefined,
): string {
  const introHtml = post.intro.map((p) => `<p class="cl-p">${inline(p)}</p>`).join('\n        ');

  const installHtml = post.installCmd
    ? `<div class="cl-upgrade">
          <code>$ ${esc(post.installCmd)}</code>
          <button type="button" class="paper-btn" data-copy="${esc(post.installCmd)}" data-toast="Copied install command">copy</button>
        </div>`
    : '';

  const releaseNotesLine = post.prevTag
    ? `<p class="cl-p">You can also read the full commit list in the <a class="inline-link" href="${REPO}/compare/${esc(post.prevTag)}...${esc(post.tag)}">${esc(post.tag)} diff</a> or download prebuilt binaries from the <a class="inline-link" href="${REPO}/releases/tag/${esc(post.tag)}">GitHub release</a>.</p>`
    : '';

  const toc =
    post.sections.length > 1
      ? `<section class="cl-toc" aria-labelledby="toc-heading">
        <h2 id="toc-heading">What’s in ${esc(post.version)}</h2>
        <ul>
          ${post.sections.map((s) => `<li><a class="inline-link" href="#${esc(s.id)}">${esc(s.heading)}</a></li>`).join('\n          ')}
        </ul>
      </section>`
      : '';

  const hasViz = post.sections.some((s) => s.blocks.some((b) => b.kind === 'viz'));

  return shell({
    title: `${post.title} — spock`,
    ogTitle: post.title,
    ogUrl: `https://spock.leostera.dev/changelog/${post.slug}`,
    description: post.summary,
    extraScripts: hasViz ? ['/changelog-viz.js'] : undefined,
    body: `  <article class="cl-post" aria-labelledby="post-title">
    <header class="cl-post-header">
      <div class="container cl-prose-col">
        <h1 id="post-title">${esc(post.title)}</h1>
        <p class="cl-byline"><time datetime="${esc(post.date)}">${esc(post.dateLabel)}</time> · Spock ${esc(post.version)}</p>
      </div>
    </header>

    <div class="cl-post-content">
      <div class="container cl-prose-col">
        ${introHtml}
        ${installHtml}
        ${releaseNotesLine}
        ${toc}
        <div class="cl-post-body">
          ${post.sections.map(renderSection).join('\n\n          ')}
        </div>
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
    <div class="container cl-prose-col">
      <h1>Release not found</h1>
      <p class="subpage-lede">There is no release post at <code>${esc(pathname)}</code>. Browse published releases on the <a class="inline-link" href="/changelog">changelog</a>.</p>
    </div>
  </section>`,
  });
}
