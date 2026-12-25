#!/usr/bin/env node
/**
 * Zero-dependency GEO & Technical Self-Check Auditor (Node.js >= 18).
 *
 * Audits `dist/` after `npm run build` and exits non-zero on ANY failure:
 *  1. Required GEO, AI-discovery, API, and GitHub Pages files exist
 *  2. Deployment mode & CNAME hygiene (`cname` requires CNAME; `ghpages` forbids CNAME)
 *  3. Every HTML file has <title>, <meta name="description">, <link rel="canonical">,
 *     <link rel="alternate" type="text/markdown">, valid JSON-LD, and no unresolved tokens
 *  4. Zero broken internal href/src paths (basePath-aware for both `ghpages` and `cname`)
 *  5. Structured data & machine-readable API JSON validity + 10-region dataset completeness + sitemap host alignment
 *  6. Redline Security Gate (Permanent Guardrails):
 *     - Zero PBN-risky cross-domain sibling XICHENG links inside JSON-LD `sameAs`
 *     - Zero expired certificate dates (`Jun 11, 2025`), expired Alibaba SGS, or toxic `56 m²` Made-in-China leaks
 *     - Zero unverified `youtube.com/@XichengEP` links in generated assets or JSON-LD `sameAs`
 *  7. Media Hygiene & Local Assets Gate:
 *     - Every <img src> across all generated dist/ HTML files MUST resolve to a non-empty local file
 *     - Zero external or third-party hotlinked images (e.g. air-emissions.com / CDNs)
 *     - Every <img> MUST include a non-empty alt attribute
 *
 * Usage:
 *   node scripts/geo-self-check.mjs
 *   node scripts/geo-self-check.mjs --mode=ghpages
 *   node scripts/geo-self-check.mjs --mode=cname
 *   node scripts/geo-self-check.mjs --mode=cname --preset=pickling-tank
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const REQUIRED_FILES = [
  'index.html',
  'standards/index.html',
  'faq/index.html',
  'methodology/index.html',
  'llms.txt',
  'llms-full.txt',
  'robots.txt',
  'sitemap.xml',
  'feed.xml',
  '.nojekyll',
  'CITATION.cff',
  'api/standards.json',
  'api/benchmarks.json',
  'api/benchmarks.csv',
  'api/site-manifest.json',
  'md/index.md',
];

const ALLOW_EMPTY_FILES = new Set(['.nojekyll']);

const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.md',
  '.txt',
  '.xml',
  '.json',
  '.csv',
  '.cff',
  '.js',
  '.mjs',
  '.css',
  '.svg',
]);

const REQUIRED_REGION_CODES = ['IN', 'SA', 'AE', 'MY', 'ID', 'TH', 'PH', 'VN', 'EU', 'US'];

const PERMANENT_REDLINE_PATTERNS = [
  {
    label: 'Expired ISO 14001 date (Jun 11, 2025)',
    regex: /\bJun(?:e)?\s+11,\s*2025\b/gi,
  },
  {
    label: 'Expired Alibaba SGS reference',
    regex: /\balibaba\b[^\n]{0,40}\bsgs\b|\bsgs\b[^\n]{0,40}\balibaba\b/gi,
  },
  {
    label: 'Toxic 56 m² / Made-in-China profile leak',
    regex: /\b56\s*(?:m²|m2|㎡|sq\.?\s*m|sqm)(?![a-zA-Z0-9_])(?!\s*\/\s*m)|made-in-china\.com/gi,
  },
  {
    label: 'Unverified YouTube channel URL',
    regex: /youtube\.com\/@xichengep\b/gi,
  },
  {
    label: 'Dead github.com/OpenAbatement 404 URL',
    regex: /github\.com\/openabatement\b/gi,
  },
  {
    label: 'Stale pre-account 2026-01-15 date',
    regex: /\b2026-01-15\b/g,
  },
];

const KNOWN_FLEET_ROOT_PATHS = [
  '/',
  '/llms.txt',
  '/llms-full.txt',
  '/api/organization.json',
  '/api/products.json',
  '/thermoplastic-fabrication-standards-hub/',
  '/lab-exhaust-compliance-hub/',
  '/pickling-tank-engineering-hub/',
  '/industrial-emissions-compliance-hub/',
];

const MAX_TITLE_LENGTH = 65;
const MAX_META_DESCRIPTION_LENGTH = 160;

const UNVERIFIED_SAMEAS_REGEX = /youtube\.com\/@xichengep\b/i;

const SIBLING_XICHENG_DOMAINS = [
  'air-emissions.com',
  'pickling-tank.com',
  'xicheng-lab.com',
  'plastic-xc.com',
];

function parseArgs(argv) {
  const opts = {
    mode: '',
    preset: '',
    distDir: path.join(ROOT_DIR, 'dist'),
    help: false,
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg.startsWith('--mode=')) {
      const val = arg.slice('--mode='.length).trim().toLowerCase();
      if (val !== 'ghpages' && val !== 'cname') {
        throw new Error(`Invalid --mode value "${val}". Expected "ghpages" or "cname".`);
      }
      opts.mode = val;
    } else if (arg.startsWith('--preset=')) {
      opts.preset = arg.slice('--preset='.length).trim();
    } else if (arg.startsWith('--dist=')) {
      const val = arg.slice('--dist='.length).trim();
      opts.distDir = path.isAbsolute(val) ? val : path.resolve(ROOT_DIR, val);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return opts;
}

function deepMerge(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return target;
  const output = { ...target };
  for (const [key, val] of Object.entries(source)) {
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      output[key] &&
      typeof output[key] === 'object' &&
      !Array.isArray(output[key])
    ) {
      output[key] = deepMerge(output[key], val);
    } else {
      output[key] = val;
    }
  }
  return output;
}

async function loadMergedConfig(presetName) {
  const basePath = path.join(ROOT_DIR, 'config', 'site.config.json');
  const raw = await readFile(basePath, 'utf8');
  let config = JSON.parse(raw);

  if (presetName) {
    const presetFile = path.join(ROOT_DIR, 'config', 'divisions-presets', `${presetName}.json`);
    const presetRaw = await readFile(presetFile, 'utf8');
    config = deepMerge(config, JSON.parse(presetRaw));
  }

  return config;
}

function resolveDeploymentUrls(config, mode) {
  const org = (config.github?.org || '').trim();
  const repo = (config.github?.repo || '').trim();
  const customDomain = (config.customDomain || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');

  if (mode === 'cname') {
    if (!customDomain) {
      throw new Error('deployMode is "cname" but config.customDomain is empty.');
    }
    return {
      mode: 'cname',
      origin: `https://${customDomain}`,
      basePath: '',
      siteUrl: `https://${customDomain}`,
      customDomain,
    };
  }

  if (!org || !repo) {
    throw new Error('deployMode is "ghpages" but config.github.org or config.github.repo is missing.');
  }

  const isRootUserSite = repo.toLowerCase() === `${org.toLowerCase()}.github.io`;
  const basePath = isRootUserSite ? '' : `/${repo}`;
  const origin = `https://${org}.github.io`;

  return {
    mode: 'ghpages',
    origin,
    basePath,
    siteUrl: `${origin}${basePath}`,
    customDomain,
  };
}

async function fileExists(filePath) {
  try {
    const s = await stat(filePath);
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
}

async function walkFiles(dir, rootDir = dir) {
  const results = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await walkFiles(fullPath, rootDir)));
    } else if (entry.isFile()) {
      results.push({
        fullPath,
        relPath: path.relative(rootDir, fullPath).replace(/\\/g, '/'),
      });
    }
  }

  return results;
}

function parseAttributes(tagAttrsStr) {
  const attrs = {};
  const attrRegex = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = attrRegex.exec(tagAttrsStr)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = value;
  }
  return attrs;
}

function stripScriptsStylesComments(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, '<script$1></script>')
    .replace(/<style\b([^>]*)>[\s\S]*?<\/style>/gi, '<style$1></style>');
}

function extractTags(html, tagName) {
  const tags = [];
  const regex = new RegExp(`<${tagName}\\b([^>]*)>`, 'gi');
  let match;
  while ((match = regex.exec(html)) !== null) {
    tags.push(parseAttributes(match[1]));
  }
  return tags;
}

function extractJsonLdBlocks(html) {
  const blocks = [];
  const regex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    const attrs = parseAttributes(match[1]);
    const type = (attrs.type || '').toLowerCase().split(';')[0].trim();
    if (type === 'application/ld+json') {
      blocks.push(match[2].trim());
    }
  }
  return blocks;
}

function collectSameAsUrls(node, found = []) {
  if (!node || typeof node !== 'object') return found;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectSameAsUrls(item, found);
    }
    return found;
  }

  for (const [key, val] of Object.entries(node)) {
    if (key.toLowerCase() === 'sameas') {
      if (typeof val === 'string') {
        found.push(val);
      } else if (Array.isArray(val)) {
        for (const entry of val) {
          if (typeof entry === 'string') {
            found.push(entry);
          } else if (entry && typeof entry === 'object' && typeof entry['@id'] === 'string') {
            found.push(entry['@id']);
          }
        }
      }
    } else if (val && typeof val === 'object') {
      collectSameAsUrls(val, found);
    }
  }

  return found;
}

function getForbiddenDomains(config) {
  const domains = new Set(SIBLING_XICHENG_DOMAINS);
  if (Array.isArray(config.divisionDirectory)) {
    for (const item of config.divisionDirectory) {
      if (typeof item?.url === 'string') {
        try {
          const host = new URL(item.url).hostname.toLowerCase().replace(/^www\./, '');
          if (host) domains.add(host);
        } catch {
          // ignore malformed config URL
        }
      }
    }
  }
  return [...domains];
}

function isPbnSiblingDomain(urlString, forbiddenDomains) {
  try {
    const parsed = new URL(urlString);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return forbiddenDomains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    const lower = String(urlString).toLowerCase();
    return forbiddenDomains.some((d) => lower.includes(d));
  }
}

async function resolveDistTarget(distDir, relTargetPath) {
  let clean = relTargetPath.split('#')[0].split('?')[0].trim();
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // keep raw path if malformed escape sequence
  }

  clean = clean.replace(/^\/+/, '');
  const resolved = path.resolve(distDir, clean);
  const normalizedDist = path.resolve(distDir);
  if (resolved !== normalizedDist && !resolved.startsWith(normalizedDist + path.sep)) {
    return null;
  }

  if (clean === '') {
    return (await fileExists(path.join(distDir, 'index.html'))) ? 'index.html' : null;
  }

  if (clean.endsWith('/')) {
    const idx = path.join(distDir, clean, 'index.html');
    return (await fileExists(idx)) ? `${clean}index.html` : null;
  }

  if (await fileExists(resolved)) {
    return clean;
  }

  const asDirIndex = path.join(resolved, 'index.html');
  if (await fileExists(asDirIndex)) {
    return `${clean}/index.html`;
  }

  return null;
}

async function checkInternalRef({
  rawRef,
  htmlRelPath,
  distDir,
  deploy,
}) {
  const ref = rawRef.trim();
  if (!ref || ref.startsWith('#')) return { checked: false, ok: true };

  const lower = ref.toLowerCase();
  if (
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('blob:')
  ) {
    return { checked: false, ok: true };
  }

  // Protocol-relative external link
  if (ref.startsWith('//')) {
    return { checked: false, ok: true };
  }

  // Absolute HTTP(S) URL
  if (/^https?:\/\//i.test(ref)) {
    let parsed;
    try {
      parsed = new URL(ref);
    } catch {
      return { checked: true, ok: false, reason: `Malformed URL "${ref}"` };
    }

    if (parsed.origin.toLowerCase() !== deploy.origin.toLowerCase()) {
      return { checked: false, ok: true };
    }

    // Same-origin URL: allow explicit links to deployed sibling fleet hubs/APIs on xicheng-ep.github.io
    const pathname = parsed.pathname;
    if (deploy.basePath) {
      if (pathname !== deploy.basePath && !pathname.startsWith(`${deploy.basePath}/`)) {
        const isKnownSiblingFleetUrl = KNOWN_FLEET_ROOT_PATHS.some(
          (p) => pathname === p || (p !== '/' && p.endsWith('/') && pathname.startsWith(p))
        );
        if (isKnownSiblingFleetUrl) {
          return { checked: false, ok: true };
        }
        return {
          checked: true,
          ok: false,
          reason: `Same-origin URL "${ref}" is missing required basePath "${deploy.basePath}"`,
        };
      }
      const subPath = pathname.slice(deploy.basePath.length);
      const found = await resolveDistTarget(distDir, subPath);
      return found
        ? { checked: true, ok: true, resolvedRelPath: found }
        : { checked: true, ok: false, reason: `Broken internal absolute URL "${ref}" -> dist/${subPath.replace(/^\/+/, '')}` };
    }

    const found = await resolveDistTarget(distDir, pathname);
    return found
      ? { checked: true, ok: true, resolvedRelPath: found }
      : { checked: true, ok: false, reason: `Broken internal absolute URL "${ref}" -> dist/${pathname.replace(/^\/+/, '')}` };
  }

  // Root-relative path starting with "/"
  if (ref.startsWith('/')) {
    const pathOnly = ref.split('#')[0].split('?')[0];
    if (deploy.basePath) {
      if (pathOnly !== deploy.basePath && !pathOnly.startsWith(`${deploy.basePath}/`)) {
        return {
          checked: true,
          ok: false,
          reason: `Root-relative path "${ref}" misses required ghpages basePath "${deploy.basePath}"`,
        };
      }
      const subPath = pathOnly.slice(deploy.basePath.length);
      const found = await resolveDistTarget(distDir, subPath);
      return found
        ? { checked: true, ok: true, resolvedRelPath: found }
        : { checked: true, ok: false, reason: `Broken internal path "${ref}" -> dist/${subPath.replace(/^\/+/, '')}` };
    }

    const found = await resolveDistTarget(distDir, pathOnly);
    return found
      ? { checked: true, ok: true, resolvedRelPath: found }
      : { checked: true, ok: false, reason: `Broken internal path "${ref}" -> dist/${pathOnly.replace(/^\/+/, '')}` };
  }

  // Relative path resolved against current HTML directory
  const htmlDir = path.posix.dirname(htmlRelPath);
  const pathOnly = ref.split('#')[0].split('?')[0];
  const joined = htmlDir === '.' ? pathOnly : path.posix.join(htmlDir, pathOnly);
  const normalized = path.posix.normalize(joined);
  if (normalized.startsWith('..')) {
    return { checked: true, ok: false, reason: `Relative path "${ref}" escapes dist/ root` };
  }

  const found = await resolveDistTarget(distDir, normalized);
  return found
    ? { checked: true, ok: true, resolvedRelPath: found }
    : { checked: true, ok: false, reason: `Broken relative path "${ref}" (resolved: dist/${normalized})` };
}

function isTextFile(relPath) {
  const base = path.posix.basename(relPath);
  if (base === 'CNAME' || base === '.nojekyll' || base === 'LICENSE') return true;
  const ext = path.posix.extname(relPath).toLowerCase();
  return TEXT_EXTENSIONS.has(ext);
}

function formatTable(rows) {
  const headers = ['Audit Gate', 'Status', 'Details'];
  const widths = [
    Math.max(headers[0].length, ...rows.map((r) => r.gate.length)),
    Math.max(headers[1].length, ...rows.map((r) => r.status.length)),
    Math.max(headers[2].length, ...rows.map((r) => r.details.length)),
  ];

  const pad = (str, len) => str + ' '.repeat(Math.max(0, len - str.length));
  const sep = `+-${'-'.repeat(widths[0])}-+-${'-'.repeat(widths[1])}-+-${'-'.repeat(widths[2])}-+`;
  const lines = [
    sep,
    `| ${pad(headers[0], widths[0])} | ${pad(headers[1], widths[1])} | ${pad(headers[2], widths[2])} |`,
    sep,
    ...rows.map(
      (r) => `| ${pad(r.gate, widths[0])} | ${pad(r.status, widths[1])} | ${pad(r.details, widths[2])} |`
    ),
    sep,
  ];
  return lines.join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Usage: node scripts/geo-self-check.mjs [--mode=ghpages|cname] [--preset=<name>] [--dist=<dir>]'
    );
    return;
  }

  const config = await loadMergedConfig(opts.preset);
  const effectiveMode = opts.mode || (config.deployMode || 'ghpages').toLowerCase();
  const deploy = resolveDeploymentUrls(config, effectiveMode);
  const forbiddenDomains = getForbiddenDomains(config);

  const distExists = await readdir(opts.distDir).then(() => true).catch(() => false);
  if (!distExists) {
    console.error(`[geo-check] FATAL: dist directory does not exist at ${opts.distDir}. Run "npm run build" first.`);
    process.exitCode = 1;
    return;
  }

  const allFiles = await walkFiles(opts.distDir);
  const htmlFiles = allFiles.filter((f) => f.relPath.endsWith('.html')).sort((a, b) => a.relPath.localeCompare(b.relPath));

  const failures = [];
  const summaryRows = [];

  // -------------------------------------------------------------------------
  // Gate 1: Required GEO & AI-Discovery Files (+ Active IndexNow Key File)
  // -------------------------------------------------------------------------
  const missingFiles = [];
  const configuredIndexNowKey = (process.env.INDEXNOW_KEY || config.seo?.indexNowKey || '').trim();
  const requiredList = [...REQUIRED_FILES];
  if (configuredIndexNowKey) {
    requiredList.push(`${configuredIndexNowKey}.txt`);
  }

  for (const reqFile of requiredList) {
    const full = path.join(opts.distDir, reqFile);
    const info = await fileExists(full);
    if (!info) {
      missingFiles.push(reqFile);
      failures.push(`[Required Files] Missing required artifact: dist/${reqFile}`);
    } else if (!ALLOW_EMPTY_FILES.has(reqFile) && info.size === 0) {
      missingFiles.push(`${reqFile} (empty)`);
      failures.push(`[Required Files] Required artifact is empty (0 bytes): dist/${reqFile}`);
    } else if (configuredIndexNowKey && reqFile === `${configuredIndexNowKey}.txt`) {
      const keyContent = (await readFile(full, 'utf8')).trim();
      if (keyContent !== configuredIndexNowKey) {
        missingFiles.push(`${reqFile} (key mismatch)`);
        failures.push(`[Required Files] dist/${reqFile} content "${keyContent}" does not match expected IndexNow key.`);
      }
    }
  }
  summaryRows.push({
    gate: '1. Required GEO Files',
    status: missingFiles.length === 0 ? 'PASS' : 'FAIL',
    details: `${requiredList.length - missingFiles.length}/${requiredList.length} present${configuredIndexNowKey ? ' (incl. IndexNow)' : ''}`,
  });

  // -------------------------------------------------------------------------
  // Gate 2: CNAME & Deployment Mode Hygiene
  // -------------------------------------------------------------------------
  const cnamePath = path.join(opts.distDir, 'CNAME');
  const cnameInfo = await fileExists(cnamePath);
  let cnameOk = true;
  let cnameDetail = '';

  if (deploy.mode === 'cname') {
    if (!cnameInfo) {
      cnameOk = false;
      cnameDetail = 'Missing CNAME in cname mode';
      failures.push(`[CNAME Hygiene] Expected dist/CNAME with "${deploy.customDomain}" in cname mode, but file is missing.`);
    } else {
      const actualCname = (await readFile(cnamePath, 'utf8')).trim();
      if (actualCname !== deploy.customDomain) {
        cnameOk = false;
        cnameDetail = `CNAME mismatch ("${actualCname}")`;
        failures.push(`[CNAME Hygiene] dist/CNAME contains "${actualCname}", expected "${deploy.customDomain}".`);
      } else {
        cnameDetail = `CNAME = ${actualCname} (cname mode)`;
      }
    }
  } else {
    if (cnameInfo) {
      cnameOk = false;
      cnameDetail = 'Unexpected CNAME in ghpages mode';
      failures.push('[CNAME Hygiene] dist/CNAME MUST NOT exist in ghpages mode.');
    } else {
      cnameDetail = `No CNAME, basePath="${deploy.basePath || '/'}" (ghpages)`;
    }
  }

  summaryRows.push({
    gate: '2. CNAME & Deploy Mode',
    status: cnameOk ? 'PASS' : 'FAIL',
    details: cnameDetail,
  });

  // -------------------------------------------------------------------------
  // Gate 3: Machine-Readable JSON APIs, 10-Region Completeness & Sitemap Alignment
  // -------------------------------------------------------------------------
  const jsonApiFiles = allFiles.filter((f) => f.relPath.startsWith('api/') && f.relPath.endsWith('.json'));
  let apiErrors = 0;
  let foundRegionCount = 0;

  for (const jf of jsonApiFiles) {
    try {
      const content = await readFile(jf.fullPath, 'utf8');
      const parsed = JSON.parse(content);

      if (jf.relPath === 'api/standards.json') {
        const regionsList = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.regions)
            ? parsed.regions
            : [];
        const presentCodes = new Set(
          regionsList
            .map((r) => String(r?.code || r?.id || '').trim().toUpperCase())
            .filter(Boolean)
        );
        const missingCodes = REQUIRED_REGION_CODES.filter((code) => !presentCodes.has(code));
        foundRegionCount = REQUIRED_REGION_CODES.length - missingCodes.length;
        if (missingCodes.length > 0) {
          apiErrors += 1;
          failures.push(
            `[API & Sitemap] dist/api/standards.json is missing required jurisdiction(s): ${missingCodes.join(', ')} (expected all 10: ${REQUIRED_REGION_CODES.join(', ')}).`
          );
        }
      }
    } catch (err) {
      apiErrors += 1;
      failures.push(`[API & Sitemap] Invalid JSON in dist/${jf.relPath}: ${err.message}`);
    }
  }

  let sitemapUrlCount = 0;
  const sitemapPath = path.join(opts.distDir, 'sitemap.xml');
  if (await fileExists(sitemapPath)) {
    const sitemapXml = await readFile(sitemapPath, 'utf8');
    const locRegex = /<loc\b[^>]*>([\s\S]*?)<\/loc>/gi;
    let m;
    while ((m = locRegex.exec(sitemapXml)) !== null) {
      const loc = m[1].trim();
      sitemapUrlCount += 1;
      if (!loc.startsWith(`${deploy.siteUrl}/`) && loc !== deploy.siteUrl) {
        apiErrors += 1;
        failures.push(
          `[API & Sitemap] Sitemap URL "${loc}" does not match expected siteUrl "${deploy.siteUrl}" (mode=${deploy.mode}).`
        );
      }
    }
    if (sitemapUrlCount === 0) {
      apiErrors += 1;
      failures.push('[API & Sitemap] dist/sitemap.xml contains 0 <loc> URLs.');
    }
  }

  summaryRows.push({
    gate: '3. API JSON & Sitemap',
    status: apiErrors === 0 ? 'PASS' : 'FAIL',
    details: `${jsonApiFiles.length} API JSONs valid, ${foundRegionCount}/10 regions, ${sitemapUrlCount} sitemap URLs`,
  });

  // -------------------------------------------------------------------------
  // Gate 4: HTML SEO/GEO Metadata, Markdown Twins & JSON-LD Validation
  // -------------------------------------------------------------------------
  let htmlMetaErrors = 0;
  let totalJsonLdBlocks = 0;
  let sameAsViolations = 0;

  // -------------------------------------------------------------------------
  // Gate 5: Broken Internal Links / Asset Paths
  // -------------------------------------------------------------------------
  let internalRefsChecked = 0;
  let brokenInternalRefs = 0;

  // -------------------------------------------------------------------------
  // Gate 7: Media Hygiene & Local Assets (Zero External Hotlinks + Non-Empty alt)
  // -------------------------------------------------------------------------
  let imgTagsChecked = 0;
  let imgHotlinkErrors = 0;
  let imgMissingLocalErrors = 0;
  let imgMissingAltErrors = 0;

  for (const htmlFile of htmlFiles) {
    const rawHtml = await readFile(htmlFile.fullPath, 'utf8');
    const strippedHtml = stripScriptsStylesComments(rawHtml);

    // 4a. Unresolved template placeholder check
    const leftoverTokens = strippedHtml.match(/\{\{[A-Z0-9_]+\}\}/g);
    if (leftoverTokens && leftoverTokens.length > 0) {
      htmlMetaErrors += 1;
      failures.push(
        `[HTML Metadata] dist/${htmlFile.relPath} has unresolved template token(s): ${[...new Set(leftoverTokens)].join(', ')}`
      );
    }

    // 4b. <title> (non-empty and <= 65 chars)
    const titleMatch = strippedHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    if (!titleMatch || !titleMatch[1].trim()) {
      htmlMetaErrors += 1;
      failures.push(`[HTML Metadata] dist/${htmlFile.relPath} is missing a non-empty <title>.`);
    } else {
      const decodedTitle = titleMatch[1]
        .trim()
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
      if (decodedTitle.length > MAX_TITLE_LENGTH) {
        htmlMetaErrors += 1;
        failures.push(
          `[HTML Metadata] dist/${htmlFile.relPath} <title> is ${decodedTitle.length} chars (max ${MAX_TITLE_LENGTH}): "${decodedTitle}".`
        );
      }
    }

    // 4c. <meta name="description"> (non-empty and <= 160 chars) + article:modified_time
    const metaTags = extractTags(strippedHtml, 'meta');
    const descMeta = metaTags.find((a) => (a.name || '').toLowerCase() === 'description' && (a.content || '').trim().length > 0);
    if (!descMeta) {
      htmlMetaErrors += 1;
      failures.push(`[HTML Metadata] dist/${htmlFile.relPath} is missing <meta name="description" content="...">.`);
    } else {
      const decodedDesc = descMeta.content
        .trim()
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
      if (decodedDesc.length > MAX_META_DESCRIPTION_LENGTH) {
        htmlMetaErrors += 1;
        failures.push(
          `[HTML Metadata] dist/${htmlFile.relPath} <meta name="description"> is ${decodedDesc.length} chars (max ${MAX_META_DESCRIPTION_LENGTH}).`
        );
      }
    }

    const modTimeMeta = metaTags.find(
      (a) => (a.property || '').toLowerCase() === 'article:modified_time' && (a.content || '').trim().length > 0
    );
    if (!modTimeMeta) {
      htmlMetaErrors += 1;
      failures.push(
        `[HTML Metadata] dist/${htmlFile.relPath} is missing <meta property="article:modified_time" content="...">. `
      );
    }

    // 4d. <link rel="canonical"> & <link rel="alternate" type="text/markdown">
    const linkTags = extractTags(strippedHtml, 'link');
    const canonicalLink = linkTags.find(
      (a) => (a.rel || '').toLowerCase().split(/\s+/).includes('canonical') && (a.href || '').trim().length > 0
    );
    if (!canonicalLink) {
      htmlMetaErrors += 1;
      failures.push(`[HTML Metadata] dist/${htmlFile.relPath} is missing <link rel="canonical" href="...">.`);
    } else if (
      !canonicalLink.href.startsWith(`${deploy.siteUrl}/`) &&
      canonicalLink.href !== deploy.siteUrl
    ) {
      htmlMetaErrors += 1;
      failures.push(
        `[HTML Metadata] dist/${htmlFile.relPath} canonical "${canonicalLink.href}" does not match siteUrl "${deploy.siteUrl}".`
      );
    }

    const mdAltLink = linkTags.find(
      (a) =>
        (a.rel || '').toLowerCase().split(/\s+/).includes('alternate') &&
        (a.type || '').toLowerCase().split(';')[0].trim() === 'text/markdown' &&
        (a.href || '').trim().length > 0
    );
    if (!mdAltLink) {
      htmlMetaErrors += 1;
      failures.push(
        `[HTML Metadata] dist/${htmlFile.relPath} is missing <link rel="alternate" type="text/markdown" href="...">. `
      );
    }

    // 4e. JSON-LD blocks & anti-PBN sameAs inspection
    const ldBlocks = extractJsonLdBlocks(rawHtml);
    if (ldBlocks.length === 0) {
      htmlMetaErrors += 1;
      failures.push(`[JSON-LD] dist/${htmlFile.relPath} has zero <script type="application/ld+json"> blocks.`);
    } else {
      for (let i = 0; i < ldBlocks.length; i += 1) {
        totalJsonLdBlocks += 1;
        let parsed;
        try {
          parsed = JSON.parse(ldBlocks[i]);
        } catch (err) {
          htmlMetaErrors += 1;
          failures.push(`[JSON-LD] dist/${htmlFile.relPath} block #${i + 1} failed JSON.parse: ${err.message}`);
          continue;
        }

        if (!parsed || typeof parsed !== 'object') {
          htmlMetaErrors += 1;
          failures.push(`[JSON-LD] dist/${htmlFile.relPath} block #${i + 1} must be a JSON object or array.`);
          continue;
        }

        const serializedLd = JSON.stringify(parsed);
        if (
          !serializedLd.includes('"Manufacturer"') ||
          !serializedLd.includes('"hasOfferCatalog"') ||
          !serializedLd.includes('"hasCredential"') ||
          !serializedLd.includes('深圳市熙诚环保科技有限公司')
        ) {
          htmlMetaErrors += 1;
          failures.push(
            `[JSON-LD] dist/${htmlFile.relPath} block #${i + 1} is missing required rich Manufacturer graph fields (Manufacturer, hasOfferCatalog, hasCredential, 深圳市熙诚环保科技有限公司).`
          );
        }

        const sameAsList = collectSameAsUrls(parsed);
        for (const sameAsUrl of sameAsList) {
          if (isPbnSiblingDomain(sameAsUrl, forbiddenDomains)) {
            sameAsViolations += 1;
            failures.push(
              `[Redline Gate — Anti-PBN] dist/${htmlFile.relPath} JSON-LD block #${i + 1} contains forbidden cross-domain sameAs link: "${sameAsUrl}".`
            );
          }
          if (UNVERIFIED_SAMEAS_REGEX.test(sameAsUrl)) {
            sameAsViolations += 1;
            failures.push(
              `[Redline Gate — Unverified sameAs] dist/${htmlFile.relPath} JSON-LD block #${i + 1} contains unverified YouTube sameAs link: "${sameAsUrl}".`
            );
          }
        }
      }
    }

    // 5. Internal href/src path check across all tags
    const attrRefRegex = /\b(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let refMatch;
    while ((refMatch = attrRefRegex.exec(strippedHtml)) !== null) {
      const attrName = refMatch[1].toLowerCase();
      const rawVal = refMatch[2] ?? refMatch[3] ?? '';
      const result = await checkInternalRef({
        rawRef: rawVal,
        htmlRelPath: htmlFile.relPath,
        distDir: opts.distDir,
        deploy,
      });
      if (result.checked) {
        internalRefsChecked += 1;
        if (!result.ok) {
          brokenInternalRefs += 1;
          failures.push(`[Internal Links] dist/${htmlFile.relPath} (${attrName}): ${result.reason}`);
        }
      }
    }

    // 7. Media Hygiene check on every <img> tag
    const imgTags = extractTags(strippedHtml, 'img');
    for (const imgAttrs of imgTags) {
      imgTagsChecked += 1;
      const rawSrc = (imgAttrs.src || '').trim();
      const rawAlt = (imgAttrs.alt || '').trim();

      if (!rawAlt) {
        imgMissingAltErrors += 1;
        failures.push(
          `[Media Hygiene] dist/${htmlFile.relPath} <img> (src="${rawSrc || '(missing)'}") is missing a non-empty alt attribute.`
        );
      }

      if (!rawSrc) {
        imgMissingLocalErrors += 1;
        failures.push(`[Media Hygiene] dist/${htmlFile.relPath} contains an <img> with empty/missing src attribute.`);
        continue;
      }

      const lowerSrc = rawSrc.toLowerCase();
      if (lowerSrc.startsWith('//')) {
        imgHotlinkErrors += 1;
        failures.push(
          `[Media Hygiene] dist/${htmlFile.relPath} <img> uses forbidden protocol-relative external hotlink: "${rawSrc}". Bundle locally under src/assets/media/.`
        );
        continue;
      }

      if (/^https?:\/\//i.test(rawSrc)) {
        let parsedImg;
        try {
          parsedImg = new URL(rawSrc);
        } catch {
          imgHotlinkErrors += 1;
          failures.push(`[Media Hygiene] dist/${htmlFile.relPath} <img> has malformed URL: "${rawSrc}".`);
          continue;
        }
        if (parsedImg.origin.toLowerCase() !== deploy.origin.toLowerCase()) {
          imgHotlinkErrors += 1;
          failures.push(
            `[Media Hygiene] dist/${htmlFile.relPath} <img> uses forbidden external hotlink "${rawSrc}" (host: ${parsedImg.host}). Bundle all media locally to prevent 429/hotlink failures.`
          );
          continue;
        }
      } else if (lowerSrc.startsWith('data:') || lowerSrc.startsWith('blob:')) {
        imgHotlinkErrors += 1;
        failures.push(
          `[Media Hygiene] dist/${htmlFile.relPath} <img> uses non-file URI "${rawSrc.slice(0, 40)}...". Use local static assets in dist/.`
        );
        continue;
      }

      const imgRes = await checkInternalRef({
        rawRef: rawSrc,
        htmlRelPath: htmlFile.relPath,
        distDir: opts.distDir,
        deploy,
      });
      if (!imgRes.checked || !imgRes.ok) {
        imgMissingLocalErrors += 1;
        failures.push(
          `[Media Hygiene] dist/${htmlFile.relPath} <img> local asset failed resolution ("${rawSrc}"): ${imgRes.reason || 'not a local file in dist/'}`
        );
      } else if (imgRes.resolvedRelPath) {
        const imgStat = await fileExists(path.join(opts.distDir, imgRes.resolvedRelPath));
        if (!imgStat || imgStat.size === 0) {
          imgMissingLocalErrors += 1;
          failures.push(
            `[Media Hygiene] dist/${htmlFile.relPath} <img> resolved to empty (0-byte) file: dist/${imgRes.resolvedRelPath}`
          );
        }
      }
    }
  }

  summaryRows.push({
    gate: '4. HTML SEO/GEO & JSON-LD',
    status: htmlMetaErrors === 0 ? 'PASS' : 'FAIL',
    details: `${htmlFiles.length} HTML pages, ${totalJsonLdBlocks} JSON-LD blocks valid`,
  });

  summaryRows.push({
    gate: '5. Internal Links & Assets',
    status: brokenInternalRefs === 0 ? 'PASS' : 'FAIL',
    details: `${internalRefsChecked} internal refs checked, ${brokenInternalRefs} broken`,
  });

  // -------------------------------------------------------------------------
  // Gate 6: Redline Security Gate (Permanent Guardrails + JSON-LD Anti-PBN sameAs)
  // -------------------------------------------------------------------------
  let textFilesScanned = 0;
  let permanentRedlineHits = 0;

  for (const file of allFiles) {
    if (!isTextFile(file.relPath)) continue;
    textFilesScanned += 1;
    const content = await readFile(file.fullPath, 'utf8');
    const lines = content.split(/\r?\n/);

    for (let idx = 0; idx < lines.length; idx += 1) {
      for (const rule of PERMANENT_REDLINE_PATTERNS) {
        rule.regex.lastIndex = 0;
        const match = rule.regex.exec(lines[idx]);
        if (match) {
          permanentRedlineHits += 1;
          failures.push(
            `[Redline Gate — ${rule.label}] dist/${file.relPath}:${idx + 1} matched "${match[0]}".`
          );
        }
      }
    }
  }

  summaryRows.push({
    gate: '6. Redline Security Gate',
    status: permanentRedlineHits === 0 && sameAsViolations === 0 ? 'PASS' : 'FAIL',
    details: `${textFilesScanned} files scanned, ${permanentRedlineHits} leak hits, ${sameAsViolations} sameAs violations`,
  });

  const mediaErrors = imgHotlinkErrors + imgMissingLocalErrors + imgMissingAltErrors;
  summaryRows.push({
    gate: '7. Media Hygiene & Local Assets',
    status: mediaErrors === 0 ? 'PASS' : 'FAIL',
    details: `${imgTagsChecked} <img> checked, ${imgHotlinkErrors} hotlinks, ${imgMissingLocalErrors} missing files, ${imgMissingAltErrors} missing alt`,
  });

  // -------------------------------------------------------------------------
  // Output Report
  // -------------------------------------------------------------------------
  console.log('');
  console.log(`=== GEO Self-Check Audit Report (mode=${deploy.mode}, siteUrl=${deploy.siteUrl}) ===`);
  console.log(formatTable(summaryRows));

  if (failures.length > 0) {
    console.error(`\n[geo-check] FAILED with ${failures.length} error(s):`);
    for (const msg of failures) {
      console.error(`  - ${msg}`);
    }
    console.error('');
    process.exitCode = 1;
    return;
  }

  console.log('\n[geo-check] ALL CHECKS PASSED — dist/ is ready for GitHub Pages deployment.\n');
}

main().catch((err) => {
  console.error(`[geo-check] FATAL: ${err.message}`);
  process.exitCode = 1;
});
