#!/usr/bin/env node
/**
 * template-geo-hub — Zero-Dependency GitHub Pages GEO Static Site Generator
 *
 * Pure Node.js >=18 (fs/promises, path, url only — ZERO external npm dependencies).
 * Supports dual deployment topologies via CLI or config/site.config.json:
 *   - node scripts/build.mjs --mode=ghpages  (https://<org>.github.io/<repo>/, no CNAME)
 *   - node scripts/build.mjs --mode=cname    (https://<customDomain>/, emits dist/CNAME)
 *   - node scripts/build.mjs --preset=<name> (deep-merges config/divisions-presets/<name>.json)
 */

import { mkdir, rm, readFile, writeFile, readdir, copyFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// 1. CLI Parsing & Configuration Resolution
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { mode: null, preset: null, outDir: 'dist' };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--mode=')) {
      args.mode = token.slice('--mode='.length).trim().toLowerCase();
    } else if (token === '--mode' && argv[i + 1]) {
      args.mode = argv[++i].trim().toLowerCase();
    } else if (token.startsWith('--preset=')) {
      args.preset = token.slice('--preset='.length).trim();
    } else if (token === '--preset' && argv[i + 1]) {
      args.preset = argv[++i].trim();
    } else if (token.startsWith('--out=')) {
      args.outDir = token.slice('--out='.length).trim();
    } else if (token === '--out' && argv[i + 1]) {
      args.outDir = argv[++i].trim();
    }
  }
  return args;
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function deepMerge(target, source) {
  const out = { ...target };
  if (!isPlainObject(source)) return out;
  for (const [key, val] of Object.entries(source)) {
    if (isPlainObject(val) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key], val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

async function readJsonFile(filePath, fallback = null) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (fallback !== null && err.code === 'ENOENT') {
      console.warn(`[warn] Optional data file not found, using empty fallback: ${path.relative(ROOT_DIR, filePath)}`);
      return fallback;
    }
    throw new Error(`Failed reading JSON ${filePath}: ${err.message}`);
  }
}

async function readTextOptional(filePath) {
  try {
    return await readFile(filePath, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function pathExists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

const IGNORED_OS_FILES = new Set(['desktop.ini', '.ds_store', 'thumbs.db']);

async function copyDirRecursive(src, dest) {
  if (!(await pathExists(src))) return 0;
  await mkdir(dest, { recursive: true });
  const entries = await readdir(src, { withFileTypes: true });
  let count = 0;
  for (const entry of entries) {
    if (IGNORED_OS_FILES.has(entry.name.toLowerCase())) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += await copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      await copyFile(srcPath, destPath);
      count += 1;
    }
  }
  return count;
}

function ensureHttpsUrl(val, fallback = 'https://plastic-xc.com') {
  const s = String(val ?? '').trim();
  if (!s) return fallback;
  if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
  return `https://${s.replace(/^\/+|\/+$/g, '')}`;
}

function resolveRuntimeConfig(rawConfig, cliArgs) {
  const deployMode = cliArgs.mode || rawConfig.deployMode || 'ghpages';
  if (deployMode !== 'ghpages' && deployMode !== 'cname') {
    throw new Error(`Invalid deployMode "${deployMode}". Expected "ghpages" or "cname".`);
  }

  const org = (rawConfig.github?.org || 'xicheng-ep').trim();
  const repo = (rawConfig.github?.repo || 'industrial-emissions-compliance-hub').trim();
  const branch = (rawConfig.github?.branch || 'main').trim();
  const repoUrl = (rawConfig.github?.repoUrl || `https://github.com/${org}/${repo}`).replace(/\/+$/, '');
  const customDomain = (rawConfig.customDomain || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();

  let origin;
  let basePath;
  if (deployMode === 'cname') {
    if (!customDomain) {
      throw new Error('deployMode is "cname" but config.customDomain is empty.');
    }
    origin = `https://${customDomain}`;
    basePath = '';
  } else {
    origin = `https://${org}.github.io`;
    const isOrgRootRepo = repo.toLowerCase() === `${org}.github.io`.toLowerCase();
    basePath = isOrgRootRepo ? '' : `/${repo}`;
  }

  const siteUrl = `${origin}${basePath}`;
  const indexNowKey = (process.env.INDEXNOW_KEY || rawConfig.seo?.indexNowKey || '').trim();

  // Defensive defaults so partial manual preset edits never trigger unhandled TypeErrors
  const defaultSite = {
    id: 'air-emissions',
    name: 'Industrial Emissions Compliance & Scrubber Reference Hub',
    shortName: 'Air-Emissions Reference Hub',
    eyebrow: 'Open Industrial Engineering Registry',
    tagline: 'Open Industrial Compliance Benchmarks & Engineering Reference',
    description: 'Open-access industrial engineering compliance reference hub.',
    directAnswer: '',
    language: 'en',
    locale: 'en_US',
    version: '1.0.0',
    license: 'CC-BY-4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    publishedDate: '2026-05-12',
    lastUpdated: '2026-12-25',
    theme: { accentColor: '#0056A3', accentSecondary: '#003F7A' },
  };
  const defaultParentOrg = {
    name: 'XICHENG EP LTD',
    legalName: 'Shenzhen Xicheng Environmental Technology Co., Ltd. (XICHENG EP LTD)',
    chineseLegalName: '深圳市熙诚环保科技有限公司',
    alternateNames: [
      'XICHENG EP',
      'Xicheng Environmental',
      'Plastic-XC',
      '深圳市熙诚环保科技有限公司',
      '熙诚环保',
    ],
    description:
      'Founded in 2009, XICHENG EP LTD (Shenzhen Xicheng Environmental Technology Co., Ltd.) is a 16+ year direct OEM manufacturer of 20 categories (~90 SKUs) of corrosion-resistant PP, PPs, PVDF, and FRP industrial wet scrubbers, activated carbon VOC adsorbers, acid pickling tanks, laboratory fume hoods, centrifugal blowers, sheets, ducts, and dampers. Operating 4 major China production bases, 30+ subsidiary factories, and 2 Vietnam branches (Bac Giang est. 2023 & Ho Chi Minh City), XICHENG has delivered 2,600+ systems across 60+ countries with 11 live certifications, MOQ 1 Set, and 15–30 working days standard lead time.',
    url: 'https://plastic-xc.com',
    githubOrgUrl: 'https://github.com/xicheng-ep',
    location: 'Shenzhen, Guangdong, China',
    established: '2009',
    heritageLabel: '16+ Years Direct OEM Manufacturer',
    headquarters: {
      role: 'Corporate HQ, R&D & International Sales Office (office location, not a factory)',
      streetAddress: '7th Floor, Building A3, No. 04, Fourth Industrial Zone, Hewan Community, Matian Street, Guangming District',
      addressLocality: 'Shenzhen',
      addressRegion: 'Guangdong',
      postalCode: '518000',
      addressCountry: 'CN',
    },
    manufacturingNetwork: {
      summary: '4 Major China Production Bases + 30+ China Subsidiary Factories across 20+ Provinces + 2 Overseas Branches in Vietnam',
      baseCount: 4,
      overseasBranchesCount: 2,
      factoryCountLabel: '30+ subsidiary factories across 20+ provinces in China',
      majorBases: [
        { city: 'Shaoguan', province: 'Guangdong', country: 'CN', regionRole: 'South China core fabrication base' },
        { city: 'Kunshan (Suzhou)', province: 'Jiangsu', country: 'CN', regionRole: 'East China core fabrication base' },
        { city: "Hai'an (Nantong)", province: 'Jiangsu', country: 'CN', regionRole: 'East China core fabrication base' },
        { city: 'Mingguang (Chuzhou)', province: 'Anhui', country: 'CN', regionRole: 'East/Central China sheet & vessel fabrication base' },
      ],
      regionalCenters: ['Chengdu (Sichuan)', 'Ganzhou (Jiangxi)'],
      overseasBranches: [
        {
          name: 'Northern Vietnam Branch & Production Base',
          city: 'Bac Giang',
          province: 'Bac Giang Province',
          country: 'VN',
          address: 'Noi Hoang Industrial Complex, Yen Dung District, Bac Giang Province, Vietnam',
          established: '2023',
          regionRole: 'Northern Vietnam & ASEAN fabrication, assembly, and industrial-park rapid delivery (est. 2023)',
        },
        {
          name: 'Southern Vietnam Branch & Service Center',
          city: 'Ho Chi Minh City',
          province: 'Ho Chi Minh City',
          country: 'VN',
          address: 'Ho Chi Minh City, Vietnam',
          regionRole: 'Southern Vietnam & ASEAN technical service, spare parts, and site commissioning hub',
        },
      ],
    },
    trackRecord: {
      systemsDelivered: '2,600+',
      countriesServed: '60+',
      standardLeadTime: '15–30 working days (confirmed by drawing)',
      engineeringResponseSla: '24 hours',
      moq: '1 Set',
      warranty: '1-Year Mechanical',
    },
    capabilities: {
      injectionMolding: 'All round PP/PPs duct fittings under 450 mm diameter injection-molded for uniform wall thickness and airtight fit',
      cncAndWelding: 'CNC plate routing, butt-welding, and extrusion welding up to DN3000 mm per DVS 2205 / DVS 2207',
      fatCheckpoints: [
        'Incoming 100% virgin PP / UL94 V-0 PPs micrometer thickness and batch material verification',
        'High-voltage spark and vacuum-box weld seam testing (DVS 2205 / DVS 2207)',
        '24-hour full hydrostatic water-fill leak testing on every scrubber sump and chemical vessel',
        'Spray nozzle distribution check and ISO 1940 G6.3 blower impeller dynamic balancing',
        'Live remote video Factory Acceptance Testing (FAT) witness prior to export dispatch',
      ],
    },
    certificationsCount: 11,
    certifications: [
      'CE (4 Certificates)',
      'ISO 9001',
      'ISO 14001',
      'Material Test Reports (4 Verified Reports)',
      'RoHS',
      'UL94 V-0 Flame-Retardant PPs',
      'DVS 2205 / DVS 2207 Thermoplastic Welding',
      'ISO 1940 G6.3 Impeller Balancing',
    ],
  };
  const defaultPublisher = {
    name: 'Air-Emissions Engineering Division',
    url: 'https://air-emissions.com',
    divisionDomain: 'air-emissions.com',
    flagshipDomain: 'plastic-xc.com',
    rfqUrl: 'https://plastic-xc.com/contact-us/',
    verticalRfqUrl: 'https://air-emissions.com/fast-quote/',
    email: 'xicheng023@outlook.com',
    telephone: '+86 189 2745 6906',
    officeHours: 'Mon–Fri, 08:00–17:00 GMT+8',
    parentOrganization: defaultParentOrg,
  };
  const defaultNavigation = [
    { id: 'home', label: 'Overview', path: '/' },
    { id: 'standards', label: '10-Region Standards', path: '/standards/' },
    { id: 'faq', label: 'Technical FAQ', path: '/faq/' },
    { id: 'methodology', label: 'Methodology', path: '/methodology/' },
  ];

  const site = deepMerge(defaultSite, isPlainObject(rawConfig.site) ? rawConfig.site : {});
  const publisher = deepMerge(defaultPublisher, isPlainObject(rawConfig.publisher) ? rawConfig.publisher : {});
  publisher.parentOrganization = deepMerge(
    defaultParentOrg,
    isPlainObject(publisher.parentOrganization) ? publisher.parentOrganization : {}
  );
  publisher.url = ensureHttpsUrl(publisher.url || publisher.divisionDomain, 'https://plastic-xc.com');
  publisher.parentOrganization.url = ensureHttpsUrl(publisher.parentOrganization.url, 'https://plastic-xc.com');

  return {
    ...rawConfig,
    deployMode,
    github: { org, repo, branch, repoUrl },
    customDomain,
    site,
    publisher,
    verifiedMedia: Array.isArray(rawConfig.verifiedMedia) ? rawConfig.verifiedMedia : [],
    companionTools: Array.isArray(rawConfig.companionTools) ? rawConfig.companionTools : [],
    divisionDirectory: Array.isArray(rawConfig.divisionDirectory) ? rawConfig.divisionDirectory : [],
    navigation: Array.isArray(rawConfig.navigation) && rawConfig.navigation.length > 0 ? rawConfig.navigation : defaultNavigation,
    screenerDefaults: isPlainObject(rawConfig.screenerDefaults)
      ? rawConfig.screenerDefaults
      : { region: 'IN', gas: 'HCl', flow: 15000, unit: 'm3h', tempC: 45, concentrationTier: 'medium' },
    seo: isPlainObject(rawConfig.seo) ? rawConfig.seo : {},
    citation: isPlainObject(rawConfig.citation) ? rawConfig.citation : {},
    runtime: {
      origin,
      basePath,
      siteUrl,
      indexNowKey,
      buildTimestamp: new Date().toISOString(),
    },
  };
}

// ---------------------------------------------------------------------------
// 2. URL, Escaping & Formatting Helpers
// ---------------------------------------------------------------------------

function normalizeInternalPath(p) {
  if (!p) return '/';
  const cleaned = String(p).trim();
  if (cleaned === '/') return '/';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

function makeUrlHelpers(runtime) {
  const rel = (p) => {
    const norm = normalizeInternalPath(p);
    if (!runtime.basePath) return norm;
    return `${runtime.basePath}${norm}`;
  };
  const abs = (p) => {
    const norm = normalizeInternalPath(p);
    return `${runtime.siteUrl}${norm}`;
  };
  return { rel, abs };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeJsonForHtmlScript(obj) {
  return JSON.stringify(obj, null, 2)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function slugify(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z0-9#]+;/gi, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toRfc822Date(isoDate) {
  const d = new Date(isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? `${isoDate}T00:00:00Z` : isoDate || Date.now());
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
}

function fitMetaText(raw, maxLen) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = (lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced).replace(/[\s,;:\-|·—–]+$/, '');
  return `${trimmed}…`;
}

function fitPageTitle(coreTitle, suffix = ' | XICHENG EP', maxLen = 65) {
  const cleanCore = String(coreTitle ?? '').replace(/\s+/g, ' ').trim();
  const full = `${cleanCore}${suffix}`;
  if (full.length <= maxLen) return full;
  const allowedCore = Math.max(12, maxLen - suffix.length);
  return `${fitMetaText(cleanCore, allowedCore)}${suffix}`;
}

function renderTemplate(templateStr, tokens, templateLabel = '') {
  const rendered = templateStr.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(tokens, key)) {
      return String(tokens[key] ?? '');
    }
    console.warn(`[warn] Unresolved placeholder ${match} in ${templateLabel || 'template'}`);
    return '';
  });
  return rendered;
}

// ---------------------------------------------------------------------------
// 3. Built-in YAML Frontmatter & Markdown-to-HTML Parser
// ---------------------------------------------------------------------------

function unquoteYamlScalar(raw) {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    const inner = s.slice(1, -1);
    return s.startsWith('"')
      ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\')
      : inner.replace(/''/g, "'");
  }
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null' || s === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function parseFrontmatter(rawMarkdown) {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { data: {}, body: normalized };
  }

  const fmBlock = match[1];
  const body = match[2];
  const lines = fmBlock.split('\n');
  const data = {};

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i++;
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      i++;
      continue;
    }

    const key = kvMatch[1];
    const rest = kvMatch[2].trim();

    if (rest === '>' || rest === '|' || rest === '>-' || rest === '|-') {
      const isLiteral = rest.startsWith('|');
      const blockLines = [];
      i++;
      while (i < lines.length && (/^\s+/.test(lines[i]) || lines[i].trim() === '')) {
        blockLines.push(lines[i].replace(/^\s{2}/, ''));
        i++;
      }
      data[key] = (isLiteral ? blockLines.join('\n') : blockLines.map((l) => l.trim()).join(' ')).trim();
      continue;
    }

    if (rest === '') {
      // Look ahead for block list items
      const list = [];
      i++;
      while (i < lines.length) {
        const listMatch = lines[i].match(/^\s*-\s+(.*)$/);
        if (listMatch) {
          list.push(unquoteYamlScalar(listMatch[1]));
          i++;
        } else if (lines[i].trim() === '') {
          i++;
        } else {
          break;
        }
      }
      data[key] = list.length > 0 ? list : '';
      continue;
    }

    if (rest.startsWith('[') && rest.endsWith(']')) {
      const inner = rest.slice(1, -1).trim();
      if (!inner) {
        data[key] = [];
      } else {
        // Split inline array respecting quotes
        const items = [];
        let cur = '';
        let inQuote = null;
        for (let c = 0; c < inner.length; c++) {
          const ch = inner[c];
          if ((ch === '"' || ch === "'") && inner[c - 1] !== '\\') {
            if (!inQuote) inQuote = ch;
            else if (inQuote === ch) inQuote = null;
            cur += ch;
          } else if (ch === ',' && !inQuote) {
            items.push(unquoteYamlScalar(cur));
            cur = '';
          } else {
            cur += ch;
          }
        }
        if (cur.trim()) items.push(unquoteYamlScalar(cur));
        data[key] = items;
      }
      i++;
      continue;
    }

    data[key] = unquoteYamlScalar(rest);
    i++;
  }

  return { data, body };
}

