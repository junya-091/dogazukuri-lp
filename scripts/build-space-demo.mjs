import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { basename, join, relative, resolve } from 'node:path';
import { cp, lstat, readFile, writeFile } from 'node:fs/promises';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputOverride = process.env.DOGAZUKURI_BUILD_OUT_DIR;
if (!outputOverride) throw new Error('DOGAZUKURI_BUILD_OUT_DIR is required; use a fresh /private/tmp/dogazukuri-build-* directory');
const outDir = resolve(outputOverride);
const relativeOutput = relative(resolve('/private/tmp'), outDir);
if (!outputOverride.startsWith('/') || relativeOutput.startsWith('..') || !basename(outDir).startsWith('dogazukuri-build-')) throw new Error('Unsafe DOGAZUKURI_BUILD_OUT_DIR');
const info = await lstat(outDir);
if (!info.isDirectory()) throw new Error('DOGAZUKURI_BUILD_OUT_DIR must be an existing build directory');
await build({
  entryPoints: [resolve(root, 'src/space-demo/main.js')],
  outfile: join(outDir, 'space-demo.bundle.js'),
  bundle: true,
  format: 'esm',
  minify: true,
  target: ['es2020'],
  legalComments: 'none',
});
const bundlePath = join(outDir, 'space-demo.bundle.js');
let bundle = await readFile(bundlePath, 'utf8');
bundle = bundle
  .replace(/^ +(?=\t)/gm, '')
  .replace(/[ \t]+$/gm, '')
  .replace(/\n+$/, '') + '\n';
await writeFile(bundlePath, bundle);
for (const path of ['space-demo.html', 'space-demo.css']) await cp(join(root, path), join(outDir, path));
for (const path of ['scenes', 'models']) await cp(join(root, path), join(outDir, path), { recursive: true });
const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://junya-091.github.io/dogazukuri-lp').replace(/\/+$/, '');
const canonicalUrl = `${siteUrl}/space-demo.html`;
const htmlPath = join(outDir, 'space-demo.html');
let html = await readFile(htmlPath, 'utf8');
const canonicalPattern = /<link\b(?=[^>]*\brel\s*=\s*["']canonical["'])[^>]*>/i;
if (canonicalPattern.test(html)) {
  html = html.replace(canonicalPattern, `<link rel="canonical" href="${canonicalUrl}">`);
} else if (/<\/head>/i.test(html)) {
  html = html.replace(/<\/head>/i, `    <link rel="canonical" href="${canonicalUrl}">\n</head>`);
} else {
  throw new Error('space-demo.html has no closing head element; cannot set canonical URL');
}
await writeFile(htmlPath, html);
console.log(`Built space-demo assets -> ${outDir}`);

// Libecity portfolio (A): strip all sales/contact/B-site references and enforce leak guard.
if (process.env.DOGAZUKURI_VARIANT === 'a-libecity') {
  let sd = await readFile(htmlPath, 'utf8');
  sd = sd.replace(/https:\/\/dogazukuri-b\.pages\.dev\//gi, `${siteUrl}/`);
  sd = sd.replace(/<\/head>/i, '    <meta name="robots" content="noindex, nofollow">\n</head>');
  for (const [label, pattern] of [
    ['space-demo nav cta', /\s*<a class="btn btn--primary sd-nav__cta"[\s\S]*?<\/a>/],
    ['space-demo use cta', /\s*<a class="btn btn--primary sd-use__cta"[\s\S]*?<\/a>/],
    ['space-demo footer contact', /\s*<a href="contact\.html">お問い合わせ<\/a>/],
  ]) {
    if (!pattern.test(sd)) throw new Error(`libecity transform missing expected pattern: ${label}`);
    sd = sd.replace(pattern, '');
  }
  await writeFile(htmlPath, sd);

  const forbidden = [
    /contact\.html/i, /mailto:/i, /x\.com\/junnya09/i, /instagram\.com\/junya_movie/i,
    /facebook\.com/i, /sousakuai-works\.pages\.dev/i, /dogazukuri-b\.pages\.dev/i,
    /line\.me/i, /ai-ad-media/i, /game-demo/i, /#pricing/i, /180,000|240,000|360,000/
  ];
  for (const file of ['index.html', 'space-demo.html', '404.html']) {
    const content = await readFile(join(outDir, file), 'utf8');
    for (const rule of forbidden) {
      if (rule.test(content)) throw new Error(`libecity leak guard failed in ${file}: matched ${rule}`);
    }
  }
  console.log('Verified a-libecity leak guard: 0 sales/external-contact/B-site references');
}

// The space demo is copied last. Normalize the finished B files only.
if (process.env.DOGAZUKURI_VARIANT === 'b' && siteUrl === 'https://dogazukuri-b.pages.dev') {
  const pages = ['index', 'contact', 'ai-ad-media', 'space-demo', 'game-demo'];
  const publicPath = name => name === 'index' ? '/' : '/' + name;
  const toPublicUrl = value => {
    const absolute = value.startsWith(siteUrl + '/');
    const path = absolute ? value.slice(siteUrl.length) : value;
    const match = /^\/?([a-z-]+)\.html([?#].*)?$/.exec(path);
    if (!match || !pages.includes(match[1])) return value;
    return (absolute ? siteUrl : '') + publicPath(match[1]) + (match[2] || '');
  };

  for (const name of [...pages, '404']) {
    const target = join(outDir, name + '.html');
    let source = await readFile(target, 'utf8');
    if (name === 'game-demo') {
      source = source.replace(/(<(?:link|meta)\b[^>]*?\b(?:href|content)=")https:\/\/junya-091\.github\.io\/dogazukuri-lp\//gi,
        (_, prefix) => prefix + siteUrl + '/');
    }
    source = source.replace(/(\b(?:href|content)=["'])([^"'\s<>]+)(["'])/gi,
      (_, prefix, url, quote) => prefix + toPublicUrl(url) + quote);
    for (const page of pages) {
      source = source.replaceAll('"' + siteUrl + '/' + page + '.html"', '"' + siteUrl + publicPath(page) + '"');
    }
    await writeFile(target, source);
  }
  const sitemap = join(outDir, 'sitemap.xml');
  const xml = await readFile(sitemap, 'utf8');
  await writeFile(sitemap, xml.replace(/<loc>([^<]+)<\/loc>/g, (_, url) => '<loc>' + toPublicUrl(url) + '</loc>'));
}
