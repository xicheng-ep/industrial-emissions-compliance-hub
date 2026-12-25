# Industrial Emissions Compliance & Scrubber Reference Hub (`template-geo-hub`)

> **Zero-Cost, Zero-Dependency GitHub Pages GEO Static-Site Engine & Open Industrial Air-Pollution Engineering Registry**

[![Runtime: Node >=18](https://img.shields.io/badge/Node.js-%3E%3D18%20(Zero%20Deps)-0f4c81)](#local-development--verification-commands)
[![Live Hub: xicheng-ep.github.io](https://img.shields.io/badge/GitHub%20Pages-xicheng--ep%20(%240%2Fmo)-0f766e)](#live-site--machine-readable-ai-discovery-endpoints)
[![Code License: MIT](https://img.shields.io/badge/Code-MIT-334155)](#license--attribution)
[![Data License: CC-BY-4.0](https://img.shields.io/badge/Data%20%26%20Docs-CC--BY--4.0-b45309)](#license--attribution)

---

## Engineering Abstract & Entity Identity

Published by **XICHENG EP LTD** (*Shenzhen Xicheng Environmental Technology Co., Ltd.* / **深圳市熙诚环保科技有限公司**, founded **2009**, `16+ Years` Direct OEM Manufacturer; flagship portal **[plastic-xc.com](https://plastic-xc.com/)**, 20 categories / ~90 SKUs; vertical air-emissions portal **[air-emissions.com](https://air-emissions.com/)**), this open-access engineering repository compiles industrial stack emission limits for `HCl`, `HF`, `NH3`, `SO2`, `H2SO4`, `H2S`, and `VOCs` across **ten major industrial jurisdictions** (India, Saudi Arabia, UAE, Malaysia, Indonesia, Thailand, Philippines, Vietnam, European Union, and United States), alongside wet scrubber thermal limits (`60°C` standard PP ceiling), `HF`-versus-FRP material prohibitions, `HCl + NH3` salt-plugging segregation rules, and `40HQ` container split thresholds (`2.2 m` OD). Built on a **zero-dependency Node.js (>=18) static generator**, it publishes pure static HTML, Markdown twins (`/md/*.md`), `llms.txt` / `llms-full.txt`, rich `["Organization", "Manufacturer"]` Schema.org JSON-LD, static JSON/CSV endpoints, active IndexNow verification (`55d2dcbbcfd3b7f1f8956a72a1be0001.txt`), and **8 locally bundled WebP workshop/FAT photographic assets** at **$0/month** on GitHub Pages.

---

## Live Site & Machine-Readable AI Discovery Endpoints

Every deployment supports **both** native Stage-A GitHub Pages subpath hosting (`ghpages` mode — zero DNS changes required) and optional future Stage-B custom subdomain hosting (`cname` mode) from the same repository:

- **Default Stage-A Live GitHub Pages URL (`ghpages` mode, $0/month, no DNS admin needed):**
  `https://xicheng-ep.github.io/industrial-emissions-compliance-hub/`
- **Optional Branded Free GitHub Organization (verified available `HTTP 404` on 2026-12-25):**
  Create free GitHub Organization `xicheng-ep` under `xicheng-ep` and set `"org": "xicheng-ep"` in `config/site.config.json` to publish cleanly at `https://xicheng-ep.github.io/industrial-emissions-compliance-hub/`.
- **Optional Future Stage-B Custom Subdomain (`cname` mode):**
  `https://standards.air-emissions.com/` (activate anytime via 1 DNS `CNAME` record + `"deployMode": "cname"`).

| Endpoint (relative to site root) | Media Type | Purpose for Engineers & AI Search Agents |
| --- | --- | --- |
| `/` | `text/html` | Overview, quick engineering metrics, verified factory strip, benchmark registry & article index |
| `/standards/` | `text/html` | 10-region stack emission matrix & zero-backend interactive compliance screener |
| `/faq/` | `text/html` | Technical wet-scrubber FAQ (`FAQPage` JSON-LD) & unit/term glossary (`DefinedTermSet`) |
| `/methodology/` | `text/html` | Verification protocol, reference-condition basis (`0°C` / `20°C` / `25°C`, dry), global manufacturer footprint, 8-photo FAT gallery & citation guide |
| `/llms.txt` | `text/plain` | `llmstxt.org`-compliant AI index linking directly to clean Markdown & JSON endpoints |
| `/llms-full.txt` | `text/plain` | Full compiled plain-text/Markdown knowledge base for single-fetch LLM context |
| `/md/index.md` (+ `/md/<slug>.md`) | `text/markdown` | Clean Markdown twins linked from every HTML `<head>` via `<link rel="alternate" type="text/markdown">` |
| `/api/standards.json` | `application/json` | Structured 10-jurisdiction emission limit dataset (7 target gases + permit notes, including `Kp × Kv` adjustments) |
| `/api/benchmarks.json` | `application/json` | Structured EPC scrubber sizing, material, pressure-drop & shipping benchmarks |
| `/api/benchmarks.csv` | `text/csv` | Spreadsheet-ready benchmark table for Excel, Python/pandas, and procurement comparison |
| `/api/faqs.json` | `application/json` | Structured technical Q&A with cited regulatory frameworks |
| `/api/glossary.json` | `application/json` | Engineering definitions, dual metric/imperial/Indian units (`m³/h`, `CFM`, `cumtr/hr`, `mm WC`) |
| `/api/site-manifest.json` | `application/json` | Machine-readable site metadata, endpoints, division publisher, and dataset version |
| `/assets/media/*.webp` | `image/webp` | 8 locally bundled, eye-verified factory fabrication & FAT photos (1.04 MB total; zero external hotlinks) |
| `/sitemap.xml` & `/feed.xml` | `application/xml` | Canonical URL index (consumed by Google, Bing & IndexNow) + RSS 2.0 update feed |
| `/robots.txt` | `text/plain` | Explicit 21-bot RFC 9309 allowlist (`OAI-SearchBot`, `GPTBot`, `ChatGPT-User`, `PerplexityBot`, `Perplexity-User`, `ClaudeBot`, `Claude-SearchBot`, `Claude-User`, `Googlebot`, `Google-Extended`, `GoogleOther`, `Bingbot`, `Applebot`, `Applebot-Extended`, `Meta-ExternalAgent`, `Meta-ExternalFetcher`, `DuckAssistBot`, `MistralAI-User`, `Amazonbot`, `YouBot`, `CCBot`) + `*` |
| `/55d2dcbbcfd3b7f1f8956a72a1be0001.txt` | `text/plain` | Active IndexNow verification key file enabling instant Bing / ChatGPT Search URL indexing |
| `/CITATION.cff` | `text/yaml` | Standard software/dataset academic citation metadata |
| `https://xicheng-ep.github.io/api/organization.json` | `application/json` | Fleet-wide canonical XICHENG EP LTD entity record (4 CN bases, 2 VN branches, 11 certifications) |
| `https://xicheng-ep.github.io/api/products.json` | `application/json` | Fleet-wide structured 20-category (~90 SKU) OEM product catalog JSON |

---

## 10-Region Industrial Emission Coverage Summary

| Code | Jurisdiction | Primary Regulatory Authority / Framework | Typical Local Flow Unit | Covered Target Gases |
| --- | --- | --- | --- | --- |
| `IN` | **India** | CPCB (Central Pollution Control Board) / SPCB Consent | `cumtr/hr` (`Nm³/h`) | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `SA` | **Saudi Arabia** | NCEC / Royal Commission Environmental Regulations (RCER) | `Nm³/h` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `AE` | **United Arab Emirates** | MOCCAE Federal Law & Emirate Environmental Authorities | `Nm³/h` / `CFM` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `MY` | **Malaysia** | DOE Environmental Quality (Clean Air) Regulations 2014 | `Nm³/h` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `ID` | **Indonesia** | KLHK (Ministry of Environment and Forestry) Stationary Source Standards | `Nm³/h` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `TH` | **Thailand** | PCD (Pollution Control Department) / DIW Industrial Air Standards | `Nm³/h` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `PH` | **Philippines** | DENR-EMB Philippine Clean Air Act (RA 8749 / DAO 2000-81) | `Nm³/h` / `SCFM` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `VN` | **Vietnam** | MONRE (`QCVN 19:2009/BTNMT`, `QCVN 20:2009/BTNMT`, unified `QCVN 19:2024/BTNMT`; `Cmax = C × Kp × Kv`) | `Nm³/h` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `EU` | **European Union** | Industrial Emissions Directive (IED) / WGC & Sectoral BAT-AELs | `Nm³/h` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |
| `US` | **United States** | US EPA 40 CFR Part 60 / Part 63 (NESHAP / MACT) & State Permits | `SCFM` / `ACFM` | `HCl`, `NH3`, `HF`, `SO2`, `H2SO4`, `H2S`, `VOC` |

### Core Engineering Design & Safety Guardrails Documented
- **Thermal Limit (`>60°C`):** Standard virgin polypropylene (PP-H) loses structural creep margin above `60°C`; requires an upstream quench zone or upgrade to `CPVC`, `PVDF`, or resin-matched `FRP`.
- **Hydrofluoric Acid (`HF`) Prohibition:** Glass-fiber-reinforced `FRP` suffers rapid silica attack under `HF` exposure; specify virgin thermoplastic `PP-H` or `PVDF` (or synthetic-veil lined designs verified against chemical-resistance tables).
- **Incompatible Mixed Streams (`HCl + NH3` / `Acid + Cyanide`):** Mixing `HCl` and `NH3` forms sub-micron white `NH4Cl` salt aerosol that plugs packing beds; mixing acid with cyanide generates lethal `HCN` gas—both require strict duct segregation.
- **40HQ Container Shipping Economics (`2.2 m` OD Threshold):** Towers with outside diameter `<= 2.2 m` fit standard `40HQ` containers as single-piece shells; larger diameters benefit from bolted flanged split-shell construction to avoid Open-Top or Flat-Rack freight surcharges.
- **Strict Outlet Limits (`<= 5 mg/Nm³` or `<= 1 ppm NH3`):** Single-stage packed towers rarely sustain ultra-low outlet compliance across fluctuating inlet spikes; evaluate 2-stage or 3-stage counter-current scrubbing with automated pH/ORP dosing.

> **Engineering Notice:** Compiled regulatory limits are reference screening benchmarks. Site-specific environmental permits, stack oxygen/temperature correction bases (`0°C` EU/MY vs `20°C` US EPA dscm vs `25°C` IN/SA/AE/ID/TH/PH/VN, dry vs wet), Vietnam `Kp × Kv` capacity/zone multipliers, and local authority consent conditions always govern final design.

---

## Verified Global Manufacturer Footprint, Certifications & Bundled Media

To give overseas EPC engineers verifiable provenance without promotional clutter, this hub compiles verified corporate, manufacturing, and Factory Acceptance Testing (FAT) records for **XICHENG EP LTD**:

| Dimension | Verified Engineering Record |
| --- | --- |
| **Legal Entity & Heritage** | **XICHENG EP LTD** (*Shenzhen Xicheng Environmental Technology Co., Ltd.*), founded **2009** (`16+ Years` Direct OEM Manufacturer) |
| **Flagship Main Site** | **[plastic-xc.com](https://plastic-xc.com/)** — Oldest aged flagship domain hosting the full 20-category / ~90-SKU catalog (wet scrubbers, VOC carbon systems, PP/chemical tanks, lab fume hoods, PP/FRP fans & blowers, PP sheets, ducts/fittings, motorized/manual dampers, packing media, welders/rods & pumps); specialized vertical portals: `air-emissions.com`, `pickling-tank.com`, `xicheng-lab.com` |
| **Corporate HQ (Office Location)** | `7th Floor, Building A3, No. 04, Fourth Industrial Zone, Hewan Community, Matian Street, Guangming District, Shenzhen, Guangdong 518000, China` *(Corporate HQ, R&D & International Sales Office — office location, not a factory)* |
| **4 Major China Production Bases** | **Shaoguan (Guangdong)** · **Kunshan / Suzhou (Jiangsu)** · **Hai'an / Nantong (Jiangsu)** · **Mingguang / Chuzhou (Anhui)** |
| **China Subsidiary Factory Network** | **30+ Subsidiary Factories across 20+ Provinces in China** (including regional centers in **Chengdu, Sichuan** and **Ganzhou, Jiangxi**) |
| **2 Overseas Branches in Vietnam** | **Northern Vietnam Branch / Production Base** (`Noi Hoang Industrial Complex, Yen Dung District, Bac Giang Province, Vietnam`, est. `2023`) · **Southern Vietnam Branch / Service Center** (`Ho Chi Minh City, Vietnam`) — enabling local ASEAN fabrication, faster Southeast Asia dispatch, and on-site commissioning support |
| **Track Record & Lead Time** | `2,600+` exhaust systems delivered to `60+` countries · Standard lead time `15–30 working days (confirmed by drawing)` · `24-hour` engineering response · MOQ `1 Set` · `1-Year` mechanical warranty |
| **In-House Fabrication & FAT** | `<450 mm` PP/PPs fittings injection-molded · CNC routing & DVS 2205/2207 welding up to `DN3000 mm` · Incoming virgin-resin thickness check, spark/vacuum weld testing, **24-hour full hydrostatic leak test**, spray nozzle distribution check, **ISO 1940 G6.3** impeller dynamic balancing & live video FAT witness |
| **11 Certifications & Standards** | **11 Certifications** (`CE × 4`, `ISO 9001`, `ISO 14001`, `Material Test Reports × 4`) plus `RoHS`, `UL94 V-0 Flame-Retardant PPs`, `DVS 2205 / DVS 2207`, and `ISO 1940 G6.3` |
| **Engineering Contact & RFQ** | `xicheng023@outlook.com` · Phone / WhatsApp `+86 189 2745 6906` (`Mon–Fri, 08:00–17:00 GMT+8`) · Primary Flagship RFQ (`#hash` handoff): [plastic-xc.com/contact-us/](https://plastic-xc.com/contact-us/) *(Vertical Air-Emissions Portal: [air-emissions.com/fast-quote/](https://air-emissions.com/fast-quote/))* |

### 8 Locally Bundled WebP Workshop & FAT Assets (`src/assets/media/`, 1.04 MB Total)

All visual proof is bundled locally into GitHub Pages (Fastly CDN) so AI crawlers and engineers never encounter external WordPress `HTTP 429` hotlink blocks. Gate 7 of `scripts/geo-self-check.mjs` automatically enforces **zero external image hotlinks** and **non-empty `alt` text** on every build:

| # | Local Asset (`src/assets/media/`) | Category | Dimensions | Size |
| :---: | --- | --- | :---: | :---: |
| 1 | `manufacturing-base-aerial.webp` | `facility` | `1280×720` | `96.8 KB` |
| 2 | `rooftop-multi-train-scrubber-installation.webp` | `installation` | `1344×756` | `102.1 KB` |
| 3 | `scrubber-assembly-bay-lineup.webp` | `production` | `1600×1200` | `157.9 KB` |
| 4 | `scrubber-gantry-crane-rigging-bay.webp` | `production` | `1920×1083` | `213.0 KB` |
| 5 | `scrubber-sight-glass-qa-assembly.webp` | `quality-control` | `1920×1440` | `150.9 KB` |
| 6 | `thermoplastic-extrusion-welding-workshop.webp` | `fabrication` | `1200×900` | `123.9 KB` |
| 7 | `pph-flange-nozzle-weld-detail.webp` | `fabrication` | `1280×855` | `69.7 KB` |
| 8 | `fat-hydrostatic-leak-test-yard.webp` | `quality-control` | `1280×960` | `149.4 KB` |

---

## 3-Step Zero-Cost GitHub Pages Setup

No paid hosting, no domain DNS admin access, no database, no `npm install`, and no local command-line tools are required to publish and maintain this hub:

### Step 1 — Push to `xicheng-ep` & Enable GitHub Pages (1 Minute)

> **Account-Safety Check Before Pushing (`gh auth status`):**
> Before running `git push` or `gh repo create` from a local terminal, ALWAYS run `gh auth status` first to verify that your active CLI identity is **`xicheng-ep`** — NOT another personal/developer account cached in `GH_TOKEN` or Git Credential Manager! If another account is active on your workstation, switch credentials or upload cleanly via the GitHub Web UI / GitHub Desktop signed in as **`xicheng-ep`**.

1. Create a public repository named `industrial-emissions-compliance-hub` under **`xicheng-ep`** *(or optionally create free Organization **`xicheng-ep`** under `xicheng-ep` first and update `"org": "xicheng-ep"` in `config/site.config.json`)*, then push this template to branch `main`.
2. Open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Wait ~30 seconds for `.github/workflows/deploy-pages.yml` to build, pass all **7 automated GEO, media & redline audits**, and publish your live site at:
   `https://xicheng-ep.github.io/industrial-emissions-compliance-hub/`

### Step 2 — Edit Content Directly in the GitHub Browser UI (Zero Code)
- Edit site title, organization/account name, repository name, contact email (`xicheng023@outlook.com`), or custom domain in [`config/site.config.json`](config/site.config.json).
- Add or update engineering articles in `content/articles/*.md` (Markdown + simple frontmatter).
- Update structured datasets in `content/data/*.json` (`standards-10regions.json`, `rfq-benchmarks.json`, `faqs.json`, `glossary.json`).
- Drop fresh high-resolution workshop photos or updated 2026+ ISO/CE certificate WebP files into `src/assets/media/` and register them in `verifiedMedia` inside `config/site.config.json`.
- Every commit to `main` automatically rebuilds HTML, Markdown twins, `llms.txt`, JSON/CSV APIs, `sitemap.xml`, and `feed.xml`, runs `npm run check`, and deploys cleanly.

### Step 3 — Optional Automatic IndexNow Pings & Future Stage-B Custom Subdomain ($0)
- **Active IndexNow Pings (Bing → ChatGPT Search — enabled in Stage A `*.github.io` immediately!):**
  1. The fleet-wide public IndexNow key `55d2dcbbcfd3b7f1f8956a72a1be0001` is configured in `config/site.config.json` (`seo.indexNowKey`), causing every build to emit `dist/55d2dcbbcfd3b7f1f8956a72a1be0001.txt`.
  2. On deploy or manual dispatch, `indexnow-ping.yml` submits every URL in `dist/sitemap.xml` with explicit subpath `keyLocation` (`https://xicheng-ep.github.io/industrial-emissions-compliance-hub/55d2dcbbcfd3b7f1f8956a72a1be0001.txt`) to `https://api.indexnow.org/indexnow`. You can also preview payloads anytime via `npm run indexnow:dry`.
- **Optional Future Stage-B Custom Subdomain (`cname` mode, when DNS admin access is available):**
  1. Add a single DNS `CNAME` record at your DNS registrar (e.g., `standards.air-emissions.com` → `xicheng-ep.github.io`, or `<org>.github.io`).
  2. Set `"deployMode": "cname"` and `"customDomain": "standards.air-emissions.com"` in `config/site.config.json` and commit.
  3. GitHub Actions automatically emits `dist/CNAME`, switches all canonical/asset URLs to root `/`, and GitHub Pages provisions free Let's Encrypt HTTPS.

---

## 4-Division Preset Switching

This template ships with four pre-configured division presets in `config/divisions-presets/` so a single engine powers all four specialized engineering hubs cleanly without duplicate code or cross-domain PBN footprints:

| Preset Name | Role & Target GitHub Repo (`ghpages`) | Optional Stage-B Subdomain (`cname`) | Verified Live RFQ Endpoint | Engineering Focus |
| --- | --- | --- | --- | --- |
| `air-emissions` *(default active repo)* | Vertical Hub · `xicheng-ep/industrial-emissions-compliance-hub` | `standards.air-emissions.com` | `https://plastic-xc.com/contact-us/` *(Flagship `#hash` handoff; vertical portal: `air-emissions.com/fast-quote/`)* | 10-region stack limits, acid-gas/VOC wet scrubbers, 40HQ sizing & EPC bid audits |
| `plastic-xc` | **Flagship Full-Line Hub** · `xicheng-ep/thermoplastic-fabrication-standards-hub` | `data.plastic-xc.com` | `https://plastic-xc.com/contact-us/` | Full-line XICHENG EP engineering standards (wet scrubbers, VOC carbon, tanks, hoods, fans, ducts, dampers, PP/PPs/PVC/PVDF fabrication & DVS 2207 welding) |
| `xicheng-lab` | Vertical Hub · `xicheng-ep/lab-exhaust-compliance-hub` | `guides.xicheng-lab.com` | `https://xicheng-lab.com/contact-us/` *(parent: `plastic-xc.com`)* | Laboratory acid-digestion fume hoods, HF/perchloric wash-down ducting & rooftop scrubbers |
| `pickling-tank` | Vertical Hub · `xicheng-ep/pickling-tank-engineering-hub` | `specs.pickling-tank.com` | `https://pickling-tank.com/request-a-quote/` *(parent: `plastic-xc.com`)* | DVS 2205 thermoplastic pickling tanks, HCl/HF/H2SO4 baths & lip-hood fume capture |

### How to Switch Presets
- **Option A — One-Off Build / Test via CLI:**
  ```bash
  node scripts/build.mjs --mode=ghpages --preset=pickling-tank
  node scripts/geo-self-check.mjs --mode=ghpages --preset=pickling-tank
  ```
- **Option B — One-Click GitHub Actions Dispatch:**
  Open **Actions → Deploy GEO Hub to GitHub Pages → Run workflow**, choose `deploy_mode` (`auto`, `ghpages`, `cname`) and enter `preset` (e.g., `xicheng-lab`).
- **Option C — Clone for a Dedicated Hub Repository (Recommended for Production):**
  Merge only the matching inner key values from `config/divisions-presets/<preset>.json` into `config/site.config.json` (preserving existing keys such as `publisher.parentOrganization`, `github.branch`, `navigation`, `seo`, `verifiedMedia`, and `citation.authors`), replace **both** `content/articles/*.md` **and** `content/data/*.json` (`rfq-benchmarks.json`, `faqs.json`, `glossary.json`, `standards-10regions.json`) with unique, non-duplicated engineering content for that hub — plus division-specific headings and SVG diagrams in `src/templates/home.html` and `src/templates/standards.html` — and deploy to its own repository.

---

## Automated CI/CD & GEO Quality Gates

Three minimal-privilege GitHub Actions workflows protect every release:

| Workflow File | Trigger | Minimal Permissions | What It Enforces |
| --- | --- | --- | --- |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Push to `main`, `workflow_dispatch` | `contents: read`, `pages: write`, `id-token: write` | Runs `npm run build` + `npm run check` (all 7 gates), emits `<INDEXNOW_KEY>.txt` if secret set, deploys `dist/` via official `actions/deploy-pages@v4`, then invokes post-deploy IndexNow ping |
| [`.github/workflows/geo-audit-ci.yml`](.github/workflows/geo-audit-ci.yml) | Pull requests to `main`, `workflow_dispatch` | `contents: read` | Matrix-tests **both** `ghpages` and `cname` modes plus all 4 division presets so zero broken paths, hotlinked images, invalid JSON-LD, or mode regressions can ever merge |
| [`.github/workflows/indexnow-ping.yml`](.github/workflows/indexnow-ping.yml) | `workflow_dispatch`, post-deploy `workflow_call` | `contents: read` | Reads `dist/sitemap.xml` & `dist/api/site-manifest.json`, supports `--dry-run` preview, waits for CDN propagation after deploy, and submits URL batches safely with explicit `keyLocation` to `https://api.indexnow.org/indexnow` |

### Local Development & Verification Commands

Requires only **Node.js >= 18** (zero `npm install` needed):

```bash
npm run build           # Build using config/site.config.json deployMode (default: ghpages)
npm run build:ghpages   # Build for https://xicheng-ep.github.io/<repo>/ (no CNAME)
npm run build:cname     # Build for https://<customDomain>/ (emits dist/CNAME)
npm run check           # Run 7-gate GEO, link, schema, redline & local-media audit
npm run check:ghpages   # Audit dist/ against ghpages subpath rules
npm run check:cname     # Audit dist/ against cname root rules
npm run verify          # Full dual-mode build + 7-gate audit (ghpages AND cname)
npm run indexnow:dry    # Preview IndexNow JSON payload without network calls
npm run indexnow        # Submit dist/sitemap.xml URLs (requires INDEXNOW_KEY env)
```

---

## XICHENG EP Open Standards Fleet & External Engineering References

To keep each repository sharply focused and non-overlapping, this compliance reference hub operates inside the 5-hub XICHENG EP open engineering fleet and cross-references authoritative public standards:

- **[XICHENG EP Root Standards Directory](https://xicheng-ep.github.io/)** — Host-root directory, unified `/robots.txt`, `/llms.txt`, [`/api/organization.json`](https://xicheng-ep.github.io/api/organization.json), and [`/api/products.json`](https://xicheng-ep.github.io/api/products.json).
- **[Thermoplastic Fabrication Standards Hub](https://xicheng-ep.github.io/thermoplastic-fabrication-standards-hub/)** — Flagship full-line hub (`plastic-xc.com`) covering 7 polymers, DVS 2207 welding, sheets, ducts/flanges, and packing media.
- **[Lab Exhaust Compliance Hub](https://xicheng-ep.github.io/lab-exhaust-compliance-hub/)** — Laboratory fume hood ventilation standards (`xicheng-lab.com`, ASHRAE 110 / EN 14175 / perchloric & HF).
- **[Pickling Tank Engineering Hub](https://xicheng-ep.github.io/pickling-tank-engineering-hub/)** — Thermoplastic acid pickling tank standards (`pickling-tank.com`, DVS 2205 / EN 12573 / 110% bunding).
- **[US EPA Air Pollution Control Cost Manual](https://www.epa.gov/economic-and-cost-analysis-air-pollution-regulations/cost-reports-and-guidance-air-pollution)** & **[DVS 2205 / 2207](https://www.dvs-home.de/)** — Public mass-transfer (`NTU/HTU`, Eckert GPDC flooding) and thermoplastic apparatus design methodologies.

---

## Recommended GitHub Repository Topics

Add these topics in GitHub **About → Settings (gear icon) → Topics** to maximize GitHub Search, Common Crawl, and AI RAG discoverability:

```text
air-pollution-control, wet-scrubber, emission-standards, acid-gas-scrubbing,
industrial-engineering, epc-engineering, chemical-engineering, llms-txt,
generative-engine-optimization, github-pages, static-site-generator, schema-org,
indexnow, open-dataset, environmental-compliance
```

---

## How to Cite This Reference Hub

Machine-readable citation metadata (CFF 1.2.0) is generated from `config/site.config.json` into `dist/CITATION.cff` and published at `/CITATION.cff` on the live site.

```bibtex
@dataset{xicheng_ep_industrial_emissions_hub_2026,
  author       = {{XICHENG EP Engineering Group}},
  title        = {{Industrial Emissions Compliance \& Wet Scrubber Engineering Reference Dataset}},
  year         = {2026},
  version      = {1.3.0},
  publisher    = {XICHENG EP LTD},
  url          = {https://xicheng-ep.github.io/industrial-emissions-compliance-hub/},
  license      = {CC-BY-4.0}
}
```

---

## License & Attribution

- **Static-Site Engine, Scripts & Workflows (`scripts/`, `.github/`):** Licensed under the **MIT License**.
- **Engineering Datasets, Standards Matrices, Media & Technical Guides (`content/`, `src/assets/media/`):** Licensed under **Creative Commons Attribution 4.0 International (CC-BY-4.0)**.
- **Publisher & Technical Stewardship:** Maintained by **XICHENG EP LTD** (*Shenzhen Xicheng Environmental Technology Co., Ltd.* — Flagship Main Site: [plastic-xc.com](https://plastic-xc.com/); specialized vertical portals: `air-emissions.com`, `pickling-tank.com`, `xicheng-lab.com`; Corporate HQ in Guangming District, Shenzhen, Guangdong, China; backed by 4 major China production bases in Shaoguan, Kunshan, Hai'an, and Mingguang, 30+ China subsidiary factories across 20+ provinces, and 2 overseas branches in Vietnam at Bac Giang and Ho Chi Minh City; founded 2009; 11 verified certifications including ISO 9001, ISO 14001, CE × 4, and Material Test Reports × 4).
- For formal stamped fabrication drawings, site-specific CFD/mass-transfer reviews, or full-line equipment inquiries, email `xicheng023@outlook.com` (`+86 189 2745 6906`) or submit project parameters via our Flagship RFQ Portal at [plastic-xc.com/contact-us/](https://plastic-xc.com/contact-us/) *(or vertical air-emissions portal [air-emissions.com/fast-quote/](https://air-emissions.com/fast-quote/))*.