function parseInlineMarkdown(text, urlHelpers) {
  if (!text) return '';

  // 1. Stash inline code spans so their contents are never formatted
  const codeTokens = [];
  let s = text.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // 2. Escape raw HTML in remaining text
  s = escapeHtml(s);

  // 3. Images: ![alt](src "title")
  const mediaTokens = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, alt, src, title) => {
    const resolvedSrc = src.startsWith('/') && !src.startsWith('//') ? urlHelpers.rel(src) : src;
    const titleAttr = title ? ` title="${title}"` : '';
    const idx = mediaTokens.length;
    mediaTokens.push(`<img src="${resolvedSrc}" alt="${alt}"${titleAttr} loading="lazy">`);
    return `\u0000MEDIA${idx}\u0000`;
  });

  // 4. Links: [label](href "title")
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (_, label, href, title) => {
    const isExternal = /^https?:\/\//i.test(href);
    const resolvedHref = href.startsWith('/') && !href.startsWith('//') ? urlHelpers.rel(href) : href;
    const titleAttr = title ? ` title="${title}"` : '';
    const relAttr = isExternal ? ' rel="noopener noreferrer"' : '';
    const idx = mediaTokens.length;
    mediaTokens.push(`<a href="${resolvedHref}"${titleAttr}${relAttr}>${label}</a>`);
    return `\u0000MEDIA${idx}\u0000`;
  });

  // 5. Bold + Italic, Bold, Italic, Strikethrough
  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  s = s.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // 6. Restore media/link tokens and inline code tokens
  s = s.replace(/\u0000MEDIA(\d+)\u0000/g, (_, idx) => mediaTokens[Number(idx)]);
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)]);

  return s;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableSeparatorLine(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line) {
  return splitTableRow(line).map((c) => {
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function renderMarkdown(mdText, urlHelpers) {
  const lines = mdText.replace(/\r\n/g, '\n').split('\n');
  const htmlParts = [];
  const toc = [];
  const usedIds = new Map();

  function uniqueId(rawHeading) {
    const base = slugify(rawHeading);
    const count = usedIds.get(base) || 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  }

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code blocks
    const fenceMatch = line.match(/^(`{3,}|~{3,})\s*([A-Za-z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2];
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing fence
      const langClass = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      htmlParts.push(`<pre><code${langClass}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      htmlParts.push('<hr>');
      i++;
      continue;
    }

    // Headings (# to ####; map # inside article body to h2 so page keeps single H1)
    const headingMatch = line.match(/^(#{1,4})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const rawLevel = headingMatch[1].length;
      const level = Math.min(4, Math.max(2, rawLevel === 1 ? 2 : rawLevel));
      const rawText = headingMatch[2].trim();
      const plainText = rawText
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[*_~]/g, '')
        .trim();
      const id = uniqueId(plainText);
      if (level === 2 || level === 3) {
        toc.push({ level, id, text: plainText });
      }
      htmlParts.push(`<h${level} id="${id}">${parseInlineMarkdown(rawText, urlHelpers)}</h${level}>`);
      i++;
      continue;
    }

    // GFM Pipe Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const headers = splitTableRow(line);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }

      const theadCells = headers
        .map((h, idx) => {
          const align = alignments[idx] && alignments[idx] !== 'left' ? ` style="text-align:${alignments[idx]}"` : '';
          return `<th scope="col"${align}>${parseInlineMarkdown(h, urlHelpers)}</th>`;
        })
        .join('');

      const tbodyRows = rows
        .map((row) => {
          const tds = headers
            .map((_, idx) => {
              const align = alignments[idx] && alignments[idx] !== 'left' ? ` style="text-align:${alignments[idx]}"` : '';
              return `<td${align}>${parseInlineMarkdown(row[idx] ?? '', urlHelpers)}</td>`;
            })
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('\n');

      htmlParts.push(
        `<div class="spec-table-wrap"><table class="spec-table"><thead><tr>${theadCells}</tr></thead><tbody>${tbodyRows}</tbody></table></div>`
      );
      continue;
    }

    // Blockquote & Engineering Callouts
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const firstLine = quoteLines[0] || '';
      const alertMatch = firstLine.match(/^\[!(CAUTION|DANGER|WARNING|IMPORTANT|NOTE|TIP|INFO)\]\s*(.*)$/i);
      if (alertMatch) {
        const kind = alertMatch[1].toUpperCase();
        const restFirst = alertMatch[2];
        const bodyLines = restFirst ? [restFirst, ...quoteLines.slice(1)] : quoteLines.slice(1);
        const cssClass =
          kind === 'CAUTION' || kind === 'DANGER'
            ? 'callout callout-danger'
            : kind === 'WARNING' || kind === 'IMPORTANT'
              ? 'callout callout-warn'
              : 'callout callout-info';
        const inner = bodyLines
          .join('\n')
          .split(/\n\n+/)
          .filter((p) => p.trim())
          .map((p) => `<p>${parseInlineMarkdown(p.replace(/\n/g, ' '), urlHelpers)}</p>`)
          .join('');
        htmlParts.push(`<aside class="${cssClass}" role="note"><p class="callout-title">${escapeHtml(kind)}</p>${inner}</aside>`);
      } else {
        const paragraphs = quoteLines
          .join('\n')
          .split(/\n\n+/)
          .filter((p) => p.trim())
          .map((p) => `<p>${parseInlineMarkdown(p.replace(/\n/g, ' '), urlHelpers)}</p>`)
          .join('');
        htmlParts.push(`<blockquote>${paragraphs}</blockquote>`);
      }
      continue;
    }

    // Unordered or Ordered Lists (supports one level of nested list cleanly)
    const ulMatch = line.match(/^(\s*)([-*+])\s+(.*)$/);
    const olMatch = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
    if (ulMatch || olMatch) {
      const listTag = ulMatch ? 'ul' : 'ol';
      const baseIndent = (ulMatch || olMatch)[1].length;
      const items = [];

      while (i < lines.length) {
        const cur = lines[i];
        if (!cur.trim()) {
          // Peek ahead: if next non-empty line continues list at same indent, keep going
          if (
            i + 1 < lines.length &&
            ((listTag === 'ul' && new RegExp(`^\\s{${baseIndent}}[-*+]\\s+`).test(lines[i + 1])) ||
              (listTag === 'ol' && new RegExp(`^\\s{${baseIndent}}\\d+\\.\\s+`).test(lines[i + 1])))
          ) {
            i++;
            continue;
          }
          break;
        }

        const itemMatch =
          listTag === 'ul' ? cur.match(/^(\s*)[-*+]\s+(.*)$/) : cur.match(/^(\s*)\d+\.\s+(.*)$/);
        const nestedUl = cur.match(/^(\s+)[-*+]\s+(.*)$/);
        const nestedOl = cur.match(/^(\s+)\d+\.\s+(.*)$/);

        if (itemMatch && itemMatch[1].length <= baseIndent) {
          items.push({ text: itemMatch[2].trim(), children: [] });
          i++;
        } else if ((nestedUl || nestedOl) && items.length > 0) {
          const nMatch = nestedUl || nestedOl;
          items[items.length - 1].children.push({
            tag: nestedUl ? 'ul' : 'ol',
            text: nMatch[2].trim(),
          });
          i++;
        } else if (/^\s{2,}/.test(cur) && items.length > 0) {
          items[items.length - 1].text += ` ${cur.trim()}`;
          i++;
        } else {
          break;
        }
      }

      const renderedItems = items
        .map((item) => {
          let subHtml = '';
          if (item.children.length > 0) {
            const subTag = item.children[0].tag;
            const subLis = item.children
              .map((c) => `<li>${parseInlineMarkdown(c.text, urlHelpers)}</li>`)
              .join('');
            subHtml = `<${subTag}>${subLis}</${subTag}>`;
          }
          return `<li>${parseInlineMarkdown(item.text, urlHelpers)}${subHtml}</li>`;
        })
        .join('\n');

      htmlParts.push(`<${listTag}>\n${renderedItems}\n</${listTag}>`);
      continue;
    }

    // Standalone image line -> figure with caption
    const soloImg = line.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/);
    if (soloImg) {
      const alt = escapeHtml(soloImg[1]);
      const rawSrc = soloImg[2];
      const src = rawSrc.startsWith('/') && !rawSrc.startsWith('//') ? urlHelpers.rel(rawSrc) : rawSrc;
      const caption = soloImg[3] ? escapeHtml(soloImg[3]) : alt;
      htmlParts.push(
        `<figure class="md-figure"><img src="${src}" alt="${alt}" loading="lazy">${
          caption ? `<figcaption>${caption}</figcaption>` : ''
        }</figure>`
      );
      i++;
      continue;
    }

    // Regular paragraph
    const paraLines = [line.trim()];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(`{3,}|~{3,})/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) &&
      !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    htmlParts.push(`<p>${parseInlineMarkdown(paraLines.join(' '), urlHelpers)}</p>`);
  }

  return { html: htmlParts.join('\n\n'), toc };
}

// ---------------------------------------------------------------------------
// 4. Data Normalization (Tolerates Raw Arrays OR Structured Objects)
// ---------------------------------------------------------------------------

function normalizeStandardsData(raw, config) {
  const defaultGases = ['HCl', 'NH3', 'HF', 'SO2', 'H2SO4', 'H2S', 'VOC'];
  const regionsRaw = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.regions)
      ? raw.regions
      : Array.isArray(raw?.standards)
        ? raw.standards
        : [];
  const gases = Array.isArray(raw?.gases) && raw.gases.length > 0 ? raw.gases : defaultGases;

  const regions = regionsRaw.map((r) => {
    const code = String(r.code || r.id || slugify(r.region || r.name || 'reg')).toUpperCase();
    const region = r.region || r.name || code;
    const authority = r.authority || 'National Environmental Authority';
    const framework = r.framework || r.standard || '';
    const referenceConditions = r.referenceConditions || r.referenceBasis || '';
    const commonFlowUnit = r.commonFlowUnit || 'm³/h';
    const sourceTitle = r.sourceTitle || authority;
    const sourceUrl = r.sourceUrl || '';
    const permitNote = r.permitNote || '';

    const normalizedLimits = {};
    const rawLimits = r.limits || {};
    for (const gas of gases) {
      const entry = rawLimits[gas];
      if (typeof entry === 'string') {
        const numMatch = entry.match(/(\d+(?:\.\d+)?)/);
        const numericMgNm3 = numMatch ? Number(numMatch[1]) : null;
        normalizedLimits[gas] = {
          display: entry,
          numericMgNm3,
          numericPpm: null,
          strictFlag: numericMgNm3 !== null && numericMgNm3 <= 5,
          basis: '',
          note: '',
        };
      } else if (entry && typeof entry === 'object') {
        const numericMgNm3 =
          entry.numericMgNm3 ?? entry.mgNm3 ?? (typeof entry.value === 'number' ? entry.value : null);
        const numericPpm = entry.numericPpm ?? entry.ppm ?? entry.ppmApprox ?? null;
        const display =
          entry.display ||
          (entry.value !== undefined && entry.unit ? `${entry.value} ${entry.unit}` : entry.value ?? 'Permit-specific');
        const strictFlag =
          typeof entry.strictFlag === 'boolean'
            ? entry.strictFlag
            : typeof entry.strict === 'boolean'
              ? entry.strict
              : (numericMgNm3 !== null && numericMgNm3 <= 5) ||
                (gas === 'NH3' && numericPpm !== null && numericPpm <= 1);
        normalizedLimits[gas] = {
          display: String(display),
          numericMgNm3: numericMgNm3 !== null && !Number.isNaN(Number(numericMgNm3)) ? Number(numericMgNm3) : null,
          numericPpm: numericPpm !== null && !Number.isNaN(Number(numericPpm)) ? Number(numericPpm) : null,
          strictFlag,
          basis: entry.basis || '',
          note: entry.note || '',
        };
      } else {
        normalizedLimits[gas] = {
          display: 'Site-specific permit',
          numericMgNm3: null,
          numericPpm: null,
          strictFlag: false,
          basis: '',
          note: 'Verify local industrial permit.',
        };
      }
    }

    return {
      code,
      id: code,
      region,
      name: region,
      authority,
      framework,
      standard: framework,
      referenceConditions,
      referenceBasis: referenceConditions,
      commonFlowUnit,
      sourceTitle,
      sourceUrl,
      permitNote,
      limits: normalizedLimits,
    };
  });

  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.0.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    manufacturerAttribution: raw?.manufacturerAttribution || undefined,
    disclaimer:
      raw?.disclaimer ||
      'Reference engineering thresholds compiled from public regulatory frameworks. Site-specific environmental permits, industrial-city authorities, and O2/temperature normalization bases override national baselines.',
    gases,
    regions,
  };
}

function parseNumericSafe(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/,/g, '').trim();
    if (/^-?\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  }
  return null;
}

function formatNumberDisplay(val) {
  const num = parseNumericSafe(val);
  if (num !== null) return num.toLocaleString('en-US');
  return String(val ?? '');
}

function normalizeBenchmarksData(raw, config) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.benchmarks) ? raw.benchmarks : [];
  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.0.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    manufacturerAttribution: raw?.manufacturerAttribution || undefined,
    benchmarks: list.map((b, idx) => {
      const m3hNum = parseNumericSafe(b.flowM3h);
      return {
        id: b.id || `bench-${idx + 1}`,
        title: b.title || `Engineering Scenario ${idx + 1}`,
        industry: b.industry || 'Industrial Process',
        regionCode: b.regionCode || b.region || 'GLOBAL',
        gasStream: b.gasStream || b.gas || '',
        flowM3h: b.flowM3h ?? '',
        flowCfm: b.flowCfm ?? (m3hNum !== null ? Math.round(m3hNum / 1.699) : ''),
        tempC: b.tempC ?? '',
        inletConc: b.inletConc || '',
        targetOutlet: b.targetOutlet || '',
        recommendedStages: b.recommendedStages || '',
        shellMaterial: b.shellMaterial || '',
        estimatedDiameterMm: b.estimatedDiameterMm ?? '',
        pressureDropPa: b.pressureDropPa || '',
        shippingClass: b.shippingClass || '',
        keyRiskFlag: b.keyRiskFlag || '',
      };
    }),
  };
}

function normalizeFaqsData(raw, config) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.faqs) ? raw.faqs : [];
  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.0.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    manufacturerAttribution: raw?.manufacturerAttribution || undefined,
    faqs: list.map((f, idx) => ({
      id: f.id || `faq-${idx + 1}`,
      category: f.category || 'General Engineering',
      question: f.question || '',
      directAnswer: f.directAnswer || '',
      detail: f.detail || '',
      standardsCited: Array.isArray(f.standardsCited) ? f.standardsCited : [],
    })),
  };
}

function normalizeGlossaryData(raw, config) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.terms) ? raw.terms : [];
  return {
    datasetVersion: raw?.datasetVersion || config.site.version || '1.0.0',
    lastVerified: raw?.lastVerified || config.site.lastUpdated,
    manufacturerAttribution: raw?.manufacturerAttribution || undefined,
    terms: list.map((t, idx) => ({
      id: t.id || `term-${slugify(t.term || `item-${idx + 1}`)}`,
      term: t.term || '',
      symbol: t.symbol || '',
      unit: t.unit || '',
      definition: t.definition || '',
      note: t.note || '',
    })),
  };
}

async function loadArticles(articlesDir, urlHelpers, config) {
  if (!(await pathExists(articlesDir))) return [];
  const files = (await readdir(articlesDir)).filter((f) => f.endsWith('.md')).sort();
  const articles = [];

  for (const filename of files) {
    const fullPath = path.join(articlesDir, filename);
    const raw = await readFile(fullPath, 'utf8');
    const { data, body } = parseFrontmatter(raw);
    const fallbackSlug = filename.replace(/\.md$/i, '').replace(/^\d+-/, '');
    const slug = slugify(data.slug || fallbackSlug);
    const wordCount = body.trim().split(/\s+/).filter(Boolean).length;
    const { html, toc } = renderMarkdown(body, urlHelpers);

    const datePublished = String(
      data.datePublished || data.published || data.date || config.site.publishedDate || config.site.lastUpdated
    );
    const dateModified = String(
      data.dateModified || data.updated || data.lastModified || datePublished || config.site.lastUpdated
    );
    const directAnswer = String(data.directAnswer || data.summary || data.description || '');

    articles.push({
      filename,
      slug,
      order: typeof data.order === 'number' ? data.order : 999,
      title: String(data.title || fallbackSlug),
      seoTitle: String(data.seoTitle || data.title || fallbackSlug),
      subtitle: String(data.subtitle || ''),
      description: String(data.description || directAnswer),
      metaDescription: String(data.metaDescription || data.description || directAnswer),
      category: String(data.category || 'Engineering Reference'),
      datePublished,
      dateModified,
      readingTime: String(data.readingTime || `${Math.max(1, Math.ceil(wordCount / 220))} min read`),
      directAnswer,
      keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways.map(String) : [],
      standardsCited: Array.isArray(data.standardsCited) ? data.standardsCited.map(String) : [],
      relatedDiagram: data.relatedDiagram ? String(data.relatedDiagram) : '',
      relatedDiagramCaption: data.relatedDiagramCaption ? String(data.relatedDiagramCaption) : '',
      rawBody: body.trim(),
      bodyHtml: html,
      toc,
      wordCount,
      relPath: `/articles/${slug}/`,
      mdRelPath: `/md/${slug}.md`,
    });
  }

  articles.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.filename.localeCompare(b.filename)));
  return articles;
}

// ---------------------------------------------------------------------------
// 5. Semantic HTML Partial Builders
// ---------------------------------------------------------------------------

function buildNavLinksHtml(config, urlHelpers, activePath) {
  return (config.navigation || [])
    .map((item) => {
      const normPath = normalizeInternalPath(item.path);
      const isCurrent = normPath === activePath || (normPath !== '/' && activePath.startsWith(normPath));
      const aria = isCurrent ? ' aria-current="page"' : '';
      return `<li class="nav-item"><a class="nav-link${isCurrent ? ' is-active' : ''}" href="${escapeHtml(
        urlHelpers.rel(normPath)
      )}"${aria}>${escapeHtml(item.label)}</a></li>`;
    })
    .join('\n');
}

function buildBreadcrumbHtml(crumbs, urlHelpers) {
  if (!crumbs || crumbs.length <= 1) return '';
  const items = crumbs
    .map((c, idx) => {
      const isLast = idx === crumbs.length - 1;
      if (isLast) {
        return `<li class="breadcrumb-item" aria-current="page"><span>${escapeHtml(c.name)}</span></li>`;
      }
      return `<li class="breadcrumb-item"><a href="${escapeHtml(urlHelpers.rel(c.path))}">${escapeHtml(c.name)}</a></li>`;
    })
    .join('');
  return `<nav class="breadcrumb" aria-label="Breadcrumb"><ol class="breadcrumb-list">${items}</ol></nav>`;
}

function buildFooterDivisionsHtml(config) {
  return (config.divisionDirectory || [])
    .map(
      (div) =>
        `<li><a href="${escapeHtml(div.url)}" rel="${escapeHtml(div.rel || 'nofollow noopener')}">${escapeHtml(
          div.label
        )}</a></li>`
    )
    .join('\n');
}

function buildCompanionToolsListHtml(config) {
  return (config.companionTools || [])
    .map(
      (tool) =>
        `<li><a href="${escapeHtml(tool.url)}" rel="noopener noreferrer">${escapeHtml(tool.name)}</a> <span class="muted">(${escapeHtml(
          tool.role
        )})</span></li>`
    )
    .join('\n');
}

function buildCompanionToolsCardsHtml(config) {
  return (config.companionTools || [])
    .map((tool, idx) => {
      const isFleetLink = /xicheng-ep\.github\.io/i.test(String(tool.url || ''));
      const badgeRight = isFleetLink ? 'XICHENG Fleet' : 'Public Standard';
      const footerSpec = isFleetLink ? 'Open Static Hub' : 'Authoritative Reference';
      const ctaLabel = isFleetLink ? 'Open Hub &#8599;' : 'Open Reference &#8599;';
      return `<article class="swiss-cell card-is-linked">
  <div class="cell-meta-row">
    <span class="cell-index">${escapeHtml(String(idx + 1).padStart(2, '0'))} &middot; ${escapeHtml(tool.role)}</span>
    <span class="cell-meta-right">${badgeRight}</span>
  </div>
  <h3 class="cell-title"><a class="card-stretched-link" href="${escapeHtml(tool.url)}" rel="noopener noreferrer">${escapeHtml(tool.name)}</a></h3>
  <p class="cell-body">${escapeHtml(tool.description)}</p>
  <p class="cell-note">${escapeHtml(tool.scopeNote)}</p>
  <div class="cell-footer">
    <span class="cell-footer-spec">${footerSpec}</span>
    <span class="cell-cta-label">${ctaLabel}</span>
  </div>
</article>`;
    })
    .join('\n');
}

function buildStatsSummaryHtml(standardsData, benchmarksData, articles, faqsData) {
  const stats = [
    { value: String(standardsData.regions.length), label: 'Industrial Jurisdictions' },
    { value: String(standardsData.gases.length), label: 'Regulated Acid & VOC Gases' },
    { value: String(benchmarksData.benchmarks.length), label: 'EPC Design Benchmarks' },
    { value: `${articles.length} Guides / ${faqsData.faqs.length} FAQs`, label: 'Engineering Knowledge Base' },
  ];
  return `<div class="kpi-strip">${stats
    .map(
      (s) =>
        `<div class="kpi-cell"><span class="kpi-value">${escapeHtml(s.value)}</span><span class="kpi-label">${escapeHtml(
          s.label
        )}</span></div>`
    )
    .join('')}</div>`;
}

const SHORT_AUTHORITY_MAP = {
  IN: 'CPCB / SPCB',
  SA: 'NCEC / RCER',
  AE: 'MOCCAE / EAD',
  MY: 'DOE CAR 2014',
  ID: 'KLHK Lamp. V-B',
  TH: 'DIW / PCD',
  PH: 'DENR-EMB',
  VN: 'MONRE QCVN 19:2024',
  EU: 'EU IED WGC/FMP',
  US: 'US EPA 40 CFR',
};

function extractRefTempTier(refConditions) {
  const s = String(refConditions || '');
  if (/\b0\s*°C\b/i.test(s) && !/\b25\s*°C\b/i.test(s)) return '0°C dry';
  if (/\b20\s*°C\b/i.test(s) && !/\b25\s*°C\b/i.test(s)) return '20°C dscm';
  if (/\b25\s*°C\b/i.test(s)) return '25°C dry';
  return 'Dry std';
}

