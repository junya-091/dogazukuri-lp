import { cp, lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputOverride = process.env.DOGAZUKURI_BUILD_OUT_DIR;
if (!outputOverride) throw new Error('DOGAZUKURI_BUILD_OUT_DIR is required; builds must use a fresh /private/tmp/dogazukuri-build-* directory');
const dist = resolve(outputOverride || join(root, 'dist'));
if (outputOverride) {
  const tempRoot = resolve('/private/tmp');
  const relativeOutput = relative(tempRoot, dist);
  if (!outputOverride.startsWith('/') || relativeOutput.startsWith('..') || relativeOutput === '' || relativeOutput === '..' || !basename(dist).startsWith('dogazukuri-build-')) throw new Error('DOGAZUKURI_BUILD_OUT_DIR must be a new dogazukuri-build-* directory under /private/tmp');
  try {
    await lstat(dist);
    throw new Error('DOGAZUKURI_BUILD_OUT_DIR already exists; refusing to overwrite it');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await mkdir(dist);
}
const variantName = process.env.DOGAZUKURI_VARIANT || 'base';
const siteUrl = (process.env.PUBLIC_SITE_URL || 'https://junya-091.github.io/dogazukuri-lp').replace(/\/+$/, '');

const fail = (message) => { console.error(`build-variant: ${message}`); process.exitCode = 1; };
if (!/^[a-z][a-z0-9-]*$/.test(variantName)) fail(`invalid DOGAZUKURI_VARIANT: ${variantName}`);
if (process.exitCode) process.exit();

const configPath = join(root, 'variants', `${variantName}.json`);
let config;
try { config = JSON.parse(await readFile(configPath, 'utf8')); } catch (error) { fail(`cannot read variant ${configPath}: ${error.message}`); process.exit(); }

const knownWorkIds = new Set(Array.from({ length: 20 }, (_, i) => `wide-${String(i + 1).padStart(2, '0')}`));
for (const id of Array.from({ length: 20 }, (_, i) => `short-${String(i + 1).padStart(2, '0')}`)) knownWorkIds.add(id);
const knownIds = {
  workIds: knownWorkIds,
  aiMediaIds: new Set(['character-short', 'city-timelapse', 'ramen-story', 'food-sizzle', 'fantasy-world', 'pov-city']),
  publishedWorkIds: new Set(['after-school', 'ai-explainer', 'ai-kawaii', 'mushroom-revenge', 'whitening-01', 'whitening-02', 'beisoya-day', 'fluorescent-noise', 'ai-short-beauty', 'ai-shadow-dance', 'ai-ten-sec-cm', 'ai-moonlight-financier'])
};
const addedAiIds = ['ai-beat-delivery', 'ai-whiteboard', 'ai-contact-error', 'ai-laundromat', 'ai-okashina-tomodachi', 'ai-monday-dance', 'ai-kidoku', 'ai-kannai', 'ai-wan3-battle', 'ai-kagawa-cm', 'ai-sim-cm', 'ai-sibling-vlog'];
for (const id of ['ai-kawaii', 'ai-short-beauty', 'ai-shadow-dance', 'ai-ten-sec-cm', 'ai-moonlight-financier', ...addedAiIds]) knownWorkIds.add(id);
for (const id of addedAiIds) knownIds.publishedWorkIds.add(id);
for (const [key, known] of Object.entries(knownIds)) {
  const values = config[key];
  if (!Array.isArray(values) || values.length === 0 || new Set(values).size !== values.length || values.some((id) => typeof id !== 'string' || !known.has(id))) fail(`${key} must be a non-empty subset of known IDs`);
}
for (const [priorityKey, idsKey] of [['workPriorityIds', 'workIds'], ['publishedWorkPriorityIds', 'publishedWorkIds']]) {
  const priority = config[priorityKey];
  if (priority !== undefined && (!Array.isArray(priority) || new Set(priority).size !== priority.length || priority.some((id) => typeof id !== 'string' || !config[idsKey]?.includes(id)))) fail(`${priorityKey} must contain unique IDs included in ${idsKey}`);
}
const heroKeys = ['desktop', 'large', 'mobile'];
if (!config.hero || heroKeys.some((key) => typeof config.hero[key] !== 'string')) fail('hero must define desktop, large, and mobile assets');
if (config.heroVideo !== undefined) {
  if (!config.heroVideo || typeof config.heroVideo !== 'object' || Array.isArray(config.heroVideo)) fail('heroVideo must be an object');
  for (const key of ['id', 'youtubeId', 'poster']) {
    if (typeof config.heroVideo?.[key] !== 'string' || !config.heroVideo[key]) fail(`heroVideo.${key} must be a non-empty string`);
  }
  if (typeof config.heroVideo?.poster === 'string') {
    try { await readFile(join(root, config.heroVideo.poster)); } catch { fail(`heroVideo poster missing: ${config.heroVideo.poster}`); }
  }
}
for (const [key, asset] of Object.entries(config.hero || {})) {
  try { await readFile(join(root, asset)); } catch { fail(`hero asset missing for ${key}: ${asset}`); }
}
const heroMotionAssetPath = 'assets/hero/hero-motion-web.mp4';
try {
  const heroMotionAssetStat = await lstat(join(root, heroMotionAssetPath));
  if (!heroMotionAssetStat.isFile() || heroMotionAssetStat.size === 0) fail('hero motion asset must be a non-empty file: ' + heroMotionAssetPath);
  else config.heroMotionAsset = heroMotionAssetPath;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
// ONE TAKE layout: the home page needs its self-hosted libs, fonts, modules and showreel.
for (const required of ['css/core.css', 'css/fonts.css', 'js/core.js', 'js/home.js', 'js/data/works.js', 'lib/gsap.min.js', 'lib/ScrollTrigger.min.js', 'lib/lenis.min.js', 'js/data/reel.js', 'assets/reel/reel-d.mp4', 'assets/reel/reel-d-av1.mp4', 'assets/reel/reel-m.mp4', 'assets/reel/reel-m-av1.mp4', 'assets/reel/poster-d.webp', 'assets/reel/poster-m.webp']) {
  try { await lstat(join(root, required)); } catch { fail(`required file missing: ${required}`); }
}
if (process.exitCode) process.exit();

if (!outputOverride) await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
const sourceOnly = new Set(['.git', 'dist', 'docs', 'variants', 'scripts', 'src', 'node_modules', 'package.json', 'package-lock.json', 'PLAN.md', 'CHATGPT_HANDOFF.md', '_config.yml']);
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (sourceOnly.has(entry.name) || entry.name.startsWith('.') || entry.name.includes('.bak')) continue;
  await cp(join(root, entry.name), join(dist, entry.name), { recursive: true });
}

// The old illustrator hero (assets/hero) is kept in git only; the home page now plays assets/reel.
await rm(join(dist, 'assets/hero'), { recursive: true, force: true });

const isLibecity = config.mode === 'libecity-portfolio';

if (isLibecity) {
  for (const excluded of [
    'contact.html', 'ai-ad-media.html', 'game-demo.html',
    'css/contact.css', 'css/ai.css', 'ai-ad-media.css', 'game-demo.css',
    'js/contact-page.js', 'js/ai.js', 'js/ai', 'game-demo.js'
  ]) {
    await rm(join(dist, excluded), { recursive: true, force: true });
  }
}

const replaceRequired = (source, pattern, replacement, label) => {
  if (!pattern.test(source)) throw new Error(`libecity transform missing expected pattern: ${label}`);
  return source.replace(pattern, replacement);
};

const publicPages = isLibecity ? ['index.html'] : ['index.html', 'ai-ad-media.html', 'contact.html'];
for (const page of publicPages) {
  const output = join(dist, page);
  let html = await readFile(output, 'utf8');
  const pageUrl = `${siteUrl}/${page === 'index.html' ? '' : page}`;
  html = html.replace(/(<link\s+rel=["']canonical["']\s+href=["'])[^"']*(["'])/i, `$1${pageUrl}$2`)
    .replace(/(<meta\s+property=["']og:url["']\s+content=["'])[^"']*(["'])/i, `$1${pageUrl}$2`)
    .replace(/(<meta\s+(?:property|name)=["'](?:og:image|twitter:image)["']\s+content=["'])https:\/\/junya-091\.github\.io\/dogazukuri-lp\/([^"']*)(["'])/gi, `$1${siteUrl}/$2$3`);
  if (!/<link\s+rel=["']canonical["']/i.test(html)) html = html.replace(/<\/head>/i, `  <link rel="canonical" href="${pageUrl}">\n</head>`);
  if (isLibecity && page === 'index.html') {
    html = replaceRequired(html, /<title>[^<]*<\/title>/i, '<title>ドーガづくり | 映像制作ポートフォリオ</title>', 'title');
    html = replaceRequired(html, /<meta\s+name="description"\s+content="[^"]*">/i, '<meta name="description" content="ドーガづくりの映像制作ポートフォリオ。SNSショート動画、採用・求人動画、店舗・企業PR、AI映像、ライブ配信の制作実績と制作工程をまとめています。">', 'description');
    html = replaceRequired(html, /<meta\s+property="og:title"\s+content="[^"]*">/i, '<meta property="og:title" content="ドーガづくり | 映像制作ポートフォリオ">', 'og:title');
    html = replaceRequired(html, /<meta\s+property="og:description"\s+content="[^"]*">/i, '<meta property="og:description" content="SNS動画・採用PR・AI映像の制作実績ポートフォリオ。">', 'og:description');
    html = html.replace(/<\/head>/i, '    <meta name="robots" content="noindex, nofollow">\n</head>');
    html = replaceRequired(html, /\s*<script\s+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/i, '', 'json-ld');
    html = replaceRequired(html, /<ul class="nav__links" id="siteNavLinks">[\s\S]*?<\/ul>/, `<ul class="nav__links" id="siteNavLinks">
                <li><a href="#works">制作実績</a></li>
                <li><a href="#services">できること</a></li>
                <li><a href="#gear">機材</a></li>
                <li><a href="#process">流れ</a></li>
                <li><a href="#profile">プロフィール</a></li>
            </ul>`, 'desktop nav');
    html = replaceRequired(html, /<nav class="menu" id="siteMenu" aria-label="モバイルメニュー">[\s\S]*?<\/nav>/, `<nav class="menu" id="siteMenu" aria-label="モバイルメニュー">
        <a href="#works"><span><small>01</small>制作実績</span></a>
        <a href="#services"><span><small>02</small>できること</span></a>
        <a href="#gear"><span><small>03</small>機材</span></a>
        <a href="#process"><span><small>04</small>流れ</span></a>
        <a href="#profile"><span><small>05</small>プロフィール</span></a>
    </nav>`, 'mobile menu');
    html = replaceRequired(html, /<div class="hero__actions">[\s\S]*?<\/div>/, `<div class="hero__actions">
                    <a class="btn btn--primary" href="#works">制作実績を見る</a>
                </div>`, 'hero actions');
    html = replaceRequired(html, /<li><a href="https:\/\/sousakuai-works\.pages\.dev\/"[^>]*>AI動画コンテスト3作品受賞<\/a><\/li>/, '<li><a href="#aiWorks">AI動画コンテスト3作品受賞</a></li>', 'hero proof award link');
    html = replaceRequired(html, /href="https:\/\/sousakuai-works\.pages\.dev\/seiya-yorimichi\/"/, 'href="https://youtu.be/bCnpmBIYtLQ"', 'seiya award url');
    html = replaceRequired(html, /href="https:\/\/sousakuai-works\.pages\.dev\/keikoutou-noise\/"/, 'href="https://youtu.be/gGy_cj1ow_c"', 'noise award url');
    html = replaceRequired(html, /href="https:\/\/sousakuai-works\.pages\.dev\/okashina-tomodachi\/"/, 'href="https://youtu.be/IeGeJvIXz38"', 'tomodachi award url');
    html = replaceRequired(html, /\s*<p class="feat__more">[\s\S]*?<\/p>/, '', 'feat more link');
    html = replaceRequired(html, /\s*<!-- SEC:08 \(owner H2\) -->[\s\S]*?<!-- \/SEC:08 -->/, '', 'pricing section');
    const signagePriceBlock = /\s*<div class="signage-price sg__price"[\s\S]*?<\/div>\s*<p class="signage-note sg__note">[\s\S]*?<\/p>\s*<a class="btn btn--ghost signage-cta"[\s\S]*?<\/a>/g;
    if ((html.match(signagePriceBlock) || []).length !== 2) throw new Error('libecity transform expected 2 signage price/CTA blocks');
    html = html.replace(signagePriceBlock, '');
    html = replaceRequired(html, /<section class="sec sec-contact" id="contact" data-clip="相談" data-accent="red" aria-labelledby="contact-title">/, '<section class="sec sec-contact" id="contact" data-clip="案内" data-accent="red" aria-labelledby="contact-title">', 'contact section tag');
    html = replaceRequired(html, /<div class="ct__panel">[\s\S]*?<\/div>\s*<\/section>\s*<!-- \/SEC:13 -->/, `<div class="ct__panel">
                <h2 id="contact-title">ご依頼・ご相談は<br><span class="nb">リベシティ内で</span></h2>
                <p class="sec__lead ct__lead">本ページは制作実績のご紹介専用です。<span class="nb">ご相談やご依頼は、</span><span class="nb">リベシティ内のスキルマーケット</span>またはメッセージよりお願いいたします。</p>
            </div>
        </section>
        <!-- /SEC:13 -->`, 'contact panel');
    html = replaceRequired(html, /\s*<dd>TikTok運用おまかせプラン<\/dd>/, '', 'footer tiktok plan');
    html = replaceRequired(html, /<dl class="roll__block">\s*<dt>連絡先<\/dt>[\s\S]*?<\/dl>/, `<dl class="roll__block">
                        <dt>ご案内</dt>
                        <dd>制作実績のご紹介専用ページ</dd>
                        <dd>ご依頼はリベシティ内にて承ります</dd>
                    </dl>`, 'footer contact block');
    html = replaceRequired(html, /<nav aria-label="フッターナビゲーション" class="roll__nav">[\s\S]*?<\/nav>/, `<nav aria-label="フッターナビゲーション" class="roll__nav">
                        <a href="#works">制作実績</a>
                        <a href="#services">できること</a>
                        <a href="#gear">機材</a>
                        <a href="#process">流れ</a>
                        <a href="#profile">プロフィール</a>
                    </nav>`, 'footer nav');
    html = replaceRequired(html, /\s*<div class="sticky-cta is-hidden">[\s\S]*?<\/div>/, '', 'sticky cta');
  } else {
    html = html.replace(/(<script\s+type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (match, open, json, close) => {
      try {
        const data = JSON.parse(json);
        if (data && typeof data === 'object') data.url = pageUrl;
        return `${open}\n${JSON.stringify(data, null, 2)}\n${close}`;
      } catch {
        return match;
      }
    });
  }
  // Legacy AI-page markup rewrite: each replace is a no-op when the pattern is absent. The redesigned
  // AI page reads window.DOGAZUKURI_VARIANT.heroVideo at runtime instead (injected below).
  if (page === 'ai-ad-media.html' && config.heroVideo) {
    html = html.replace(/src="assets\/works\/work-wide-01\.jpg"/g, `src="${config.heroVideo.poster}"`);
    html = html.replace(/data-hero-id="after-school"/g, `data-hero-id="${config.heroVideo.id}"`);
    const youtubeEmbedUrl = `https://www.youtube-nocookie.com/embed/${config.heroVideo.youtubeId}?autoplay=1&amp;mute=1&amp;controls=0&amp;loop=1&amp;playlist=${config.heroVideo.youtubeId}&amp;playsinline=1&amp;rel=0&amp;modestbranding=1&amp;enablejsapi=1&amp;cc_load_policy=0`;
    html = html.replace(/(<iframe id="aiHeroVideo"[^>]*?)data-src="https:\/\/www\.youtube-nocookie\.com\/embed\/[^"]*\?[^"]*"/, `$1data-src="${youtubeEmbedUrl}"`);
  }
  const pageUrls = isLibecity ? { home: siteUrl } : { home: siteUrl, aiAdMedia: `${siteUrl}/ai-ad-media.html` };
  const payload = { ...config, siteUrl, pageUrls };
  const script = `<script>window.DOGAZUKURI_VARIANT=${JSON.stringify(payload)};</script>`;
  html = html.replace(/<\/head>/i, `  ${script}\n</head>`);
  await writeFile(output, html);
}

if (isLibecity) {
  const notFoundPath = join(dist, '404.html');
  let notFound = await readFile(notFoundPath, 'utf8');
  const basePath = new URL(siteUrl).pathname.replace(/\/+$/, '');
  notFound = replaceRequired(notFound, /\s*<a class="btn btn--ghost" href="\/contact\.html">お問い合わせ<\/a>/, '', '404 contact button');
  if (basePath) {
    notFound = notFound.replace(/(href=")\/(favicon\.svg|fonts\/|css\/)/g, `$1${basePath}/$2`)
      .replace(/href="\/"/g, `href="${basePath}/"`);
  }
  await writeFile(notFoundPath, notFound);
  await writeFile(join(dist, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
} else {
  // robots.txt + sitemap.xml for the public pages (same URLs as the canonical links above)
  const sitemapPages = ['', ...publicPages.filter((page) => page !== 'index.html'), 'space-demo.html'];
  const today = new Date().toISOString().slice(0, 10);
  await writeFile(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPages.map((page) => `  <url><loc>${siteUrl}/${page}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  await writeFile(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`);
}
await writeFile(join(dist, 'variant-config.js'), `window.DOGAZUKURI_VARIANT=${JSON.stringify({ ...config, siteUrl })};\n`);
console.log(`Built ${variantName} -> ${relative(root, dist)} (PUBLIC_SITE_URL=${siteUrl})`);
