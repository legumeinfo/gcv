// Compile the public documentation from the release's own Markdown and tool catalog.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { Marked } from 'marked';
import { TOOL_GUIDE } from '../src/app/webmcp/guide.ts';
import guides from '../doc/guides/navigation.json' with { type: 'json' };

const source = 'doc/guides';
const templates = 'src/app/instructions/docs/generated';
const destinations = new Map();
for (const guide of guides) {
  for (const { id } of guide.sections) {
    destinations.set(id + '.md', `docs/${guide.slug}#${id}`);
  }
}

function escape(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderMarkdown(id) {
  const md = new Marked();
  const tokens = md.lexer(readFileSync(join(source, id + '.md'), 'utf8'));
  // Each source page is now a section below an h2, irrespective of its original
  // starting level. Preserve the heading hierarchy inside that section.
  const firstLevel = Math.min(
    ...tokens.filter((t) => t.type === 'heading').map((t) => t.depth),
  );
  md.walkTokens(tokens, (token) => {
    if (token.type === 'heading')
      token.depth = Math.min(6, 3 + token.depth - firstLevel);
    if (
      token.type === 'link' &&
      token.href.endsWith('.md') &&
      !token.href.includes(':')
    ) {
      const href = destinations.get(token.href);
      if (!href) throw new Error(`Unknown guide link ${token.href} in ${id}`);
      token.href = href;
    }
    if (token.type === 'image' && token.href.startsWith('img/')) {
      if (!existsSync(join(source, token.href)))
        throw new Error(`Missing guide image ${token.href}`);
      token.href = 'assets/guides/' + token.href.slice(4);
    }
  });
  return md.parser(tokens);
}

function renderToolReference() {
  return TOOL_GUIDE.map(
    ({ group, about, tools }) => `
    <h3 class="text-capitalize">${escape(group)}</h3>
    <p>${escape(about)}</p>
    <dl>${tools.map((tool) => `<dt><code>${escape(tool.name)}</code></dt><dd>${escape(tool.use)}</dd>`).join('\n')}</dl>
  `,
  ).join('\n');
}

function renderGuide(guide) {
  const sections = guide.sections.map(({ id, title }) => {
    const content =
      id === 'tool-reference' ? renderToolReference() : renderMarkdown(id);
    return `<section aria-labelledby="${id}"><h2 id="${id}">${escape(title)}</h2>\n${content}</section>`;
  });
  return `<h1 class="display-5 fw-bold">${escape(guide.title)}</h1>\n${sections.join('\n')}`;
}

// The production documents use the built app shell, so links work before
// Angular bootstraps and the same URL still opens the full application.
function writePages(output) {
  const shell = readFileSync(join(output, 'index.html'), 'utf8');
  const list = guides.map((guide) => {
    const href = 'docs/' + guide.slug;
    const items = guide.sections.map(
      ({ id, title }) =>
        `<li><a href="${href}#${id}">${escape(title)}</a></li>`,
    );
    return `<li><a href="${href}">${escape(guide.title)}</a><ul>${items.join('')}</ul></li>`;
  });
  const nav = `<nav aria-label="Guides"><ul>${list.join('')}</ul></nav>`;
  function page(path, title, body) {
    const directory = join(output, path);
    mkdirSync(directory, { recursive: true });
    const html = shell
      .replace(
        /<title>.*?<\/title>/,
        () => `<title>${title} - Genome Context Viewer</title>`,
      )
      .replace(
        /<gcv-root>[\s\S]*?<\/gcv-root>/,
        () =>
          `<gcv-root><main class="container py-4"><nav aria-label="Breadcrumb"><a href="./">Home</a> / <a href="docs">Documentation</a></nav>${body}</main></gcv-root>`,
      );
    writeFileSync(join(directory, 'index.html'), html);
  }
  page('docs', 'Documentation', '<h1>Documentation</h1>' + nav);
  for (const guide of guides) {
    page(
      'docs/' + guide.slug,
      guide.title,
      `<div class="row"><aside class="col-lg-3">${nav}</aside><article class="col-lg-9 gcv-guide">${readFileSync(join(templates, guide.slug + '.html'), 'utf8')}</article></div>`,
    );
  }
}

mkdirSync(templates, { recursive: true });
for (const guide of guides) {
  // Code examples are literal text, including braces and Angular control-flow characters.
  const html = renderGuide(guide)
    .replaceAll('{', '&#123;')
    .replaceAll('}', '&#125;')
    .replaceAll('@', '&#64;');
  writeFileSync(join(templates, guide.slug + '.html'), html);
}

if (process.argv[2] === '--build') {
  const args = process.argv.slice(3);
  execFileSync(
    process.execPath,
    ['node_modules/@angular/cli/bin/ng.js', 'build', ...args],
    { stdio: 'inherit' },
  );
  const { values } = parseArgs({
    args,
    options: { 'output-path': { type: 'string' } },
    strict: false,
    allowPositionals: true,
  });
  const angular = JSON.parse(readFileSync('angular.json', 'utf8'));
  const { base, browser = 'browser' } =
    angular.projects.gcv.architect.build.options.outputPath;
  writePages(join(values['output-path'] ?? base, browser));
}