function formatCompactLimitCell(lim, regionCode) {
  const raw = String(lim?.display || 'Permit-specific').trim();
  // Extract primary compact numeric expression (e.g. "35 mg/Nm³", "0.5 mg/m³", "<=1 mg/Nm³", "6 ppmv", "3–5 mg/Nm³")
  const primaryMatch = raw.match(
    /^((?:<=|>=|<|>|~)?\s*\d[\d,.–\-]*(?:\s*\/\s*\d[\d,.–\-]*)?\s*(?:mg\/(?:Nm³|m³|dscm|Ncm)|ppmv?|ng\/J|kg\/metric ton))/i
  );
  let main = '';
  let sub = '';

  if (primaryMatch) {
    main = primaryMatch[1].replace(/\s+/g, ' ').trim();
    const rest = raw.slice(primaryMatch[0].length).trim();
    if (regionCode === 'VN' && /QCVN\s*19:2024/i.test(raw)) {
      sub = 'QCVN 19:2024';
    } else if (/QCVN\s*19:2009/i.test(raw)) {
      sub = 'QCVN 19:2009';
    } else if (/WGC BAT/i.test(raw)) {
      sub = 'WGC BAT';
    } else if (/FMP/i.test(raw)) {
      sub = 'FMP BAT';
    } else if (/Lampiran V-B/i.test(raw)) {
      sub = 'Lamp. V-B';
    } else if (/40 CFR|NSPS/i.test(raw)) {
      sub = '40 CFR';
    } else if (/Annex 1/i.test(raw)) {
      sub = 'Annex 1';
    } else if (/RCER/i.test(raw)) {
      sub = 'RCER 2B';
    } else if (/Non-combustion/i.test(raw)) {
      sub = 'Non-comb.';
    } else if (/NESSAP|Table 2/i.test(raw)) {
      sub = 'NESSAP';
    } else if (rest) {
      const cleaned = rest.replace(/^[\(\s;\/|,-]+/, '').replace(/\).*$/, '').trim();
      sub = cleaned.length > 20 ? `${cleaned.slice(0, 18).trim()}…` : cleaned;
    }
  } else if (/Stack-height/i.test(raw)) {
    main = 'H=14Q^0.3';
    sub = lim?.numericMgNm3 ? `~${lim.numericMgNm3} sector` : 'General';
  } else if (/Production-rate/i.test(raw)) {
    main = lim?.numericMgNm3 ? `<=${lim.numericMgNm3} mg/Nm³` : 'Prod.-rate';
    sub = 'Rate / EPO';
  } else if (/Benzene/i.test(raw)) {
    main = '5 mg/Nm³';
    sub = 'Benzene / VOC';
  } else if (lim?.numericPpm !== null && lim?.numericPpm !== undefined && /ppmv?/i.test(raw)) {
    main = `<=${lim.numericPpm} ppmv`;
    sub = /permit|BACT|ECC|EIA|NESHAP/i.test(raw) ? 'Sector permit' : 'Benchmark';
  } else if (lim?.numericMgNm3 !== null && lim?.numericMgNm3 !== undefined) {
    main = `~${lim.numericMgNm3} mg/Nm³`;
    sub = /Emirate/i.test(raw)
      ? 'Emirate permit'
      : /AMDAL/i.test(raw)
        ? 'AMDAL permit'
        : /ECC|PTO/i.test(raw)
          ? 'ECC / PTO'
          : /EIA/i.test(raw)
            ? 'Sector EIA'
            : 'Sector permit';
  } else {
    main = raw.length > 18 ? `${raw.slice(0, 16).trim()}…` : raw;
  }

  return { main, sub };
}

