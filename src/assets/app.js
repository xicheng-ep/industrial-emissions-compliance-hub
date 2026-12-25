/**
 * template-geo-hub — Zero-Backend Progressive Enhancement Engine
 * Pure vanilla ES6+ (zero external dependencies, zero CDNs, zero backend calls).
 *
 * Modules:
 *  1. Ten-Region Industrial Emission Compliance & Quick Engineering Screener
 *     - Mounts into #geo-compliance-screener while preserving static fallback HTML
 *     - Reads #geo-standards-data & #geo-site-config (fallback fetch: ${basePath}/api/standards.json)
 *     - Deterministic flow normalization (m3/h, CFM, cumtr/hr), conservative tower ID sizing
 *       (vs = 1.5-2.0 m/s), 5 safety/compliance red flags, 40HQ container economics (>2.2m split)
 *     - Zero-login exports (Markdown copy, CSV download, JSON download, shareable #hash URL)
 *     - Clean #hash outbound engineering handoff bridge (zero ?query crawl pollution)
 *  2. Instant table search/filter for [data-table-filter]
 *  3. One-click academic/engineering citation copy for [data-copy-citation]
 *  4. Accessible FAQ search & category filter on /faq/
 */
(() => {
  "use strict";

  const CFM_PER_M3H = 0.588577779; // (35.3146667 ft^3/m^3) / 60 min/h
  const M3H_PER_CFM = 1.699010796;
  const CONTAINER_40HQ_MAX_DIA_M = 2.2;
  const DUAL_TRAIN_THRESHOLD_M = 3.6;

  const GAS_META = Object.freeze({
    HCl: {
      code: "HCl",
      label: "HCl — Hydrogen Chloride (Acid Gas)",
      shortLabel: "HCl",
      reagent: "Caustic soda (NaOH 5-10% wt, target sump pH 7.5-9.0)",
      defaultVelocity: 1.75,
    },
    NH3: {
      code: "NH3",
      label: "NH3 — Ammonia (Alkaline Gas)",
      shortLabel: "NH3",
      reagent: "Dilute acid (H2SO4 or HCl, target sump pH 3.0-5.0)",
      defaultVelocity: 1.75,
    },
    HF: {
      code: "HF",
      label: "HF — Hydrogen Fluoride (Silica-Reactive Acid)",
      shortLabel: "HF",
      reagent: "Caustic soda (NaOH, pH 8.0-9.5; avoid calcium scaling)",
      defaultVelocity: 1.6,
    },
    SO2: {
      code: "SO2",
      label: "SO2 — Sulfur Dioxide",
      shortLabel: "SO2",
      reagent: "Caustic soda (NaOH / Na2CO3, pH 7.0-8.5; watch sulfite solids)",
      defaultVelocity: 1.75,
    },
    H2SO4: {
      code: "H2SO4",
      label: "H2SO4 — Sulfuric Acid Mist",
      shortLabel: "H2SO4",
      reagent: "Caustic wash (NaOH) + high-efficiency fiber-bed / mesh mist eliminator",
      defaultVelocity: 1.5,
    },
    H2S: {
      code: "H2S",
      label: "H2S — Hydrogen Sulfide",
      shortLabel: "H2S",
      reagent: "Caustic + oxidant (NaOH + NaOCl / H2O2, pH 9.5-10.5, ORP +600 to +700 mV; >+750 mV / <pH 8.5 Cl2-slip interlock)",
      defaultVelocity: 1.7,
    },
    VOC: {
      code: "VOC",
      label: "VOC — Volatile Organic Compounds",
      shortLabel: "VOC",
      reagent: "Water/surfactant (water-soluble VOCs only); Activated Carbon or RTO for hydrophobic VOCs",
      defaultVelocity: 1.7,
    },
  });

  const GAS_ORDER = ["HCl", "NH3", "HF", "SO2", "H2SO4", "H2S", "VOC"];

  const UNIT_META = Object.freeze({
    m3h: { code: "m3h", label: "m³/h", plain: "m3/h" },
    cfm: { code: "cfm", label: "CFM", plain: "CFM" },
    cumtrhr: { code: "cumtrhr", label: "cumtr/hr", plain: "cumtr/hr" },
  });

  const TIER_META = Object.freeze({
    low: { code: "low", label: "Low (< 100 ppm / < 150 mg/Nm³)" },
    medium: { code: "medium", label: "Medium (100-500 ppm / 150-750 mg/Nm³)" },
    high: { code: "high", label: "High / Extreme (> 500 ppm / > 750 mg/Nm³)" },
  });

  const MONTH_NAMES = [
    "Jan.",
    "Feb.",
    "Mar.",
    "Apr.",
    "May",
    "Jun.",
    "Jul.",
    "Aug.",
    "Sep.",
    "Oct.",
    "Nov.",
    "Dec.",
  ];

  // =========================================================================
  // Shared Utilities
  // =========================================================================

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function csvEscape(value) {
    const str = String(value == null ? "" : value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function clampNumber(val, min, max, fallback) {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  function formatNumber(num, decimals = 0) {
    if (!Number.isFinite(num)) return "—";
    try {
      return num.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });
    } catch {
      return num.toFixed(decimals);
    }
  }

  function normalizeBasePath(rawPath) {
    if (!rawPath || typeof rawPath !== "string") return "";
    const trimmed = rawPath.trim().replace(/\/+$/, "");
    if (!trimmed || trimmed === "/") return "";
    return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  }

  function readEmbeddedJson(elementId) {
    try {
      const el = document.getElementById(elementId);
      if (!el || !el.textContent) return null;
      const text = el.textContent.trim();
      if (!text) return null;
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  function getSiteConfig() {
    const embedded = readEmbeddedJson("geo-site-config");
    const docBasePath =
      (document.documentElement && document.documentElement.dataset.basePath) ||
      (document.body && document.body.dataset.basePath) ||
      "";
    const basePath = normalizeBasePath(
      embedded && typeof embedded.basePath === "string" ? embedded.basePath : docBasePath
    );

    const canonicalEl = document.querySelector('link[rel="canonical"]');
    const canonicalUrl =
      (canonicalEl && canonicalEl.getAttribute("href")) ||
      (embedded && embedded.pageUrl) ||
      (window.location.href ? window.location.href.split("#")[0].split("?")[0] : "");

    const publisher = (embedded && embedded.publisher) || {};
    const parentOrg =
      typeof publisher.parentOrganization === "string"
        ? publisher.parentOrganization
        : (publisher.parentOrganization && publisher.parentOrganization.name) || "XICHENG EP LTD";

    return {
      siteName:
        (embedded && (embedded.siteName || embedded.title)) ||
        "Industrial Emissions Compliance & Scrubber Reference Hub",
      shortName: (embedded && embedded.shortName) || "Air-Emissions Reference Hub",
      deployMode: (embedded && embedded.deployMode) || "ghpages",
      basePath,
      origin: (embedded && embedded.origin) || window.location.origin || "",
      siteUrl: (embedded && embedded.siteUrl) || "",
      pageUrl: canonicalUrl,
      pageTitle: (embedded && embedded.pageTitle) || document.title || "",
      markdownUrl: (embedded && embedded.markdownUrl) || "",
      lastUpdated: (embedded && embedded.lastUpdated) || new Date().toISOString().slice(0, 10),
      version: (embedded && embedded.version) || "1.0.0",
      license: (embedded && embedded.license) || "CC-BY-4.0",
      publisher: {
        name: publisher.name || "Air-Emissions Engineering Division",
        parentOrganization: parentOrg,
        divisionDomain: publisher.divisionDomain || "air-emissions.com",
        flagshipDomain: publisher.flagshipDomain || "plastic-xc.com",
        rfqUrl: publisher.rfqUrl || "https://plastic-xc.com/contact-us/",
        verticalRfqUrl: publisher.verticalRfqUrl || "https://air-emissions.com/fast-quote/",
      },
      screenerDefaults: Object.assign(
        {
          region: "IN",
          gas: "HCl",
          flow: 15000,
          unit: "m3h",
          tempC: 45,
          concentrationTier: "medium",
        },
        (embedded && embedded.screenerDefaults) || {}
      ),
    };
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to legacy textarea copy
      }
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  function downloadTextFile(filename, content, mimeType) {
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return true;
    } catch {
      return false;
    }
  }

  function flashButtonFeedback(btn, copiedLabel) {
    if (!btn) return;
    if (!btn.dataset.originalLabel) {
      btn.dataset.originalLabel = btn.textContent.trim();
    }
    if (btn._copyTimer) {
      clearTimeout(btn._copyTimer);
    }
    btn.classList.add("is-copied");
    btn.textContent = copiedLabel;
    btn._copyTimer = setTimeout(() => {
      btn.classList.remove("is-copied");
      if (btn.dataset.originalLabel) {
        btn.textContent = btn.dataset.originalLabel;
      }
      btn._copyTimer = null;
    }, 2200);
  }

  function getOrCreateLiveRegion() {
    let region = document.getElementById("geo-a11y-live");
    if (!region) {
      region = document.createElement("div");
      region.id = "geo-a11y-live";
      region.className = "sr-only";
      region.setAttribute("role", "status");
      region.setAttribute("aria-live", "polite");
      region.setAttribute("aria-atomic", "true");
      document.body.appendChild(region);
    }
    return region;
  }

  function announceStatus(message) {
    try {
      const region = getOrCreateLiveRegion();
      region.textContent = "";
      requestAnimationFrame(() => {
        region.textContent = message;
      });
    } catch {
      // Ignore if DOM unavailable
    }
  }

  // =========================================================================
  // Standards Dataset Normalization
  // =========================================================================

  function parseNumericFromText(text, unitPattern) {
    if (typeof text !== "string") return null;
    const match = text.match(unitPattern);
    if (!match) return null;
    const num = Number(match[1]);
    return Number.isFinite(num) ? num : null;
  }

  function normalizeGasLimit(rawLimit, gasCode) {
    if (rawLimit == null) {
      return {
        display: "Site-specific permit / sector rule",
        numericMgNm3: null,
        numericPpm: null,
        strictFlag: false,
        basis: "",
        note: "Consult applicable local sector permit for exact limit.",
      };
    }

    if (typeof rawLimit === "number") {
      return {
        display: `${rawLimit} mg/Nm³`,
        numericMgNm3: rawLimit,
        numericPpm: null,
        strictFlag: rawLimit <= 5,
        basis: "",
        note: "",
      };
    }

    if (typeof rawLimit === "string") {
      const mg = parseNumericFromText(rawLimit, /(\d+(?:\.\d+)?)\s*mg\s*\/\s*N?m/i);
      const ppm = parseNumericFromText(rawLimit, /(\d+(?:\.\d+)?)\s*ppm/i);
      const strict =
        (mg !== null && mg <= 5) || (gasCode === "NH3" && ppm !== null && ppm <= 1);
      return {
        display: rawLimit,
        numericMgNm3: mg,
        numericPpm: ppm,
        strictFlag: strict,
        basis: "",
        note: "",
      };
    }

    const display =
      rawLimit.display ||
      rawLimit.text ||
      (rawLimit.value != null
        ? `${rawLimit.value}${rawLimit.unit ? ` ${rawLimit.unit}` : ""}`
        : "Site-specific permit");

    let numericMgNm3 =
      typeof rawLimit.numericMgNm3 === "number" && Number.isFinite(rawLimit.numericMgNm3)
        ? rawLimit.numericMgNm3
        : typeof rawLimit.mgNm3 === "number" && Number.isFinite(rawLimit.mgNm3)
        ? rawLimit.mgNm3
        : null;

    let numericPpm =
      typeof rawLimit.numericPpm === "number" && Number.isFinite(rawLimit.numericPpm)
        ? rawLimit.numericPpm
        : typeof rawLimit.ppm === "number" && Number.isFinite(rawLimit.ppm)
        ? rawLimit.ppm
        : null;

    if (numericMgNm3 === null && typeof display === "string") {
      numericMgNm3 = parseNumericFromText(display, /(\d+(?:\.\d+)?)\s*mg\s*\/\s*N?m/i);
    }
    if (numericPpm === null && typeof display === "string") {
      numericPpm = parseNumericFromText(display, /(\d+(?:\.\d+)?)\s*ppm/i);
    }

    const strictFlag =
      Boolean(rawLimit.strictFlag || rawLimit.strict) ||
      (numericMgNm3 !== null && numericMgNm3 <= 5) ||
      (gasCode === "NH3" && numericPpm !== null && numericPpm <= 1);

    return {
      display: String(display),
      numericMgNm3,
      numericPpm,
      strictFlag,
      basis: String(rawLimit.basis || ""),
      note: String(rawLimit.note || ""),
    };
  }

  function normalizeStandardsDataset(raw) {
    if (!raw) return null;
    const rawRegions = Array.isArray(raw) ? raw : Array.isArray(raw.regions) ? raw.regions : [];
    if (!rawRegions.length) return null;

    const regions = rawRegions.map((item) => {
      const code = String(item.code || item.id || "")
        .trim()
        .toUpperCase();
      const regionName = String(item.region || item.name || code);
      const rawLimits = item.limits || {};
      const limitKeysLower = {};
      Object.keys(rawLimits).forEach((k) => {
        limitKeysLower[k.toLowerCase()] = rawLimits[k];
      });

      const limits = {};
      GAS_ORDER.forEach((gasCode) => {
        const val =
          rawLimits[gasCode] !== undefined
            ? rawLimits[gasCode]
            : limitKeysLower[gasCode.toLowerCase()];
        limits[gasCode] = normalizeGasLimit(val, gasCode);
      });

      return {
        code,
        region: regionName,
        authority: String(item.authority || "National Environmental Authority"),
        framework: String(item.framework || item.standard || item.regulation || ""),
        referenceConditions: String(
          item.referenceConditions || item.referenceBasis || item.referenceCondition || "Dry basis, reference T/P per permit"
        ),
        commonFlowUnit: String(item.commonFlowUnit || "m³/h"),
        sourceTitle: String(item.sourceTitle || ""),
        sourceUrl: String(item.sourceUrl || ""),
        permitNote: String(item.permitNote || item.notes || ""),
        limits,
      };
    });

    const gases = Array.isArray(raw.gases) && raw.gases.length ? raw.gases : GAS_ORDER.slice();

    return {
      datasetVersion: String(raw.datasetVersion || "1.0.0"),
      lastVerified: String(raw.lastVerified || ""),
      disclaimer: String(
        raw.disclaimer ||
          "Screening limits are indicative engineering benchmarks; confirm site-specific permit conditions with the local authority."
      ),
      gases,
      regions,
    };
  }

  async function loadStandardsDataset(siteConfig) {
    const embedded = readEmbeddedJson("geo-standards-data");
    const normalizedEmbedded = normalizeStandardsDataset(embedded);
    if (normalizedEmbedded) {
      return normalizedEmbedded;
    }

    const endpoint = `${siteConfig.basePath}/api/standards.json`;
    try {
      const response = await fetch(endpoint, { headers: { Accept: "application/json" } });
      if (!response.ok) return null;
      const json = await response.json();
      return normalizeStandardsDataset(json);
    } catch {
      return null;
    }
  }

  // =========================================================================
  // 1. Ten-Region Compliance & Quick Engineering Screener
  // =========================================================================

  function parseHashParams(hashString) {
    const clean = String(hashString || "").replace(/^#/, "").trim();
    if (!clean || !clean.includes("=")) return null;

    const params = {};
    clean.split("&").forEach((pair) => {
      const eqIdx = pair.indexOf("=");
      if (eqIdx <= 0) return;
      const rawKey = pair.slice(0, eqIdx).trim().toLowerCase();
      const rawVal = pair.slice(eqIdx + 1).trim();
      try {
        params[rawKey] = decodeURIComponent(rawVal.replace(/\+/g, " "));
      } catch {
        params[rawKey] = rawVal;
      }
    });

    const recognized = ["region", "gas", "flow", "unit", "temp", "tempc", "tier", "conc", "mix", "mixed"];
    const hasMatch = recognized.some((k) => Object.prototype.hasOwnProperty.call(params, k));
    return hasMatch ? params : null;
  }

  function normalizeMixFlags(rawMix) {
    const val = String(rawMix || "none").toLowerCase();
    return {
      mixHclNh3: val === "both" || val.includes("hcl_nh3") || val.includes("hcl-nh3"),
      mixAcidCyanide: val === "both" || val.includes("acid_cyanide") || val.includes("acid-cyanide") || val.includes("hcn"),
    };
  }

  function encodeMixParam(state) {
    if (state.mixHclNh3 && state.mixAcidCyanide) return "both";
    if (state.mixHclNh3) return "hcl_nh3";
    if (state.mixAcidCyanide) return "acid_cyanide";
    return "none";
  }

  function sanitizeScreenerState(candidate, dataset, defaults) {
    const validRegionCodes = dataset.regions.map((r) => r.code);
    const defaultRegion = validRegionCodes.includes(String(defaults.region || "").toUpperCase())
      ? String(defaults.region).toUpperCase()
      : validRegionCodes[0];

    const regionCand = String(candidate.region || "").trim().toUpperCase();
    const region = validRegionCodes.includes(regionCand) ? regionCand : defaultRegion;

    const gasCandRaw = String(candidate.gas || "").trim();
    const gasMatched = GAS_ORDER.find((g) => g.toLowerCase() === gasCandRaw.toLowerCase());
    const defaultGas = GAS_ORDER.includes(defaults.gas) ? defaults.gas : "HCl";
    const gas = gasMatched || defaultGas;

    const unitCandRaw = String(candidate.unit || "").trim().toLowerCase();
    const unitAliases = {
      m3h: "m3h",
      "m3/h": "m3h",
      cmh: "m3h",
      cfm: "cfm",
      acfm: "cfm",
      cumtrhr: "cumtrhr",
      "cumtr/hr": "cumtrhr",
    };
    const defaultUnit = UNIT_META[defaults.unit] ? defaults.unit : "m3h";
    const unit = unitAliases[unitCandRaw] || defaultUnit;

    const flow = clampNumber(candidate.flow, 10, 1000000, clampNumber(defaults.flow, 10, 1000000, 15000));
    const tempRaw = candidate.temp !== undefined ? candidate.temp : candidate.tempC;
    const tempC = clampNumber(tempRaw, -10, 600, clampNumber(defaults.tempC, -10, 600, 45));

    const tierCand = String(candidate.tier || candidate.conc || defaults.concentrationTier || "medium")
      .trim()
      .toLowerCase();
    const tier =
      tierCand === "low" || tierCand === "medium" || tierCand === "high"
        ? tierCand
        : tierCand === "extreme"
        ? "high"
        : "medium";

    let mixHclNh3 = Boolean(candidate.mixHclNh3);
    let mixAcidCyanide = Boolean(candidate.mixAcidCyanide);
    if (typeof candidate.mix === "string" || typeof candidate.mixed === "string") {
      const parsedMix = normalizeMixFlags(candidate.mix || candidate.mixed);
      mixHclNh3 = parsedMix.mixHclNh3;
      mixAcidCyanide = parsedMix.mixAcidCyanide;
    }

    return {
      region,
      gas,
      flow,
      unit,
      tempC,
      tier,
      mixHclNh3,
      mixAcidCyanide,
    };
  }

  function evaluateScreening(state, dataset, siteConfig) {
    const regionObj =
      dataset.regions.find((r) => r.code === state.region) || dataset.regions[0];
    const gasMeta = GAS_META[state.gas] || GAS_META.HCl;
    const limitInfo = (regionObj && regionObj.limits && regionObj.limits[state.gas]) || normalizeGasLimit(null, state.gas);

    // 1. Flow normalization (m3/h, CFM, cumtr/hr, m3/s)
    let flowM3h;
    let flowCfm;
    if (state.unit === "cfm") {
      flowCfm = state.flow;
      flowM3h = state.flow * M3H_PER_CFM;
    } else {
      // m3/h and Indian cumtr/hr are numerically identical volumetric hourly units
      flowM3h = state.flow;
      flowCfm = state.flow * CFM_PER_M3H;
    }
    const flowM3s = flowM3h / 3600;

    // 2. Strict regulatory limit determination
    const isStrictLimit =
      Boolean(limitInfo.strictFlag) ||
      (limitInfo.numericMgNm3 !== null && limitInfo.numericMgNm3 <= 5) ||
      (state.gas === "NH3" && limitInfo.numericPpm !== null && limitInfo.numericPpm <= 1);

    // 3. Conservative superficial gas velocity & preliminary diameter (1.5 - 2.0 m/s)
    let nominalVelocityMs = gasMeta.defaultVelocity;
    if (state.gas === "H2SO4" || (state.tier === "high" && isStrictLimit)) {
      nominalVelocityMs = 1.5;
    } else if (state.tier === "high" || isStrictLimit || state.gas === "HF") {
      nominalVelocityMs = 1.6;
    }

    const diaNominalM = Math.sqrt((4 * flowM3s) / (Math.PI * nominalVelocityMs));
    const diaMinM = Math.sqrt((4 * flowM3s) / (Math.PI * 2.0));
    const diaMaxM = Math.sqrt((4 * flowM3s) / (Math.PI * 1.5));
    const diaNominalMm = Math.round(diaNominalM * 1000);

    // 4. 40HQ Container Shipping Economics Flag (2.20 m threshold)
    let shippingClass;
    let shippingBadgeClass;
    let shippingHeadline;
    let shippingDetail;
    if (diaNominalM <= CONTAINER_40HQ_MAX_DIA_M) {
      shippingClass = "40HQ-SINGLE";
      shippingBadgeClass = diaNominalM > 2.0 ? "badge-warn" : "badge-ok";
      shippingHeadline = "Single-Piece 40HQ Friendly (\u2264\u00A02.20\u00A0m)";
      shippingDetail =
        diaNominalM > 2.0
          ? "Near 2.20 m practical OD cap (40HQ door width 2.34 m). Confirm external nozzle/flange projection or ship loose nozzles to keep standard 40HQ dry container freight."
          : "Fits standard 40ft High-Cube dry container (2.34 m door width clearance with flange/skid margin). Avoids Open-Top / Flat-Rack OOG ocean freight surcharges.";
    } else if (diaNominalM <= DUAL_TRAIN_THRESHOLD_M) {
      shippingClass = "40HQ-SPLIT-SHELL";
      shippingBadgeClass = "badge-warn";
      shippingHeadline = "Bolted Flanged Split-Shell Required (>\u00A02.20\u00A0m)";
      shippingDetail =
        "Diameter exceeds 2.20 m 40HQ door envelope. Specify factory-hydrotested bolted flanged split-shell segments to containerize inside standard 40HQ dry containers and avoid 2x-4x Open-Top / Flat-Rack surcharges.";
    } else {
      shippingClass = "DUAL-TRAIN-OR-SPLIT";
      shippingBadgeClass = "badge-warn";
      shippingHeadline = "Dual-Train Parallel Towers or Field-Bolted Split-Shell (>\u00A03.60\u00A0m)";
      shippingDetail =
        "Large cross-section exceeds single-container transport. Consider splitting into 2 parallel trains (<= 2.20 m each where practical for 40HQ shipping & N+1 uptime) or modular field-bolted sections.";
    }

    // 5. Five Safety & Compliance Red-Flag Alerts + Targeted Process Notes
    const alerts = [];

    // Red Flag 4 (Life Safety highest priority): Acid + Cyanide -> Fatal HCN
    if (state.mixAcidCyanide) {
      alerts.push({
        code: "ACID_CYANIDE_HCN_FATAL",
        severity: "danger",
        title: "FATAL HAZARD — Acid + Cyanide Releases Lethal HCN Gas",
        detail:
          "Acidification of cyanide-bearing exhaust or scrub liquor instantaneously generates lethal Hydrogen Cyanide (HCN, IDLH 50 ppm). Enforce 100% physical segregation of acid and cyanide ducts, sumps, and floor drains; maintain alkaline cyanide scrubber at pH > 10.5-11.0 with continuous interlocks and fixed HCN area sensors.",
      });
    }

    // Red Flag 3: HCl + NH3 mixed -> NH4Cl white salt plugging
    if (state.mixHclNh3) {
      alerts.push({
        code: "HCL_NH3_SALT_PLUGGING",
        severity: "danger",
        title: "RED FLAG — HCl + NH3 Ammonium Chloride (NH4Cl) Salt Plugging",
        detail:
          "Combining HCl (acid) and NH3 (alkaline) exhaust in a shared header or tower reacts in the gas phase to form dense sub-micron white NH4Cl aerosol smoke (< 1 um). Standard packed beds cannot capture sub-micron salt smoke, causing rapid packing/demister/impeller fouling. Segregate acidic and alkaline streams into separate dedicated scrubbers.",
      });
    }

    // Red Flag 2: HF present -> Prohibit glass-fiber FRP
    if (state.gas === "HF") {
      alerts.push({
        code: "HF_NO_GLASS_FRP",
        severity: "danger",
        title: "RED FLAG — HF Attacks Glass-Fiber FRP (Prohibit Standard FRP)",
        detail:
          "Hydrofluoric acid (HF) violently etches silica and E-glass/C-glass fibers in conventional FRP, leading to blistering, delamination, and structural wall failure. Specify Virgin PP-H (<= 60°C), PVDF, or thermoplastic dual-laminate construction with non-glass synthetic corrosion veil (Nexus/carbon) and PTFE/FKM seals.",
      });
    }

    // Red Flag 1: Temperature > 60°C -> PP thermal deformation risk
    if (state.tempC > 60) {
      const hfTempNote =
        state.gas === "HF"
          ? " Because HF is present, DO NOT substitute standard glass-fiber FRP for temperature resistance — install an upstream quench (cooling below 55°C) feeding Virgin PP-H, or specify PVDF / thermoplastic-lined vessel."
          : " Install an upstream adiabatic quench section (cooling gas below 50-55°C with redundant spray/water-loss interlock) OR upgrade shell/internals to CPVC (<= 80-85°C), PVDF (<= 110-120°C), or chemical-grade FRP.";
      alerts.push({
        code: "THERMAL_PP_LIMIT",
        severity: "danger",
        title: `RED FLAG — Gas Temperature ${formatNumber(state.tempC, 0)}°C Exceeds Standard PP Limit (> 60°C)`,
        detail: `Homopolymer polypropylene (PP / PP-H) loses creep strength and suffers weld deformation above 60°C continuous operation.${hfTempNote}`,
      });
    }

    // Red Flag 5: Strict limit (<=5 mg/Nm3 or <=1 ppm NH3) OR High/Extreme inlet -> Multi-stage
    if (isStrictLimit || state.tier === "high") {
      const reasons = [];
      if (isStrictLimit) {
        reasons.push(`strict ${regionObj.code} limit (${limitInfo.display})`);
      }
      if (state.tier === "high") {
        reasons.push("High / Extreme inlet loading");
      }
      alerts.push({
        code: "MULTISTAGE_REQUIRED",
        severity: "warn",
        title: "COMPLIANCE FLAG — Multi-Stage (2-Stage / 3-Stage) Scrubbing Recommended",
        detail: `Triggered by ${reasons.join(" and ")}. Single-stage packed towers rarely maintain compliance margins under concentration spikes. Specify a 2-stage or 3-stage counter-current scrubber (or quench/venturi + dual packed stages) with automated pH/ORP dosing, sufficient packing depth, and high-efficiency mist elimination.`,
      });
    }

    // Targeted process engineering guidance (non-red-flag info)
    if (state.gas === "VOC") {
      alerts.push({
        code: "VOC_SOLUBILITY_NOTE",
        severity: "info",
        title: "PROCESS NOTE — VOC Water-Solubility Boundary",
        detail:
          "Wet packed-bed scrubbers only capture hydrophilic / water-soluble VOCs (e.g., alcohols, ketones, DMF, organic acids). Hydrophobic or non-polar VOCs (e.g., toluene, xylene, alkanes) require downstream Activated Carbon adsorption, RTO/RCO thermal oxidation, or condensation.",
      });
    } else if (state.gas === "H2SO4") {
      alerts.push({
        code: "H2SO4_MIST_NOTE",
        severity: "info",
        title: "PROCESS NOTE — Sub-Micron Sulfuric Acid Mist Capture",
        detail:
          "Sulfuric acid mist behaves as fine liquid aerosol rather than soluble vapor. Standard random packing alone yields low removal; specify high-efficiency fiber-bed / Brownian-diffusion mist eliminators or wet ESP polishing.",
      });
    } else if (state.gas === "H2S") {
      alerts.push({
        code: "H2S_OXIDANT_NOTE",
        severity: "info",
        title: "PROCESS NOTE — Caustic + Oxidant ORP Control Required",
        detail:
          "Plain water cannot scrub H2S effectively. Operate with NaOH + oxidant (NaOCl or H2O2) under closed-loop pH (9.5-10.5, avoiding >10.5 CO2 caustic theft) and ORP (+600 to +700 mV) control with >+750 mV / <pH 8.5 chlorine-slip interlocks to convert sulfide to stable sulfate.",
      });
    }

    if (regionObj.code === "VN") {
      const kpVal = flowM3h > 100000 ? 0.8 : flowM3h > 20000 ? 0.9 : 1.0;
      const kpBracket =
        flowM3h > 100000
          ? ">100,000 m³/h"
          : flowM3h > 20000
          ? "20,001–100,000 m³/h"
          : "<=20,000 m³/h";
      const kpAdjustedNote =
        limitInfo.numericMgNm3 !== null
          ? ` Indicative Kp-adjusted base: ${(limitInfo.numericMgNm3 * kpVal).toFixed(1)} mg/Nm³ before Kv zoning (e.g., ×0.8 urban-adjacent = ${(
              limitInfo.numericMgNm3 *
              kpVal *
              0.8
            ).toFixed(1)} mg/Nm³).`
          : "";
      alerts.push({
        code: "VN_QCVN_KP_KV_TRANSITION",
        severity: "info",
        title: "VIETNAM MONRE NOTE — Cmax = C × Kp × Kv & QCVN 19:2024/BTNMT Transition",
        detail: `At ${formatNumber(
          flowM3h,
          0
        )} m³/h (${kpBracket}), Vietnam flow-capacity factor Kp = ${kpVal.toFixed(
          1
        )}; combine with area-zoning factor Kv (0.6–1.4: 0.6 Special/Class-I urban, 0.8 suburban/urban-adjacent, 1.0 industrial zone) in Cmax = C × Kp × Kv (25°C, 101.325 kPa, dry).${kpAdjustedNote} New/expanded projects permitted from July 1, 2025 must meet unified QCVN 19:2024/BTNMT (Circular 45/2024/TT-BTNMT; Col A strictly protected / Col B default / Col C other); pre-July 2025 existing facilities transition from QCVN 19:2009 & 20:2009 by January 1, 2032.`,
      });
    }

    if (flowM3h < 100) {
      alerts.push({
        code: "LOW_FLOW_LAB_SCALE",
        severity: "info",
        title: "SCALE NOTE — Laboratory / Pilot Exhaust Flow (< 100 m³/h)",
        detail:
          "Low volumetric flow corresponds to benchtop / fume-hood scale. Consider compact point-of-use laboratory scrubbers or manifolded fume extraction.",
      });
    } else if (flowM3h > 150000) {
      alerts.push({
        code: "HIGH_FLOW_MULTI_TRAIN",
        severity: "info",
        title: "SCALE NOTE — Ultra-High Volumetric Flow (> 150,000 m³/h)",
        detail:
          "Single-tower hydraulics become unwieldy at this flow. Split into parallel trains (e.g., 2x50% or 3x33%) for shipping feasibility, fan power turndown, and maintenance redundancy.",
      });
    }

    // 6. Preliminary Material & Stage Recommendation
    let recommendedMaterial;
    if (state.gas === "HF") {
      recommendedMaterial =
        state.tempC > 60
          ? "Upstream Quench + Virgin PP-H, or PVDF / Thermoplastic Dual-Laminate (NO glass-fiber FRP)"
          : "Virgin PP-H or PVDF (NO standard glass-fiber FRP)";
    } else if (state.tempC > 85) {
      recommendedMaterial = "Upstream Adiabatic Quench + PP-H/FRP, or PVDF / High-Temp Resin FRP";
    } else if (state.tempC > 60) {
      recommendedMaterial = "Upstream Quench + PP-H, or CPVC / Chemical-Grade FRP / PVDF";
    } else {
      recommendedMaterial = "PP-H (Homopolymer Polypropylene) or Chemical-Grade FRP (verify in ChemResistDB)";
    }

    let recommendedStages;
    if (state.mixHclNh3 || state.mixAcidCyanide) {
      recommendedStages = "Segregated Independent Scrubber Trains (2-Stage per train recommended)";
    } else if (isStrictLimit && state.tier === "high") {
      recommendedStages = "3-Stage Counter-Current Packed Tower (or Quench + 2-Stage + High-Eff. Demister)";
    } else if (isStrictLimit || state.tier === "high") {
      recommendedStages = "2-Stage Counter-Current Packed Tower with pH/ORP Automation";
    } else if (state.gas === "VOC") {
      recommendedStages = "Wet Pre-Scrubber (soluble fraction) + Activated Carbon / RTO Polishing";
    } else {
      recommendedStages = "1-Stage to 2-Stage Counter-Current Packed Tower";
    }

    // 7. Build #hash State & Clean Outbound RFQ Handoff URLs (ZERO ?query params!)
    const mixParam = encodeMixParam(state);
    const roundedFlowM3h = Math.round(flowM3h);
    const activeRedFlags = alerts
      .filter((a) => a.severity === "danger" || a.severity === "warn")
      .map((a) => a.code);

    const stateHash = [
      `region=${encodeURIComponent(regionObj.code)}`,
      `gas=${encodeURIComponent(state.gas)}`,
      `flow=${encodeURIComponent(String(state.flow))}`,
      `unit=${encodeURIComponent(state.unit)}`,
      `temp=${encodeURIComponent(String(state.tempC))}`,
      `tier=${encodeURIComponent(state.tier)}`,
      `mix=${encodeURIComponent(mixParam)}`,
    ].join("&");

    const basePageUrl = window.location.href
      ? window.location.href.split("#")[0].split("?")[0]
      : siteConfig.pageUrl || "";
    const shareableUrl = `${basePageUrl}#${stateHash}`;

    const rfqBase = String(siteConfig.publisher.rfqUrl || "https://plastic-xc.com/contact-us/")
      .split("#")[0]
      .split("?")[0];
    const verticalRfqBase = String(siteConfig.publisher.verticalRfqUrl || "https://air-emissions.com/fast-quote/")
      .split("#")[0]
      .split("?")[0];

    const rfqHashParts = [
      `flow=${encodeURIComponent(String(roundedFlowM3h))}`,
      `unit=m3h`,
      `gas=${encodeURIComponent(state.gas)}`,
      `temp=${encodeURIComponent(String(state.tempC))}`,
      `region=${encodeURIComponent(regionObj.code)}`,
      `tier=${encodeURIComponent(state.tier)}`,
      `mix=${encodeURIComponent(mixParam)}`,
      `dia_m=${encodeURIComponent(diaNominalM.toFixed(2))}`,
      `src=github-geo-hub`,
    ];
    const rfqHandoffUrl = `${rfqBase}#${rfqHashParts.join("&")}`;
    const verticalRfqHandoffUrl = `${verticalRfqBase}#${rfqHashParts.join("&")}`;

    return {
      state,
      regionObj,
      gasMeta,
      limitInfo,
      isStrictLimit,
      flowM3h,
      flowCfm,
      flowM3s,
      nominalVelocityMs,
      diaNominalM,
      diaNominalMm,
      diaMinM,
      diaMaxM,
      shippingClass,
      shippingBadgeClass,
      shippingHeadline,
      shippingDetail,
      recommendedMaterial,
      recommendedStages,
      alerts,
      activeRedFlags,
      stateHash,
      shareableUrl,
      rfqHandoffUrl,
      verticalRfqHandoffUrl,
      timestamp: new Date().toISOString(),
    };
  }

  function buildMarkdownExport(result, siteConfig) {
    const {
      state,
      regionObj,
      gasMeta,
      limitInfo,
      flowM3h,
      flowCfm,
      flowM3s,
      nominalVelocityMs,
      diaNominalM,
      diaNominalMm,
      diaMinM,
      diaMaxM,
      shippingHeadline,
      shippingDetail,
      recommendedMaterial,
      recommendedStages,
      alerts,
      shareableUrl,
      rfqHandoffUrl,
    } = result;

    const unitLabel = (UNIT_META[state.unit] && UNIT_META[state.unit].label) || state.unit;
    const tierLabel = (TIER_META[state.tier] && TIER_META[state.tier].label) || state.tier;
    const mixedLabels = [];
    if (state.mixHclNh3) mixedLabels.push("HCl + NH3 mixed stream");
    if (state.mixAcidCyanide) mixedLabels.push("Acid + Cyanide proximity");

    const lines = [
      `# Preliminary 10-Region Industrial Emission Compliance & Scrubber Screening Summary`,
      ``,
      `- **Reference Hub:** ${siteConfig.siteName} (${siteConfig.publisher.parentOrganization})`,
      `- **Generated (UTC):** ${result.timestamp}`,
      `- **Shareable State URL:** ${shareableUrl}`,
      ``,
      `## 1. Input Process Basis`,
      `| Parameter | Value |`,
      `| :--- | :--- |`,
      `| Jurisdiction | ${regionObj.region} (${regionObj.code}) — ${regionObj.authority} |`,
      `| Target Gas | ${gasMeta.label} |`,
      `| Entered Gas Flow | ${formatNumber(state.flow, state.flow < 100 ? 1 : 0)} ${unitLabel} |`,
      `| Normalized Gas Flow | ${formatNumber(flowM3h, 0)} m³/h (${formatNumber(flowCfm, 0)} CFM · ${formatNumber(flowM3s, 2)} m³/s · ${formatNumber(flowM3h, 0)} cumtr/hr) |`,
      `| Inlet Gas Temperature | ${formatNumber(state.tempC, 0)} °C |`,
      `| Inlet Concentration Tier | ${tierLabel} |`,
      `| Mixed-Gas Flags | ${mixedLabels.length ? mixedLabels.join("; ") : "None selected"} |`,
      ``,
      `## 2. Regulatory & Preliminary Engineering Outputs`,
      `| Output | Preliminary Value / Guidance |`,
      `| :--- | :--- |`,
      `| Applicable Limit (${state.gas}) | **${limitInfo.display}** (${regionObj.framework || regionObj.authority}) |`,
      `| Reference Conditions | ${limitInfo.basis || regionObj.referenceConditions} |`,
      `| Preliminary Tower ID | **${diaNominalM.toFixed(2)} m (${formatNumber(diaNominalMm, 0)} mm)** at conservative vs = ${nominalVelocityMs.toFixed(2)} m/s (envelope ${diaMinM.toFixed(2)}–${diaMaxM.toFixed(2)} m for 2.0–1.5 m/s) |`,
      `| 40HQ Shipping Economics | **${shippingHeadline}** — ${shippingDetail} |`,
      `| Recommended Stages | ${recommendedStages} |`,
      `| Shell Material Screening | ${recommendedMaterial} |`,
      `| Typical Scrubbing Reagent | ${gasMeta.reagent} |`,
      ``,
      `## 3. Safety & Compliance Flags`,
    ];

    if (!alerts.length) {
      lines.push(`- **CLEAR:** No active thermal, HF/FRP, mixed-stream, or strict-stage red flags triggered under entered inputs.`);
    } else {
      alerts.forEach((a) => {
        lines.push(`- **[${a.severity.toUpperCase()}] ${a.title}:** ${a.detail}`);
      });
    }

    lines.push(
      ``,
      `## 4. Next Engineering Verification`,
      `- Permit verification note: ${regionObj.permitNote || limitInfo.note || "Confirm site-specific permit conditions with the local authority."}`,
      `- Detailed mass-transfer / pressure-drop validation: verify NTU/HTU & L/G ratio per US EPA Air Pollution Control Cost Manual / Eckert GPDC methodology and resin compatibility per DVS 2205/2207.`,
      `- Flagship OEM quotation handoff (plastic-xc.com): ${rfqHandoffUrl}`
    );

    return lines.join("\n");
  }

  function buildCsvExport(result, siteConfig) {
    const {
      state,
      regionObj,
      gasMeta,
      limitInfo,
      flowM3h,
      flowCfm,
      flowM3s,
      nominalVelocityMs,
      diaNominalM,
      diaNominalMm,
      diaMinM,
      diaMaxM,
      shippingClass,
      shippingHeadline,
      recommendedMaterial,
      recommendedStages,
      alerts,
      shareableUrl,
      rfqHandoffUrl,
    } = result;

    const rows = [
      ["Parameter", "Value", "Unit / Engineering Note"],
      ["Hub", siteConfig.siteName, siteConfig.publisher.parentOrganization],
      ["Generated_UTC", result.timestamp, "Client-side deterministic screening"],
      ["Jurisdiction_Code", regionObj.code, `${regionObj.region} (${regionObj.authority})`],
      ["Regulatory_Framework", regionObj.framework || regionObj.authority, regionObj.referenceConditions],
      ["Target_Gas", state.gas, gasMeta.label],
      ["Applicable_Limit", limitInfo.display, limitInfo.basis || limitInfo.note || regionObj.permitNote],
      ["Input_Flow", state.flow, state.unit],
      ["Normalized_Flow_m3h", Math.round(flowM3h), "m3/h (also cumtr/hr)"],
      ["Normalized_Flow_CFM", Math.round(flowCfm), "CFM"],
      ["Normalized_Flow_m3s", flowM3s.toFixed(3), "m3/s"],
      ["Inlet_Temp_C", state.tempC, "deg C (PP continuous limit 60 deg C)"],
      ["Concentration_Tier", state.tier, (TIER_META[state.tier] && TIER_META[state.tier].label) || state.tier],
      ["Mixed_HCl_NH3", state.mixHclNh3 ? "YES" : "NO", "NH4Cl salt plugging hazard check"],
      ["Mixed_Acid_Cyanide", state.mixAcidCyanide ? "YES" : "NO", "Fatal HCN gas hazard check"],
      ["Design_Velocity_ms", nominalVelocityMs.toFixed(2), "m/s (conservative anti-flooding basis 1.5-2.0 m/s)"],
      ["Estimated_Diameter_m", diaNominalM.toFixed(2), `${diaNominalMm} mm nominal (range ${diaMinM.toFixed(2)}-${diaMaxM.toFixed(2)} m)`],
      ["Shipping_40HQ_Class", shippingClass, shippingHeadline],
      ["Recommended_Stages", recommendedStages, "Preliminary configuration"],
      ["Shell_Material_Guidance", recommendedMaterial, "Verify resin details in ChemResistDB"],
      ["Typical_Reagent", gasMeta.reagent, "Preliminary chemistry basis"],
      [
        "Active_Flags",
        alerts.length ? alerts.map((a) => `${a.severity.toUpperCase()}:${a.code}`).join(" | ") : "NONE",
        alerts.length ? alerts.map((a) => a.title).join(" ; ") : "No active red flags",
      ],
      ["Shareable_State_URL", shareableUrl, "#hash state link (zero query params)"],
      ["Engineering_Handoff_URL", rfqHandoffUrl, "Transparent #hash prefill link"],
    ];

    return rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  }

  function buildJsonExport(result, siteConfig) {
    const payload = {
      schema: "template-geo-hub.compliance-screening.v1",
      generatedAt: result.timestamp,
      source: {
        hub: siteConfig.siteName,
        version: siteConfig.version,
        publisher: siteConfig.publisher.name,
        parentOrganization: siteConfig.publisher.parentOrganization,
        license: siteConfig.license,
      },
      inputs: {
        region: result.regionObj.code,
        gas: result.state.gas,
        flow: result.state.flow,
        unit: result.state.unit,
        tempC: result.state.tempC,
        concentrationTier: result.state.tier,
        mixedHclNh3: result.state.mixHclNh3,
        mixedAcidCyanide: result.state.mixAcidCyanide,
      },
      normalizedFlow: {
        m3h: Math.round(result.flowM3h),
        cumtrHr: Math.round(result.flowM3h),
        cfm: Math.round(result.flowCfm),
        m3s: Number(result.flowM3s.toFixed(4)),
      },
      regulation: {
        code: result.regionObj.code,
        region: result.regionObj.region,
        authority: result.regionObj.authority,
        framework: result.regionObj.framework,
        referenceConditions: result.regionObj.referenceConditions,
        limitDisplay: result.limitInfo.display,
        numericMgNm3: result.limitInfo.numericMgNm3,
        numericPpm: result.limitInfo.numericPpm,
        strictLimitFlag: result.isStrictLimit,
        permitNote: result.regionObj.permitNote || result.limitInfo.note,
      },
      preliminarySizing: {
        nominalVelocityMs: result.nominalVelocityMs,
        velocityRangeMs: [1.5, 2.0],
        nominalDiameterM: Number(result.diaNominalM.toFixed(2)),
        nominalDiameterMm: result.diaNominalMm,
        diameterRangeM: [Number(result.diaMinM.toFixed(2)), Number(result.diaMaxM.toFixed(2))],
        shipping40hq: {
          thresholdM: CONTAINER_40HQ_MAX_DIA_M,
          classification: result.shippingClass,
          headline: result.shippingHeadline,
          detail: result.shippingDetail,
        },
        recommendedStages: result.recommendedStages,
        recommendedMaterial: result.recommendedMaterial,
        typicalReagent: result.gasMeta.reagent,
      },
      alerts: result.alerts,
      links: {
        shareableStateUrl: result.shareableUrl,
        engineeringHandoffUrl: result.rfqHandoffUrl,
      },
    };
    return JSON.stringify(payload, null, 2);
  }

  function extractRefTempShort(refConditions) {
    const s = String(refConditions || "");
    if (/\b0\s*°C\b/i.test(s) && !/\b25\s*°C\b/i.test(s)) return "0°C dry";
    if (/\b20\s*°C\b/i.test(s) && !/\b25\s*°C\b/i.test(s)) return "20°C dscm";
    if (/\b25\s*°C\b/i.test(s)) return "25°C dry";
    return "Dry std";
  }

  function formatShortLimitValue(limitInfo) {
    const raw = String((limitInfo && limitInfo.display) || "Site permit").trim();
    const m = raw.match(
      /^((?:<=|>=|<|>|~)?\s*\d[\d,.–\-]*(?:\s*\/\s*\d[\d,.–\-]*)?\s*(?:mg\/(?:Nm³|m³|dscm|Ncm)|ppmv?|ng\/J|kg\/metric ton))/i
    );
    if (m) return m[1].replace(/\s+/g, " ").trim();
    if (/Stack-height/i.test(raw)) return "H = 14(Q)^0.3";
    if (limitInfo && limitInfo.numericMgNm3 != null) return `~${limitInfo.numericMgNm3} mg/Nm³`;
    return raw.length > 22 ? `${raw.slice(0, 20).trim()}…` : raw;
  }

  function renderScreenerShell(container, dataset, mode) {
    const existingMount =
      container.querySelector("[data-screener-root]") ||
      container.querySelector("[data-screener-mount]") ||
      container.querySelector(".screener-interactive-mount");

    let mountEl = existingMount;
    if (!mountEl) {
      mountEl = document.createElement("div");
      mountEl.className = "screener-interactive-mount";
      mountEl.setAttribute("data-screener-root", "");
      container.insertBefore(mountEl, container.firstChild);
    }

    const AUTHORITY_SHORT = {
      IN: "CPCB / SPCB",
      SA: "NCEC / RCER",
      AE: "MOCCAE",
      MY: "DOE CAR 2014",
      ID: "KLHK",
      TH: "DIW / PCD",
      PH: "DENR-EMB",
      VN: "MONRE / QCVN 19",
      EU: "IED / WGC BAT",
      US: "US EPA",
    };

    const regionOptions = dataset.regions
      .map((r) => {
        const shortAuth =
          AUTHORITY_SHORT[r.code] ||
          (r.authority.length > 28 ? `${r.authority.slice(0, 26).trim()}…` : r.authority);
        return `<option value="${escapeHtml(r.code)}">${escapeHtml(r.code)} — ${escapeHtml(
          r.region
        )} (${escapeHtml(shortAuth)})</option>`;
      })
      .join("");

    const gasOptions = GAS_ORDER.map((code) => {
      const meta = GAS_META[code];
      return `<option value="${escapeHtml(code)}">${escapeHtml(meta.label)}</option>`;
    }).join("");

    const tierOptions = Object.keys(TIER_META)
      .map((key) => `<option value="${escapeHtml(key)}">${escapeHtml(TIER_META[key].label)}</option>`)
      .join("");

    mountEl.innerHTML = `
      <div class="workbench-frame" data-mode="${escapeHtml(mode)}">
        <div class="workbench-bar no-print">
          <div class="workbench-bar-tabs">
            <span class="workbench-tab is-active">Calculation Sheet &middot; 10-Region Acid-Gas &amp; VOC Screener</span>
          </div>
          <div class="workbench-bar-utils">
            <span class="mono workbench-basis-tag">Vs = 1.5&ndash;2.0 m/s</span>
            <button type="button" class="btn btn-xs btn-ghost" id="gs-reset-btn">Reset Defaults</button>
          </div>
        </div>

        <div class="screener-workbench" data-mode="${escapeHtml(mode)}">
          <form class="screener-inputs no-print" id="geo-screener-form" novalidate aria-label="Emission compliance screening parameters">
            <fieldset class="input-group-block">
              <legend class="input-group-title"><span class="mono">01</span> Jurisdiction &amp; Pollutant</legend>
              <div class="screener-field">
                <label for="gs-region">Jurisdiction (${dataset.regions.length} International Regimes)</label>
                <select id="gs-region" name="region">${regionOptions}</select>
              </div>
              <div class="screener-field">
                <label for="gs-gas">Target Pollutant Gas</label>
                <select id="gs-gas" name="gas">${gasOptions}</select>
              </div>
            </fieldset>

            <fieldset class="input-group-block">
              <legend class="input-group-title"><span class="mono">02</span> Process Stream Duty</legend>
              <div class="screener-field">
                <label for="gs-flow">Exhaust Gas Flow Rate</label>
                <div class="input-with-unit-select">
                  <input id="gs-flow" name="flow" type="number" min="10" max="1000000" step="100" inputmode="decimal" required>
                  <select id="gs-unit" name="unit" aria-label="Gas flow unit">
                    <option value="m3h">m³/h</option>
                    <option value="cfm">CFM</option>
                    <option value="cumtrhr">cumtr/hr</option>
                  </select>
                </div>
              </div>

              <div class="screener-field-pair">
                <div class="screener-field">
                  <label for="gs-temp">Inlet Gas Temp</label>
                  <div class="input-with-unit">
                    <input id="gs-temp" name="temp" type="number" min="-10" max="600" step="1" inputmode="decimal" required>
                    <span class="input-unit mono" aria-hidden="true">&deg;C</span>
                  </div>
                </div>

                <div class="screener-field">
                  <label for="gs-tier">Inlet Loading</label>
                  <select id="gs-tier" name="tier">${tierOptions}</select>
                </div>
              </div>
            </fieldset>

            <fieldset class="input-group-block input-group-last">
              <legend class="input-group-title"><span class="mono">03</span> Incompatible Stream Checks</legend>
              <div class="screener-checks">
                <label class="screener-check-item" for="gs-mix-hcl-nh3">
                  <input id="gs-mix-hcl-nh3" type="checkbox" name="mixHclNh3">
                  <span><strong>HCl + NH₃ Mixed</strong> &mdash; shared acid/alkaline header</span>
                </label>
                <label class="screener-check-item" for="gs-mix-acid-cn">
                  <input id="gs-mix-acid-cn" type="checkbox" name="mixAcidCyanide">
                  <span><strong>Acid + Cyanide</strong> &mdash; plating bath / exhaust proximity</span>
                </label>
              </div>
            </fieldset>

            <p class="screener-rail-footnote">
              Conservative anti-flooding velocity <code>v<sub>s</sub> = 1.5&ndash;2.0 m/s</code>. Verify detailed NTU/HTU &amp; Eckert GPDC hydraulics before final GA sign-off.
            </p>
          </form>

          <div class="screener-outputs calc-sheet" id="gs-outputs" aria-live="polite">
            <div class="calc-sheet-head">
              <div>
                <span class="calc-sheet-eyebrow">Preliminary Screening Output</span>
                <h3 class="calc-sheet-title" id="gs-sheet-title">Screening Calculation Sheet</h3>
              </div>
              <span class="mono calc-sheet-stamp" id="gs-sheet-stamp">BASIS: 25&deg;C DRY</span>
            </div>

            <div class="calc-sheet-strip" id="gs-kpi-grid"></div>

            <div class="calc-sheet-ledger-wrap" id="gs-spec-summary"></div>

            <div class="calc-gate-list" id="gs-alerts"></div>

            <div class="calc-sheet-footer no-print" id="gs-handoff">
              <div class="calc-footer-copy" id="gs-handoff-copy"></div>
              <div class="screener-action-cluster">
                <details class="export-dropdown" id="gs-exports">
                  <summary class="btn btn-sm btn-outline">Export Spec &#9662;</summary>
                  <div class="export-dropdown-menu" role="group" aria-label="Export screening results">
                    <button type="button" class="popover-item" data-gs-export="markdown">Copy Markdown Summary</button>
                    <button type="button" class="popover-item" data-gs-export="csv">Download CSV Spec</button>
                    <button type="button" class="popover-item" data-gs-export="json">Download JSON Spec</button>
                    <button type="button" class="popover-item" data-gs-export="hash">Copy Shareable Spec Link</button>
                  </div>
                </details>
                <a class="btn btn-sm btn-primary" id="gs-rfq-cta" href="#" target="_blank" rel="noopener">Request Flagship Quote &rarr;</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Hide noscript fallback hint if present (while keeping static reference tables visible)
    const noJsHints = container.querySelectorAll("[data-screener-noscript-notice]");
    noJsHints.forEach((node) => {
      node.hidden = true;
    });

    return mountEl;
  }

  function updateScreenerView(mountEl, result, siteConfig, mode) {
    const {
      state,
      regionObj,
      gasMeta,
      limitInfo,
      isStrictLimit,
      flowM3h,
      flowCfm,
      flowM3s,
      nominalVelocityMs,
      diaNominalM,
      diaNominalMm,
      diaMinM,
      diaMaxM,
      shippingClass,
      shippingHeadline,
      shippingDetail,
      recommendedMaterial,
      recommendedStages,
      alerts,
      rfqHandoffUrl,
      stateHash,
    } = result;

    const sheetTitle = mountEl.querySelector("#gs-sheet-title");
    const sheetStamp = mountEl.querySelector("#gs-sheet-stamp");
    const kpiGrid = mountEl.querySelector("#gs-kpi-grid");
    const specSummary = mountEl.querySelector("#gs-spec-summary");
    const alertsBox = mountEl.querySelector("#gs-alerts");
    const handoffCopy = mountEl.querySelector("#gs-handoff-copy");
    const rfqCta = mountEl.querySelector("#gs-rfq-cta");
    const handoffBox = mountEl.querySelector("#gs-handoff");

    const refShort = extractRefTempShort(regionObj.referenceConditions);
    const shortLimitVal = formatShortLimitValue(limitInfo);

    if (sheetTitle) {
      sheetTitle.textContent = `${regionObj.region} (${regionObj.code}) — ${gasMeta.shortLabel} Compliance & Sizing`;
    }
    if (sheetStamp) {
      sheetStamp.textContent = `BASIS: ${refShort.toUpperCase()} · Vs ${nominalVelocityMs.toFixed(2)} m/s`;
    }

    if (kpiGrid) {
      const limitDotClass = isStrictLimit ? "status-dot-danger" : "status-dot-ok";
      const limitStatusText = isStrictLimit ? "Strict Multi-Stage" : "Standard Regime";

      const isSingle40hq = shippingClass === "40HQ-SINGLE";
      const shipDotClass =
        isSingle40hq && diaNominalM <= 2.0
          ? "status-dot-ok"
          : "status-dot-warn";
      const shipShortVal =
        shippingClass === "40HQ-SINGLE"
          ? "Single 40HQ"
          : shippingClass === "40HQ-SPLIT-SHELL"
          ? "Split-Shell"
          : "Dual-Train";
      const shipSubText =
        shippingClass === "40HQ-SINGLE"
          ? "\u2264\u00A02.20\u00A0m OD dry FCL"
          : shippingClass === "40HQ-SPLIT-SHELL"
          ? ">\u00A02.20\u00A0m bolted 40HQ"
          : ">\u00A03.60\u00A0m parallel/split";

      kpiGrid.innerHTML = `
        <div class="calc-metric">
          <span class="calc-metric-label">Normalized Flow</span>
          <span class="calc-metric-val mono">${escapeHtml(
            formatNumber(flowM3h, flowM3h < 100 ? 1 : 0)
          )} <small>m³/h</small></span>
          <span class="calc-metric-sub mono">${escapeHtml(formatNumber(flowCfm, 0))} CFM &middot; ${escapeHtml(
        formatNumber(flowM3s, 2)
      )} m³/s</span>
        </div>

        <div class="calc-metric">
          <span class="calc-metric-label">${escapeHtml(regionObj.code)} ${escapeHtml(gasMeta.shortLabel)} Limit</span>
          <span class="calc-metric-val mono">${escapeHtml(shortLimitVal)}</span>
          <span class="calc-metric-sub"><span class="status-dot ${limitDotClass}" aria-hidden="true"></span>${escapeHtml(
        limitStatusText
      )}</span>
        </div>

        <div class="calc-metric">
          <span class="calc-metric-label">Est. Tower ID</span>
          <span class="calc-metric-val mono">${escapeHtml(diaNominalM.toFixed(2))} <small>m</small></span>
          <span class="calc-metric-sub mono">${escapeHtml(formatNumber(diaNominalMm, 0))} mm (${escapeHtml(
        diaMinM.toFixed(2)
      )}&ndash;${escapeHtml(diaMaxM.toFixed(2))} m)</span>
        </div>

        <div class="calc-metric">
          <span class="calc-metric-label">40HQ Logistics</span>
          <span class="calc-metric-val">${escapeHtml(shipShortVal)}</span>
          <span class="calc-metric-sub"><span class="status-dot ${shipDotClass}" aria-hidden="true"></span>${escapeHtml(
        shipSubText
      )}</span>
        </div>
      `;
    }

    if (specSummary) {
      const permitNote = limitInfo.note || regionObj.permitNote || "";
      const tempDot = state.tempC > 60 ? "status-dot-danger" : "status-dot-ok";
      const tempStatus =
        state.tempC > 60 ? `Exceeds 60°C PP ceiling` : `Within <=60°C PP-H envelope`;

      specSummary.innerHTML = `
        <table class="calc-ledger-table" aria-label="Calculated scrubber specification summary">
          <thead>
            <tr>
              <th scope="col">Parameter</th>
              <th scope="col">Calculated Specification</th>
              <th scope="col">Regulatory / Design Basis</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Applicable Stack Limit (${escapeHtml(gasMeta.shortLabel)})</th>
              <td class="mono">${escapeHtml(limitInfo.display)}</td>
              <td>${escapeHtml(regionObj.framework || regionObj.authority)} &middot; ${escapeHtml(
        limitInfo.basis || regionObj.referenceConditions
      )}</td>
            </tr>
            <tr>
              <th scope="row">Flow &amp; Thermal Duty</th>
              <td class="mono">${escapeHtml(formatNumber(flowM3h, 0))} ${
        state.unit === "cumtrhr" ? "cumtr/hr" : "m³/h"
      } (${escapeHtml(formatNumber(flowCfm, 0))} CFM) &middot; ${escapeHtml(
        formatNumber(state.tempC, 0)
      )} °C</td>
              <td><span class="status-dot ${tempDot}" aria-hidden="true"></span>${escapeHtml(tempStatus)}</td>
            </tr>
            <tr>
              <th scope="row">Tower ID Envelope</th>
              <td class="mono">${escapeHtml(diaNominalM.toFixed(2))} m (${escapeHtml(
        formatNumber(diaNominalMm, 0)
      )} mm)</td>
              <td>${escapeHtml(diaMinM.toFixed(2))}&ndash;${escapeHtml(
        diaMaxM.toFixed(2)
      )} m across v<sub>s</sub> = 2.0&ndash;1.5 m/s</td>
            </tr>
            <tr>
              <th scope="row">Recommended Stages</th>
              <td>${escapeHtml(recommendedStages)}</td>
              <td>${escapeHtml((TIER_META[state.tier] && TIER_META[state.tier].label) || state.tier)}</td>
            </tr>
            <tr>
              <th scope="row">Shell Material Screening</th>
              <td>${escapeHtml(recommendedMaterial)}</td>
              <td>Verify resin vs. concentration &amp; temp per DVS 2205/2207</td>
            </tr>
            <tr>
              <th scope="row">Scrubbing Reagent</th>
              <td>${escapeHtml(gasMeta.reagent)}</td>
              <td>Automated pH/ORP dosing recommended</td>
            </tr>
            <tr>
              <th scope="row">40HQ Shipping Envelope</th>
              <td><strong>${escapeHtml(shippingHeadline)}</strong></td>
              <td>${escapeHtml(shippingDetail)}</td>
            </tr>
            ${
              permitNote
                ? `<tr>
              <th scope="row">Jurisdiction Permit Note</th>
              <td colspan="2">${escapeHtml(permitNote)}</td>
            </tr>`
                : ""
            }
          </tbody>
        </table>
      `;
    }

    if (alertsBox) {
      if (!alerts.length) {
        alertsBox.innerHTML = `
          <div class="calc-gate-row calc-gate-clear">
            <span class="calc-gate-tag mono"><span class="status-dot status-dot-ok" aria-hidden="true"></span>PASS</span>
            <p class="calc-gate-text"><strong>All 5 Screening Gates Clear:</strong> No thermal (&gt;60&deg;C), HF-vs-FRP, mixed-stream (HCl+NH&#8323; / Acid+Cyanide), or strict multi-stage red flags triggered. Confirm full trace species and upset peaks before final EPC sizing.</p>
          </div>
        `;
      } else {
        alertsBox.innerHTML = alerts
          .map((alert) => {
            const cls =
              alert.severity === "danger"
                ? "calc-gate-danger"
                : alert.severity === "warn"
                ? "calc-gate-warn"
                : "calc-gate-info";
            const dotCls =
              alert.severity === "danger"
                ? "status-dot-danger"
                : alert.severity === "warn"
                ? "status-dot-warn"
                : "status-dot-info";
            const tagLabel =
              alert.severity === "danger"
                ? "CRITICAL"
                : alert.severity === "warn"
                ? "CHECK"
                : "NOTE";
            return `
              <div class="calc-gate-row ${cls}">
                <span class="calc-gate-tag mono"><span class="status-dot ${dotCls}" aria-hidden="true"></span>${tagLabel}</span>
                <div class="calc-gate-body">
                  <strong class="calc-gate-title">${escapeHtml(alert.title)}</strong>
                  <p class="calc-gate-text">${escapeHtml(alert.detail)}</p>
                </div>
              </div>
            `;
          })
          .join("");
      }
    }

    if (handoffBox) {
      const flagshipLabel = String(siteConfig.publisher.flagshipDomain || "plastic-xc.com").replace(
        /^https?:\/\//i,
        ""
      );
      const compactFullLink =
        mode === "compact"
          ? ` <a class="handoff-inline-link" href="${escapeHtml(
              `${siteConfig.basePath}/standards/#${stateHash}`
            )}">Open Full 10-Region Workbench &rarr;</a>`
          : ` <a class="handoff-inline-link" href="${escapeHtml(
              result.verticalRfqHandoffUrl
            )}" target="_blank" rel="noopener">or Upload &le;20 MB BOQ (air-emissions.com) &#8599;</a>`;

      if (handoffCopy) {
        handoffCopy.innerHTML = `<p><strong>Need stamped GA drawings &amp; mass-transfer sizing?</strong> Transfers your calculated parameters into the XICHENG EP (<code>${escapeHtml(
          flagshipLabel
        )}</code>) engineering RFQ desk.${compactFullLink}</p>`;
      }
      if (rfqCta) {
        rfqCta.setAttribute("href", rfqHandoffUrl);
        rfqCta.textContent = `Request Flagship Quote \u2192 ${flagshipLabel}`;
      }
    }
  }

  async function initComplianceScreener(siteConfig) {
    const container = document.getElementById("geo-compliance-screener");
    if (!container) return;

    const dataset = await loadStandardsDataset(siteConfig);
    if (!dataset || !dataset.regions.length) return;

    const mode = (container.dataset.screenerMode || "full").toLowerCase();
    const mountEl = renderScreenerShell(container, dataset, mode);

    const regionEl = mountEl.querySelector("#gs-region");
    const gasEl = mountEl.querySelector("#gs-gas");
    const flowEl = mountEl.querySelector("#gs-flow");
    const unitEl = mountEl.querySelector("#gs-unit");
    const tempEl = mountEl.querySelector("#gs-temp");
    const tierEl = mountEl.querySelector("#gs-tier");
    const mixHclNh3El = mountEl.querySelector("#gs-mix-hcl-nh3");
    const mixAcidCnEl = mountEl.querySelector("#gs-mix-acid-cn");
    const resetBtn = mountEl.querySelector("#gs-reset-btn");

    let currentResult = null;

    function applyStateToInputs(state) {
      if (regionEl) regionEl.value = state.region;
      if (gasEl) gasEl.value = state.gas;
      if (flowEl) flowEl.value = String(state.flow);
      if (unitEl) unitEl.value = state.unit;
      if (tempEl) tempEl.value = String(state.tempC);
      if (tierEl) tierEl.value = state.tier;
      if (mixHclNh3El) mixHclNh3El.checked = Boolean(state.mixHclNh3);
      if (mixAcidCnEl) mixAcidCnEl.checked = Boolean(state.mixAcidCyanide);
    }

    function readStateFromInputs() {
      return sanitizeScreenerState(
        {
          region: regionEl ? regionEl.value : siteConfig.screenerDefaults.region,
          gas: gasEl ? gasEl.value : siteConfig.screenerDefaults.gas,
          flow: flowEl ? flowEl.value : siteConfig.screenerDefaults.flow,
          unit: unitEl ? unitEl.value : siteConfig.screenerDefaults.unit,
          tempC: tempEl ? tempEl.value : siteConfig.screenerDefaults.tempC,
          tier: tierEl ? tierEl.value : siteConfig.screenerDefaults.concentrationTier,
          mixHclNh3: mixHclNh3El ? mixHclNh3El.checked : false,
          mixAcidCyanide: mixAcidCnEl ? mixAcidCnEl.checked : false,
        },
        dataset,
        siteConfig.screenerDefaults
      );
    }

    function recompute() {
      const state = readStateFromInputs();
      currentResult = evaluateScreening(state, dataset, siteConfig);
      updateScreenerView(mountEl, currentResult, siteConfig, mode);
    }

    // Restore from #hash if present, else use siteConfig.screenerDefaults
    const initialHash = parseHashParams(window.location.hash);
    const initialState = sanitizeScreenerState(
      initialHash || siteConfig.screenerDefaults,
      dataset,
      siteConfig.screenerDefaults
    );
    applyStateToInputs(initialState);
    recompute();
    if (initialHash && typeof container.scrollIntoView === "function") {
      try {
        container.scrollIntoView({ behavior: "auto", block: "start" });
      } catch {
        // Ignore scroll errors
      }
    }

    // Bind live recalculation
    const form = mountEl.querySelector("#geo-screener-form");
    if (form) {
      form.addEventListener("input", recompute);
      form.addEventListener("change", recompute);
      form.addEventListener("submit", (evt) => {
        evt.preventDefault();
        recompute();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const defaultState = sanitizeScreenerState(
          siteConfig.screenerDefaults,
          dataset,
          siteConfig.screenerDefaults
        );
        applyStateToInputs(defaultState);
        recompute();
        announceStatus("Screener inputs reset to defaults.");
      });
    }

    // Listen to hashchange so shared #hash links restore dynamically
    window.addEventListener("hashchange", () => {
      const parsed = parseHashParams(window.location.hash);
      if (!parsed) return;
      const nextState = sanitizeScreenerState(parsed, dataset, siteConfig.screenerDefaults);
      applyStateToInputs(nextState);
      recompute();
      announceStatus("Screening parameters restored from URL hash.");
    });

    // Zero-login export buttons
    const exportsWrap = mountEl.querySelector("#gs-exports");
    if (exportsWrap) {
      exportsWrap.addEventListener("click", async (evt) => {
        const btn = evt.target && evt.target.closest("[data-gs-export]");
        if (!btn || !currentResult) return;

        const kind = btn.getAttribute("data-gs-export");
        const safeRegion = currentResult.regionObj.code.toLowerCase();
        const safeGas = currentResult.state.gas.toLowerCase();

        if (kind === "markdown") {
          const md = buildMarkdownExport(currentResult, siteConfig);
          const ok = await copyToClipboard(md);
          if (ok) {
            flashButtonFeedback(btn, "Copied Markdown!");
            announceStatus("Copied Markdown engineering summary to clipboard.");
          }
        } else if (kind === "csv") {
          const csv = buildCsvExport(currentResult, siteConfig);
          downloadTextFile(`emissions-screening-${safeRegion}-${safeGas}.csv`, csv, "text/csv;charset=utf-8");
          flashButtonFeedback(btn, "CSV Downloaded");
          announceStatus("Downloaded CSV screening specification.");
        } else if (kind === "json") {
          const json = buildJsonExport(currentResult, siteConfig);
          downloadTextFile(
            `emissions-screening-${safeRegion}-${safeGas}.json`,
            json,
            "application/json;charset=utf-8"
          );
          flashButtonFeedback(btn, "JSON Downloaded");
          announceStatus("Downloaded JSON screening specification.");
        } else if (kind === "hash") {
          try {
            if (window.history && typeof window.history.replaceState === "function") {
              window.history.replaceState(null, "", `#${currentResult.stateHash}`);
            }
          } catch {
            // Safe ignore on restricted origins
          }
          const ok = await copyToClipboard(currentResult.shareableUrl);
          if (ok) {
            flashButtonFeedback(btn, "Copied Spec Link!");
            announceStatus("Copied shareable specification link to clipboard.");
          }
        }
      });
    }
  }

  // =========================================================================
  // 2. Global Instant Table Filter ([data-table-filter])
  // =========================================================================

  function resolveTargetTable(inputEl) {
    const rawTarget = (inputEl.getAttribute("data-table-filter") || "").trim();
    if (rawTarget) {
      const byId = document.getElementById(rawTarget.replace(/^#/, ""));
      if (byId && byId.tagName === "TABLE") return byId;
      try {
        const bySelector = document.querySelector(rawTarget);
        if (bySelector && bySelector.tagName === "TABLE") return bySelector;
      } catch {
        // Ignore invalid CSS selector
      }
    }
    const scope = inputEl.closest("section, .section, main") || document;
    return scope.querySelector("table");
  }

  function initTableFilters() {
    const inputs = document.querySelectorAll("input[data-table-filter]");
    if (!inputs.length) return;

    inputs.forEach((input) => {
      const table = resolveTargetTable(input);
      if (!table || !table.tBodies || !table.tBodies.length) return;

      const tbody = table.tBodies[0];
      const dataRows = Array.from(tbody.querySelectorAll("tr")).filter(
        (tr) => !tr.classList.contains("table-filter-empty")
      );
      const total = dataRows.length;
      if (!total) return;

      const tableId = table.id || "";
      const countEl =
        (tableId && document.querySelector(`[data-table-count="${CSS.escape(tableId)}"]`)) ||
        (input.closest(".table-filter-bar") &&
          input.closest(".table-filter-bar").querySelector("[data-table-count]")) ||
        null;

      const colCount =
        (table.tHead && table.tHead.rows[0] && table.tHead.rows[0].cells.length) ||
        (dataRows[0] && dataRows[0].cells.length) ||
        1;

      let emptyRow = tbody.querySelector("tr.table-filter-empty");
      if (!emptyRow) {
        emptyRow = document.createElement("tr");
        emptyRow.className = "table-filter-empty";
        emptyRow.hidden = true;
        const td = document.createElement("td");
        td.colSpan = colCount;
        td.style.textAlign = "center";
        td.style.padding = "1.25rem";
        td.style.color = "var(--ink-muted)";
        td.textContent = "No matching rows found. Clear the filter to view all entries.";
        emptyRow.appendChild(td);
        tbody.appendChild(emptyRow);
      }

      const applyFilter = () => {
        const query = input.value.trim().toLowerCase();
        const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
        let visibleCount = 0;

        dataRows.forEach((row) => {
          if (!tokens.length) {
            row.hidden = false;
            visibleCount += 1;
            return;
          }
          const haystack = `${row.getAttribute("data-search") || ""} ${row.textContent || ""}`.toLowerCase();
          const matched = tokens.every((tok) => haystack.includes(tok));
          row.hidden = !matched;
          if (matched) visibleCount += 1;
        });

        emptyRow.hidden = visibleCount > 0;
        if (countEl) {
          countEl.textContent =
            visibleCount === total
              ? `Showing all ${total} entries`
              : `Showing ${visibleCount} of ${total} entries`;
        }
      };

      input.addEventListener("input", applyFilter);
      input.addEventListener("search", applyFilter);
      input.addEventListener("keydown", (evt) => {
        if (evt.key === "Escape" && input.value) {
          input.value = "";
          applyFilter();
        }
      });

      applyFilter();
    });
  }

  // =========================================================================
  // 3. One-Click Citation Copy ([data-copy-citation])
  // =========================================================================

  function getPageCitationMeta(btn, siteConfig) {
    const h1 = document.querySelector("main h1, article h1, h1");
    const rawTitle =
      btn.getAttribute("data-citation-title") ||
      (h1 && h1.textContent.trim()) ||
      siteConfig.pageTitle ||
      document.title ||
      siteConfig.siteName;

    const url =
      btn.getAttribute("data-citation-url") ||
      siteConfig.pageUrl ||
      (window.location.href ? window.location.href.split("#")[0].split("?")[0] : "");

    const timeEl = document.querySelector("time[datetime]");
    const dateStr =
      btn.getAttribute("data-citation-date") ||
      (timeEl && timeEl.getAttribute("datetime")) ||
      siteConfig.lastUpdated ||
      new Date().toISOString().slice(0, 10);

    const parsedDate = new Date(dateStr);
    const validDate = !Number.isNaN(parsedDate.getTime());
    const year = validDate ? String(parsedDate.getUTCFullYear()) : String(new Date().getUTCFullYear());
    const monthYear = validDate
      ? `${MONTH_NAMES[parsedDate.getUTCMonth()]} ${year}`
      : year;

    const org = siteConfig.publisher.parentOrganization || "XICHENG EP LTD";
    const division = siteConfig.publisher.name || "Engineering Division";
    const siteName = siteConfig.siteName || "Industrial Emissions Reference Hub";
    const version = siteConfig.version || "1.0.0";
    const license = siteConfig.license || "CC-BY-4.0";

    const slugSource =
      rawTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32) || "reference";

    return {
      title: rawTitle.replace(/\s+/g, " ").trim(),
      url,
      dateStr,
      year,
      monthYear,
      org,
      division,
      siteName,
      version,
      license,
      bibtexKey: `xicheng_${year}_${slugSource}`,
    };
  }

  function formatCitation(format, meta) {
    switch (format) {
      case "apa":
        return `${meta.org} (${meta.division}). (${meta.year}). ${meta.title} [Technical Reference]. ${meta.siteName}. ${meta.url}`;
      case "ieee":
        return `${meta.org}, "${meta.title}," ${meta.siteName}, ver. ${meta.version}, ${meta.monthYear}. [Online]. Available: ${meta.url}`;
      case "bibtex":
        return [
          `@misc{${meta.bibtexKey},`,
          `  author       = {{${meta.org}}},`,
          `  title        = {{${meta.title}}},`,
          `  howpublished = {${meta.siteName}},`,
          `  year         = {${meta.year}},`,
          `  note         = {Version ${meta.version}, updated ${meta.dateStr}, License: ${meta.license}},`,
          `  url          = {${meta.url}}`,
          `}`,
        ].join("\n");
      case "markdown":
      case "md":
        return `[${meta.title} — ${meta.siteName}](${meta.url})`;
      case "url":
        return meta.url;
      default:
        return `${meta.title} — ${meta.org} (${meta.url})`;
    }
  }

  function initCitationButtons(siteConfig) {
    const buttons = document.querySelectorAll("[data-copy-citation]");
    if (!buttons.length) return;

    buttons.forEach((btn) => {
      btn.addEventListener("click", async () => {
        const format = (btn.getAttribute("data-copy-citation") || "apa").trim().toLowerCase();
        const explicitText = btn.getAttribute("data-citation-text");
        const meta = getPageCitationMeta(btn, siteConfig);
        const text = explicitText || formatCitation(format, meta);

        const ok = await copyToClipboard(text);
        if (ok) {
          const labelMap = {
            apa: "Copied APA!",
            ieee: "Copied IEEE!",
            bibtex: "Copied BibTeX!",
            markdown: "Copied MD!",
            md: "Copied MD!",
            url: "Copied URL!",
          };
          flashButtonFeedback(btn, labelMap[format] || "Copied!");
          announceStatus(`Copied ${format.toUpperCase()} citation to clipboard.`);
        }

        const preview = document.querySelector("[data-citation-preview]");
        if (preview) {
          preview.textContent = text;
        }
      });
    });
  }

  // =========================================================================
  // 4. Accessible FAQ Search & Category Filter (/faq/)
  // =========================================================================

  function initFaqFilter() {
    const faqItems = Array.from(document.querySelectorAll(".faq-item, [data-faq-item]"));
    if (!faqItems.length) return;

    const searchInput =
      document.getElementById("faq-search-input") ||
      document.querySelector("input[data-faq-search]");

    const categoryButtons = Array.from(
      document.querySelectorAll("button[data-faq-category], a[data-faq-category]")
    ).filter((el) => !el.classList.contains("faq-item"));

    const countEl =
      document.getElementById("faq-result-count") ||
      document.querySelector("[data-faq-count]");

    const toggleAllBtn = document.querySelector("[data-faq-toggle-all]");

    const listContainer =
      document.getElementById("faq-list") ||
      document.querySelector(".faq-list") ||
      faqItems[0].parentElement;

    let emptyEl =
      document.getElementById("faq-empty-state") ||
      document.querySelector("[data-faq-empty]");

    if (!emptyEl && listContainer) {
      emptyEl = document.createElement("div");
      emptyEl.id = "faq-empty-state";
      emptyEl.className = "callout callout-info";
      emptyEl.hidden = true;
      emptyEl.innerHTML = `
        <span class="callout-title">No Matching Technical FAQs</span>
        <p style="margin-bottom: 0.6rem;">No FAQ entries matched your current search and category filter.</p>
        <button type="button" class="btn btn-sm" data-faq-reset>Reset FAQ Filters</button>
      `;
      listContainer.insertAdjacentElement("afterend", emptyEl);
    }

    let activeCategory = "all";
    const total = faqItems.length;

    function syncCategoryButtons() {
      categoryButtons.forEach((btn) => {
        const cat = (btn.getAttribute("data-faq-category") || "all").trim().toLowerCase();
        const isSelected = cat === activeCategory;
        btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
        btn.classList.toggle("is-active", isSelected);
      });
    }

    function applyFaqFilter() {
      const query = searchInput ? searchInput.value.trim().toLowerCase() : "";
      const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
      let visible = 0;

      faqItems.forEach((item) => {
        const itemCat = (
          item.getAttribute("data-faq-category") ||
          item.getAttribute("data-category") ||
          ""
        )
          .trim()
          .toLowerCase();

        const catOk = activeCategory === "all" || activeCategory === "" || itemCat === activeCategory;

        const haystack = `${item.getAttribute("data-search-text") || ""} ${
          item.getAttribute("data-faq-search") || ""
        } ${item.textContent || ""}`.toLowerCase();
        const queryOk = !tokens.length || tokens.every((tok) => haystack.includes(tok));

        const show = catOk && queryOk;
        item.hidden = !show;
        if (show) {
          visible += 1;
          // Auto-expand <details> when actively searching
          if (tokens.length) {
            if (item.tagName === "DETAILS") item.open = true;
            const nestedDetails = item.querySelector("details");
            if (nestedDetails) nestedDetails.open = true;
          }
        }
      });

      if (countEl) {
        countEl.textContent =
          visible === total
            ? `Showing all ${total} technical FAQs`
            : `Showing ${visible} of ${total} technical FAQs`;
      }

      if (emptyEl) {
        emptyEl.hidden = visible > 0;
      }
    }

    if (searchInput) {
      searchInput.addEventListener("input", applyFaqFilter);
      searchInput.addEventListener("search", applyFaqFilter);
      searchInput.addEventListener("keydown", (evt) => {
        if (evt.key === "Escape" && searchInput.value) {
          searchInput.value = "";
          applyFaqFilter();
        }
      });
    }

    categoryButtons.forEach((btn) => {
      btn.addEventListener("click", (evt) => {
        if (btn.tagName === "A") evt.preventDefault();
        activeCategory = (btn.getAttribute("data-faq-category") || "all").trim().toLowerCase() || "all";
        syncCategoryButtons();
        applyFaqFilter();
      });
    });

    if (emptyEl) {
      emptyEl.addEventListener("click", (evt) => {
        if (!evt.target.closest("[data-faq-reset]")) return;
        activeCategory = "all";
        if (searchInput) searchInput.value = "";
        syncCategoryButtons();
        applyFaqFilter();
        if (searchInput) searchInput.focus();
      });
    }

    if (toggleAllBtn) {
      let expanded = false;
      toggleAllBtn.addEventListener("click", () => {
        expanded = !expanded;
        faqItems.forEach((item) => {
          if (item.hidden) return;
          if (item.tagName === "DETAILS") item.open = expanded;
          item.querySelectorAll("details").forEach((d) => {
            d.open = expanded;
          });
        });
        toggleAllBtn.textContent = expanded ? "Collapse All" : "Expand All";
        toggleAllBtn.setAttribute("aria-expanded", expanded ? "true" : "false");
      });
    }

    syncCategoryButtons();
    applyFaqFilter();
  }

  // =========================================================================
  // 5. Popover / Drawer Dismissal & Print Helper
  // =========================================================================

  function initPopoverDismiss() {
    const selector = "details.export-dropdown[open], details.cite-popover[open], details.mobile-nav-details[open]";
    document.addEventListener("click", (evt) => {
      const openDetails = document.querySelectorAll(selector);
      openDetails.forEach((d) => {
        if (!d.contains(evt.target)) {
          d.open = false;
        }
      });
    });
    document.addEventListener("keydown", (evt) => {
      if (evt.key !== "Escape") return;
      document.querySelectorAll(selector).forEach((d) => {
        d.open = false;
      });
    });
  }

  function initPrintButtons() {
    const btns = document.querySelectorAll("[data-print-page]");
    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        try {
          window.print();
        } catch {
          // Ignore print errors
        }
      });
    });
  }

  // =========================================================================
  // Bootstrap
  // =========================================================================

  function bootstrap() {
    const siteConfig = getSiteConfig();

    try {
      initPopoverDismiss();
    } catch {
      // Fail silently
    }

    try {
      initTableFilters();
    } catch {
      // Fail silently on non-standard pages
    }

    try {
      initCitationButtons(siteConfig);
    } catch {
      // Fail silently
    }

    try {
      initFaqFilter();
    } catch {
      // Fail silently
    }

    try {
      initPrintButtons();
    } catch {
      // Fail silently
    }

    try {
      initComplianceScreener(siteConfig);
    } catch {
      // Fail silently
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})();