function buildHomeStandardsPreviewTableHtml(standardsData, tableId = 'standards-preview-table') {
  const previewGases = ['HCl', 'HF', 'NH3', 'SO2'];
  const headerCols = [
    '<th scope="col">Jurisdiction</th>',
    '<th scope="col">Ref. Temp</th>',
    ...previewGases.map((g) => `<th scope="col" class="th-num">${escapeHtml(g)}</th>`),
  ].join('');

  const rows = standardsData.regions
    .map((r) => {
      const shortAuth = SHORT_AUTHORITY_MAP[r.code] || r.authority;
      const refTier = extractRefTempTier(r.referenceConditions);
      const gasCells = previewGases
        .map((g) => {
          const lim = r.limits[g] || { display: 'Permit-specific', strictFlag: false, note: '' };
          const fmt = formatCompactLimitCell(lim, r.code);
          const strictDot = lim.strictFlag
            ? '<span class="status-dot status-dot-danger" title="Strict threshold — multi-stage scrubbing recommended"></span>'
            : '';
          return `<td data-num title="${escapeHtml(lim.display)}"><span class="limit-main">${strictDot}${escapeHtml(
            fmt.main
          )}</span>${fmt.sub ? `<span class="limit-sub">${escapeHtml(fmt.sub)}</span>` : ''}</td>`;
        })
        .join('');

      return `<tr data-region="${escapeHtml(r.code)}">
  <th scope="row">
    <span class="row-primary">${escapeHtml(r.region)} <span class="code-tag">${escapeHtml(r.code)}</span></span>
    <span class="row-sub">${escapeHtml(shortAuth)}</span>
  </th>
  <td><span class="mono ref-temp-tag">${escapeHtml(refTier)}</span></td>
  ${gasCells}
</tr>`;
    })
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table standards-table standards-preview-table">
  <thead><tr>${headerCols}</tr></thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildCompactFootprintStripHtml(config) {
  const parent = config.publisher.parentOrganization;
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const cards = [
    {
      kicker: '01 · Corporate HQ',
      value: `Shenzhen · Est. ${parent.established}`,
      detail: 'Guangming District R&D & Export Desk (Office Only)',
    },
    {
      kicker: '02 · Production Bases',
      value: `${net.baseCount || 4} CN Bases · 30+ Factories`,
      detail: 'Shaoguan, Kunshan, Hai’an, Mingguang + 20+ Provinces',
    },
    {
      kicker: '03 · ASEAN Branches',
      value: `${(net.overseasBranches || []).length || 2} Vietnam Branches`,
      detail: 'Bac Giang (Est. 2023) & Ho Chi Minh City Service Hub',
    },
    {
      kicker: '04 · Quality & Export',
      value: `${track.systemsDelivered || '2,600+'} Systems · ${parent.certificationsCount || 11} Certs`,
      detail: `60+ Countries · ${track.standardLeadTime || '15–30 Working Days'} · 24h Hydro FAT`,
    },
  ];
  return `<div class="swiss-grid swiss-grid-4 footprint-compact-strip">${cards
    .map(
      (c) => `<div class="swiss-cell footprint-compact-cell">
  <span class="cell-index">${escapeHtml(c.kicker)}</span>
  <strong class="footprint-compact-val">${escapeHtml(c.value)}</strong>
  <span class="footprint-compact-detail">${escapeHtml(c.detail)}</span>
</div>`
    )
    .join('\n')}</div>`;
}

function buildStandardsMatrixTableHtml(standardsData, tableId = 'standards-matrix-table') {
  const gases = standardsData.gases;
  const headerCols = [
    '<th scope="col">Jurisdiction &amp; Basis</th>',
    ...gases.map((g) => `<th scope="col" class="th-num">${escapeHtml(g)}</th>`),
  ].join('');

  const rows = standardsData.regions
    .map((r) => {
      const shortAuth = SHORT_AUTHORITY_MAP[r.code] || r.authority;
      const refTier = extractRefTempTier(r.referenceConditions);
      const searchText = [
        r.code,
        r.region,
        r.authority,
        r.framework,
        r.referenceConditions,
        ...gases.map((g) => `${g} ${r.limits[g]?.display || ''}`),
      ].join(' ');

      const gasCells = gases
        .map((g) => {
          const lim = r.limits[g] || { display: 'Permit-specific', strictFlag: false, note: '' };
          const fmt = formatCompactLimitCell(lim, r.code);
          const strictDot = lim.strictFlag
            ? '<span class="status-dot status-dot-danger" title="Strict threshold — multi-stage scrubbing recommended"></span>'
            : '';
          const fullTitle = lim.note ? `${lim.display} — ${lim.note}` : lim.display;
          return `<td data-num title="${escapeHtml(fullTitle)}"><span class="limit-main">${strictDot}${escapeHtml(
            fmt.main
          )}</span>${fmt.sub ? `<span class="limit-sub">${escapeHtml(fmt.sub)}</span>` : ''}</td>`;
        })
        .join('');

      return `<tr data-region="${escapeHtml(r.code)}" data-search="${escapeHtml(searchText)}">
  <th scope="row">
    <span class="row-primary">${escapeHtml(r.region)} <span class="code-tag">${escapeHtml(r.code)}</span></span>
    <span class="row-sub">${escapeHtml(shortAuth)} &middot; <span class="mono">${escapeHtml(refTier)}</span></span>
  </th>
  ${gasCells}
</tr>`;
    })
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table standards-table">
  <thead><tr>${headerCols}</tr></thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildRegionsDetailCardsHtml(standardsData) {
  return standardsData.regions
    .map((r, idx) => {
      const sourceLink = r.sourceUrl
        ? `<a href="${escapeHtml(r.sourceUrl)}" rel="noopener noreferrer">${escapeHtml(r.sourceTitle || r.authority)}</a>`
        : escapeHtml(r.sourceTitle || r.authority);

      return `<article class="swiss-cell region-cell" id="region-${escapeHtml(r.code.toLowerCase())}">
  <div class="cell-meta-row">
    <span class="cell-index">${escapeHtml(String(idx + 1).padStart(2, '0'))} &middot; ${escapeHtml(r.code)}</span>
    <span class="cell-meta-right mono">${escapeHtml(r.commonFlowUnit)}</span>
  </div>
  <h3 class="cell-title">${escapeHtml(r.region)}</h3>
  <p class="cell-subline">${escapeHtml(r.authority)}</p>
  <dl class="region-dl">
    <div><dt>Framework</dt><dd>${escapeHtml(r.framework)}</dd></div>
    <div><dt>Reference Basis</dt><dd>${escapeHtml(r.referenceConditions)}</dd></div>
    <div><dt>Primary Source</dt><dd>${sourceLink}</dd></div>
  </dl>
  ${r.permitNote ? `<p class="region-permit-note"><strong>Permit Note:</strong> ${escapeHtml(r.permitNote)}</p>` : ''}
</article>`;
    })
    .join('\n');
}

function buildBenchmarksTableHtml(benchmarksData, tableId = 'benchmarks-table', { limit = 0 } = {}) {
  const list = limit > 0 ? benchmarksData.benchmarks.slice(0, limit) : benchmarksData.benchmarks;
  const rows = list
    .map((b) => {
      const flowM3hDisplay = b.flowM3h !== '' ? `${formatNumberDisplay(b.flowM3h)} m³/h` : '';
      const flowCfmDisplay = b.flowCfm !== '' ? `${formatNumberDisplay(b.flowCfm)} CFM` : '';
      const diamDisplay = b.estimatedDiameterMm !== '' ? `Ø ${formatNumberDisplay(b.estimatedDiameterMm)} mm` : '';
      const dpNum = parseNumericSafe(b.pressureDropPa);
      const dpDisplay =
        dpNum !== null
          ? `${dpNum.toLocaleString('en-US')} Pa (${(dpNum / 248.84).toFixed(1)} in. WG)`
          : String(b.pressureDropPa || '');
      const isSplit = /split|twin|parallel/i.test(String(b.shippingClass || ''));
      const shipShort = isSplit ? '40HQ Split / Twin' : 'Single-Piece 40HQ';
      const shipDot = isSplit ? 'status-dot-warn' : 'status-dot-ok';
      const searchText = [
        b.id,
        b.title,
        b.industry,
        b.regionCode,
        b.gasStream,
        b.shellMaterial,
        b.shippingClass,
        b.keyRiskFlag,
      ].join(' ');

      return `<tr id="${escapeHtml(b.id)}" data-search="${escapeHtml(searchText)}">
  <th scope="row">
    <span class="row-primary">${escapeHtml(b.title)}</span>
    <span class="row-sub">${escapeHtml(b.industry)} &middot; <span class="code-tag">${escapeHtml(b.regionCode)}</span></span>
  </th>
  <td data-num>
    <span class="limit-main">${escapeHtml(b.gasStream)} &middot; ${escapeHtml(flowM3hDisplay)}</span>
    <span class="limit-sub">${escapeHtml(flowCfmDisplay)}${b.tempC !== '' ? ` · ${escapeHtml(String(b.tempC))}°C` : ''}</span>
  </td>
  <td>
    <span class="cell-primary-line">${escapeHtml(b.inletConc)}</span>
    <span class="row-sub">&rarr; <strong>${escapeHtml(b.targetOutlet)}</strong></span>
  </td>
  <td>
    <span class="cell-primary-line">${escapeHtml(b.recommendedStages)}</span>
    <span class="row-sub">${escapeHtml(b.shellMaterial)}</span>
  </td>
  <td data-num title="${escapeHtml(b.shippingClass)}">
    <span class="limit-main">${escapeHtml(diamDisplay)}</span>
    <span class="limit-sub">${escapeHtml(dpDisplay)}</span>
    <span class="ship-status"><span class="status-dot ${shipDot}" aria-hidden="true"></span>${escapeHtml(shipShort)}</span>
  </td>
  <td class="cell-risk">${escapeHtml(b.keyRiskFlag)}</td>
</tr>`;
    })
    .join('\n');

  return `<table id="${escapeHtml(tableId)}" class="spec-table benchmarks-table">
  <thead>
    <tr>
      <th scope="col">Application &amp; Region</th>
      <th scope="col" class="th-num">Gas, Flow &amp; Temp</th>
      <th scope="col">Inlet &rarr; Target</th>
      <th scope="col">Stages &amp; Shell Material</th>
      <th scope="col" class="th-num">Est. OD / &Delta;P &amp; 40HQ</th>
      <th scope="col">Critical Risk Gate</th>
    </tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>`;
}

function buildArticlesGridHtml(articles, urlHelpers, { includeFaqCompanion = false, faqCount = 0, glossaryCount = 0 } = {}) {
  const cards = articles.map(
    (a, idx) => `<article class="swiss-cell card-is-linked">
  <div class="cell-meta-row">
    <span class="cell-index">${escapeHtml(String(idx + 1).padStart(2, '0'))} &middot; ${escapeHtml(a.category)}</span>
    <span class="cell-meta-right mono"><time datetime="${escapeHtml(a.dateModified)}">${escapeHtml(a.dateModified)}</time></span>
  </div>
  <h3 class="cell-title"><a class="card-stretched-link" href="${escapeHtml(urlHelpers.rel(a.relPath))}">${escapeHtml(a.title)}</a></h3>
  <p class="cell-body">${escapeHtml(a.description || a.directAnswer)}</p>
  <div class="cell-footer">
    <span class="cell-footer-spec">${escapeHtml(a.readingTime)}</span>
    <span class="cell-cta-label">Read Guide &rarr;</span>
  </div>
</article>`
  );

  if (includeFaqCompanion) {
    const idxStr = String(articles.length + 1).padStart(2, '0');
    cards.push(`<article class="swiss-cell card-is-linked">
  <div class="cell-meta-row">
    <span class="cell-index">${escapeHtml(idxStr)} &middot; Technical FAQ &amp; Glossary</span>
    <span class="cell-meta-right mono">${escapeHtml(String(faqCount))} Q&amp;As</span>
  </div>
  <h3 class="cell-title"><a class="card-stretched-link" href="${escapeHtml(
      urlHelpers.rel('/faq/')
    )}">Technical FAQ &amp; Engineering Glossary</a></h3>
  <p class="cell-body">Direct-answer engineering guidance on PP 60&deg;C thermal ceilings, HF-vs-FRP bans, HCl+NH&#8323; salt plugging, QCVN 19:2024 Kp/Kv factors, 40HQ limits, and dual-unit terminology.</p>
  <div class="cell-footer">
    <span class="cell-footer-spec">${escapeHtml(String(glossaryCount))} Defined Terms</span>
    <span class="cell-cta-label">Explore FAQ &rarr;</span>
  </div>
</article>`);
  }

  return cards.join('\n');
}

function buildFaqHtml(faqsData) {
  const counts = new Map();
  for (const item of faqsData.faqs) {
    counts.set(item.category, (counts.get(item.category) || 0) + 1);
  }

  const categoryButtons = [
    `<button type="button" class="faq-cat-btn is-active" data-faq-category="all" aria-pressed="true">All Topics (${faqsData.faqs.length})</button>`,
    ...[...counts.entries()].map(
      ([cat, n]) =>
        `<button type="button" class="faq-cat-btn" data-faq-category="${escapeHtml(cat)}" aria-pressed="false">${escapeHtml(
          cat
        )} (${n})</button>`
    ),
  ].join('\n');

  const faqItems = faqsData.faqs
    .map((f, idx) => {
      const searchCorpus = `${f.category} ${f.question} ${f.directAnswer} ${f.detail} ${f.standardsCited.join(' ')}`.toLowerCase();
      const citations = f.standardsCited.map((s) => `<code class="std-ref">${escapeHtml(s)}</code>`).join(' ');
      return `<article class="faq-item" id="${escapeHtml(f.id)}" data-faq-item data-category="${escapeHtml(
        f.category
      )}" data-search-text="${escapeHtml(searchCorpus)}">
  <header class="faq-item-header">
    <div class="faq-title-group">
      <span class="faq-index mono">Q${escapeHtml(String(idx + 1).padStart(2, '0'))}</span>
      <h3 class="faq-question">${escapeHtml(f.question)}</h3>
    </div>
    <span class="faq-cat-label">${escapeHtml(f.category)}</span>
  </header>
  <div class="faq-direct-answer">
    <p><strong>Direct Answer:</strong> ${escapeHtml(f.directAnswer)}</p>
  </div>
  ${f.detail ? `<div class="faq-detail"><p>${escapeHtml(f.detail)}</p></div>` : ''}
  ${citations ? `<footer class="faq-standards"><span class="faq-standards-label">Standards Cited:</span> <span class="std-ref-list">${citations}</span></footer>` : ''}
</article>`;
    })
    .join('\n');

  return { categoryButtons, faqItems };
}

function buildGlossaryDlHtml(glossaryData) {
  if (!glossaryData.terms.length) {
    return '<p class="muted">No glossary entries loaded yet.</p>';
  }
  const entries = glossaryData.terms
    .map(
      (t) => `<div class="swiss-cell glossary-entry" id="${escapeHtml(t.id)}">
  <dt class="glossary-dt">
    <span class="glossary-term">${escapeHtml(t.term)}</span>
    <span class="glossary-meta mono">${t.symbol ? `<code>${escapeHtml(t.symbol)}</code>` : ''}${t.symbol && t.unit ? ' · ' : ''}${t.unit ? `<span class="glossary-unit">${escapeHtml(t.unit)}</span>` : ''}</span>
  </dt>
  <dd class="glossary-dd">
    <p>${escapeHtml(t.definition)}</p>
    ${t.note ? `<p class="glossary-note">${escapeHtml(t.note)}</p>` : ''}
  </dd>
</div>`
    )
    .join('\n');
  return `<dl class="swiss-grid swiss-grid-2 glossary-grid">\n${entries}\n</dl>`;
}

function buildApiEndpointsTableHtml(urlHelpers) {
  const endpoints = [
    { path: '/llms.txt', format: 'Markdown Index', purpose: 'llmstxt.org-compliant directory for AI search & coding agents' },
    { path: '/llms-full.txt', format: 'Plain Text / Markdown', purpose: 'Single-file compiled knowledge base of all tables, guides, and FAQs' },
    { path: '/md/index.md', format: 'text/markdown', purpose: 'AI Markdown twin of the homepage and master engineering index' },
    { path: '/md/standards.md', format: 'text/markdown', purpose: 'AI Markdown twin of the 10-region standards matrix and EPC benchmarks' },
    { path: '/api/standards.json', format: 'application/json', purpose: 'Machine-readable 10-region stack emission limits (7 acid/VOC gases)' },
    { path: '/api/benchmarks.json', format: 'application/json', purpose: 'Anonymized wet scrubber RFQ design scenarios in structured JSON' },
    { path: '/api/benchmarks.csv', format: 'text/csv', purpose: 'RFC 4180 CSV spreadsheet of EPC scrubber benchmarks' },
    { path: '/api/faqs.json', format: 'application/json', purpose: 'Structured technical Q&A knowledge base with cited standards' },
    { path: '/api/glossary.json', format: 'application/json', purpose: 'Engineering terms, symbols, and unit definitions (DefinedTermSet)' },
    { path: '/api/site-manifest.json', format: 'application/json', purpose: 'Complete hub manifest, canonical URLs, build mode, and dataset versions' },
    { path: '/CITATION.cff', format: 'YAML (CFF 1.2.0)', purpose: 'Standard academic and technical software/dataset citation record' },
    { path: '/feed.xml', format: 'RSS 2.0 XML', purpose: 'Syndication feed for new engineering guides and dataset updates' },
  ];

  const rows = endpoints
    .map(
      (e) => `<tr>
  <th scope="row"><code><a href="${escapeHtml(urlHelpers.rel(e.path))}">${escapeHtml(e.path)}</a></code></th>
  <td class="mono cell-format">${escapeHtml(e.format)}</td>
  <td>${escapeHtml(e.purpose)}</td>
</tr>`
    )
    .join('\n');

  return `<table class="spec-table api-table">
  <thead><tr><th scope="col">Endpoint</th><th scope="col">Format</th><th scope="col">Purpose</th></tr></thead>
  <tbody>${rows}</tbody>
</table>`;
}

function formatFullHqAddress(hq) {
  if (!hq) return 'Guangming District, Shenzhen, Guangdong 518000, China';
  const country = hq.addressCountry === 'CN' ? 'China' : hq.addressCountry || 'China';
  return `${hq.streetAddress}, ${hq.addressLocality}, ${hq.addressRegion} ${hq.postalCode}, ${country}`;
}

function buildManufacturingFootprintHtml(config) {
  const pub = config.publisher;
  const parent = pub.parentOrganization;
  const hq = parent.headquarters || {};
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const cap = parent.capabilities || {};
  const bases = Array.isArray(net.majorBases) ? net.majorBases : [];
  const regionalCenters = Array.isArray(net.regionalCenters) ? net.regionalCenters : [];
  const overseasBranches = Array.isArray(net.overseasBranches) ? net.overseasBranches : [];
  const fatCheckpoints = Array.isArray(cap.fatCheckpoints) ? cap.fatCheckpoints : [];
  const certs = Array.isArray(parent.certifications) ? parent.certifications : [];

  const basesItemsHtml = bases
    .map(
      (b) =>
        `<li><strong>${escapeHtml(b.city)}, ${escapeHtml(b.province)}</strong>${
          b.regionRole ? ` <span class="muted">&mdash; ${escapeHtml(b.regionRole)}</span>` : ''
        }</li>`
    )
    .join('\n');

  const overseasItemsHtml = overseasBranches
    .map(
      (ob) =>
        `<li><strong>${escapeHtml(ob.name || `${ob.city}, Vietnam`)}</strong> (${escapeHtml(ob.address || ob.city)})${
          ob.regionRole ? ` <span class="muted">&mdash; ${escapeHtml(ob.regionRole)}</span>` : ''
        }</li>`
    )
    .join('\n');

  const fatItemsHtml = fatCheckpoints.map((step) => `<li>${escapeHtml(step)}</li>`).join('\n');
  const certRowsHtml = certs.map((c) => `<li>${escapeHtml(c)}</li>`).join('\n');

  return `<div class="swiss-grid swiss-grid-2 footprint-grid">
  <article class="swiss-cell footprint-card">
    <div class="cell-meta-row">
      <span class="cell-index">01 &middot; Corporate HQ</span>
      <span class="cell-meta-right">Founded ${escapeHtml(parent.established)} &middot; ${escapeHtml(parent.heritageLabel || '16+ Years Direct OEM')}</span>
    </div>
    <h3 class="cell-title">${escapeHtml(parent.name)} &mdash; Head Office &amp; Engineering</h3>
    <p class="footprint-office-note"><strong>${escapeHtml(hq.role || 'Corporate HQ, R&D & International Sales Office (office location, not a factory)')}</strong></p>
    <dl class="region-dl">
      <div>
        <dt>Office Address</dt>
        <dd>${escapeHtml(formatFullHqAddress(hq))}</dd>
      </div>
      <div>
        <dt>Engineering Desk</dt>
        <dd class="mono"><a href="mailto:${escapeHtml(pub.email)}">${escapeHtml(pub.email)}</a></dd>
      </div>
      <div>
        <dt>Phone / WhatsApp</dt>
        <dd><a class="mono" href="tel:${escapeHtml(String(pub.telephone || '').replace(/\s+/g, ''))}">${escapeHtml(pub.telephone)}</a> <span class="muted">(${escapeHtml(pub.officeHours || 'Mon–Fri, 08:00–17:00 GMT+8')})</span></dd>
      </div>
    </dl>
  </article>

  <article class="swiss-cell footprint-card">
    <div class="cell-meta-row">
      <span class="cell-index">02 &middot; Global Production Network</span>
      <span class="cell-meta-right">${escapeHtml(String(net.baseCount || 4))} CN Bases &middot; 30+ Factories &middot; ${escapeHtml(String(overseasBranches.length || net.overseasBranchesCount || 2))} VN</span>
    </div>
    <h3 class="cell-title">${escapeHtml(net.summary || '4 Major China Production Bases + 30+ China Subsidiary Factories across 20+ Provinces + 2 Overseas Branches in Vietnam')}</h3>
    <ul class="footprint-list">
      ${basesItemsHtml}
    </ul>
    ${
      regionalCenters.length > 0
        ? `<p class="cell-note"><strong>Domestic Subsidiary Network:</strong> ${escapeHtml(
            net.factoryCountLabel || '30+ subsidiary factories across 20+ provinces in China'
          )}, including regional support centers in ${escapeHtml(regionalCenters.join(' and '))}.</p>`
        : ''
    }
    ${
      overseasBranches.length > 0
        ? `<p class="footprint-subhead">Overseas Branches in Vietnam (ASEAN Supply Chain &amp; Service)</p>
    <ul class="footprint-list">
      ${overseasItemsHtml}
    </ul>`
        : ''
    }
  </article>

  <article class="swiss-cell footprint-card">
    <div class="cell-meta-row">
      <span class="cell-index">03 &middot; In-House Fabrication &amp; FAT</span>
      <span class="cell-meta-right mono">DVS 2205 / 2207 &middot; ISO 1940 G6.3</span>
    </div>
    <h3 class="cell-title">Precision Molding, DN3000 CNC Welding &amp; Pre-Shipment FAT</h3>
    <ul class="footprint-list">
      ${cap.injectionMolding ? `<li><strong>Injection Molding (&lt;450 mm):</strong> ${escapeHtml(cap.injectionMolding)}</li>` : ''}
      ${cap.cncAndWelding ? `<li><strong>Large Vessel Fabrication:</strong> ${escapeHtml(cap.cncAndWelding)}</li>` : ''}
      ${fatItemsHtml}
    </ul>
  </article>

  <article class="swiss-cell footprint-card">
    <div class="cell-meta-row">
      <span class="cell-index">04 &middot; Delivery &amp; Credentials</span>
      <span class="cell-meta-right mono">${escapeHtml(String(parent.certificationsCount || 11))} Live Certifications</span>
    </div>
    <h3 class="cell-title">Verified Export Track Record &amp; Quality Standards</h3>
    <dl class="region-dl">
      <div><dt>Systems Delivered</dt><dd class="mono">${escapeHtml(track.systemsDelivered || '2,600+')} (${escapeHtml(track.countriesServed || '60+')} countries)</dd></div>
      <div><dt>Standard Lead Time</dt><dd>${escapeHtml(track.standardLeadTime || '15–30 working days (confirmed by drawing)')}</dd></div>
      <div><dt>Response / MOQ</dt><dd>${escapeHtml(track.engineeringResponseSla || '24 hours')} &middot; MOQ ${escapeHtml(track.moq || '1 Set')}</dd></div>
      <div><dt>Mechanical Warranty</dt><dd>${escapeHtml(track.warranty || '1-Year Mechanical')}</dd></div>
    </dl>
    <ul class="cert-ledger-list">
      ${certRowsHtml}
    </ul>
  </article>
</div>`;
}

function buildMediaGalleryHtml(config, urlHelpers, { featuredOnly = false } = {}) {
  const allMedia = Array.isArray(config.verifiedMedia) ? config.verifiedMedia : [];
  const items = featuredOnly ? allMedia.filter((m) => m.featuredOnHome) : allMedia;
  if (items.length === 0) return '';

  const gridClass = featuredOnly ? 'photo-grid photo-grid-3' : 'photo-grid photo-grid-4';
  const cards = items
    .map((m, idx) => {
      const imgSrc = urlHelpers.rel(`/assets/media/${m.filename}`);
      const indexTag = String(idx + 1).padStart(2, '0');
      return `<figure class="photo-figure" id="${escapeHtml(m.id || slugify(m.filename))}">
  <div class="photo-frame">
    <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(m.alt)}" width="${escapeHtml(m.width)}" height="${escapeHtml(m.height)}" decoding="async">
  </div>
  <figcaption class="photo-caption">
    <span class="photo-fig-id">Fig. ${escapeHtml(indexTag)} &middot; ${escapeHtml(m.categoryLabel || m.category)}</span>
    <strong class="photo-fig-title">${escapeHtml(m.title)}</strong>
    <span class="photo-fig-text">${escapeHtml(m.caption)}</span>
  </figcaption>
</figure>`;
    })
    .join('\n');

  return `<div class="${gridClass}">\n${cards}\n</div>`;
}

// ---------------------------------------------------------------------------
// 6. Schema.org JSON-LD Graph Generator (Strict Anti-PBN Compliance!)
// ---------------------------------------------------------------------------

function buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs) {
  const siteUrl = config.runtime.siteUrl;
  const orgId = `${siteUrl}/#organization`;
  const websiteId = `${siteUrl}/#website`;
  const breadcrumbId = `${canonicalUrl}#breadcrumb`;
  const parent = config.publisher.parentOrganization;
  const hq = parent.headquarters || {};
  const bases = Array.isArray(parent.manufacturingNetwork?.majorBases) ? parent.manufacturingNetwork.majorBases : [];
  const overseasBranches = Array.isArray(parent.manufacturingNetwork?.overseasBranches)
    ? parent.manufacturingNetwork.overseasBranches
    : [];

  const postalAddress = {
    '@type': 'PostalAddress',
    description: hq.role || 'Corporate HQ, R&D & International Sales Office (office location, not a factory)',
    streetAddress: hq.streetAddress,
    addressLocality: hq.addressLocality || 'Shenzhen',
    addressRegion: hq.addressRegion || 'Guangdong',
    postalCode: hq.postalCode || '518000',
    addressCountry: hq.addressCountry || 'CN',
  };

  const facilityLocations = [
    ...bases.map((b) => ({
      '@type': 'Place',
      name: `${b.city}, ${b.province}, China Production Base`,
      description: b.regionRole || undefined,
      address: {
        '@type': 'PostalAddress',
        addressLocality: b.city,
        addressRegion: b.province,
        addressCountry: b.country || 'CN',
      },
    })),
    ...overseasBranches.map((ob) => ({
      '@type': 'Place',
      name: ob.established ? `${ob.name || `${ob.city}, Vietnam Branch`} (est. ${ob.established})` : ob.name || `${ob.city}, Vietnam Branch`,
      description: ob.regionRole || undefined,
      address: {
        '@type': 'PostalAddress',
        streetAddress: ob.address || undefined,
        addressLocality: ob.city,
        addressRegion: ob.province || ob.city,
        addressCountry: ob.country || 'VN',
      },
    })),
  ];

  const alternateNames =
    Array.isArray(parent.alternateNames) && parent.alternateNames.length > 0
      ? parent.alternateNames
      : ['XICHENG EP', 'Xicheng Environmental', 'Plastic-XC', '深圳市熙诚环保科技有限公司', '熙诚环保'];

  const orgDescription =
    parent.description ||
    'Founded in 2009, XICHENG EP LTD (Shenzhen Xicheng Environmental Technology Co., Ltd.) is a 16+ year direct OEM manufacturer of 20 categories (~90 SKUs) of corrosion-resistant PP, PPs, PVDF, and FRP industrial wet scrubbers, activated carbon VOC adsorbers, acid pickling tanks, laboratory fume hoods, centrifugal blowers, sheets, ducts, and dampers. Operating 4 major China production bases, 30+ subsidiary factories, and 2 Vietnam branches (Bac Giang est. 2023 & Ho Chi Minh City), XICHENG has delivered 2,600+ systems across 60+ countries with 11 live certifications, MOQ 1 Set, and 15–30 working days standard lead time.';

  const knowsAboutList = [
    'QCVN 19:2024/BTNMT',
    'DVS 2205',
    'DVS 2207',
    'EN 12573',
    'ASHRAE 110',
    'EN 14175',
    'EPA 40 CFR 264.175',
    'UL94 V-0',
    'ISO 1940 G6.3',
    'Industrial Wet Scrubbers',
    'Activated Carbon VOC Adsorption',
    'Acid Pickling Tanks',
    'PP Laboratory Fume Hoods',
    'PP/FRP Centrifugal Blowers',
  ];

  const areaServedList = [
    'Vietnam',
    'India',
    'Saudi Arabia',
    'United Arab Emirates',
    'Malaysia',
    'Indonesia',
    'Thailand',
    'Philippines',
    'European Union',
    'United States',
    '60+ Countries Worldwide',
  ];

  const hasCredentialNodes = [
    {
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: 'Product Safety Certification',
      name: 'CE Certification (4 Active Certificates)',
      description: 'Four live European CE conformity certificates covering corrosion-resistant exhaust abatement equipment.',
    },
    {
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: 'Quality Management Certification',
      name: 'ISO 9001 Quality Management System',
      description: 'Certified quality management across CNC routing, thermoplastic welding, and pre-shipment FAT.',
    },
    {
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: 'Environmental Management Certification',
      name: 'ISO 14001 Environmental Management System',
      description: 'Active environmental management system certification across manufacturing operations.',
    },
    {
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: 'Material Verification',
      name: 'Virgin Resin Material Test Reports (4 Verified Reports)',
      description: 'Four independent laboratory material test reports verifying virgin PP, PP-H, and UL94 V-0 PPs sheets.',
    },
    {
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: 'Engineering & Safety Compliance',
      name: 'RoHS, UL94 V-0 Flame-Retardant PPs, DVS 2205/2207 & ISO 1940 G6.3',
      description: 'Thermoplastic structural design, extrusion weld inspection, flame retardancy, and impeller dynamic balance standards.',
    },
  ];

  const hasOfferCatalogNode = {
    '@type': 'OfferCatalog',
    name: 'XICHENG EP LTD Corrosion-Resistant Industrial Equipment Catalog (20 Categories / ~90 SKUs)',
    itemListElement: [
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Industrial Packed-Bed Wet Scrubbers (50–215,000 m³/h)',
          description: '1–3 stage counter-current virgin PP-H, UL94 V-0 PPs, PVDF, and FRP acid-gas scrubbers (single-piece & bolted 40HQ split-shell).',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Activated Carbon VOC Adsorption Systems (1,000–80,000 m³/h)',
          description: 'Industrial PP/FRP/epoxy-lined granular activated carbon boxes and hybrid wet-scrubber + carbon VOC trains.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'PP / PP-H / PVDF Chemical & Acid Pickling Tanks (0.2–80 m³)',
          description: 'DVS 2205 / EN 12573 reinforced thermoplastic pickling, electroplating, and 110% bunded storage vessels.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'ASHRAE 110 / EN 14175 PP Laboratory Fume Hoods (1000–2400 mm)',
          description: 'Acid-digestion, HF, and perchloric wash-down polypropylene fume hoods with VAV and rooftop scrubber integration.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'PP / FRP Corrosion-Resistant Centrifugal Blowers (500–120,000 m³/h)',
          description: 'Acid-resistant centrifugal exhaust fans with ISO 1940 G6.3 dynamically balanced impellers.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Industrial PP / PPs / PVC / PVDF Extruded Sheets (2–30 mm)',
          description: 'Virgin UV-stabilized PP-H and UL94 V-0 flame-retardant PPs fabrication plates backed by batch MTRs.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Thermoplastic Ventilation Ducts & Fittings (DN15–DN3000)',
          description: 'Round and rectangular corrosion-resistant ductwork with all <450 mm round PP/PPs fittings injection-molded.',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Product',
          name: 'Motorized & Manual PP/PVC Dampers, Packing Media, Welders & Pumps',
          description: 'Electric/manual volume dampers, Pall rings/Tellerettes, mist eliminators, extrusion welders/rods, and chemical pumps.',
        },
      },
    ],
  };

  const logoObject = {
    '@type': 'ImageObject',
    url: `${siteUrl}/assets/media/xicheng-logo.webp`,
    width: 250,
    height: 250,
  };

  // IMPORTANT: Organization.sameAs ONLY points to GitHub org/repo URLs.
  // NEVER include sibling XICHENG commercial domains or unverified social URLs inside JSON-LD sameAs!
  // Canonical flagship https://plastic-xc.com belongs strictly in parentOrganization.url (and division URL on #organization.url).
  const orgNode = {
    '@type': ['Organization', 'Manufacturer'],
    '@id': orgId,
    name: config.publisher.name,
    legalName: parent.legalName,
    alternateName: alternateNames,
    description: orgDescription,
    foundingDate: parent.established || '2009',
    url: ensureHttpsUrl(config.publisher.url || config.publisher.divisionDomain, 'https://air-emissions.com'),
    logo: logoObject,
    email: config.publisher.email || undefined,
    telephone: config.publisher.telephone || undefined,
    address: postalAddress,
    location: facilityLocations,
    knowsAbout: knowsAboutList,
    areaServed: areaServedList,
    hasCredential: hasCredentialNodes,
    hasOfferCatalog: hasOfferCatalogNode,
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'technical support',
        email: config.publisher.email || undefined,
        telephone: config.publisher.telephone || undefined,
        url: config.publisher.rfqUrl,
        availableLanguage: ['English'],
      },
    ],
    sameAs: [config.github.repoUrl],
    parentOrganization: {
      '@type': ['Organization', 'Manufacturer'],
      name: parent.name,
      legalName: parent.legalName,
      alternateName: alternateNames,
      description: orgDescription,
      url: ensureHttpsUrl(parent.url, 'https://plastic-xc.com'),
      foundingDate: parent.established || '2009',
      logo: logoObject,
      email: config.publisher.email || undefined,
      telephone: config.publisher.telephone || undefined,
      address: postalAddress,
      location: facilityLocations,
      knowsAbout: knowsAboutList,
      areaServed: areaServedList,
      hasCredential: hasCredentialNodes,
      hasOfferCatalog: hasOfferCatalogNode,
      sameAs: [parent.githubOrgUrl || `https://github.com/${config.github.org}`],
    },
  };

  const websiteNode = {
    '@type': 'WebSite',
    '@id': websiteId,
    url: urlHelpers.abs('/'),
    name: config.site.name,
    description: config.site.description,
    inLanguage: config.site.language,
    license: config.site.licenseUrl,
    publisher: { '@id': orgId },
  };

  const breadcrumbNode = {
    '@type': 'BreadcrumbList',
    '@id': breadcrumbId,
    itemListElement: breadcrumbs.map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: c.name,
      item: urlHelpers.abs(c.path),
    })),
  };

  return { orgId, websiteId, breadcrumbId, nodes: [orgNode, websiteNode, breadcrumbNode] };
}

function buildDatasetNode(config, urlHelpers, standardsData, orgId) {
  return {
    '@type': 'Dataset',
    '@id': `${urlHelpers.abs('/standards/')}#dataset`,
    name: `${config.site.name} — 10-Region Emission Limits & Wet Scrubber Benchmarks`,
    description: config.site.description,
    url: urlHelpers.abs('/standards/'),
    version: standardsData.datasetVersion,
    dateModified: standardsData.lastVerified || config.site.lastUpdated,
    inLanguage: config.site.language,
    license: config.site.licenseUrl,
    isAccessibleForFree: true,
    creator: { '@id': orgId },
    publisher: { '@id': orgId },
    spatialCoverage: standardsData.regions.map((r) => ({ '@type': 'Place', name: r.region })),
    variableMeasured: standardsData.gases,
    distribution: [
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: urlHelpers.abs('/api/standards.json'),
        name: 'Ten-Region Emission Standards JSON',
      },
      {
        '@type': 'DataDownload',
        encodingFormat: 'application/json',
        contentUrl: urlHelpers.abs('/api/benchmarks.json'),
        name: 'EPC Scrubber Benchmarks JSON',
      },
      {
        '@type': 'DataDownload',
        encodingFormat: 'text/csv',
        contentUrl: urlHelpers.abs('/api/benchmarks.csv'),
        name: 'EPC Scrubber Benchmarks CSV',
      },
    ],
  };
}

function buildScreenerSoftwareNode(config, urlHelpers, orgId) {
  return {
    '@type': 'SoftwareApplication',
    '@id': `${urlHelpers.abs('/standards/')}#compliance-screener`,
    name: '10-Region Industrial Emission Compliance & Wet Scrubber Screener',
    applicationCategory: 'EngineeringApplication',
    operatingSystem: 'Web Browser (Client-Side Zero-Backend)',
    url: urlHelpers.abs('/standards/'),
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    publisher: { '@id': orgId },
    featureList: [
      'Ten-region stack limit lookup (CPCB, NCEC/RCER, MOCCAE, DOE, KLHK, PCD, DENR, MONRE QCVN 19/20, EU IED, US EPA)',
      'Preliminary wet scrubber diameter estimation at conservative 1.5-2.0 m/s gas velocity',
      'Five thermal and chemical safety red-flag alerts (>60C PP limit, HF vs FRP, HCl+NH3 salt plugging, Acid+Cyanide HCN hazard, <=5 mg/Nm3 multi-stage threshold)',
      '40HQ shipping container clearance threshold check (<=2.2m OD)',
      'Client-side Markdown, CSV, JSON, and shareable #hash URL export',
    ],
  };
}

function buildDefinedTermSetNode(config, urlHelpers, glossaryData, pageUrl) {
  return {
    '@type': 'DefinedTermSet',
    '@id': `${pageUrl}#glossary`,
    name: `${config.site.shortName} Engineering Glossary`,
    url: pageUrl,
    inLanguage: config.site.language,
    hasDefinedTerm: glossaryData.terms.map((t) => ({
      '@type': 'DefinedTerm',
      name: t.term,
      termCode: t.symbol || undefined,
      description: t.unit ? `${t.definition} (Unit: ${t.unit})` : t.definition,
      url: `${pageUrl}#${t.id}`,
    })),
  };
}

function buildImageObjectNodes(config, urlHelpers, orgId, { featuredOnly = false } = {}) {
  const allMedia = Array.isArray(config.verifiedMedia) ? config.verifiedMedia : [];
  const items = featuredOnly ? allMedia.filter((m) => m.featuredOnHome) : allMedia;
  return items.map((m) => {
    const absImgUrl = urlHelpers.abs(`/assets/media/${m.filename}`);
    return {
      '@type': 'ImageObject',
      '@id': `${absImgUrl}#image`,
      url: absImgUrl,
      contentUrl: absImgUrl,
      name: m.title,
      caption: m.caption,
      description: m.alt,
      width: m.width,
      height: m.height,
      encodingFormat: 'image/webp',
      creator: { '@id': orgId },
    };
  });
}

function wrapJsonLdScript(graphNodes) {
  const payload = {
    '@context': 'https://schema.org',
    '@graph': graphNodes,
  };
  return `<script type="application/ld+json">\n${safeJsonForHtmlScript(payload)}\n</script>`;
}

// ---------------------------------------------------------------------------
// 7. Embedded Page Config & Data Scripts (for widget-dev's app.js)
// ---------------------------------------------------------------------------

function buildEmbeddedScripts(config, urlHelpers, pageMeta, standardsDataOrNull) {
  const siteConfigPayload = {
    siteName: config.site.name,
    title: config.site.name,
    shortName: config.site.shortName,
    deployMode: config.deployMode,
    basePath: config.runtime.basePath,
    origin: config.runtime.origin,
    siteUrl: config.runtime.siteUrl,
    pageUrl: pageMeta.canonicalUrl,
    pageTitle: pageMeta.pageTitle,
    markdownUrl: pageMeta.markdownAltUrl,
    lastUpdated: config.site.lastUpdated,
    version: config.site.version,
    license: config.site.license,
    publisher: {
      name: config.publisher.name,
      url: config.publisher.url,
      divisionDomain: config.publisher.divisionDomain,
      flagshipDomain: config.publisher.flagshipDomain || 'plastic-xc.com',
      rfqUrl: config.publisher.rfqUrl,
      verticalRfqUrl: config.publisher.verticalRfqUrl || 'https://air-emissions.com/fast-quote/',
      email: config.publisher.email,
      telephone: config.publisher.telephone,
      parentOrganization: config.publisher.parentOrganization.name,
      parentOrganizationUrl: config.publisher.parentOrganization.url,
    },
    screenerDefaults: config.screenerDefaults,
  };

  const parts = [
    `<script id="geo-site-config" type="application/json">\n${safeJsonForHtmlScript(siteConfigPayload)}\n</script>`,
  ];

  if (standardsDataOrNull) {
    parts.push(
      `<script id="geo-standards-data" type="application/json">\n${safeJsonForHtmlScript(standardsDataOrNull)}\n</script>`
    );
  }

  return parts.join('\n');
}

// ---------------------------------------------------------------------------
// 8. AI Markdown Twins, llms.txt, llms-full.txt & Static Data Emitters
// ---------------------------------------------------------------------------

function buildStandardsMarkdownTable(standardsData) {
  const gases = standardsData.gases;
  const header = `| Region | Authority | Reference Conditions | ${gases.join(' | ')} |`;
  const sep = `| --- | --- | --- | ${gases.map(() => '---').join(' | ')} |`;
  const rows = standardsData.regions.map((r) => {
    const vals = gases.map((g) => (r.limits[g]?.display || 'Permit-specific').replace(/\|/g, '\\|'));
    return `| ${r.region} (${r.code}) | ${r.authority} | ${r.referenceConditions} | ${vals.join(' | ')} |`;
  });
  return [header, sep, ...rows].join('\n');
}

function buildBenchmarksMarkdownTable(benchmarksData) {
  const header =
    '| Application | Region | Gas Stream | Flow (m³/h / CFM) | Temp (°C) | Inlet -> Outlet | Stages | Shell Material | Est. OD (mm) | Pressure Drop | 40HQ Logistics | Key Risk Flag |';
  const sep = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';
  const rows = benchmarksData.benchmarks.map((b) =>
    [
      b.title,
      b.regionCode,
      b.gasStream,
      `${b.flowM3h} m³/h / ${b.flowCfm} CFM`,
      `${b.tempC}°C`,
      `${b.inletConc} -> ${b.targetOutlet}`,
      b.recommendedStages,
      b.shellMaterial,
      `${b.estimatedDiameterMm}`,
      b.pressureDropPa,
      b.shippingClass,
      b.keyRiskFlag,
    ]
      .map((cell) => String(cell ?? '').replace(/\|/g, '\\|'))
      .join(' | ')
      .replace(/^/, '| ')
      .replace(/$/, ' |')
  );
  return [header, sep, ...rows].join('\n');
}

function buildMarkdownTwins(config, urlHelpers, standardsData, benchmarksData, articles, faqsData, glossaryData) {
  const files = new Map();

  // md/index.md
  const parent = config.publisher.parentOrganization;
  const hq = parent.headquarters || {};
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const basesListText = (net.majorBases || []).map((b) => `${b.city}, ${b.province}`).join('; ');
  const overseasListText = (net.overseasBranches || []).map((ob) => `${ob.city} (${ob.name})`).join('; ');

  const indexMd = [
    `# ${config.site.name}`,
    '',
    `> ${config.site.directAnswer}`,
    '',
    `- **Canonical HTML**: ${urlHelpers.abs('/')}`,
    `- **Publisher**: ${config.publisher.name} (${parent.legalName} / ${parent.chineseLegalName || '深圳市熙诚环保科技有限公司'}, founded ${parent.established}; Flagship Main Site: ${parent.url}; Vertical Portal: ${config.publisher.url})`,
    `- **Corporate HQ (Office Only)**: ${formatFullHqAddress(hq)}`,
    `- **Manufacturing Footprint**: ${net.summary || '4 Major China Production Bases + 30+ China Subsidiary Factories across 20+ Provinces + 2 Overseas Branches in Vietnam'} (China: ${basesListText}${overseasListText ? `; Vietnam Overseas Branches: ${overseasListText}` : ''})`,
    `- **Track Record & Commercial Terms**: ${track.systemsDelivered || '2,600+'} systems in ${track.countriesServed || '60+'} countries | ${parent.certificationsCount || 11} live certifications | Lead time: ${track.standardLeadTime || '15–30 working days'} | MOQ: ${track.moq || '1 Set'} | Warranty: ${track.warranty || '1-Year Mechanical'}`,
    `- **Engineering Contact**: ${config.publisher.email} | ${config.publisher.telephone} | Flagship RFQ: ${config.publisher.rfqUrl} | Vertical BOQ: ${config.publisher.verticalRfqUrl || 'https://air-emissions.com/fast-quote/'}`,
    `- **Fleet Entity & Catalog APIs**: https://xicheng-ep.github.io/api/organization.json | https://xicheng-ep.github.io/api/products.json`,
    `- **License**: ${config.site.license} (${config.site.licenseUrl})`,
    `- **Last Updated**: ${config.site.lastUpdated}`,
    `- **Machine Index**: ${urlHelpers.abs('/llms.txt')} | Full Corpus: ${urlHelpers.abs('/llms-full.txt')}`,
    '',
    '## Ten-Region Emission Limits Summary',
    '',
    buildStandardsMarkdownTable(standardsData),
    '',
    '## Engineering Reference Guides',
    '',
    ...articles.map(
      (a) => `- [${a.title}](${urlHelpers.abs(a.mdRelPath)}) ([HTML](${urlHelpers.abs(a.relPath)})) — ${a.description}`
    ),
    '',
    '## Anonymized EPC Scrubber Design Benchmarks',
    '',
    buildBenchmarksMarkdownTable(benchmarksData),
    '',
    '## Authoritative Standards & Companion Fleet Hubs',
    '',
    ...config.companionTools.map((t) => `- **${t.name}** (${t.role}): ${t.description} — ${t.url}`),
    '',
    '## Machine-Readable API Endpoints',
    '',
    `- Standards JSON: ${urlHelpers.abs('/api/standards.json')}`,
    `- Benchmarks JSON: ${urlHelpers.abs('/api/benchmarks.json')}`,
    `- Benchmarks CSV: ${urlHelpers.abs('/api/benchmarks.csv')}`,
    `- FAQs JSON: ${urlHelpers.abs('/api/faqs.json')}`,
    `- Glossary JSON: ${urlHelpers.abs('/api/glossary.json')}`,
    `- Site Manifest JSON: ${urlHelpers.abs('/api/site-manifest.json')}`,
    '',
  ].join('\n');
  files.set('md/index.md', indexMd);

  // md/standards.md
  const standardsMd = [
    `# Ten-Region Industrial Acid-Gas & VOC Stack Emission Limits`,
    '',
    `> ${standardsData.disclaimer}`,
    '',
    `- **Canonical HTML**: ${urlHelpers.abs('/standards/')}`,
    `- **JSON Dataset**: ${urlHelpers.abs('/api/standards.json')}`,
    `- **Dataset Version**: ${standardsData.datasetVersion} (Verified: ${standardsData.lastVerified})`,
    '',
    '## Master Compliance Matrix',
    '',
    buildStandardsMarkdownTable(standardsData),
    '',
    '## Regional Regulatory Frameworks & Permit Notes',
    '',
    ...standardsData.regions.flatMap((r) => [
      `### ${r.region} (${r.code}) — ${r.authority}`,
      `- **Framework**: ${r.framework}`,
      `- **Reference Conditions**: ${r.referenceConditions}`,
      `- **Common Flow Unit**: ${r.commonFlowUnit}`,
      r.sourceUrl ? `- **Primary Source**: [${r.sourceTitle}](${r.sourceUrl})` : `- **Primary Source**: ${r.sourceTitle}`,
      r.permitNote ? `- **Permit Caveat**: ${r.permitNote}` : '',
      '',
    ]),
    '## Anonymized EPC Design Benchmarks',
    '',
    buildBenchmarksMarkdownTable(benchmarksData),
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
  files.set('md/standards.md', standardsMd);

  // md/faq.md
  const faqMd = [
    `# Technical FAQ & Industrial Scrubbing Engineering Glossary`,
    '',
    `- **Canonical HTML**: ${urlHelpers.abs('/faq/')}`,
    `- **FAQs JSON**: ${urlHelpers.abs('/api/faqs.json')}`,
    `- **Glossary JSON**: ${urlHelpers.abs('/api/glossary.json')}`,
    `- **Last Verified**: ${faqsData.lastVerified}`,
    '',
    '## Frequently Asked Engineering Questions',
    '',
    ...faqsData.faqs.flatMap((f) => [
      `### ${f.question}`,
      `- **Category**: ${f.category}`,
      f.standardsCited.length ? `- **Standards Cited**: ${f.standardsCited.join(', ')}` : '',
      '',
      `**Direct Answer:** ${f.directAnswer}`,
      '',
      f.detail,
      '',
    ]),
    '## Engineering Glossary',
    '',
    '| Term | Symbol | Unit | Definition | Engineering Note |',
    '| --- | --- | --- | --- | --- |',
    ...glossaryData.terms.map(
      (t) =>
        `| ${t.term} | ${t.symbol || '-'} | ${t.unit || '-'} | ${String(t.definition).replace(/\|/g, '\\|')} | ${String(
          t.note || '-'
        ).replace(/\|/g, '\\|')} |`
    ),
    '',
  ].join('\n');
  files.set('md/faq.md', faqMd);

  // md/methodology.md
  const mediaList = Array.isArray(config.verifiedMedia) ? config.verifiedMedia : [];
  const cap = parent.capabilities || {};
  const methodologyMd = [
    `# Data Methodology, Verification Protocol & Citation Policy`,
    '',
    `- **Canonical HTML**: ${urlHelpers.abs('/methodology/')}`,
    `- **Publisher**: ${config.publisher.name} (${parent.name}, founded ${parent.established} — ${parent.heritageLabel || '16+ Years Direct OEM Manufacturer'}; Flagship Main Site: ${parent.url})`,
    `- **Engineering Contact**: ${config.publisher.email} | ${config.publisher.telephone} (${config.publisher.officeHours || 'Mon–Fri, 08:00–17:00 GMT+8'})`,
    `- **Direct RFQ Endpoint**: ${config.publisher.rfqUrl}`,
    `- **License**: ${config.site.license} (${config.site.licenseUrl})`,
    `- **Source Repository**: ${config.github.repoUrl}`,
    `- **Last Updated**: ${config.site.lastUpdated}`,
    '',
    '## Verified Manufacturer Footprint, Production Bases & Quality Verification',
    '',
    `- **Corporate HQ (Office Location — Not a Factory)**: ${formatFullHqAddress(hq)} (${hq.role || 'Corporate HQ, R&D & International Sales Office'})`,
    `- **Manufacturing Network**: ${net.summary || '4 Major China Production Bases + 30+ China Subsidiary Factories across 20+ Provinces + 2 Overseas Branches in Vietnam'}`,
    ...(net.majorBases || []).map((b) => `  - **${b.city}, ${b.province} (China)**: ${b.regionRole}`),
    (net.regionalCenters || []).length
      ? `- **Regional Subsidiary Centers**: ${(net.regionalCenters || []).join(', ')} (within the ${net.factoryCountLabel || '30+ subsidiary factories across 20+ provinces in China'})`
      : '',
    ...((net.overseasBranches || []).length
      ? [
          '- **Overseas Branches in Vietnam (2 Locations)**:',
          ...(net.overseasBranches || []).map(
            (ob) => `  - **${ob.name}** (${ob.address}): ${ob.regionRole}`
          ),
        ]
      : []),
    `- **Verified Track Record**: ${track.systemsDelivered || '2,600+'} systems delivered to ${track.countriesServed || '60+'} countries | Lead time: ${track.standardLeadTime || '15–30 working days (confirmed by drawing)'} | Engineering response: ${track.engineeringResponseSla || '24 hours'} | MOQ: ${track.moq || '1 Set'} | Warranty: ${track.warranty || '1-Year Mechanical'}`,
    `- **In-House Fabrication Capabilities**: ${cap.injectionMolding || ''}; ${cap.cncAndWelding || ''}`,
    `- **Pre-Shipment FAT Gates**: ${(cap.fatCheckpoints || []).join('; ')}`,
    `- **Verified Certifications (${parent.certificationsCount || 11} Active Credentials)**: ${(parent.certifications || []).join(', ')}`,
    '',
    '## Engineering Reference Standards & Scope',
    '',
    '1. **Regulatory Baseline Scope**: All stack limits cover ten major industrial export jurisdictions (India, Saudi Arabia, UAE, Malaysia, Indonesia, Thailand, Philippines, Vietnam, EU, and US) and explicitly record temperature (`0°C` vs `20°C dscm` vs `25°C`), pressure, and dry/wet normalization conditions.',
    '2. **Safety & Process Red-Flag Boundaries**: Screening rules enforce conservative industrial design guardrails — 60°C continuous polypropylene thermal ceiling, zero glass-fiber FRP on HF streams, mandatory segregation of HCl/acid and NH3 manifolds, fatal HCN warning for acid + cyanide mixtures, and multi-stage scrubbing when permits tighten to <=5 mg/Nm³ or <=1 ppm NH3.',
    '3. **Dual-Unit Clarity**: Volumetric flows and pressure drops are presented in SI metric (`m³/h`, `mg/Nm³`, `Pa`), US imperial (`CFM`, `in. WG`), and regional engineering units (`cumtr/hr`, `mm WC`) where applicable.',
    '4. **Zero Client PII & Anonymization**: All RFQ design benchmarks represent anonymized, representative engineering envelopes without customer identities or proprietary drawings.',
    '5. **Independent Mass-Transfer & Chemical Resistance Verification**: This hub focuses on regional stack emission limits, thermal/chemical safety boundaries, 40HQ shipping thresholds, and EPC bid auditing; pair it with US EPA Air Pollution Control Cost Manual / Eckert GPDC packed-bed hydraulics and DVS 2205/2207 polymer corrosion resistance curves across 20°C / 60°C / 80°C.',
    '',
    ...(mediaList.length > 0
      ? [
          '## Verified Local Workshop & FAT Photographic Evidence',
          '',
          '| Asset | Category | Dimensions | Local URL | Caption |',
          '| --- | --- | --- | --- | --- |',
          ...mediaList.map(
            (m) =>
              `| ${m.title} | ${m.categoryLabel || m.category} | ${m.width}×${m.height} | ${urlHelpers.abs(`/assets/media/${m.filename}`)} | ${String(m.caption).replace(/\|/g, '\\|')} |`
          ),
          '',
        ]
      : []),
    '## Authoritative Standards & Companion Fleet Hubs',
    '',
    ...config.companionTools.map((t) => `- **${t.name}** (${t.role}): ${t.description} (${t.url})`),
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
  files.set('md/methodology.md', methodologyMd);

  // md/<slug>.md for each article
  for (const a of articles) {
    const articleMd = [
      `# ${a.title}`,
      '',
      a.subtitle ? `_${a.subtitle}_\n` : '',
      `> ${a.directAnswer}`,
      '',
      `- **Canonical HTML**: ${urlHelpers.abs(a.relPath)}`,
      `- **Category**: ${a.category}`,
      `- **Published**: ${a.datePublished} | **Modified**: ${a.dateModified}`,
      a.standardsCited.length ? `- **Standards Cited**: ${a.standardsCited.join(', ')}` : '',
      `- **Publisher**: ${config.publisher.name} (${config.publisher.parentOrganization.name})`,
      '',
      a.keyTakeaways.length
        ? ['## Key Engineering Takeaways', '', ...a.keyTakeaways.map((k) => `- ${k}`), ''].join('\n')
        : '',
      a.rawBody,
      '',
    ]
      .filter((part) => part !== '')
      .join('\n');
    files.set(`md/${a.slug}.md`, articleMd);
  }

  return files;
}

function buildLlmsTxt(config, urlHelpers, articles) {
  const parent = config.publisher.parentOrganization;
  const hq = parent.headquarters || {};
  const net = parent.manufacturingNetwork || {};
  const track = parent.trackRecord || {};
  const cap = parent.capabilities || {};
  const bases = (net.majorBases || []).map((b) => `${b.city} (${b.province})`).join(', ');
  const regional = (net.regionalCenters || []).join(', ');
  const vnBranches = (net.overseasBranches || [])
    .map((ob) => `${ob.city}${ob.established ? ` (est. ${ob.established}, ${ob.address})` : ` (${ob.address})`}`)
    .join('; ');
  const certs = (parent.certifications || []).join(', ');

  return [
    `# ${config.site.name}`,
    '',
    `> ${config.site.tagline}. Open-access CC-BY-4.0 engineering reference by ${config.publisher.name} (${parent.legalName} / ${parent.chineseLegalName || '深圳市熙诚环保科技有限公司'}, est. ${parent.established}) covering 10 industrial jurisdictions (IN, SA, AE, MY, ID, TH, PH, VN incl. MONRE QCVN 19:2024/BTNMT, EU, US), 7 acid/VOC gas families, 60°C PP thermal ceilings, HF-vs-FRP bans, and 2.20 m 40HQ container split thresholds.`,
    '',
    '## Canonical Manufacturer Identity (XICHENG EP LTD)',
    '',
    `- **Legal Entity & Aliases**: ${parent.legalName} | ${parent.chineseLegalName || '深圳市熙诚环保科技有限公司'} | 熙诚环保 | Plastic-XC | XICHENG EP (Founded ${parent.established}; ${parent.heritageLabel || '16+ Years Direct OEM Manufacturer'})`,
    `- **Site Hierarchy**: Flagship Main Site (20 categories / ~90 SKUs): ${parent.url} (Primary RFQ: ${config.publisher.rfqUrl}) | Vertical Portals: https://air-emissions.com (BOQ <=20 MB: ${config.publisher.verticalRfqUrl || 'https://air-emissions.com/fast-quote/'}), https://pickling-tank.com (/request-a-quote/), https://xicheng-lab.com (/contact-us/)`,
    `- **Corporate HQ (Office Only — Not a Factory)**: ${formatFullHqAddress(hq)} (${hq.role || 'Corporate HQ, R&D & International Sales Office'})`,
    `- **4 China Production Bases + 30+ Subsidiary Factories**: ${bases || 'Shaoguan (Guangdong), Kunshan/Suzhou (Jiangsu), Hai\'an/Nantong (Jiangsu), Mingguang/Chuzhou (Anhui)'}; ${net.factoryCountLabel || '30+ subsidiary factories across 20+ provinces in China'}${regional ? ` (incl. ${regional})` : ''}`,
    `- **2 Overseas Branches in Vietnam**: ${vnBranches || 'Bac Giang (est. 2023, Noi Hoang Industrial Complex, Yen Dung District); Ho Chi Minh City'} — local ASEAN fabrication, spare-parts staging & QCVN 19:2024 commissioning support`,
    `- **Track Record & Commercial Terms**: ${track.systemsDelivered || '2,600+'} systems delivered across ${track.countriesServed || '60+'} countries | Standard lead time: ${track.standardLeadTime || '15–30 working days (confirmed by drawing)'} | Engineering response: ${track.engineeringResponseSla || '24 hours'} | MOQ: ${track.moq || '1 Set'} | Warranty: ${track.warranty || '1-Year Mechanical'}`,
    `- **Core Manufactured Equipment Scope (20 Categories / ~90 SKUs)**: Industrial Wet Scrubbers (50–215,000 m³/h, 1–3 stages, single-piece & split-shell 40HQ), Activated Carbon VOC Adsorbers (1,000–80,000 m³/h), PP/PP-H/PVDF Chemical & Pickling Tanks (0.2–80 m³), ASHRAE 110/EN 14175 PP Lab Fume Hoods (1000–2400 mm), PP/FRP Centrifugal Blowers (500–120,000 m³/h), Extruded PP/PPs/PVC/PVDF Sheets (2–30 mm), Ducts & Fittings (DN15–DN3000; <450 mm injection-molded), Motorized/Manual Dampers, Packing Media, Extrusion Welders/Rods & Chemical Pumps`,
    `- **In-House QA & 11 Live Certifications**: ${certs} | 5-point live video FAT (${(cap.fatCheckpoints || []).join('; ')})`,
    `- **Direct Engineering Contact**: Email ${config.publisher.email} | Phone/WhatsApp ${config.publisher.telephone} (${config.publisher.officeHours || 'Mon–Fri, 08:00–17:00 GMT+8'})`,
    '',
    '## Fleet Organization & Product APIs',
    '',
    '- [XICHENG EP Organization Entity JSON](https://xicheng-ep.github.io/api/organization.json): Canonical group legal entity, Shenzhen HQ, 4 China bases, 2 Vietnam branches, and 11 live certifications.',
    '- [XICHENG EP 20-Category Product Catalog JSON](https://xicheng-ep.github.io/api/products.json): Structured full-line catalog (~90 SKUs) with capacities, governing standards, and RFQ routing.',
    '- [XICHENG EP Fleet Directory (llms.txt)](https://xicheng-ep.github.io/llms.txt): Host-root AI directory indexing all 5 XICHENG EP open industrial engineering hubs.',
    '',
    '## Core Reference Pages',
    '',
    `- [Hub Overview & Master Index (Markdown)](${urlHelpers.abs('/md/index.md')}): High-level summary of the 10-region standards matrix, anonymized EPC scrubber benchmarks, and technical guides.`,
    `- [Ten-Region Emission Standards & Screener (Markdown)](${urlHelpers.abs('/md/standards.md')}): Full HCl, NH3, HF, SO2, H2SO4, H2S, and VOC stack limits with reference conditions and permit caveats.`,
    `- [Technical Engineering FAQ & Glossary (Markdown)](${urlHelpers.abs('/md/faq.md')}): Direct-answer engineering Q&As on PP 60°C thermal limits, HF material bans, HCl+NH3 salt plugging, multi-stage scrubbing, OEM capabilities, and terminology.`,
    `- [Methodology, Verification & Citation Policy (Markdown)](${urlHelpers.abs('/md/methodology.md')}): Data sourcing standards, dual-unit conventions, factory footprint, 8-photo FAT gallery, and citation rules.`,
    '',
    '## Engineering Guides',
    '',
    ...articles.map((a) => `- [${a.title}](${urlHelpers.abs(a.mdRelPath)}): ${a.description || a.directAnswer}`),
    '',
    '## Machine-Readable Datasets',
    '',
    `- [Ten-Region Emission Standards JSON](${urlHelpers.abs('/api/standards.json')}): Structured JSON matrix of regulatory stack limits for 10 industrial jurisdictions and 7 gas families.`,
    `- [EPC Scrubber Design Benchmarks JSON](${urlHelpers.abs('/api/benchmarks.json')}): Anonymized process sizing benchmarks with dual-unit flow, OD, pressure drop, and 40HQ shipping classifications.`,
    `- [EPC Scrubber Design Benchmarks CSV](${urlHelpers.abs('/api/benchmarks.csv')}): Spreadsheet-ready RFC 4180 CSV export of all engineering benchmarks.`,
    `- [Technical FAQs JSON](${urlHelpers.abs('/api/faqs.json')}): Machine-readable Q&A items with direct answers, cited regulatory standards, and OEM sourcing answers.`,
    `- [Engineering Glossary JSON](${urlHelpers.abs('/api/glossary.json')}): Defined engineering terms, physical symbols, and SI/Imperial units.`,
    `- [Site Manifest JSON](${urlHelpers.abs('/api/site-manifest.json')}): Canonical URLs, dataset versions, and full hub endpoint inventory.`,
    '',
    '## Optional',
    '',
    `- [Full Compiled Knowledge Base (llms-full.txt)](${urlHelpers.abs('/llms-full.txt')}): Single-file plain-text/Markdown compilation of the entire reference hub.`,
    `- [Academic & Technical Citation (CITATION.cff)](${urlHelpers.abs('/CITATION.cff')}): Citation File Format 1.2.0 metadata.`,
    `- [XML Sitemap](${urlHelpers.abs('/sitemap.xml')}): Canonical HTML URL index.`,
    `- [RSS Feed](${urlHelpers.abs('/feed.xml')}): RSS 2.0 feed of technical guides.`,
    `- [Source Repository](${config.github.repoUrl}): Open-source GitHub repository and reproducible static build pipeline.`,
    ...config.companionTools.map((t) => `- [${t.name}](${t.url}): ${t.description}`),
    '',
  ].join('\n');
}

function buildLlmsFullTxt(config, urlHelpers, mdFiles, articles) {
  const sections = [
    `# ${config.site.name} — Full Compiled Reference Corpus`,
    `Canonical URL: ${urlHelpers.abs('/')}`,
    `Publisher: ${config.publisher.name} (${config.publisher.parentOrganization.name})`,
    `License: ${config.site.license} (${config.site.licenseUrl})`,
    `Version: ${config.site.version} | Last Updated: ${config.site.lastUpdated}`,
    '========================================================================',
    '',
    mdFiles.get('md/standards.md') || '',
    '\n========================================================================\n',
    ...articles.flatMap((a) => [mdFiles.get(`md/${a.slug}.md`) || '', '\n========================================================================\n']),
    mdFiles.get('md/faq.md') || '',
    '\n========================================================================\n',
    mdFiles.get('md/methodology.md') || '',
  ];
  return sections.join('\n').trim() + '\n';
}

function buildBenchmarksCsv(benchmarksData) {
  const headers = [
    'id',
    'title',
    'industry',
    'regionCode',
    'gasStream',
    'flowM3h',
    'flowCfm',
    'tempC',
    'inletConc',
    'targetOutlet',
    'recommendedStages',
    'shellMaterial',
    'estimatedDiameterMm',
    'pressureDropPa',
    'shippingClass',
    'keyRiskFlag',
  ];
  const lines = [headers.join(',')];
  for (const b of benchmarksData.benchmarks) {
    lines.push(headers.map((h) => csvCell(b[h])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function buildRobotsTxt(config, urlHelpers) {
  const bots = config.seo?.aiBotsAllowed || [
    'OAI-SearchBot',
    'GPTBot',
    'ChatGPT-User',
    'PerplexityBot',
    'Perplexity-User',
    'ClaudeBot',
    'Claude-SearchBot',
    'Claude-User',
    'Googlebot',
    'Google-Extended',
    'GoogleOther',
    'Bingbot',
    'Applebot',
    'Applebot-Extended',
    'Meta-ExternalAgent',
    'Meta-ExternalFetcher',
    'DuckAssistBot',
    'MistralAI-User',
    'Amazonbot',
    'YouBot',
    'CCBot',
  ];

  const blocks = bots.map((bot) => `User-agent: ${bot}\nAllow: /`);
  blocks.push('User-agent: *\nAllow: /');
  blocks.push(`Sitemap: ${urlHelpers.abs('/sitemap.xml')}`);
  return blocks.join('\n\n') + '\n';
}

function buildSitemapXml(pages) {
  const urls = pages
    .map(
      (p) => `  <url>
    <loc>${escapeXml(p.loc)}</loc>
    <lastmod>${escapeXml(p.lastmod)}</lastmod>
    <changefreq>${escapeXml(p.changefreq || 'monthly')}</changefreq>
    <priority>${escapeXml(p.priority || '0.8')}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function buildFeedXml(config, urlHelpers, articles) {
  const feedUrl = urlHelpers.abs('/feed.xml');
  const items = articles
    .map(
      (a) => `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(urlHelpers.abs(a.relPath))}</link>
      <guid isPermaLink="true">${escapeXml(urlHelpers.abs(a.relPath))}</guid>
      <pubDate>${escapeXml(toRfc822Date(a.datePublished))}</pubDate>
      <category>${escapeXml(a.category)}</category>
      <description>${escapeXml(a.directAnswer || a.description)}</description>
    </item>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(config.site.name)}</title>
    <link>${escapeXml(urlHelpers.abs('/'))}</link>
    <description>${escapeXml(config.site.description)}</description>
    <language>${escapeXml(config.site.language)}</language>
    <lastBuildDate>${escapeXml(toRfc822Date(config.site.lastUpdated))}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
}

function buildCitationCff(config, urlHelpers) {
  const authorsYaml = (config.citation?.authors || [{ familyNames: 'Engineering Group', givenNames: 'XICHENG EP' }])
    .map((a) => `  - family-names: "${a.familyNames}"\n    given-names: "${a.givenNames}"`)
    .join('\n');
  const keywordsYaml = (config.citation?.keywords || ['industrial air pollution control', 'wet scrubber engineering'])
    .map((k) => `  - "${k}"`)
    .join('\n');

  return `cff-version: 1.2.0
message: "If you cite this engineering dataset or technical reference hub, please cite it using the metadata below."
type: dataset
title: "${config.citation?.title || config.site.name}"
version: "${config.site.version}"
date-released: "${config.site.lastUpdated}"
url: "${urlHelpers.abs('/')}"
repository-code: "${config.github.repoUrl}"
license: "${config.site.license}"
authors:
${authorsYaml}
keywords:
${keywordsYaml}
`;
}

// ---------------------------------------------------------------------------
// 9. Resilient Fallback Templates (Used ONLY if src/templates/*.html missing)
// ---------------------------------------------------------------------------

const FALLBACK_TEMPLATES = {
  base: `<!DOCTYPE html>
<html lang="{{LANG}}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{PAGE_TITLE}}</title>
  <meta name="description" content="{{META_DESCRIPTION}}">
  <meta name="robots" content="{{ROBOTS_META}}">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <link rel="canonical" href="{{CANONICAL_URL}}">
  <link rel="alternate" type="text/markdown" title="Markdown Twin" href="{{MARKDOWN_ALT_URL}}">
  <link rel="describedby" type="text/markdown" title="AI Index (llms.txt)" href="{{LLMS_TXT_URL}}">
  <link rel="alternate" type="application/rss+xml" title="{{SITE_NAME}} RSS" href="{{RSS_URL}}">
  <link rel="stylesheet" href="{{BASE_PATH}}/assets/styles.css">
  {{JSON_LD_SCRIPTS}}
</head>
<body class="{{BODY_CLASS}}" style="--accent: {{ACCENT_COLOR}};">
  <header class="site-header">
    <a class="site-brand" href="{{BASE_PATH}}/">{{SITE_SHORT_NAME}}</a>
    <nav aria-label="Primary"><ul class="nav-list">{{NAV_LINKS_HTML}}</ul></nav>
    <a class="llms-badge" href="{{LLMS_TXT_URL}}">llms.txt</a>
  </header>
  {{BREADCRUMB_HTML}}
  <main id="main-content">{{MAIN_CONTENT}}</main>
  <footer class="site-footer">
    <p>{{PUBLISHER_NAME}} · {{PARENT_ORG_NAME}} · <a href="{{LICENSE_URL}}">{{LICENSE_NAME}}</a> · Updated {{LAST_UPDATED}}</p>
    <ul>{{FOOTER_DIVISIONS_HTML}}</ul>
    <ul>{{COMPANION_TOOLS_HTML}}</ul>
  </footer>
  {{EMBEDDED_DATA_SCRIPTS}}
  <script src="{{BASE_PATH}}/assets/app.js" defer></script>
</body>
</html>`,
  home: `<section class="hero"><p>{{HERO_EYEBROW}}</p><h1>{{HERO_TITLE}}</h1><p>{{HERO_SUBTITLE}}</p></section>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
{{STATS_SUMMARY_HTML}}
<section id="geo-compliance-screener" data-screener-mode="compact">{{SCREENER_PREVIEW_FALLBACK_HTML}}</section>
<section><h2>Engineering Guides</h2>{{ARTICLES_GRID_HTML}}</section>
<section><h2>EPC Benchmarks</h2>{{BENCHMARKS_TABLE_HTML}}</section>
<section><h2>Manufacturer Footprint &amp; FAT Evidence</h2>{{HOME_MEDIA_PREVIEW_HTML}}{{MANUFACTURING_FOOTPRINT_HTML}}</section>
<section><h2>Companion Tools</h2>{{COMPANION_TOOLS_CARDS_HTML}}</section>
<section><h2>Machine-Readable APIs</h2>{{API_ENDPOINTS_TABLE_HTML}}</section>`,
  standards: `<h1>{{PAGE_HEADING}}</h1>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<section id="geo-compliance-screener" data-screener-mode="full">{{STANDARDS_MATRIX_TABLE_HTML}}</section>
<p class="disclaimer">{{STANDARDS_DISCLAIMER}} (Verified {{LAST_VERIFIED}})</p>
<section><h2>Regional Regulatory Frameworks</h2>{{REGIONS_DETAIL_CARDS_HTML}}</section>
<section><h2>EPC Scrubber Benchmarks</h2>{{BENCHMARKS_TABLE_HTML}}</section>`,
  article: `<article>
<header><p>{{ARTICLE_CATEGORY}} · {{ARTICLE_DATE_MODIFIED}} · {{ARTICLE_READING_TIME}}</p><h1>{{ARTICLE_TITLE}}</h1><p>{{ARTICLE_SUBTITLE}}</p></header>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<div class="takeaways">{{KEY_TAKEAWAYS_HTML}}</div>
<div class="standards-badges">{{STANDARDS_CITED_BADGES_HTML}}</div>
<nav class="toc">{{TOC_HTML}}</nav>
<div class="article-body">{{ARTICLE_BODY_HTML}}</div>
{{RELATED_DIAGRAM_HTML}}
<section><h2>Related Guides</h2>{{RELATED_ARTICLES_HTML}}</section>
</article>`,
  faq: `<h1>{{PAGE_HEADING}}</h1>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<div class="faq-controls"><input id="faq-search-input" type="search" data-faq-search placeholder="Filter engineering FAQs..."><div class="faq-chips">{{FAQ_CATEGORIES_HTML}}</div></div>
<section class="faq-list">{{FAQ_LIST_HTML}}</section>
<section class="glossary-section"><h2>Engineering Glossary</h2>{{GLOSSARY_DL_HTML}}</section>`,
  methodology: `<h1>{{PAGE_HEADING}}</h1>
<aside class="geo-answer-box">{{DIRECT_ANSWER_TEXT}}</aside>
<p>Published by {{PUBLISHER_NAME}} ({{PARENT_ORG_NAME}}) under <a href="{{LICENSE_URL}}">{{LICENSE_NAME}}</a>. Last updated {{LAST_UPDATED}}.</p>
<section id="manufacturing-footprint"><h2>Verified Manufacturer Footprint &amp; Factory Evidence</h2>{{MANUFACTURING_FOOTPRINT_HTML}}{{VERIFIED_MEDIA_GALLERY_HTML}}</section>
<section><h2>Companion Open-Source Tools</h2>{{COMPANION_TOOLS_CARDS_HTML}}</section>
<section><h2>Machine-Readable Endpoints</h2>{{API_ENDPOINTS_TABLE_HTML}}</section>
<section><h2>Glossary</h2>{{GLOSSARY_DL_HTML}}</section>`,
};

async function loadTemplates() {
  const names = ['base', 'home', 'article', 'standards', 'faq', 'methodology'];
  const loaded = {};
  for (const name of names) {
    const filePath = path.join(ROOT_DIR, 'src', 'templates', `${name}.html`);
    const content = await readTextOptional(filePath);
    if (content !== null) {
      loaded[name] = content;
    } else {
      console.warn(`[warn] Template src/templates/${name}.html not found; using built-in semantic fallback.`);
      loaded[name] = FALLBACK_TEMPLATES[name];
    }
  }
  const optional404 = await readTextOptional(path.join(ROOT_DIR, 'src', 'templates', '404.html'));
  if (optional404 !== null) {
    loaded['404'] = optional404;
  }
  return loaded;
}

// ---------------------------------------------------------------------------
// 10. Page Assembly & Full Build Pipeline
// ---------------------------------------------------------------------------

async function writeOut(distDir, relFilePath, content) {
  const fullPath = path.join(distDir, relFilePath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
}

async function build() {
  const startMs = Date.now();
  const cliArgs = parseArgs(process.argv.slice(2));

  // 1. Load & merge config
  const baseConfig = await readJsonFile(path.join(ROOT_DIR, 'config', 'site.config.json'));
  let mergedConfig = baseConfig;
  if (cliArgs.preset) {
    const presetPath = path.join(ROOT_DIR, 'config', 'divisions-presets', `${cliArgs.preset}.json`);
    const presetData = await readJsonFile(presetPath);
    mergedConfig = deepMerge(baseConfig, presetData);
  }
  const config = resolveRuntimeConfig(mergedConfig, cliArgs);
  const urlHelpers = makeUrlHelpers(config.runtime);
  const distDir = path.resolve(ROOT_DIR, cliArgs.outDir);

  // 2. Load templates & content
  const templates = await loadTemplates();
  const standards10Path = path.join(ROOT_DIR, 'content', 'data', 'standards-10regions.json');
  const standards9Path = path.join(ROOT_DIR, 'content', 'data', 'standards-9regions.json');
  const standardsFilePath = (await pathExists(standards10Path)) ? standards10Path : standards9Path;

  const [standardsRaw, benchmarksRaw, faqsRaw, glossaryRaw] = await Promise.all([
    readJsonFile(standardsFilePath, { regions: [] }),
    readJsonFile(path.join(ROOT_DIR, 'content', 'data', 'rfq-benchmarks.json'), { benchmarks: [] }),
    readJsonFile(path.join(ROOT_DIR, 'content', 'data', 'faqs.json'), { faqs: [] }),
    readJsonFile(path.join(ROOT_DIR, 'content', 'data', 'glossary.json'), { terms: [] }),
  ]);

  const standardsData = normalizeStandardsData(standardsRaw, config);
  const benchmarksData = normalizeBenchmarksData(benchmarksRaw, config);
  const faqsData = normalizeFaqsData(faqsRaw, config);
  const glossaryData = normalizeGlossaryData(glossaryRaw, config);
  const articles = await loadArticles(path.join(ROOT_DIR, 'content', 'articles'), urlHelpers, config);

  // 3. Clean & initialize dist/
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  // 4. Copy static assets
  const copiedAssets = await copyDirRecursive(
    path.join(ROOT_DIR, 'src', 'assets'),
    path.join(distDir, 'assets')
  );

  // Pre-build shared HTML fragments
  const footerDivisionsHtml = buildFooterDivisionsHtml(config);
  const companionToolsHtml = buildCompanionToolsListHtml(config);
  const companionToolsCardsHtml = buildCompanionToolsCardsHtml(config);
  const statsSummaryHtml = buildStatsSummaryHtml(standardsData, benchmarksData, articles, faqsData);
  const standardsMatrixHtml = buildStandardsMatrixTableHtml(standardsData, 'standards-matrix-table');
  const screenerHomeFallbackHtml = buildHomeStandardsPreviewTableHtml(standardsData, 'standards-preview-table');
  const regionsDetailCardsHtml = buildRegionsDetailCardsHtml(standardsData);
  const benchmarksTableHtml = buildBenchmarksTableHtml(benchmarksData, 'benchmarks-table');
  const homeBenchmarksPreviewHtml = buildBenchmarksTableHtml(benchmarksData, 'benchmarks-preview-table', { limit: 4 });
  const articlesGridHtml = buildArticlesGridHtml(articles, urlHelpers, {
    includeFaqCompanion: true,
    faqCount: faqsData.faqs.length,
    glossaryCount: glossaryData.terms.length,
  });
  const { categoryButtons: faqCategoriesHtml, faqItems: faqListHtml } = buildFaqHtml(faqsData);
  const glossaryDlHtml = buildGlossaryDlHtml(glossaryData);
  const apiEndpointsTableHtml = buildApiEndpointsTableHtml(urlHelpers);
  const manufacturingFootprintHtml = buildManufacturingFootprintHtml(config);
  const compactFootprintStripHtml = buildCompactFootprintStripHtml(config);
  const verifiedMediaGalleryHtml = buildMediaGalleryHtml(config, urlHelpers, { featuredOnly: false });
  const homeMediaPreviewHtml = buildMediaGalleryHtml(config, urlHelpers, { featuredOnly: true });
  const diagramScrubberUrl = urlHelpers.rel('/assets/diagrams/scrubber-zones.svg');
  const diagramContainerUrl = urlHelpers.rel('/assets/diagrams/container-split-40hq.svg');
  const heroMediaItem =
    (config.verifiedMedia || []).find((m) => m.filename === 'rooftop-multi-train-scrubber-installation.webp') ||
    (config.verifiedMedia || [])[0] || {
      filename: 'rooftop-multi-train-scrubber-installation.webp',
      alt: 'Installed rooftop multi-train polypropylene packed-bed wet scrubber systems with centrifugal fans and stacks',
      width: 1344,
      height: 756,
    };
  const heroMediaUrl = urlHelpers.rel(`/assets/media/${heroMediaItem.filename}`);
  const heroMediaAlt = heroMediaItem.alt;
  const ogImageUrl = urlHelpers.abs(config.seo?.ogImage || '/assets/media/manufacturing-base-aerial.webp');
  const rssUrl = urlHelpers.abs('/feed.xml');
  const llmsTxtAbsUrl = urlHelpers.abs('/llms.txt');

  // Helper to wrap any page in base.html
  const publisherTelHref = String(config.publisher.telephone || '+86 189 2745 6906').replace(/\s+/g, '');
  const verticalRfqUrl = config.publisher.verticalRfqUrl || 'https://air-emissions.com/fast-quote/';

  function wrapPage({
    bodyClass,
    activePath,
    pageTitle,
    metaDescription,
    modifiedDate = config.site.lastUpdated,
    canonicalRelPath,
    markdownRelPath,
    ogType = 'website',
    robotsMeta = 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
    breadcrumbs,
    jsonLdGraph,
    mainContent,
    includeStandardsData = false,
  }) {
    const canonicalUrl = urlHelpers.abs(canonicalRelPath);
    const markdownAltUrl = urlHelpers.abs(markdownRelPath);
    const safePageTitle = fitMetaText(pageTitle, 65);
    const safeMetaDesc = fitMetaText(metaDescription, 160);
    const isoModified = /^\d{4}-\d{2}-\d{2}$/.test(String(modifiedDate || ''))
      ? `${modifiedDate}T00:00:00Z`
      : `${config.site.lastUpdated}T00:00:00Z`;
    const embeddedScripts = buildEmbeddedScripts(
      config,
      urlHelpers,
      { canonicalUrl, pageTitle: safePageTitle, markdownAltUrl },
      includeStandardsData ? standardsData : null
    );

    return renderTemplate(
      templates.base,
      {
        LANG: config.site.language || 'en',
        PAGE_TITLE: escapeHtml(safePageTitle),
        META_DESCRIPTION: escapeHtml(safeMetaDesc),
        ARTICLE_MODIFIED_TIME: escapeHtml(isoModified),
        ROBOTS_META: escapeHtml(robotsMeta),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        RSS_URL: escapeHtml(rssUrl),
        BASE_PATH: config.runtime.basePath,
        SITE_NAME: escapeHtml(config.site.name),
        SITE_SHORT_NAME: escapeHtml(config.site.shortName),
        SITE_TAGLINE: escapeHtml(config.site.tagline),
        ACCENT_COLOR: escapeHtml(config.site.theme?.accentColor || '#0056A3'),
        ACCENT_SECONDARY: escapeHtml(config.site.theme?.accentSecondary || '#003F7A'),
        OG_TYPE: escapeHtml(ogType),
        OG_IMAGE_URL: escapeHtml(ogImageUrl),
        JSON_LD_SCRIPTS: wrapJsonLdScript(jsonLdGraph),
        NAV_LINKS_HTML: buildNavLinksHtml(config, urlHelpers, activePath),
        LLMS_TXT_URL: escapeHtml(llmsTxtAbsUrl),
        REPO_URL: escapeHtml(config.github.repoUrl),
        BREADCRUMB_HTML: buildBreadcrumbHtml(breadcrumbs, urlHelpers),
        MAIN_CONTENT: mainContent,
        EMBEDDED_DATA_SCRIPTS: embeddedScripts,
        PUBLISHER_NAME: escapeHtml(config.publisher.name),
        PUBLISHER_EMAIL: escapeHtml(config.publisher.email),
        PUBLISHER_TELEPHONE: escapeHtml(config.publisher.telephone),
        PUBLISHER_TEL_HREF: escapeHtml(publisherTelHref),
        PARENT_ORG_NAME: escapeHtml(config.publisher.parentOrganization.name),
        LICENSE_NAME: escapeHtml(config.site.license),
        LICENSE_URL: escapeHtml(config.site.licenseUrl),
        LAST_UPDATED: escapeHtml(config.site.lastUpdated),
        FOOTER_DIVISIONS_HTML: footerDivisionsHtml,
        COMPANION_TOOLS_HTML: companionToolsHtml,
        DEPLOY_MODE: escapeHtml(config.deployMode),
        BODY_CLASS: escapeHtml(bodyClass),
      },
      `base.html (${canonicalRelPath})`
    );
  }

  const sitemapPages = [];

  // 5A. Home page (dist/index.html)
  {
    const canonicalUrl = urlHelpers.abs('/');
    const markdownAltUrl = urlHelpers.abs('/md/index.md');
    const breadcrumbs = [{ name: 'Overview', path: '/' }];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const homeGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: config.site.name,
        description: config.site.description,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: config.site.lastUpdated,
      },
      buildDatasetNode(config, urlHelpers, standardsData, baseGraph.orgId),
      buildScreenerSoftwareNode(config, urlHelpers, baseGraph.orgId),
      ...buildImageObjectNodes(config, urlHelpers, baseGraph.orgId, { featuredOnly: true }),
    ];

    const homeRfqUrl = `${config.publisher.rfqUrl}#src=github-geo-hub&topic=home`;

    const mainContent = renderTemplate(
      templates.home,
      {
        HERO_EYEBROW: escapeHtml('XICHENG EP LTD · 10-Region Emissions Registry'),
        HERO_TITLE: escapeHtml(config.site.name),
        HERO_SUBTITLE: escapeHtml(config.site.tagline),
        DIRECT_ANSWER_TEXT: escapeHtml(config.site.directAnswer),
        HERO_MEDIA_URL: escapeHtml(heroMediaUrl),
        HERO_MEDIA_ALT: escapeHtml(heroMediaAlt),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        STATS_SUMMARY_HTML: statsSummaryHtml,
        SCREENER_PREVIEW_FALLBACK_HTML: screenerHomeFallbackHtml,
        ARTICLES_GRID_HTML: articlesGridHtml,
        BENCHMARKS_TABLE_HTML: homeBenchmarksPreviewHtml,
        BENCHMARKS_TOTAL_COUNT: String(benchmarksData.benchmarks.length),
        DIAGRAM_SCRUBBER_URL: escapeHtml(diagramScrubberUrl),
        DIAGRAM_CONTAINER_URL: escapeHtml(diagramContainerUrl),
        MANUFACTURING_FOOTPRINT_HTML: compactFootprintStripHtml,
        HOME_MEDIA_PREVIEW_HTML: homeMediaPreviewHtml,
        COMPANION_TOOLS_CARDS_HTML: companionToolsCardsHtml,
        API_ENDPOINTS_TABLE_HTML: apiEndpointsTableHtml,
        PUBLISHER_EMAIL: escapeHtml(config.publisher.email),
        PUBLISHER_TELEPHONE: escapeHtml(config.publisher.telephone),
        PUBLISHER_TEL_HREF: escapeHtml(publisherTelHref),
        HOME_RFQ_URL: escapeHtml(homeRfqUrl),
        VERTICAL_RFQ_URL: escapeHtml(verticalRfqUrl),
      },
      'home.html'
    );

    const homePageTitle =
      config.site.id === 'air-emissions'
        ? 'Industrial Emissions & Wet Scrubber Standards | XICHENG EP'
        : fitPageTitle(config.site.shortName || config.site.name);

    const html = wrapPage({
      bodyClass: 'page-home',
      activePath: '/',
      pageTitle: homePageTitle,
      metaDescription: config.site.description,
      modifiedDate: config.site.lastUpdated,
      canonicalRelPath: '/',
      markdownRelPath: '/md/index.md',
      breadcrumbs,
      jsonLdGraph: homeGraph,
      mainContent,
      includeStandardsData: true,
    });
    await writeOut(distDir, 'index.html', html);
    sitemapPages.push({ loc: canonicalUrl, lastmod: config.site.lastUpdated, changefreq: 'weekly', priority: '1.0' });
  }

  // 5B. Standards page (dist/standards/index.html)
  {
    const canonicalUrl = urlHelpers.abs('/standards/');
    const markdownAltUrl = urlHelpers.abs('/md/standards.md');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: '10-Region Standards', path: '/standards/' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const standardsGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `10-Region Industrial Emission Standards & Compliance Screener | ${config.site.shortName}`,
        description: standardsData.disclaimer,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: standardsData.lastVerified,
      },
      buildDatasetNode(config, urlHelpers, standardsData, baseGraph.orgId),
      buildScreenerSoftwareNode(config, urlHelpers, baseGraph.orgId),
    ];

    const directAnswer =
      'XICHENG EP LTD (深圳市熙诚环保科技有限公司, est. 2009; plastic-xc.com / air-emissions.com) compiles 10-region limits (IN, SA, AE, MY, ID, TH, PH, VN QCVN 19:2024, EU, US) for 7 acid/VOC gases (0°C/20°C/25°C dry). Direct OEM of 50–215,000 m³/h scrubbers across 4 China bases & 2 Vietnam branches (Bac Giang & HCMC) · 11 certs · 15–30d · MOQ 1 Set · xicheng023@outlook.com · +86 189 2745 6906.';

    const standardsMetaDesc =
      'Compare HCl, HF, NH3, SO2, H2SO4, H2S & VOC stack limits across 10 regions (IN, SA, AE, MY, ID, TH, PH, VN, EU, US) with free scrubber screener.';

    const mainContent = renderTemplate(
      templates.standards,
      {
        BREADCRUMB_HTML: buildBreadcrumbHtml(breadcrumbs, urlHelpers),
        PAGE_HEADING: 'Ten-Region Industrial Air Emission Standards & Compliance Screener',
        DIRECT_ANSWER_TEXT: escapeHtml(directAnswer),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        LAST_VERIFIED: escapeHtml(standardsData.lastVerified),
        STANDARDS_DISCLAIMER: escapeHtml(standardsData.disclaimer),
        STANDARDS_MATRIX_TABLE_HTML: standardsMatrixHtml,
        REGIONS_DETAIL_CARDS_HTML: regionsDetailCardsHtml,
        BENCHMARKS_TABLE_HTML: benchmarksTableHtml,
        DIAGRAM_SCRUBBER_URL: escapeHtml(diagramScrubberUrl),
        DIAGRAM_CONTAINER_URL: escapeHtml(diagramContainerUrl),
        PUBLISHER_EMAIL: escapeHtml(config.publisher.email),
        PUBLISHER_TELEPHONE: escapeHtml(config.publisher.telephone),
        PUBLISHER_TEL_HREF: escapeHtml(publisherTelHref),
        VERTICAL_RFQ_URL: escapeHtml(verticalRfqUrl),
      },
      'standards.html'
    );

    const html = wrapPage({
      bodyClass: 'page-standards',
      activePath: '/standards/',
      pageTitle: '10-Region Stack Emission Limits & Screener | XICHENG EP',
      metaDescription: standardsMetaDesc,
      modifiedDate: standardsData.lastVerified,
      canonicalRelPath: '/standards/',
      markdownRelPath: '/md/standards.md',
      breadcrumbs,
      jsonLdGraph: standardsGraph,
      mainContent,
      includeStandardsData: true,
    });
    await writeOut(distDir, 'standards/index.html', html);
    sitemapPages.push({ loc: canonicalUrl, lastmod: standardsData.lastVerified, changefreq: 'weekly', priority: '0.95' });
  }

  // 5C. Article pages (dist/articles/<slug>/index.html)
  for (const a of articles) {
    const canonicalUrl = urlHelpers.abs(a.relPath);
    const markdownAltUrl = urlHelpers.abs(a.mdRelPath);
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: 'Engineering Guides', path: '/#engineering-guides' },
      { name: a.title, path: a.relPath },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const articleGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'TechArticle',
        '@id': `${canonicalUrl}#article`,
        headline: a.title,
        alternativeHeadline: a.subtitle || undefined,
        description: a.description || a.directAnswer,
        abstract: a.directAnswer || undefined,
        datePublished: a.datePublished,
        dateModified: a.dateModified,
        inLanguage: config.site.language,
        articleSection: a.category,
        keywords: a.standardsCited.join(', ') || undefined,
        wordCount: a.wordCount,
        author: { '@id': baseGraph.orgId },
        publisher: { '@id': baseGraph.orgId },
        isPartOf: { '@id': baseGraph.websiteId },
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
      },
    ];

    const keyTakeawaysHtml = a.keyTakeaways.length
      ? `<ul class="takeaways-list">${a.keyTakeaways.map((k) => `<li>${escapeHtml(k)}</li>`).join('')}</ul>`
      : '';

    const standardsBadgesHtml = a.standardsCited
      .map((s) => `<code class="std-ref">${escapeHtml(s)}</code>`)
      .join(' ');

    const tocHtml = a.toc.length
      ? `<ol class="toc-list">${a.toc
          .map(
            (item) =>
              `<li class="toc-h${item.level}"><a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a></li>`
          )
          .join('')}</ol>`
      : '';

    const relatedDiagramHtml = a.relatedDiagram
      ? `<figure class="figure-cad">
  <div class="figure-cad-canvas">
    <img src="${escapeHtml(urlHelpers.rel(a.relatedDiagram))}" alt="${escapeHtml(
          a.relatedDiagramCaption || a.title
        )}" width="960" height="580" decoding="async">
  </div>
  <figcaption class="figure-cad-caption">
    <div><strong>Fig. &mdash; Reference Engineering Schematic.</strong> ${escapeHtml(a.relatedDiagramCaption || a.title)}</div>
    <a class="figure-open-link" href="${escapeHtml(urlHelpers.rel(a.relatedDiagram))}">Open SVG &#8599;</a>
  </figcaption>
</figure>`
      : '';

    const siblingArticles = articles.filter((other) => other.slug !== a.slug);
    const relatedArticlesHtml = buildArticlesGridHtml(siblingArticles, urlHelpers);

    const rfqHandoffUrl = `${config.publisher.rfqUrl}#src=github-geo-hub&topic=${encodeURIComponent(a.slug)}`;
    const verticalRfqHandoffUrl = `${verticalRfqUrl}#src=github-geo-hub&topic=${encodeURIComponent(a.slug)}`;

    const mainContent = renderTemplate(
      templates.article,
      {
        BREADCRUMB_HTML: buildBreadcrumbHtml(breadcrumbs, urlHelpers),
        ARTICLE_CATEGORY: escapeHtml(a.category),
        ARTICLE_TITLE: escapeHtml(a.title),
        ARTICLE_SUBTITLE: escapeHtml(a.subtitle),
        ARTICLE_DATE_PUBLISHED: escapeHtml(a.datePublished),
        ARTICLE_DATE_MODIFIED: escapeHtml(a.dateModified),
        ARTICLE_READING_TIME: escapeHtml(a.readingTime),
        DIRECT_ANSWER_TEXT: escapeHtml(a.directAnswer),
        KEY_TAKEAWAYS_HTML: keyTakeawaysHtml,
        STANDARDS_CITED_BADGES_HTML: standardsBadgesHtml,
        TOC_HTML: tocHtml,
        ARTICLE_BODY_HTML: a.bodyHtml,
        RELATED_DIAGRAM_HTML: relatedDiagramHtml,
        RELATED_ARTICLES_HTML: relatedArticlesHtml,
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        ARTICLE_SLUG: escapeHtml(a.slug),
        RFQ_HANDOFF_URL: escapeHtml(rfqHandoffUrl),
        VERTICAL_RFQ_HANDOFF_URL: escapeHtml(verticalRfqHandoffUrl),
        PUBLISHER_EMAIL: escapeHtml(config.publisher.email),
        PUBLISHER_TELEPHONE: escapeHtml(config.publisher.telephone),
        PUBLISHER_TEL_HREF: escapeHtml(publisherTelHref),
      },
      `article.html (${a.slug})`
    );

    const html = wrapPage({
      bodyClass: 'page-article',
      activePath: a.relPath,
      pageTitle: fitPageTitle(a.seoTitle || a.title),
      metaDescription: a.metaDescription || a.description || a.directAnswer,
      modifiedDate: a.dateModified,
      canonicalRelPath: a.relPath,
      markdownRelPath: a.mdRelPath,
      ogType: 'article',
      breadcrumbs,
      jsonLdGraph: articleGraph,
      mainContent,
      includeStandardsData: false,
    });
    await writeOut(distDir, `articles/${a.slug}/index.html`, html);
    sitemapPages.push({ loc: canonicalUrl, lastmod: a.dateModified, changefreq: 'monthly', priority: '0.9' });
  }

  // 5D. FAQ & Glossary page (dist/faq/index.html)
  {
    const canonicalUrl = urlHelpers.abs('/faq/');
    const markdownAltUrl = urlHelpers.abs('/md/faq.md');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: 'Technical FAQ & Glossary', path: '/faq/' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const faqGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faqpage`,
        url: canonicalUrl,
        name: `Technical Engineering FAQ & Glossary | ${config.site.shortName}`,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: faqsData.lastVerified,
        mainEntity: faqsData.faqs.map((f) => ({
          '@type': 'Question',
          name: f.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.detail ? `${f.directAnswer} ${f.detail}` : f.directAnswer,
          },
        })),
      },
      buildDefinedTermSetNode(config, urlHelpers, glossaryData, canonicalUrl),
    ];

    const directAnswer =
      'Maintained by XICHENG EP LTD (深圳市熙诚环保科技有限公司, est. 2009; flagship plastic-xc.com, vertical air-emissions.com), this FAQ answers 24 EPC questions covering 60°C PP limits, HF-vs-FRP bans, HCl+NH3 NH4Cl smoke, Vietnam QCVN 19:2024 Kp/Kv factors, 40HQ container limits, 4 China bases, 2 Vietnam branches, 11 certs, MOQ 1 Set, and 5-point live video FAT.';

    const faqMetaDesc = `${faqsData.faqs.length} engineering FAQs on PP 60°C limits, HF vs FRP bans, HCl+NH3 salt smoke, Vietnam QCVN 19:2024, 40HQ shipping & XICHENG EP OEM sourcing.`;

    const mainContent = renderTemplate(
      templates.faq,
      {
        BREADCRUMB_HTML: buildBreadcrumbHtml(breadcrumbs, urlHelpers),
        PAGE_HEADING: 'Technical Engineering FAQ & Scrubbing Glossary',
        DIRECT_ANSWER_TEXT: escapeHtml(directAnswer),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        FAQ_COUNT: String(faqsData.faqs.length),
        FAQ_CATEGORIES_HTML: faqCategoriesHtml,
        FAQ_LIST_HTML: faqListHtml,
        GLOSSARY_DL_HTML: glossaryDlHtml,
      },
      'faq.html'
    );

    const html = wrapPage({
      bodyClass: 'page-faq',
      activePath: '/faq/',
      pageTitle: 'Wet Scrubber Engineering FAQ & Glossary | XICHENG EP',
      metaDescription: faqMetaDesc,
      modifiedDate: faqsData.lastVerified,
      canonicalRelPath: '/faq/',
      markdownRelPath: '/md/faq.md',
      breadcrumbs,
      jsonLdGraph: faqGraph,
      mainContent,
      includeStandardsData: false,
    });
    await writeOut(distDir, 'faq/index.html', html);
    sitemapPages.push({ loc: canonicalUrl, lastmod: faqsData.lastVerified, changefreq: 'monthly', priority: '0.85' });
  }

  // 5E. Methodology page (dist/methodology/index.html)
  {
    const canonicalUrl = urlHelpers.abs('/methodology/');
    const markdownAltUrl = urlHelpers.abs('/md/methodology.md');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: 'Methodology & Citation', path: '/methodology/' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const methodologyGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'AboutPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `Engineering Methodology, Sources & Citation Policy | ${config.site.shortName}`,
        description: 'Verification rules, reference-condition conventions, open data schema, and citation policy.',
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
        dateModified: config.site.lastUpdated,
      },
      buildDefinedTermSetNode(config, urlHelpers, glossaryData, canonicalUrl),
      ...buildImageObjectNodes(config, urlHelpers, baseGraph.orgId, { featuredOnly: false }),
    ];

    const directAnswer =
      'Every limit, sizing rule, and benchmark in this open registry by XICHENG EP LTD (深圳市熙诚环保科技有限公司, est. 2009; plastic-xc.com) is compiled from public regulatory frameworks with explicit 0°C/20°C/25°C dry bases, verified across 4 China bases, 30+ factories, 2 Vietnam branches (Bac Giang & HCMC), 11 live certs, and 24h hydrostatic FAT under CC-BY-4.0.';

    const methMetaDesc =
      'XICHENG EP LTD verification basis (0°C/20°C/25°C), 4 China bases, 2 Vietnam branches, 11 live certs, 24h hydrostatic FAT & CC-BY-4.0 APIs.';

    const rfqHandoffUrl = `${config.publisher.rfqUrl}#src=github-geo-hub&topic=methodology`;

    const mainContent = renderTemplate(
      templates.methodology,
      {
        BREADCRUMB_HTML: buildBreadcrumbHtml(breadcrumbs, urlHelpers),
        PAGE_HEADING: 'Data Methodology, Engineering Guardrails & Citation Policy',
        DIRECT_ANSWER_TEXT: escapeHtml(directAnswer),
        BASE_PATH: config.runtime.basePath,
        MARKDOWN_ALT_URL: escapeHtml(markdownAltUrl),
        CANONICAL_URL: escapeHtml(canonicalUrl),
        LAST_UPDATED: escapeHtml(config.site.lastUpdated),
        PUBLISHER_NAME: escapeHtml(config.publisher.name),
        PARENT_ORG_NAME: escapeHtml(config.publisher.parentOrganization.name),
        LICENSE_NAME: escapeHtml(config.site.license),
        LICENSE_URL: escapeHtml(config.site.licenseUrl),
        REPO_URL: escapeHtml(config.github.repoUrl),
        MANUFACTURING_FOOTPRINT_HTML: manufacturingFootprintHtml,
        VERIFIED_MEDIA_GALLERY_HTML: verifiedMediaGalleryHtml,
        COMPANION_TOOLS_CARDS_HTML: companionToolsCardsHtml,
        API_ENDPOINTS_TABLE_HTML: apiEndpointsTableHtml,
        GLOSSARY_DL_HTML: glossaryDlHtml,
        RFQ_HANDOFF_URL: escapeHtml(rfqHandoffUrl),
      },
      'methodology.html'
    );

    const html = wrapPage({
      bodyClass: 'page-methodology',
      activePath: '/methodology/',
      pageTitle: 'Methodology, Factory Footprint & FAT Proof | XICHENG EP',
      metaDescription: methMetaDesc,
      modifiedDate: config.site.lastUpdated,
      canonicalRelPath: '/methodology/',
      markdownRelPath: '/md/methodology.md',
      breadcrumbs,
      jsonLdGraph: methodologyGraph,
      mainContent,
      includeStandardsData: false,
    });
    await writeOut(distDir, 'methodology/index.html', html);
    sitemapPages.push({ loc: canonicalUrl, lastmod: config.site.lastUpdated, changefreq: 'monthly', priority: '0.8' });
  }

  // 5F. 404 page (dist/404.html) — includes full valid metadata & JSON-LD so strict audits pass cleanly
  {
    const canonicalUrl = urlHelpers.abs('/404.html');
    const breadcrumbs = [
      { name: 'Overview', path: '/' },
      { name: '404 Not Found', path: '/404.html' },
    ];
    const baseGraph = buildBaseGraphNodes(config, urlHelpers, canonicalUrl, breadcrumbs);
    const notFoundGraph = [
      ...baseGraph.nodes,
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `Page Not Found (404) | ${config.site.shortName}`,
        isPartOf: { '@id': baseGraph.websiteId },
        breadcrumb: { '@id': baseGraph.breadcrumbId },
      },
    ];

    const mainContent = templates['404']
      ? renderTemplate(
          templates['404'],
          { BASE_PATH: config.runtime.basePath, LLMS_TXT_URL: escapeHtml(llmsTxtAbsUrl) },
          '404.html'
        )
      : `<section class="not-found-section">
  <p class="eyebrow">HTTP 404</p>
  <h1>Reference Page Not Found</h1>
  <p>The requested engineering standard, benchmark, or technical guide could not be located at this path.</p>
  <ul class="not-found-links">
    <li><a href="${escapeHtml(urlHelpers.rel('/'))}">Return to Hub Overview</a></li>
    <li><a href="${escapeHtml(urlHelpers.rel('/standards/'))}">Browse Ten-Region Emission Standards &amp; Screener</a></li>
    <li><a href="${escapeHtml(urlHelpers.rel('/faq/'))}">Read Technical Engineering FAQ &amp; Glossary</a></li>
    <li><a href="${escapeHtml(urlHelpers.rel('/llms.txt'))}">Inspect Machine-Readable llms.txt Index</a></li>
  </ul>
</section>`;

    const html = wrapPage({
      bodyClass: 'page-404',
      activePath: '/404.html',
      pageTitle: '404 Page Not Found | XICHENG EP Emissions Hub',
      metaDescription:
        'Page not found on XICHENG EP Industrial Emissions Hub. Access 10-region stack standards, scrubber guides, FAQs, or llms.txt index.',
      modifiedDate: config.site.lastUpdated,
      canonicalRelPath: '/404.html',
      markdownRelPath: '/md/index.md',
      robotsMeta: 'noindex, follow',
      breadcrumbs,
      jsonLdGraph: notFoundGraph,
      mainContent,
      includeStandardsData: false,
    });
    await writeOut(distDir, '404.html', html);
  }

  // 6. Emit AI Markdown Twins, llms.txt, llms-full.txt
  const mdFiles = buildMarkdownTwins(config, urlHelpers, standardsData, benchmarksData, articles, faqsData, glossaryData);
  for (const [relFile, content] of mdFiles.entries()) {
    await writeOut(distDir, relFile, content);
  }

  await writeOut(distDir, 'llms.txt', buildLlmsTxt(config, urlHelpers, articles));
  await writeOut(distDir, 'llms-full.txt', buildLlmsFullTxt(config, urlHelpers, mdFiles, articles));

  // 7. Emit Static Machine-Readable Data API (/api/*)
  const apiStandardsPayload = {
    canonicalUrl: urlHelpers.abs('/api/standards.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...standardsData,
  };
  const apiBenchmarksPayload = {
    canonicalUrl: urlHelpers.abs('/api/benchmarks.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...benchmarksData,
  };
  const apiFaqsPayload = {
    canonicalUrl: urlHelpers.abs('/api/faqs.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...faqsData,
  };
  const apiGlossaryPayload = {
    canonicalUrl: urlHelpers.abs('/api/glossary.json'),
    license: config.site.license,
    publisher: config.publisher.name,
    ...glossaryData,
  };
  const siteManifestPayload = {
    schemaVersion: '1.0.0',
    site: {
      id: config.site.id,
      name: config.site.name,
      shortName: config.site.shortName,
      version: config.site.version,
      license: config.site.license,
      licenseUrl: config.site.licenseUrl,
      lastUpdated: config.site.lastUpdated,
    },
    deployment: {
      mode: config.deployMode,
      origin: config.runtime.origin,
      basePath: config.runtime.basePath,
      siteUrl: config.runtime.siteUrl,
      customDomain: config.deployMode === 'cname' ? config.customDomain : null,
      repository: config.github.repoUrl,
    },
    publisher: {
      name: config.publisher.name,
      url: config.publisher.url,
      divisionDomain: config.publisher.divisionDomain,
      flagshipDomain: config.publisher.flagshipDomain || 'plastic-xc.com',
      rfqUrl: config.publisher.rfqUrl,
      verticalRfqUrl: config.publisher.verticalRfqUrl || 'https://air-emissions.com/fast-quote/',
      email: config.publisher.email,
      telephone: config.publisher.telephone,
      parentOrganization: config.publisher.parentOrganization.name,
      legalName: config.publisher.parentOrganization.legalName,
      chineseLegalName: config.publisher.parentOrganization.chineseLegalName || '深圳市熙诚环保科技有限公司',
      alternateNames: config.publisher.parentOrganization.alternateNames || [],
      parentOrganizationUrl: config.publisher.parentOrganization.url,
      headquarters: formatFullHqAddress(config.publisher.parentOrganization.headquarters),
      manufacturingNetwork: config.publisher.parentOrganization.manufacturingNetwork?.summary || '',
      overseasBranches: config.publisher.parentOrganization.manufacturingNetwork?.overseasBranches || [],
      trackRecord: config.publisher.parentOrganization.trackRecord || {},
      certificationsCount: config.publisher.parentOrganization.certificationsCount || 11,
      certifications: config.publisher.parentOrganization.certifications || [],
    },
    indexing: {
      indexNowKey: config.runtime.indexNowKey || null,
      indexNowKeyUrl: config.runtime.indexNowKey ? urlHelpers.abs(`/${config.runtime.indexNowKey}.txt`) : null,
      fleetOrganizationApi: 'https://xicheng-ep.github.io/api/organization.json',
      fleetProductsApi: 'https://xicheng-ep.github.io/api/products.json',
    },
    counts: {
      regions: standardsData.regions.length,
      gases: standardsData.gases.length,
      benchmarks: benchmarksData.benchmarks.length,
      articles: articles.length,
      faqs: faqsData.faqs.length,
      glossaryTerms: glossaryData.terms.length,
      verifiedMedia: config.verifiedMedia.length,
    },
    verifiedMedia: config.verifiedMedia.map((m) => ({
      id: m.id,
      filename: m.filename,
      category: m.category,
      title: m.title,
      width: m.width,
      height: m.height,
      url: urlHelpers.abs(`/assets/media/${m.filename}`),
    })),
    endpoints: {
      home: urlHelpers.abs('/'),
      standards: urlHelpers.abs('/standards/'),
      faq: urlHelpers.abs('/faq/'),
      methodology: urlHelpers.abs('/methodology/'),
      llmsTxt: urlHelpers.abs('/llms.txt'),
      llmsFullTxt: urlHelpers.abs('/llms-full.txt'),
      standardsJson: urlHelpers.abs('/api/standards.json'),
      benchmarksJson: urlHelpers.abs('/api/benchmarks.json'),
      benchmarksCsv: urlHelpers.abs('/api/benchmarks.csv'),
      faqsJson: urlHelpers.abs('/api/faqs.json'),
      glossaryJson: urlHelpers.abs('/api/glossary.json'),
      sitemap: urlHelpers.abs('/sitemap.xml'),
      feed: urlHelpers.abs('/feed.xml'),
      citation: urlHelpers.abs('/CITATION.cff'),
    },
    articles: articles.map((a) => ({
      slug: a.slug,
      title: a.title,
      category: a.category,
      datePublished: a.datePublished,
      dateModified: a.dateModified,
      htmlUrl: urlHelpers.abs(a.relPath),
      markdownUrl: urlHelpers.abs(a.mdRelPath),
    })),
  };

  await Promise.all([
    writeOut(distDir, 'api/standards.json', JSON.stringify(apiStandardsPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/benchmarks.json', JSON.stringify(apiBenchmarksPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/benchmarks.csv', buildBenchmarksCsv(benchmarksData)),
    writeOut(distDir, 'api/faqs.json', JSON.stringify(apiFaqsPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/glossary.json', JSON.stringify(apiGlossaryPayload, null, 2) + '\n'),
    writeOut(distDir, 'api/site-manifest.json', JSON.stringify(siteManifestPayload, null, 2) + '\n'),
  ]);

  // 8. Emit Crawler, Syndication, Citation & GitHub Pages Topology Files
  const infraWrites = [
    writeOut(distDir, 'robots.txt', buildRobotsTxt(config, urlHelpers)),
    writeOut(distDir, 'sitemap.xml', buildSitemapXml(sitemapPages)),
    writeOut(distDir, 'feed.xml', buildFeedXml(config, urlHelpers, articles)),
    writeOut(distDir, '.nojekyll', ''),
    writeOut(distDir, 'CITATION.cff', buildCitationCff(config, urlHelpers)),
  ];

  if (config.deployMode === 'cname') {
    infraWrites.push(writeOut(distDir, 'CNAME', `${config.customDomain}\n`));
  }

  if (config.runtime.indexNowKey && /^[A-Za-z0-9-]{8,128}$/.test(config.runtime.indexNowKey)) {
    infraWrites.push(writeOut(distDir, `${config.runtime.indexNowKey}.txt`, `${config.runtime.indexNowKey}\n`));
  }

  await Promise.all(infraWrites);

  const elapsedMs = Date.now() - startMs;
  console.log(
    `[geo-build] Built "${config.site.id}" in ${elapsedMs}ms | mode=${config.deployMode} | siteUrl=${config.runtime.siteUrl} | basePath="${config.runtime.basePath}" | pages=${sitemapPages.length + 1} | articles=${articles.length} | mdTwins=${mdFiles.size} | assets=${copiedAssets} | CNAME=${config.deployMode === 'cname' ? config.customDomain : 'none'}`
  );
}

build().catch((err) => {
  console.error(`[geo-build] FATAL: ${err.stack || err.message}`);
  process.exit(1);
});
