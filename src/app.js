const REPO_OWNER = "Ironash01";
const REPO_NAME = "research_wound2romance";
const REPO_BRANCH = "main";
const DOCX_PATH = "docs/main.docx";
const REMOTE_DOCX_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/${DOCX_PATH}`;
const LOCAL_DOCX_CANDIDATES = ["./docs/main.docx", "./main.docx"];
const NOTES_API = "/.netlify/functions/notes";
const MOBILE_BREAKPOINT = 768;

const IS_LOCAL_DEV =
  window.location.protocol === "file:" ||
  window.location.hostname === "localhost" ||
  window.location.hostname === "127.0.0.1" ||
  window.location.hostname === "[::1]";

const THEMES = ["light", "sepia", "dark"];

let rawDocxBuffer = null;
let parsedDocxCache = null;
let sections = [];
let currentSectionIndex = 0;

// "auto" | "reflow" | "word"
let selectedMode = localStorage.getItem("reader_view_mode") || "auto";
let activeRenderMode = "reflow";
let wordRendered = false;
let wordZoomMode = "fit";
let wordManualScale = 1;
let wordCurrentScale = 1;
let readerFontScale = parseFloat(localStorage.getItem("reader_font_scale") || "1");

// Search state
let searchMatches = [];
let currentMatchIndex = -1;

// DOM Elements
const tocToggleBtn = document.getElementById("tocToggleBtn");
const tocDrawer = document.getElementById("tocDrawer");
const tocBackdrop = document.getElementById("tocBackdrop");
const tocCloseBtn = document.getElementById("tocCloseBtn");
const tocList = document.getElementById("tocList");
const sectionStrip = document.getElementById("sectionStrip");
const syncStatus = document.getElementById("syncStatus");

const modeButtons = document.querySelectorAll(".mode-btn");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeLabel = document.getElementById("themeLabel");
const reloadBtn = document.getElementById("reloadBtn");
const localFileInput = document.getElementById("localFileInput");
const sharedNotesLink = document.getElementById("sharedNotesLink");
const notesCountBadge = document.getElementById("notesCountBadge");

const searchToggleBtn = document.getElementById("searchToggleBtn");
const searchBar = document.getElementById("searchBar");
const searchInput = document.getElementById("searchInput");
const searchMatchCount = document.getElementById("searchMatchCount");
const searchPrevBtn = document.getElementById("searchPrevBtn");
const searchNextBtn = document.getElementById("searchNextBtn");
const searchCloseBtn = document.getElementById("searchCloseBtn");

const fontDecBtn = document.getElementById("fontDecBtn");
const fontIncBtn = document.getElementById("fontIncBtn");
const fontSizeDisplay = document.getElementById("fontSizeDisplay");

const loaderBanner = document.getElementById("loaderBanner");
const loaderMessage = document.getElementById("loaderMessage");

const reflowReaderView = document.getElementById("reflowReaderView");
const sectionProgress = document.getElementById("sectionProgress");
const reflowContent = document.getElementById("reflowContent");
const prevSectionBtn = document.getElementById("prevSectionBtn");
const nextSectionBtn = document.getElementById("nextSectionBtn");
const bottomPrevBtn = document.getElementById("bottomPrevBtn");
const bottomNextBtn = document.getElementById("bottomNextBtn");

const wordFormatView = document.getElementById("wordFormatView");
const wordPageInfo = document.getElementById("wordPageInfo");
const wordViewport = document.getElementById("wordViewport");
const wordPreviewContainer = document.getElementById("wordPreviewContainer");
const wordZoomOutBtn = document.getElementById("wordZoomOutBtn");
const wordZoomInBtn = document.getElementById("wordZoomInBtn");
const wordZoomFitBtn = document.getElementById("wordZoomFitBtn");
const wordZoomLabel = document.getElementById("wordZoomLabel");

/* =========================================================
   THEME & FONT SCALE INITIALIZATION
   ========================================================= */
function applyTheme(theme) {
  const valid = THEMES.includes(theme) ? theme : "light";
  document.documentElement.setAttribute("data-theme", valid);
  localStorage.setItem("reader_theme", valid);
  themeLabel.textContent = valid.charAt(0).toUpperCase() + valid.slice(1);
}

applyTheme(localStorage.getItem("reader_theme") || "light");

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
  applyTheme(next);
});

function applyFontScale(scale) {
  readerFontScale = Math.min(1.4, Math.max(0.8, Number(scale.toFixed(2))));
  document.documentElement.style.setProperty("--reader-scale", readerFontScale);
  localStorage.setItem("reader_font_scale", String(readerFontScale));
  fontSizeDisplay.textContent = `${Math.round(readerFontScale * 100)}%`;
}

applyFontScale(readerFontScale);
fontDecBtn.addEventListener("click", () => applyFontScale(readerFontScale - 0.1));
fontIncBtn.addEventListener("click", () => applyFontScale(readerFontScale + 0.1));

/* =========================================================
   TOC DRAWER CONTROLS
   ========================================================= */
function openTocDrawer() {
  tocDrawer.classList.add("open");
  tocBackdrop.classList.remove("hidden");
}

function closeTocDrawer() {
  tocDrawer.classList.remove("open");
  tocBackdrop.classList.add("hidden");
}

tocToggleBtn.addEventListener("click", openTocDrawer);
tocCloseBtn.addEventListener("click", closeTocDrawer);
tocBackdrop.addEventListener("click", closeTocDrawer);

/* =========================================================
   SHARED NOTES LINK & LIVE BADGE SYNC
   ========================================================= */
function updateNotesLinkSection(sectionTitle) {
  if (!sharedNotesLink) return;
  if (sectionTitle && sectionTitle !== "Title Page" && sectionTitle !== "Document Start") {
    sharedNotesLink.href = `notes.html?section=${encodeURIComponent(sectionTitle)}`;
  } else {
    sharedNotesLink.href = "notes.html";
  }
}

async function syncNotesBadge() {
  if (IS_LOCAL_DEV) return;
  try {
    const res = await fetch(NOTES_API, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    const notes = Array.isArray(data) ? data : Array.isArray(data.notes) ? data.notes : [];
    notesCountBadge.textContent = notes.length;
  } catch (err) {
    console.warn("Notes badge sync skipped:", err);
  }
}

/* =========================================================
   MODE SWITCHING: AUTO / SECTIONS (REFLOW) / WORD PAGES
   ========================================================= */
function resolveEffectiveMode() {
  if (selectedMode === "auto") {
    return window.innerWidth >= MOBILE_BREAKPOINT ? "word" : "reflow";
  }
  return selectedMode;
}

function syncModeButtons() {
  modeButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === selectedMode);
  });
}

async function setViewMode(mode) {
  selectedMode = mode;
  localStorage.setItem("reader_view_mode", mode);
  syncModeButtons();
  await applyResolvedViewMode();
}

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => setViewMode(btn.dataset.mode));
});

async function applyResolvedViewMode() {
  if (!rawDocxBuffer) return;

  activeRenderMode = resolveEffectiveMode();
  clearSearchHighlights();

  if (activeRenderMode === "word") {
    reflowReaderView.classList.add("hidden");
    wordFormatView.classList.remove("hidden");
    await ensureWordPagesRendered();
    fitWordPagesToViewport();
    if (sections[currentSectionIndex]) {
      scrollToSectionInWordView(sections[currentSectionIndex].title);
    }
  } else {
    wordFormatView.classList.add("hidden");
    reflowReaderView.classList.remove("hidden");
    renderReflowSection();
  }

  if (searchInput.value.trim()) {
    performSearch(searchInput.value.trim());
  }
}

let resizeFrame = 0;
let lastViewportWidth = window.innerWidth;

window.addEventListener("resize", () => {
  // Height-only resizes (mobile URL bar, on-screen keyboard) do not change the
  // page fit. Avoid re-measuring the whole Word document for those.
  if (window.innerWidth === lastViewportWidth) return;
  lastViewportWidth = window.innerWidth;

  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    if (selectedMode === "auto") {
      const nextResolved = resolveEffectiveMode();
      if (nextResolved !== activeRenderMode) {
        applyResolvedViewMode();
        return;
      }
    }
    if (activeRenderMode === "word") {
      fitWordPagesToViewport();
    }
  });
});

/* =========================================================
   FAST O(1) XML HELPERS & SINGLE-PASS DOCX CACHE
   ========================================================= */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getElementsByLocalName(root, localName) {
  if (!root || !root.getElementsByTagNameNS) return [];
  return Array.from(root.getElementsByTagNameNS("*", localName));
}

function getFirstByLocalName(root, localName) {
  if (!root || !root.getElementsByTagNameNS) return null;
  const list = root.getElementsByTagNameNS("*", localName);
  return list.length > 0 ? list[0] : null;
}

function getDirectChildrenByLocalName(root, localName) {
  if (!root || !root.children) return [];
  const res = [];
  const kids = root.children;
  for (let i = 0; i < kids.length; i++) {
    if (kids[i].localName === localName) {
      res.push(kids[i]);
    }
  }
  return res;
}

function getFirstDirectChildByLocalName(root, localName) {
  if (!root || !root.children) return null;
  const kids = root.children;
  for (let i = 0; i < kids.length; i++) {
    if (kids[i].localName === localName) {
      return kids[i];
    }
  }
  return null;
}

function getAttr(el, name) {
  if (!el) return null;
  if (el.hasAttribute(name)) return el.getAttribute(name);
  const attrs = el.attributes;
  for (let i = 0; i < attrs.length; i++) {
    const attr = attrs[i];
    if (attr.localName === name || attr.name === name) return attr.value;
  }
  return null;
}

function parseColorVal(val, fallback = null) {
  if (!val) return fallback;
  const clean = val.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean) || /^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean}`;
  }
  const lower = clean.toLowerCase();
  if (lower === "auto" || lower === "none") return fallback;
  return val;
}

async function buildMediaDataUrlMap(zip) {
  const map = new Map();
  const relsFile = zip.file("word/_rels/document.xml.rels");
  if (!relsFile) return map;

  try {
    const relsXml = await relsFile.async("string");
    const relsDoc = new DOMParser().parseFromString(relsXml, "application/xml");
    const rels = getElementsByLocalName(relsDoc, "Relationship");

    const mimeByExt = {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml",
      bmp: "image/bmp"
    };

    for (const rel of rels) {
      const id = getAttr(rel, "Id");
      const target = getAttr(rel, "Target");
      if (!id || !target) continue;
      const cleanPath = target.startsWith("/")
        ? target.slice(1)
        : `word/${target.replace(/^\.\.\//, "")}`;
      const mediaFile = zip.file(cleanPath);
      if (!mediaFile) continue;

      const ext = cleanPath.split(".").pop().toLowerCase();
      const mime = mimeByExt[ext];
      if (!mime) continue;

      const b64 = await mediaFile.async("base64");
      map.set(id, `data:${mime};base64,${b64}`);
    }
  } catch (err) {
    console.warn("Media relationship map warning:", err);
  }
  return map;
}

async function buildTableStyleBorderMap(zip) {
  const styleMap = new Map();
  const stylesFile = zip.file("word/styles.xml");
  if (!stylesFile) return styleMap;

  try {
    const stylesXml = await stylesFile.async("string");
    const stylesDoc = new DOMParser().parseFromString(stylesXml, "application/xml");
    const styles = getElementsByLocalName(stylesDoc, "style");

    for (let i = 0; i < styles.length; i++) {
      const st = styles[i];
      if (getAttr(st, "type") !== "table") continue;
      const styleId = getAttr(st, "styleId");
      if (!styleId) continue;

      const tblPr = getFirstDirectChildByLocalName(st, "tblPr");
      const tblBorders = getFirstDirectChildByLocalName(tblPr, "tblBorders");
      if (!tblBorders) continue;

      const isNone = (b) => !b || getAttr(b, "val") === "none" || getAttr(b, "val") === "nil";
      const insideV = getFirstDirectChildByLocalName(tblBorders, "insideV");
      const leftB = getFirstDirectChildByLocalName(tblBorders, "left");
      const rightB = getFirstDirectChildByLocalName(tblBorders, "right");
      const topB = getFirstDirectChildByLocalName(tblBorders, "top");
      const bottomB = getFirstDirectChildByLocalName(tblBorders, "bottom");
      const insideH = getFirstDirectChildByLocalName(tblBorders, "insideH");

      styleMap.set(styleId, {
        hasVertical: !isNone(insideV) || !isNone(leftB) || !isNone(rightB),
        hasHorizontal: !isNone(topB) || !isNone(bottomB) || !isNone(insideH)
      });
    }
  } catch (err) {
    console.warn("Table style map warning:", err);
  }
  return styleMap;
}

function extractTableMetadataFromXml(xmlDoc, tableStyleMap) {
  const tables = getElementsByLocalName(xmlDoc, "tbl");
  return tables.map((tbl) => {
    const tblGrid = getFirstDirectChildByLocalName(tbl, "tblGrid");
    const gridCols = getDirectChildrenByLocalName(tblGrid, "gridCol").map((gc) =>
      parseFloat(getAttr(gc, "w") || "0")
    );
    const totalGridW = gridCols.reduce((a, b) => a + b, 0);
    const colPercents =
      totalGridW > 0 ? gridCols.map((w) => Number(((w / totalGridW) * 100).toFixed(2))) : [];

    const tblPr = getFirstDirectChildByLocalName(tbl, "tblPr");
    const tblStyleEl = getFirstDirectChildByLocalName(tblPr, "tblStyle");
    const tblStyleId = tblStyleEl ? getAttr(tblStyleEl, "val") : null;
    const inheritedStyle = tblStyleId ? tableStyleMap.get(tblStyleId) : null;

    const tblBorders = getFirstDirectChildByLocalName(tblPr, "tblBorders");
    const isNone = (b) => b && (getAttr(b, "val") === "none" || getAttr(b, "val") === "nil");
    const isExplicitlyPresent = (b) =>
      b && getAttr(b, "val") && getAttr(b, "val") !== "none" && getAttr(b, "val") !== "nil";

    let hasVertical = inheritedStyle ? inheritedStyle.hasVertical : false;
    let hasHorizontal = inheritedStyle ? inheritedStyle.hasHorizontal : false;

    if (tblBorders) {
      const insideV = getFirstDirectChildByLocalName(tblBorders, "insideV");
      const leftB = getFirstDirectChildByLocalName(tblBorders, "left");
      const rightB = getFirstDirectChildByLocalName(tblBorders, "right");
      const topB = getFirstDirectChildByLocalName(tblBorders, "top");
      const bottomB = getFirstDirectChildByLocalName(tblBorders, "bottom");
      const insideH = getFirstDirectChildByLocalName(tblBorders, "insideH");

      if (isExplicitlyPresent(insideV) || isExplicitlyPresent(leftB) || isExplicitlyPresent(rightB)) {
        hasVertical = true;
      } else if (isNone(insideV) && isNone(leftB) && isNone(rightB)) {
        hasVertical = false;
      }

      if (isExplicitlyPresent(topB) || isExplicitlyPresent(bottomB) || isExplicitlyPresent(insideH)) {
        hasHorizontal = true;
      } else if (isNone(topB) && isNone(bottomB) && isNone(insideH)) {
        hasHorizontal = false;
      }
    }

    const rows = getDirectChildrenByLocalName(tbl, "tr").map((tr) => {
      const cells = getDirectChildrenByLocalName(tr, "tc").map((tc) => {
        const tcPr = getFirstDirectChildByLocalName(tc, "tcPr");
        const shd = getFirstDirectChildByLocalName(tcPr, "shd");
        const fill = shd ? parseColorVal(getAttr(shd, "fill"), null) : null;
        const vAlignEl = getFirstDirectChildByLocalName(tcPr, "vAlign");
        const vAlign = getAttr(vAlignEl, "val") || "top";

        const firstP = getFirstDirectChildByLocalName(tc, "p");
        const pPr = getFirstDirectChildByLocalName(firstP, "pPr");
        const jc = getFirstDirectChildByLocalName(pPr, "jc");
        const jcVal = getAttr(jc, "val");
        const textAlign =
          jcVal === "center"
            ? "center"
            : jcVal === "right"
            ? "right"
            : jcVal === "both"
            ? "justify"
            : "left";

        return { fill, vAlign, textAlign };
      });
      return { cells };
    });

    return {
      colPercents,
      isGridTable: hasVertical && hasHorizontal,
      isBorderless: !hasVertical && !hasHorizontal,
      isApaTable: !hasVertical && hasHorizontal,
      rows
    };
  });
}

function renderRichParagraphsFromTxbx(txbxContainer) {
  if (!txbxContainer) return "";
  const paragraphs = getDirectChildrenByLocalName(txbxContainer, "p");
  if (!paragraphs.length) return "";

  const htmlParts = [];
  let inList = false;

  paragraphs.forEach((p) => {
    const pPr = getFirstDirectChildByLocalName(p, "pPr");
    const numPr = getFirstDirectChildByLocalName(pPr, "numPr");
    const jc = getFirstDirectChildByLocalName(pPr, "jc");
    const jcVal = getAttr(jc, "val");
    const align =
      jcVal === "center"
        ? "center"
        : jcVal === "right"
        ? "right"
        : jcVal === "both"
        ? "justify"
        : "left";

    const runs = getDirectChildrenByLocalName(p, "r");
    let runHtml = "";
    runs.forEach((r) => {
      const rPr = getFirstDirectChildByLocalName(r, "rPr");
      const isBold = Boolean(getFirstDirectChildByLocalName(rPr, "b"));
      const isItalic = Boolean(getFirstDirectChildByLocalName(rPr, "i"));
      const szEl = getFirstDirectChildByLocalName(rPr, "sz");
      const szHalfPts = szEl ? parseFloat(getAttr(szEl, "val")) : NaN;
      const colorEl = getFirstDirectChildByLocalName(rPr, "color");
      const colorHex = colorEl ? parseColorVal(getAttr(colorEl, "val"), null) : null;

      let text = "";
      for (let i = 0; i < r.childNodes.length; i++) {
        const child = r.childNodes[i];
        if (child.localName === "t") text += child.textContent || "";
        else if (child.localName === "br") text += "<br/>";
        else if (child.localName === "tab") text += "&emsp;";
      }

      if (!text) return;
      let span = escapeHtml(text)
        .replace(/&lt;br\/&gt;/g, "<br/>")
        .replace(/&amp;emsp;/g, "&emsp;");
      const styles = [];
      if (!Number.isNaN(szHalfPts) && szHalfPts > 0) {
        styles.push(`font-size:${(szHalfPts / 2).toFixed(1)}pt`);
      }
      if (colorHex) {
        styles.push(`color:${colorHex}`);
      }
      if (isBold) span = `<strong>${span}</strong>`;
      if (isItalic) span = `<em>${span}</em>`;
      if (styles.length) {
        span = `<span style="${styles.join(";")}">${span}</span>`;
      }
      runHtml += span;
    });

    if (!runHtml.trim()) return;

    if (numPr) {
      if (!inList) {
        htmlParts.push("<ul>");
        inList = true;
      }
      htmlParts.push(`<li style="text-align:${align};">${runHtml}</li>`);
    } else {
      if (inList) {
        htmlParts.push("</ul>");
        inList = false;
      }
      htmlParts.push(`<p style="text-align:${align};">${runHtml}</p>`);
    }
  });

  if (inList) htmlParts.push("</ul>");
  return htmlParts.join("");
}

function parseDrawingMLShapeElement(shapeEl, offsetX = 0, offsetY = 0) {
  const spPr = getFirstDirectChildByLocalName(shapeEl, "spPr");
  if (!spPr) return null;

  const xfrm = getFirstDirectChildByLocalName(spPr, "xfrm");
  const off = getFirstDirectChildByLocalName(xfrm, "off");
  const ext = getFirstDirectChildByLocalName(xfrm, "ext");

  const EMU_PER_PX = 9525;
  const x = offsetX + (off ? parseFloat(getAttr(off, "x") || "0") / EMU_PER_PX : 0);
  const y = offsetY + (off ? parseFloat(getAttr(off, "y") || "0") / EMU_PER_PX : 0);
  const w = ext ? Math.max(1, parseFloat(getAttr(ext, "cx") || "0") / EMU_PER_PX) : 120;
  const h = ext ? Math.max(1, parseFloat(getAttr(ext, "cy") || "0") / EMU_PER_PX) : 40;
  const flipH = getAttr(xfrm, "flipH") === "1";
  const flipV = getAttr(xfrm, "flipV") === "1";

  const prstGeom = getFirstDirectChildByLocalName(spPr, "prstGeom");
  const prst = getAttr(prstGeom, "prst") || "rect";

  let fill = "none";
  const noFill = getFirstDirectChildByLocalName(spPr, "noFill");
  if (!noFill) {
    const solidFill = getFirstDirectChildByLocalName(spPr, "solidFill");
    const srgb = getFirstDirectChildByLocalName(solidFill, "srgbClr");
    if (srgb) {
      fill = parseColorVal(getAttr(srgb, "val"), "none");
    }
  }

  let stroke = "#111827";
  let strokeWidth = 1.35;
  let dashArray = "";
  let hasHeadArrow = false;
  let hasTailArrow = false;

  const ln = getFirstDirectChildByLocalName(spPr, "ln");
  if (ln) {
    const lnW = getAttr(ln, "w");
    if (lnW) strokeWidth = Math.max(1, parseFloat(lnW) / 12700);
    if (getFirstDirectChildByLocalName(ln, "noFill")) {
      stroke = "none";
    } else {
      const lnSolid = getFirstDirectChildByLocalName(ln, "solidFill");
      const lnSrgb = getFirstDirectChildByLocalName(lnSolid, "srgbClr");
      if (lnSrgb) stroke = parseColorVal(getAttr(lnSrgb, "val"), "#111827");
    }
    const dash = getFirstDirectChildByLocalName(ln, "prstDash");
    const dashVal = getAttr(dash, "val");
    if (dashVal && dashVal !== "solid") dashArray = "5,4";

    const headEnd = getFirstDirectChildByLocalName(ln, "headEnd");
    const tailEnd = getFirstDirectChildByLocalName(ln, "tailEnd");
    if (headEnd && getAttr(headEnd, "type") && getAttr(headEnd, "type") !== "none") {
      hasHeadArrow = true;
    }
    if (tailEnd && getAttr(tailEnd, "type") && getAttr(tailEnd, "type") !== "none") {
      hasTailArrow = true;
    }
  }

  const txbx = getFirstByLocalName(shapeEl, "txbxContent");
  const innerHtml = renderRichParagraphsFromTxbx(txbx);

  return {
    type: "dml",
    prst,
    x,
    y,
    w,
    h,
    flipH,
    flipV,
    fill,
    stroke,
    strokeWidth,
    dashArray,
    hasHeadArrow,
    hasTailArrow,
    innerHtml
  };
}

function parseDrawingMLGroup(wpgEl, parentOffsetX = 0, parentOffsetY = 0) {
  const grpSpPr = getFirstDirectChildByLocalName(wpgEl, "grpSpPr");
  const xfrm = getFirstDirectChildByLocalName(grpSpPr, "xfrm");
  const off = getFirstDirectChildByLocalName(xfrm, "off");
  const ext = getFirstDirectChildByLocalName(xfrm, "ext");
  const chOff = getFirstDirectChildByLocalName(xfrm, "chOff");
  const chExt = getFirstDirectChildByLocalName(xfrm, "chExt");

  const EMU_PER_PX = 9525;
  const gx = off ? parseFloat(getAttr(off, "x") || "0") / EMU_PER_PX : 0;
  const gy = off ? parseFloat(getAttr(off, "y") || "0") / EMU_PER_PX : 0;
  const gw = ext ? parseFloat(getAttr(ext, "cx") || "0") / EMU_PER_PX : 0;
  const gh = ext ? parseFloat(getAttr(ext, "cy") || "0") / EMU_PER_PX : 0;

  const cx = chOff ? parseFloat(getAttr(chOff, "x") || "0") / EMU_PER_PX : gx;
  const cy = chOff ? parseFloat(getAttr(chOff, "y") || "0") / EMU_PER_PX : gy;
  const cw = chExt ? parseFloat(getAttr(chExt, "cx") || "0") / EMU_PER_PX : gw;
  const ch = chExt ? parseFloat(getAttr(chExt, "cy") || "0") / EMU_PER_PX : gh;

  const scaleX = cw > 0 && gw > 0 ? gw / cw : 1;
  const scaleY = ch > 0 && gh > 0 ? gh / ch : 1;

  const items = [];
  const kids = wpgEl.children;
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i];
    if (child.localName === "wsp" || child.localName === "cxnSp") {
      const parsed = parseDrawingMLShapeElement(child, 0, 0);
      if (parsed) {
        parsed.x = parentOffsetX + gx + (parsed.x - cx) * scaleX;
        parsed.y = parentOffsetY + gy + (parsed.y - cy) * scaleY;
        parsed.w = parsed.w * scaleX;
        parsed.h = parsed.h * scaleY;
        items.push(parsed);
      }
    } else if (child.localName === "wgp") {
      const nested = parseDrawingMLGroup(
        child,
        parentOffsetX + gx - cx * scaleX,
        parentOffsetY + gy - cy * scaleY
      );
      items.push(...nested);
    }
  }
  return items;
}

function parseVmlStyleBox(styleStr) {
  const map = {};
  (styleStr || "").split(";").forEach((part) => {
    const [k, v] = part.split(":");
    if (k && v) map[k.trim().toLowerCase()] = v.trim();
  });
  const toPx = (val) => {
    if (!val) return 0;
    const num = parseFloat(val);
    if (Number.isNaN(num)) return 0;
    if (val.endsWith("pt")) return (num * 96) / 72;
    if (val.endsWith("in")) return num * 96;
    if (val.endsWith("cm")) return (num * 96) / 2.54;
    if (val.endsWith("mm")) return (num * 96) / 25.4;
    return num;
  };
  return {
    x: toPx(map.left || map["margin-left"]),
    y: toPx(map.top || map["margin-top"]),
    w: toPx(map.width),
    h: toPx(map.height)
  };
}

function parseVmlPictElement(pictEl, mediaMap) {
  const items = [];
  const groups = getDirectChildrenByLocalName(pictEl, "group");
  const parseSingleVml = (el, ox = 0, oy = 0, sx = 1, sy = 1) => {
    const tag = el.localName;
    const box = parseVmlStyleBox(getAttr(el, "style"));

    const imageData = getFirstDirectChildByLocalName(el, "imagedata");
    if (imageData && mediaMap) {
      const rId = getAttr(imageData, "id") || getAttr(imageData, "relid");
      const dataUrl = rId ? mediaMap.get(rId) : null;
      if (dataUrl) {
        items.push({
          type: "vml-image",
          dataUrl,
          w: Math.max(40, box.w * sx || 320),
          h: Math.max(30, box.h * sy || 240)
        });
        return;
      }
    }

    const fillcolor = parseColorVal(getAttr(el, "fillcolor"), "#ffffff");
    const filled = getAttr(el, "filled") !== "f" && getAttr(el, "filled") !== "false";
    const strokecolor = parseColorVal(getAttr(el, "strokecolor"), "#111827");
    const stroked = getAttr(el, "stroked") !== "f" && getAttr(el, "stroked") !== "false";
    const strokeEl = getFirstDirectChildByLocalName(el, "stroke");
    const hasTailArrow = Boolean(
      strokeEl && getAttr(strokeEl, "endarrow") && getAttr(strokeEl, "endarrow") !== "none"
    );
    const hasHeadArrow = Boolean(
      strokeEl && getAttr(strokeEl, "startarrow") && getAttr(strokeEl, "startarrow") !== "none"
    );

    if (tag === "line") {
      const fromParts = (getAttr(el, "from") || "0,0")
        .split(",")
        .map((v) => parseVmlStyleBox(`width:${v.trim()}`).w);
      const toParts = (getAttr(el, "to") || "0,0")
        .split(",")
        .map((v) => parseVmlStyleBox(`width:${v.trim()}`).w);
      const x1 = ox + fromParts[0] * sx;
      const y1 = oy + fromParts[1] * sy;
      const x2 = ox + toParts[0] * sx;
      const y2 = oy + toParts[1] * sy;
      items.push({
        type: "vml-line",
        prst: "line",
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        w: Math.max(1, Math.abs(x2 - x1)),
        h: Math.max(1, Math.abs(y2 - y1)),
        x1,
        y1,
        x2,
        y2,
        fill: "none",
        stroke: stroked ? strokecolor : "none",
        strokeWidth: 1.5,
        dashArray: "",
        hasHeadArrow,
        hasTailArrow,
        innerHtml: ""
      });
      return;
    }

    const txbx = getFirstByLocalName(el, "txbxContent");
    const innerHtml = renderRichParagraphsFromTxbx(txbx);
    const prst = tag === "roundrect" ? "roundRect" : tag === "oval" ? "ellipse" : "rect";

    items.push({
      type: "vml",
      prst,
      x: ox + box.x * sx,
      y: oy + box.y * sy,
      w: Math.max(12, box.w * sx),
      h: Math.max(12, box.h * sy),
      fill: filled ? fillcolor : "none",
      stroke: stroked ? strokecolor : "none",
      strokeWidth: 1.35,
      dashArray: "",
      hasHeadArrow,
      hasTailArrow,
      innerHtml
    });
  };

  if (groups.length > 0) {
    groups.forEach((grp) => {
      const gBox = parseVmlStyleBox(getAttr(grp, "style"));
      const coordOrigin = (getAttr(grp, "coordorigin") || "0,0").split(",").map(Number);
      const coordSize = (
        getAttr(grp, "coordsize") || `${gBox.w || 100},${gBox.h || 100}`
      )
        .split(",")
        .map(Number);
      const sx = coordSize[0] ? (gBox.w || coordSize[0]) / coordSize[0] : 1;
      const sy = coordSize[1] ? (gBox.h || coordSize[1]) / coordSize[1] : 1;
      const kids = grp.children;
      for (let i = 0; i < kids.length; i++) {
        const ch = kids[i];
        if (["rect", "roundrect", "oval", "shape", "line"].includes(ch.localName)) {
          parseSingleVml(ch, -coordOrigin[0] * sx, -coordOrigin[1] * sy, sx, sy);
        }
      }
    });
  } else {
    const kids = pictEl.children;
    for (let i = 0; i < kids.length; i++) {
      const ch = kids[i];
      if (["rect", "roundrect", "oval", "shape", "line"].includes(ch.localName)) {
        parseSingleVml(ch, 0, 0, 1, 1);
      }
    }
  }

  return items;
}

function buildHtmlFromShapeItems(items, svgId) {
  if (!items || !items.length) return "";

  if (items.length === 1 && items[0].type === "vml-image") {
    return `<img src="${items[0].dataUrl}" alt="Embedded Figure" style="max-width:100%;width:${Math.round(
      items[0].w
    )}px;height:auto;" />`;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  items.forEach((it) => {
    if (it.type === "vml-image") return;
    minX = Math.min(minX, it.x);
    minY = Math.min(minY, it.y);
    maxX = Math.max(maxX, it.x + it.w);
    maxY = Math.max(maxY, it.y + it.h);
  });

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return "";

  const pad = 12;
  const vbW = Math.max(40, Math.ceil(maxX - minX + pad * 2));
  const vbH = Math.max(24, Math.ceil(maxY - minY + pad * 2));

  const markerId = `w2r-arrow-${svgId}`;
  const svgEls = [
    `<defs>`,
    `<marker id="${markerId}" markerWidth="10" markerHeight="7" refX="8" refY="3.5" orient="auto" markerUnits="strokeWidth">`,
    `<polygon points="0 0, 10 3.5, 0 7" fill="#111827" />`,
    `</marker>`,
    `</defs>`
  ];

  items.forEach((it) => {
    if (it.type === "vml-image") return;
    const x = it.x - minX + pad;
    const y = it.y - minY + pad;
    const w = it.w;
    const h = it.h;
    const strokeAttr =
      it.stroke && it.stroke !== "none"
        ? `stroke="${it.stroke}" stroke-width="${it.strokeWidth}"`
        : `stroke="none"`;
    const dashAttr = it.dashArray ? `stroke-dasharray="${it.dashArray}"` : "";
    const fillAttr = it.fill && it.fill !== "none" ? `fill="${it.fill}"` : `fill="none"`;

    const isLine =
      it.type === "vml-line" || it.prst === "line" || it.prst.includes("Connector");

    if (isLine) {
      let x1 = it.type === "vml-line" ? it.x1 - minX + pad : x;
      let y1 = it.type === "vml-line" ? it.y1 - minY + pad : y;
      let x2 = it.type === "vml-line" ? it.x2 - minX + pad : x + w;
      let y2 = it.type === "vml-line" ? it.y2 - minY + pad : y + h;
      if (it.flipH) [x1, x2] = [x2, x1];
      if (it.flipV) [y1, y2] = [y2, y1];
      const endMarker = it.hasTailArrow ? `marker-end="url(#${markerId})"` : "";
      const startMarker = it.hasHeadArrow ? `marker-start="url(#${markerId})"` : "";
      svgEls.push(
        `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(
          1
        )}" ${strokeAttr} ${dashAttr} ${startMarker} ${endMarker} />`
      );
      return;
    }

    if (
      it.prst === "rightArrow" ||
      it.prst === "leftArrow" ||
      it.prst === "downArrow" ||
      it.prst === "upArrow"
    ) {
      const arrowFill = it.fill && it.fill !== "none" ? it.fill : "#111827";
      let pts = "";
      if (it.prst === "rightArrow") {
        const headW = Math.min(w * 0.45, 16);
        const shaftH = h * 0.36;
        const topY = y + (h - shaftH) / 2;
        const botY = topY + shaftH;
        pts = `${x},${topY} ${x + w - headW},${topY} ${x + w - headW},${y} ${x + w},${
          y + h / 2
        } ${x + w - headW},${y + h} ${x + w - headW},${botY} ${x},${botY}`;
      } else if (it.prst === "leftArrow") {
        const headW = Math.min(w * 0.45, 16);
        const shaftH = h * 0.36;
        const topY = y + (h - shaftH) / 2;
        const botY = topY + shaftH;
        pts = `${x + w},${topY} ${x + headW},${topY} ${x + headW},${y} ${x},${y + h / 2} ${
          x + headW
        },${y + h} ${x + headW},${botY} ${x + w},${botY}`;
      } else if (it.prst === "downArrow") {
        const headH = Math.min(h * 0.45, 16);
        const shaftW = w * 0.36;
        const leftX = x + (w - shaftW) / 2;
        const rightX = leftX + shaftW;
        pts = `${leftX},${y} ${rightX},${y} ${rightX},${y + h - headH} ${x + w},${
          y + h - headH
        } ${x + w / 2},${y + h} ${x},${y + h - headH} ${leftX},${y + h - headH}`;
      } else {
        const headH = Math.min(h * 0.45, 16);
        const shaftW = w * 0.36;
        const leftX = x + (w - shaftW) / 2;
        const rightX = leftX + shaftW;
        pts = `${leftX},${y + h} ${rightX},${y + h} ${rightX},${y + headH} ${x + w},${
          y + headH
        } ${x + w / 2},${y} ${x},${y + headH} ${leftX},${y + headH}`;
      }
      svgEls.push(`<polygon points="${pts}" fill="${arrowFill}" ${strokeAttr} />`);
    } else if (it.prst === "ellipse") {
      svgEls.push(
        `<ellipse cx="${(x + w / 2).toFixed(1)}" cy="${(y + h / 2).toFixed(1)}" rx="${(
          w / 2
        ).toFixed(1)}" ry="${(h / 2).toFixed(1)}" ${fillAttr} ${strokeAttr} ${dashAttr} />`
      );
    } else {
      const rx = it.prst === "roundRect" ? Math.min(12, w * 0.12, h * 0.12) : 0;
      svgEls.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(
          1
        )}" rx="${rx.toFixed(1)}" ${fillAttr} ${strokeAttr} ${dashAttr} />`
      );
    }

    if (it.innerHtml) {
      svgEls.push(
        `<foreignObject x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(
          1
        )}" height="${h.toFixed(1)}">`,
        `<div xmlns="http://www.w3.org/1999/xhtml" class="word-shape-fo-box">${it.innerHtml}</div>`,
        `</foreignObject>`
      );
    }
  });

  return `<svg class="word-shape-svg" viewBox="0 0 ${vbW} ${vbH}" width="${vbW}" height="${vbH}" xmlns="http://www.w3.org/2000/svg">${svgEls.join(
    ""
  )}</svg>`;
}

function normalizeAnchoredDrawingsToInline(xmlDoc) {
  const WP_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
  const anchors = getElementsByLocalName(xmlDoc, "anchor");
  let changed = false;

  anchors.forEach((anchor) => {
    if (getAttr(anchor, "behindDoc") === "1") return;
    const graphic = getFirstDirectChildByLocalName(anchor, "graphic");
    if (!graphic) return;

    const inlineEl = xmlDoc.createElementNS(WP_NS, "wp:inline");
    inlineEl.setAttribute("distT", "0");
    inlineEl.setAttribute("distB", "0");
    inlineEl.setAttribute("distL", "0");
    inlineEl.setAttribute("distR", "0");

    const extent = getFirstDirectChildByLocalName(anchor, "extent");
    if (extent) inlineEl.appendChild(extent.cloneNode(true));

    const effectExtent = xmlDoc.createElementNS(WP_NS, "wp:effectExtent");
    effectExtent.setAttribute("l", "0");
    effectExtent.setAttribute("t", "0");
    effectExtent.setAttribute("r", "0");
    effectExtent.setAttribute("b", "0");
    inlineEl.appendChild(effectExtent);

    const docPr = getFirstDirectChildByLocalName(anchor, "docPr");
    if (docPr) inlineEl.appendChild(docPr.cloneNode(true));

    const cNvGraphicFramePr = getFirstDirectChildByLocalName(anchor, "cNvGraphicFramePr");
    if (cNvGraphicFramePr) inlineEl.appendChild(cNvGraphicFramePr.cloneNode(true));

    inlineEl.appendChild(graphic.cloneNode(true));

    if (anchor.parentNode) {
      anchor.parentNode.replaceChild(inlineEl, anchor);
      changed = true;
    }
  });

  return changed;
}

function getParagraphAlignment(parentP) {
  const pPr = getFirstDirectChildByLocalName(parentP, "pPr");
  const jc = getFirstDirectChildByLocalName(pPr, "jc");
  const jcVal = getAttr(jc, "val");
  return jcVal === "left" ? "left" : jcVal === "right" ? "right" : "center";
}

function extractShapeItemsFromContainer(container, mediaMap) {
  if (!container) return [];

  const groups = getElementsByLocalName(container, "wgp");
  const shapes = getElementsByLocalName(container, "wsp");
  const connectors = getElementsByLocalName(container, "cxnSp");

  const items = [];
  if (groups.length > 0) {
    groups.forEach((g) => items.push(...parseDrawingMLGroup(g, 0, 0)));
  } else {
    [...shapes, ...connectors].forEach((s) => {
      const parsed = parseDrawingMLShapeElement(s, 0, 0);
      if (parsed) items.push(parsed);
    });
  }

  // Legacy VML fallback (mc:Fallback branches use <w:pict> instead of <w:drawing>)
  if (items.length === 0) {
    getElementsByLocalName(container, "pict").forEach((pict) => {
      items.push(...parseVmlPictElement(pict, mediaMap));
    });
  }

  return items;
}

function insertShapePlaceholder(xmlDoc, W_NS, parentP, sourceEl, shapeIdx) {
  const replacementP = xmlDoc.createElementNS(W_NS, "w:p");
  const r = xmlDoc.createElementNS(W_NS, "w:r");
  const t = xmlDoc.createElementNS(W_NS, "w:t");
  t.textContent = `__W2R_SHAPE_${shapeIdx}__`;
  r.appendChild(t);
  replacementP.appendChild(r);

  if (parentP && parentP.parentNode) {
    parentP.parentNode.insertBefore(replacementP, parentP);
  } else if (sourceEl && sourceEl.parentNode) {
    sourceEl.parentNode.insertBefore(replacementP, sourceEl);
  }

  if (sourceEl && sourceEl.parentNode) {
    sourceEl.parentNode.removeChild(sourceEl);
  }
}

function isInsideAlternateContent(el) {
  let node = el ? el.parentNode : null;
  while (node && node.nodeType === 1) {
    if (node.localName === "AlternateContent") return true;
    node = node.parentNode;
  }
  return false;
}

function replaceShapesAndVmlInXml(xmlDoc, mediaMap, idPrefix = "w2r") {
  const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const extractedShapes = [];
  let modified = false;

  // Word stores modern DrawingML shapes and legacy VML shapes inside one
  // <mc:AlternateContent> wrapper. Process that wrapper as a single unit: pick
  // one branch, extract it once, then drop the whole wrapper.
  //
  // The previous code handled both branches, so every diagram was rendered
  // twice, and it left an empty <mc:AlternateContent> behind, which crashes
  // docx-preview with "Cannot read properties of null (reading 'localName')".
  const alternateContents = getElementsByLocalName(xmlDoc, "AlternateContent");
  alternateContents.forEach((alt) => {
    if (!alt.parentNode || !alt.isConnected) return;

    const choice = getFirstDirectChildByLocalName(alt, "Choice");
    const fallback = getFirstDirectChildByLocalName(alt, "Fallback");

    const choiceRaw = extractShapeItemsFromContainer(choice, mediaMap);
    const fallbackRaw = extractShapeItemsFromContainer(fallback, mediaMap);

    // Image-only fallbacks are left for docx-preview; only real shape
    // diagrams are extracted here.
    const choiceItems = choiceRaw.some((it) => it.type !== "vml-image") ? choiceRaw : [];
    const fallbackItems = fallbackRaw.some((it) => it.type !== "vml-image") ? fallbackRaw : [];
    const items = choiceItems.length > 0 ? choiceItems : fallbackItems;

    if (items.length === 0) return;

    const parentP = alt.closest ? alt.closest("p") : null;
    const shapeIdx = extractedShapes.length;
    extractedShapes.push({
      html: buildHtmlFromShapeItems(items, `${idPrefix}-${shapeIdx}`),
      align: getParagraphAlignment(parentP)
    });

    insertShapePlaceholder(xmlDoc, W_NS, parentP, alt, shapeIdx);
    modified = true;
  });

  const drawings = getElementsByLocalName(xmlDoc, "drawing");
  drawings.forEach((drawing) => {
    // Any drawing still inside AlternateContent was intentionally left for
    // docx-preview (for example a picture-only choice branch).
    if (isInsideAlternateContent(drawing)) return;
    const items = extractShapeItemsFromContainer(drawing, mediaMap);
    if (items.length === 0) return;

    const parentP = drawing.closest ? drawing.closest("p") : null;
    const shapeIdx = extractedShapes.length;
    extractedShapes.push({
      html: buildHtmlFromShapeItems(items, `${idPrefix}-${shapeIdx}`),
      align: getParagraphAlignment(parentP)
    });

    insertShapePlaceholder(xmlDoc, W_NS, parentP, drawing, shapeIdx);
    modified = true;
  });

  const picts = getElementsByLocalName(xmlDoc, "pict");
  picts.forEach((pict) => {
    // VML picts inside AlternateContent are the legacy duplicate of the
    // DrawingML branch. Never extract them separately, or the same figure
    // would appear twice.
    if (isInsideAlternateContent(pict)) return;
    const items = parseVmlPictElement(pict, mediaMap);
    if (items.length === 0) return;

    const parentP = pict.closest ? pict.closest("p") : null;
    const shapeIdx = extractedShapes.length;
    extractedShapes.push({
      html: buildHtmlFromShapeItems(items, `${idPrefix}-${shapeIdx}`),
      align: getParagraphAlignment(parentP)
    });

    insertShapePlaceholder(xmlDoc, W_NS, parentP, pict, shapeIdx);
    modified = true;
  });

  // Never hand docx-preview an AlternateContent whose branches were emptied.
  getElementsByLocalName(xmlDoc, "AlternateContent").forEach((alt) => {
    if (!alt.parentNode || !alt.isConnected) return;
    const choice = getFirstDirectChildByLocalName(alt, "Choice");
    const fallback = getFirstDirectChildByLocalName(alt, "Fallback");
    const hasChoice = Boolean(choice && choice.firstElementChild);
    const hasFallback = Boolean(fallback && fallback.firstElementChild);
    if (!hasChoice && !hasFallback) {
      alt.parentNode.removeChild(alt);
      modified = true;
    }
  });

  return { extractedShapes, modified };
}

/* Single-pass DOCX package inspection & zero-deflate STORE buffer cache */
async function getParsedDocxData(arrayBuffer) {
  if (parsedDocxCache && parsedDocxCache.rawBuffer === arrayBuffer) {
    return parsedDocxCache;
  }

  const meta = {
    pageHeightPx: 1056,
    hasTitlePage: false,
    pgNumStart: 1,
    extractedShapes: [],
    extractedTables: []
  };

  if (!window.JSZip) {
    parsedDocxCache = { rawBuffer: arrayBuffer, normalizedBuffer: arrayBuffer, meta };
    return parsedDocxCache;
  }

  try {
    const zip = await window.JSZip.loadAsync(arrayBuffer);
    const docXmlFile = zip.file("word/document.xml");
    if (!docXmlFile) {
      parsedDocxCache = { rawBuffer: arrayBuffer, normalizedBuffer: arrayBuffer, meta };
      return parsedDocxCache;
    }

    const xmlText = await docXmlFile.async("string");
    const xmlDoc = new DOMParser().parseFromString(xmlText, "application/xml");
    const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    // Only base64-encode rels media if legacy VML <v:imagedata> tags are actually present
    const hasVmlImageData = getElementsByLocalName(xmlDoc, "imagedata").length > 0;
    const mediaMap = hasVmlImageData ? await buildMediaDataUrlMap(zip) : new Map();
    const tableStyleMap = await buildTableStyleBorderMap(zip);

    const sectPr = getFirstByLocalName(xmlDoc, "sectPr");
    if (sectPr) {
      const pgSz = getFirstDirectChildByLocalName(sectPr, "pgSz");
      if (pgSz) {
        const hTwips = parseFloat(getAttr(pgSz, "h") || "15840");
        if (hTwips > 0) meta.pageHeightPx = (hTwips * 96) / 1440;
      }
      if (getFirstDirectChildByLocalName(sectPr, "titlePg")) {
        meta.hasTitlePage = true;
      }
      const pgNumType = getFirstDirectChildByLocalName(sectPr, "pgNumType");
      if (pgNumType && getAttr(pgNumType, "start")) {
        const startVal = parseInt(getAttr(pgNumType, "start"), 10);
        if (!Number.isNaN(startVal)) meta.pgNumStart = startVal;
      }
    }

    meta.extractedTables = extractTableMetadataFromXml(xmlDoc, tableStyleMap);

    const shapeRes = replaceShapesAndVmlInXml(xmlDoc, mediaMap, "w2r");
    meta.extractedShapes = shapeRes.extractedShapes;
    let modified = shapeRes.modified;

    if (normalizeAnchoredDrawingsToInline(xmlDoc)) {
      modified = true;
    }

    const pbBeforeList = getElementsByLocalName(xmlDoc, "pageBreakBefore");
    pbBeforeList.forEach((pbBefore) => {
      if (getAttr(pbBefore, "val") === "0" || getAttr(pbBefore, "val") === "false") return;
      const pPr = pbBefore.parentNode;
      const p = pPr ? pPr.parentNode : null;
      if (!p || !p.parentNode) return;

      const brP = xmlDoc.createElementNS(W_NS, "w:p");
      const r = xmlDoc.createElementNS(W_NS, "w:r");
      const br = xmlDoc.createElementNS(W_NS, "w:br");
      br.setAttributeNS(W_NS, "w:type", "page");
      r.appendChild(br);
      brP.appendChild(r);
      p.parentNode.insertBefore(brP, p);
      modified = true;
    });

    let normalizedBuffer = arrayBuffer;
    if (modified) {
      zip.file("word/document.xml", new XMLSerializer().serializeToString(xmlDoc));
      normalizedBuffer = await zip.generateAsync({
        type: "arraybuffer",
        compression: "STORE"
      });
    }

    parsedDocxCache = { rawBuffer: arrayBuffer, normalizedBuffer, meta };
    return parsedDocxCache;
  } catch (err) {
    console.warn("DOCX pre-processing warning:", err);
    parsedDocxCache = { rawBuffer: arrayBuffer, normalizedBuffer: arrayBuffer, meta };
    return parsedDocxCache;
  }
}

function injectExtractedShapesIntoDom(rootEl, extractedShapes) {
  if (!extractedShapes || !extractedShapes.length) return;
  Array.from(rootEl.querySelectorAll("p")).forEach((p) => {
    const txt = p.textContent.trim();
    if (!txt.startsWith("__W2R_SHAPE_")) return;
    const match = txt.match(/^__W2R_SHAPE_(\d+)__$/);
    if (match) {
      const idx = parseInt(match[1], 10);
      const item = extractedShapes[idx];
      if (item && item.html) {
        const wrapper = rootEl.ownerDocument.createElement("div");
        wrapper.className = `word-shape-wrapper align-${item.align || "center"}`;
        wrapper.innerHTML = item.html;
        p.replaceWith(wrapper);
      }
    }
  });
}

function enhanceDocHtmlForReflow(doc, extractedShapes, extractedTables) {
  injectExtractedShapesIntoDom(doc.body, extractedShapes);

  const tables = Array.from(doc.querySelectorAll("table"));
  tables.forEach((table, tIdx) => {
    const meta = extractedTables[tIdx];
    if (meta) {
      if (meta.isBorderless) table.classList.add("word-table-borderless");
      else if (meta.isApaTable) table.classList.add("word-table-apa");

      if (meta.colPercents && meta.colPercents.length > 0) {
        if (meta.colPercents.length <= 3) {
          table.classList.add("word-table-compact");
        }
        const colgroup = doc.createElement("colgroup");
        meta.colPercents.forEach((pct) => {
          const col = doc.createElement("col");
          col.style.width = `${pct}%`;
          colgroup.appendChild(col);
        });
        table.insertBefore(colgroup, table.firstChild);
      }

      const trs = Array.from(table.querySelectorAll("tr"));
      trs.forEach((tr, rIdx) => {
        const rowMeta = meta.rows?.[rIdx];
        if (!rowMeta) return;
        const cells = Array.from(tr.children);
        cells.forEach((cell, cIdx) => {
          const cellMeta = rowMeta.cells?.[cIdx];
          if (!cellMeta) return;
          if (cellMeta.fill && cellMeta.fill !== "#ffffff" && cellMeta.fill !== "#FFFFFF") {
            cell.style.backgroundColor = cellMeta.fill;
          }
          if (cellMeta.vAlign) {
            cell.style.verticalAlign = cellMeta.vAlign === "center" ? "middle" : cellMeta.vAlign;
          }
          if (cellMeta.textAlign && cellMeta.textAlign !== "left") {
            cell.style.textAlign = cellMeta.textAlign;
          }
        });
      });
    }

    if (!table.parentElement || !table.parentElement.classList.contains("table-scroll-wrapper")) {
      const scrollWrap = doc.createElement("div");
      scrollWrap.className = "table-scroll-wrapper";
      table.parentNode.insertBefore(scrollWrap, table);
      scrollWrap.appendChild(table);
    }
  });
}

/* =========================================================
   STRICT WORD HEADING SPLITTER (HEADING 1, 2 & 3 ONLY)
   ========================================================= */
function isWordHeadingNode(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  if (tag === "H1" && el.classList.contains("word-heading-1")) return true;
  if (tag === "H2" && el.classList.contains("word-heading-2")) return true;
  if (tag === "H3" && el.classList.contains("word-heading-3")) return true;
  return false;
}

async function buildSectionsFromDocx(arrayBuffer) {
  const { normalizedBuffer, meta } = await getParsedDocxData(arrayBuffer);

  const options = {
    styleMap: [
      "p[style-name='Title'] => p.word-doc-title:fresh",
      "p[style-name='Subtitle'] => p.word-doc-subtitle:fresh",
      "p[style-name='Heading 1'] => h1.word-heading-1:fresh",
      "p[style-name='Heading 2'] => h2.word-heading-2:fresh",
      "p[style-name='Heading 3'] => h3.word-heading-3:fresh",
      "p[style-name='Heading 4'] => h4.word-subheading:fresh"
    ]
  };

  const result = await mammoth.convertToHtml({ arrayBuffer: normalizedBuffer }, options);
  const parser = new DOMParser();
  const doc = parser.parseFromString(result.value, "text/html");

  enhanceDocHtmlForReflow(doc, meta.extractedShapes, meta.extractedTables);

  sections = [];
  let current = {
    title: "Title Page",
    level: 1,
    nodes: []
  };

  let inReferences = false;

  Array.from(doc.body.children).forEach((el) => {
    if (isWordHeadingNode(el)) {
      if (current.nodes.length > 0 || sections.length > 0) {
        sections.push(current);
      }
      const tag = el.tagName.toUpperCase();
      const title = el.textContent.replace(/\s+/g, " ").trim() || "Untitled Section";
      inReferences = /^(references|bibliography)$/i.test(title);
      const level = tag === "H3" ? 3 : tag === "H2" ? 2 : 1;
      current = {
        title,
        level,
        nodes: [el.outerHTML]
      };
    } else {
      if (inReferences && el.tagName.toUpperCase() === "P" && el.textContent.trim().length > 0) {
        el.classList.add("apa-reference");
      }
      current.nodes.push(el.outerHTML);
    }
  });

  if (current.nodes.length > 0 || sections.length === 0) {
    sections.push(current);
  }

  currentSectionIndex = 0;
  applyIncomingSectionFromUrl();
  renderNavigationUI();
}

function applyIncomingSectionFromUrl() {
  const target = new URLSearchParams(window.location.search).get("section");
  if (!target) return;
  const idx = sections.findIndex(
    (s) => s.title.trim().toLowerCase() === target.trim().toLowerCase()
  );
  if (idx !== -1) {
    currentSectionIndex = idx;
  }
}

/* =========================================================
   RENDER TOC DRAWER & HORIZONTAL SECTION STRIP
   ========================================================= */
function renderNavigationUI() {
  tocList.innerHTML = "";
  sectionStrip.innerHTML = "";

  sections.forEach((sec, idx) => {
    const li = document.createElement("li");
    const tocBtn = document.createElement("button");
    tocBtn.type = "button";
    tocBtn.className = `toc-item-btn lvl-${sec.level} ${idx === currentSectionIndex ? "active" : ""}`;
    tocBtn.textContent = sec.title;
    tocBtn.addEventListener("click", () => {
      goToSection(idx);
      closeTocDrawer();
    });
    li.appendChild(tocBtn);
    tocList.appendChild(li);

    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `strip-pill ${idx === currentSectionIndex ? "active" : ""}`;
    pill.textContent = sec.title;
    pill.addEventListener("click", () => goToSection(idx));
    sectionStrip.appendChild(pill);
  });

  const activePill = sectionStrip.querySelector(".strip-pill.active");
  if (activePill) {
    activePill.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }
}

function goToSection(index) {
  if (index < 0 || index >= sections.length) return;
  currentSectionIndex = index;
  renderNavigationUI();

  const sec = sections[currentSectionIndex];
  updateNotesLinkSection(sec.title);

  if (activeRenderMode === "word") {
    scrollToSectionInWordView(sec.title);
  } else {
    renderReflowSection();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

/* =========================================================
   MODE A: REFLOW SECTION RENDERING
   ========================================================= */
function renderReflowSection() {
  if (!sections.length) return;
  const sec = sections[currentSectionIndex] || sections[0];
  updateNotesLinkSection(sec.title);

  sectionProgress.textContent = `Section ${currentSectionIndex + 1} of ${sections.length}`;
  reflowContent.innerHTML = sec.nodes.join("");

  const atStart = currentSectionIndex === 0;
  const atEnd = currentSectionIndex >= sections.length - 1;
  prevSectionBtn.disabled = atStart;
  bottomPrevBtn.disabled = atStart;
  nextSectionBtn.disabled = atEnd;
  bottomNextBtn.disabled = atEnd;
}

prevSectionBtn.addEventListener("click", () => goToSection(currentSectionIndex - 1));
bottomPrevBtn.addEventListener("click", () => goToSection(currentSectionIndex - 1));
nextSectionBtn.addEventListener("click", () => goToSection(currentSectionIndex + 1));
bottomNextBtn.addEventListener("click", () => goToSection(currentSectionIndex + 1));

// Touch swipe navigation on mobile reflow view
let touchStartX = 0;
let touchStartY = 0;
reflowReaderView.addEventListener(
  "touchstart",
  (e) => {
    touchStartX = e.changedTouches[0].screenX;
    touchStartY = e.changedTouches[0].screenY;
  },
  { passive: true }
);

reflowReaderView.addEventListener(
  "touchend",
  (e) => {
    if (activeRenderMode !== "reflow") return;
    const dx = e.changedTouches[0].screenX - touchStartX;
    const dy = e.changedTouches[0].screenY - touchStartY;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) goToSection(currentSectionIndex + 1);
      else goToSection(currentSectionIndex - 1);
    }
  },
  { passive: true }
);

/* =========================================================
   MODE B: PAGE-BY-PAGE WORD FORMAT (DOCX-PREVIEW + PAGINATOR)
   ========================================================= */
function enhanceWordPreviewDom(container, meta) {
  injectExtractedShapesIntoDom(container, meta.extractedShapes);

  Array.from(container.querySelectorAll("section.docx img, section.docx svg")).forEach(
    (mediaEl) => {
      const parentP = mediaEl.closest("p");
      if (parentP) {
        parentP.classList.add("w2r-media-paragraph");
      }
    }
  );

  const tables = Array.from(container.querySelectorAll("section.docx table"));
  tables.forEach((table, tIdx) => {
    const tMeta = meta.extractedTables?.[tIdx];
    if (!tMeta) return;

    if (tMeta.isGridTable) {
      table.classList.add("w2r-word-grid-table");
    } else if (tMeta.isApaTable) {
      table.classList.add("w2r-word-apa-table");
    }

    if (tMeta.colPercents && tMeta.colPercents.length > 0 && !table.querySelector("colgroup")) {
      const colgroup = document.createElement("colgroup");
      tMeta.colPercents.forEach((pct) => {
        const col = document.createElement("col");
        col.style.width = `${pct}%`;
        colgroup.appendChild(col);
      });
      table.insertBefore(colgroup, table.firstChild);
    }

    const trs = Array.from(
      table.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tr")
    );
    trs.forEach((tr, rIdx) => {
      const rowMeta = tMeta.rows?.[rIdx];
      if (!rowMeta) return;
      const cells = Array.from(tr.children);
      cells.forEach((cell, cIdx) => {
        const cellMeta = rowMeta.cells?.[cIdx];
        if (!cellMeta) return;
        if (cellMeta.fill && cellMeta.fill !== "#ffffff" && cellMeta.fill !== "#FFFFFF") {
          cell.style.backgroundColor = cellMeta.fill;
        }
        if (cellMeta.vAlign) {
          cell.style.verticalAlign = cellMeta.vAlign === "center" ? "middle" : cellMeta.vAlign;
        }
      });
    });
  });
}

async function waitForRenderedImages(container, timeoutMs = 1500) {
  const imgs = Array.from(container.querySelectorAll("img"));
  if (!imgs.length) return;

  // Do not let one slow figure block the entire page render. docx-preview
  // gives images explicit dimensions, so pagination can safely continue.
  await Promise.race([
    Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          img.addEventListener("load", resolve, { once: true });
          img.addEventListener("error", resolve, { once: true });
        });
      })
    ),
    new Promise((resolve) => setTimeout(resolve, timeoutMs))
  ]);
}

function isStandalonePageNumberNode(el) {
  if (!el || el.tagName !== "P") return false;
  const txt = el.textContent.replace(/\s+/g, " ").trim();
  if (!txt || txt.length > 20) return false;
  return /^(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?$/i.test(txt);
}

function getDirectTableRows(tableEl) {
  return Array.from(
    tableEl.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tr")
  );
}

function splitTableAcrossPages(tableEl, initialRemainingHeight, fullPageUsableHeight) {
  const rows = getDirectTableRows(tableEl);
  if (rows.length <= 2) return null;

  const rowHeights = rows.map((r) => Math.max(20, r.getBoundingClientRect().height || 26));
  const headerRow = rows[0];
  const headerH = rowHeights[0];

  if (headerH + rowHeights[1] > initialRemainingHeight) {
    return null;
  }

  const slices = [];
  let currentSlice = [headerRow];
  let accH = headerH;
  let limitH = initialRemainingHeight;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rH = rowHeights[i];

    if (accH + rH <= limitH || currentSlice.length === 1) {
      currentSlice.push(r);
      accH += rH;
    } else {
      slices.push({ rows: currentSlice, height: accH });
      currentSlice = [headerRow, r];
      accH = headerH + rH;
      limitH = fullPageUsableHeight;
    }
  }

  if (currentSlice.length > 0) {
    slices.push({ rows: currentSlice, height: accH });
  }

  if (slices.length <= 1) return null;

  const colgroup = tableEl.querySelector(":scope > colgroup");
  const origTbody = tableEl.querySelector(":scope > tbody");

  return slices.map((slice) => {
    const clonedTable = tableEl.cloneNode(false);
    if (colgroup) clonedTable.appendChild(colgroup.cloneNode(true));
    const tbody = origTbody ? origTbody.cloneNode(false) : document.createElement("tbody");
    slice.rows.forEach((tr) => tbody.appendChild(tr.cloneNode(true)));
    clonedTable.appendChild(tbody);
    return { tableEl: clonedTable, height: slice.height };
  });
}

function paginateWordSections(container, docMeta) {
  const wrapper = container.querySelector(".docx-wrapper");
  if (!wrapper) return;

  const originalSections = Array.from(wrapper.querySelectorAll(":scope > section.docx"));
  const plans = [];

  // Read phase: measure every section before mutating any of them. Interleaving
  // reads and writes forces a full document reflow per section, which is very
  // noticeable once shapes/tables make each page expensive to lay out.
  originalSections.forEach((sec) => {
    const computed = getComputedStyle(sec);
    const minH = parseFloat(computed.minHeight);
    const targetPageHeight = !Number.isNaN(minH) && minH > 200 ? minH : docMeta.pageHeightPx;

    const padTop = parseFloat(computed.paddingTop) || 0;
    const padBottom = parseFloat(computed.paddingBottom) || 0;
    const headerEl = sec.querySelector(":scope > header");
    const footerEl = sec.querySelector(":scope > footer");
    const articleEls = Array.from(sec.querySelectorAll(":scope > article"));
    const articleEl = articleEls[0] || sec;

    // docx-preview creates an extra <article> for a continuous section break.
    // Treat all of its articles as one stream so the following content (often
    // a table) is paginated with the rest instead of forming one very tall page.
    const children =
      articleEls.length > 1
        ? articleEls.flatMap((article) => Array.from(article.children))
        : Array.from(articleEl.children);

    const headerH = headerEl ? headerEl.getBoundingClientRect().height : 0;
    const footerH = footerEl ? footerEl.getBoundingClientRect().height : 0;
    const usableHeight = Math.max(
      180,
      targetPageHeight - padTop - padBottom - headerH - footerH - 8
    );

    const hasOverflow = sec.scrollHeight > targetPageHeight + 10;
    const hasStandalonePageNumBreak = children.some(
      (ch, i) => i > 0 && isStandalonePageNumberNode(ch)
    );

    if (!hasOverflow && !hasStandalonePageNumBreak) {
      plans.push({ sec, targetPageHeight, split: false });
      return;
    }

    const measuredChildren = children.map((child) => {
      const childStyle = getComputedStyle(child);
      const marginTop = parseFloat(childStyle.marginTop) || 0;
      const marginBottom = parseFloat(childStyle.marginBottom) || 0;
      return {
        node: child,
        totalH: child.getBoundingClientRect().height + marginTop + marginBottom,
        isPageNumMarker: isStandalonePageNumberNode(child)
      };
    });

    const pageBuckets = [[]];
    let currentHeight = 0;

    for (let i = 0; i < measuredChildren.length; i++) {
      const { node: child, totalH: childTotalH, isPageNumMarker } = measuredChildren[i];

      if (i > 0 && isPageNumMarker && pageBuckets[pageBuckets.length - 1].length > 0) {
        pageBuckets.push([child]);
        currentHeight = childTotalH;
        continue;
      }

      if (
        currentHeight + childTotalH > usableHeight &&
        pageBuckets[pageBuckets.length - 1].length > 0
      ) {
        if (child.tagName === "TABLE") {
          const tableSlices = splitTableAcrossPages(
            child,
            usableHeight - currentHeight,
            usableHeight
          );
          if (tableSlices && tableSlices.length > 1) {
            pageBuckets[pageBuckets.length - 1].push(tableSlices[0].tableEl);
            for (let s = 1; s < tableSlices.length; s++) {
              pageBuckets.push([tableSlices[s].tableEl]);
              currentHeight = tableSlices[s].height;
            }
            continue;
          }
        }

        pageBuckets.push([child]);
        currentHeight = childTotalH;
      } else {
        pageBuckets[pageBuckets.length - 1].push(child);
        currentHeight += childTotalH;
      }
    }

    if (pageBuckets.length <= 1) {
      plans.push({ sec, targetPageHeight, split: false });
      return;
    }

    plans.push({ sec, targetPageHeight, split: true, headerEl, footerEl, articleEl, pageBuckets });
  });

  // Write phase: apply the measured plans without any layout reads in between.
  plans.forEach((plan) => {
    const { sec, targetPageHeight } = plan;
    if (!plan.split) {
      sec.style.height = `${targetPageHeight}px`;
      return;
    }

    const { headerEl, footerEl, articleEl, pageBuckets } = plan;
    const fragment = document.createDocumentFragment();
    pageBuckets.forEach((bucketNodes) => {
      const newSec = sec.cloneNode(false);
      newSec.style.height = `${targetPageHeight}px`;
      newSec.style.minHeight = `${targetPageHeight}px`;

      if (headerEl) newSec.appendChild(headerEl.cloneNode(true));

      if (articleEl !== sec) {
        const newArticle = articleEl.cloneNode(false);
        bucketNodes.forEach((node) => newArticle.appendChild(node));
        newSec.appendChild(newArticle);
      } else {
        bucketNodes.forEach((node) => newSec.appendChild(node));
      }

      if (footerEl) newSec.appendChild(footerEl.cloneNode(true));
      fragment.appendChild(newSec);
    });

    sec.replaceWith(fragment);
  });

  // Sync / fallback page numbers & enable content-visibility on finalized pages
  const allPages = Array.from(wrapper.querySelectorAll(":scope > section.docx"));
  const totalPages = allPages.length;

  allPages.forEach((pageEl, pageIdx) => {
    pageEl.classList.add("w2r-paginated-page");
    const logicalPageNum = docMeta.pgNumStart + pageIdx;
    const footer = pageEl.querySelector(":scope > footer");
    if (footer) {
      const walker = document.createTreeWalker(footer, NodeFilter.SHOW_TEXT, null);
      let tNode;
      while ((tNode = walker.nextNode())) {
        const trimmed = tNode.nodeValue.trim();
        if (/^\d+$/.test(trimmed)) {
          tNode.nodeValue = tNode.nodeValue.replace(trimmed, String(logicalPageNum));
        }
      }
    }

    const badge = document.createElement("span");
    badge.className = "word-page-badge";
    badge.textContent = `Page ${pageIdx + 1} of ${totalPages}`;
    pageEl.appendChild(badge);
  });
}

async function ensureWordPagesRendered() {
  if (wordRendered || !rawDocxBuffer) return;

  wordPageInfo.textContent = "Rendering Word pages...";
  wordPreviewContainer.innerHTML = "";

  if (!window.docx || !window.docx.renderAsync) {
    wordPreviewContainer.innerHTML =
      "<p style='padding:2rem;'>docx-preview library failed to load. Check your network connection.</p>";
    return;
  }

  const { normalizedBuffer, meta } = await getParsedDocxData(rawDocxBuffer);

  await window.docx.renderAsync(normalizedBuffer, wordPreviewContainer, null, {
    className: "docx",
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: true,
    ignoreLastRenderedPageBreak: false,
    experimental: false,
    trimXmlDeclaration: true,
    // Blob URLs avoid base64-encoding every embedded figure into the DOM,
    // which keeps large image-heavy documents much lighter to render.
    useBase64URL: false,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true
  });

  enhanceWordPreviewDom(wordPreviewContainer, meta);
  await waitForRenderedImages(wordPreviewContainer);
  paginateWordSections(wordPreviewContainer, meta);

  wordRendered = true;
  const pageCount = wordPreviewContainer.querySelectorAll("section.docx").length;
  wordPageInfo.textContent = `Word Page Layout (${pageCount} ${
    pageCount === 1 ? "page" : "pages"
  })`;
  fitWordPagesToViewport();
}

function fitWordPagesToViewport() {
  const firstPage = wordPreviewContainer.querySelector("section.docx");
  if (!firstPage) return;

  // Reset any previous scaling before measuring the natural page width.
  wordPreviewContainer.style.transform = "none";
  wordPreviewContainer.style.zoom = "";
  wordPreviewContainer.style.height = "auto";
  wordPreviewContainer.style.marginBottom = "0px";

  const pageWidth = firstPage.offsetWidth || 816;
  const availableWidth = Math.max(280, wordViewport.clientWidth - 24);

  let scale = 1;
  if (wordZoomMode === "fit") {
    scale = Math.min(1, availableWidth / pageWidth);
    wordZoomLabel.textContent = scale < 0.99 ? `${Math.round(scale * 100)}%` : "100%";
  } else {
    scale = wordManualScale;
    wordZoomLabel.textContent = `${Math.round(scale * 100)}%`;
  }

  // A sub-pixel difference is not worth scaling for. Manual zoom above 100%
  // must still be applied, so compare against 1 instead of using >=.
  wordCurrentScale = scale;
  if (Math.abs(scale - 1) < 0.005) return;

  if (typeof CSS !== "undefined" && CSS.supports && CSS.supports("zoom", "0.9")) {
    // `zoom` reflows the pages at the scaled size. Unlike transform: scale()
    // on the wrapper it does not force the browser to keep one giant
    // composited layer for the whole 60+ page document, which is what made
    // scrolling through shapes/figures/tables stutter.
    wordPreviewContainer.style.zoom = String(scale);
  } else {
    const unscaledHeight = wordPreviewContainer.scrollHeight;
    wordPreviewContainer.style.transform = `scale(${scale})`;
    wordPreviewContainer.style.marginBottom = `${unscaledHeight * scale - unscaledHeight}px`;
  }
}

wordZoomOutBtn.addEventListener("click", () => {
  // Start stepping from the current fit scale so the first click does not
  // jump back to 100% on a narrow screen.
  if (wordZoomMode === "fit") wordManualScale = wordCurrentScale;
  wordZoomMode = "manual";
  wordManualScale = Math.max(0.4, Number((wordManualScale - 0.1).toFixed(2)));
  fitWordPagesToViewport();
});

wordZoomInBtn.addEventListener("click", () => {
  if (wordZoomMode === "fit") wordManualScale = wordCurrentScale;
  wordZoomMode = "manual";
  wordManualScale = Math.min(1.6, Number((wordManualScale + 0.1).toFixed(2)));
  fitWordPagesToViewport();
});

wordZoomFitBtn.addEventListener("click", () => {
  wordZoomMode = "fit";
  wordManualScale = 1;
  fitWordPagesToViewport();
});

function scrollToSectionInWordView(sectionTitle) {
  if (!sectionTitle) return;
  if (sectionTitle === "Title Page" || sectionTitle === "Document Start") {
    const firstPage = wordPreviewContainer.querySelector("section.docx");
    if (firstPage) firstPage.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  const normalizedTarget = sectionTitle.replace(/\s+/g, " ").trim().toLowerCase();
  const candidates = Array.from(wordPreviewContainer.querySelectorAll("h1, h2, h3, h4, p"));
  const match = candidates.find((el) => {
    const txt = el.textContent.replace(/\s+/g, " ").trim().toLowerCase();
    return txt === normalizedTarget || (txt.length > 0 && txt.startsWith(normalizedTarget));
  });

  if (match) {
    match.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

/* =========================================================
   IN-DOCUMENT SEARCH (WORKS IN BOTH MODES)
   ========================================================= */
searchToggleBtn.addEventListener("click", () => {
  searchBar.classList.toggle("hidden");
  if (!searchBar.classList.contains("hidden")) {
    searchInput.focus();
  } else {
    clearSearchHighlights();
  }
});

searchCloseBtn.addEventListener("click", () => {
  searchBar.classList.add("hidden");
  searchInput.value = "";
  clearSearchHighlights();
});

function clearSearchHighlights() {
  searchMatches = [];
  currentMatchIndex = -1;
  searchMatchCount.textContent = "0 matches";

  document.querySelectorAll("mark.search-hit").forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent), mark);
    parent.normalize();
  });
}

function performSearch(query) {
  clearSearchHighlights();
  if (!query) return;

  const root = activeRenderMode === "word" ? wordPreviewContainer : reflowContent;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    if (node.nodeValue && node.nodeValue.trim().length > 0) {
      textNodes.push(node);
    }
  }

  const lowerQuery = query.toLowerCase();
  textNodes.forEach((textNode) => {
    const text = textNode.nodeValue;
    const lowerText = text.toLowerCase();
    let idx = lowerText.indexOf(lowerQuery);
    if (idx === -1) return;

    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    while (idx !== -1) {
      frag.appendChild(document.createTextNode(text.slice(lastIdx, idx)));
      const mark = document.createElement("mark");
      mark.className = "search-hit";
      mark.textContent = text.slice(idx, idx + query.length);
      frag.appendChild(mark);
      searchMatches.push(mark);

      lastIdx = idx + query.length;
      idx = lowerText.indexOf(lowerQuery, lastIdx);
    }
    frag.appendChild(document.createTextNode(text.slice(lastIdx)));
    textNode.parentNode.replaceChild(frag, textNode);
  });

  if (searchMatches.length > 0) {
    currentMatchIndex = 0;
    highlightCurrentMatch();
  } else {
    searchMatchCount.textContent = "0 matches";
  }
}

function highlightCurrentMatch() {
  searchMatches.forEach((m, i) => m.classList.toggle("current", i === currentMatchIndex));
  const active = searchMatches[currentMatchIndex];
  if (active) {
    searchMatchCount.textContent = `${currentMatchIndex + 1} of ${searchMatches.length}`;
    active.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

searchInput.addEventListener("input", () => performSearch(searchInput.value.trim()));
searchNextBtn.addEventListener("click", () => {
  if (!searchMatches.length) return;
  currentMatchIndex = (currentMatchIndex + 1) % searchMatches.length;
  highlightCurrentMatch();
});
searchPrevBtn.addEventListener("click", () => {
  if (!searchMatches.length) return;
  currentMatchIndex = (currentMatchIndex - 1 + searchMatches.length) % searchMatches.length;
  highlightCurrentMatch();
});

/* =========================================================
   LOAD DOCUMENT (LOCAL LIVE SERVER FIRST, THEN GITHUB)
   ========================================================= */
let loadedDocxSha = "";
let loadedDocxAt = 0;
let loadedDocxSourceLabel = "Synced with GitHub";
let docxSyncTimer = null;
let docxCheckInFlight = false;
let lastDocxCheckAt = 0;

const DOCX_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const DOCX_CHECK_THROTTLE_MS = 60 * 1000;

function formatRelativeTime(ts) {
  if (!ts) return "just now";
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins === 1) return "1 min ago";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs === 1) return "1 hr ago";
  if (hrs < 24) return `${hrs} hrs ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

function refreshSyncStatus() {
  if (!syncStatus) return;
  const shortSha = loadedDocxSha ? loadedDocxSha.slice(0, 7) : "";
  const rel = formatRelativeTime(loadedDocxAt);
  syncStatus.textContent = shortSha
    ? `${loadedDocxSourceLabel} · ${shortSha} · ${rel}`
    : `${loadedDocxSourceLabel} · ${rel}`;
  syncStatus.title = loadedDocxSha
    ? `Manuscript commit ${loadedDocxSha} — checked ${new Date(loadedDocxAt).toLocaleString()}`
    : "";
}

async function processDocxArrayBuffer(buffer, sourceLabel, options = {}) {
  const previousTitle =
    options.preserveSection && sections[currentSectionIndex]
      ? sections[currentSectionIndex].title
      : "";

  rawDocxBuffer = buffer;
  parsedDocxCache = null;
  wordRendered = false;

  await buildSectionsFromDocx(buffer);

  if (previousTitle) {
    const idx = sections.findIndex(
      (s) => s.title.trim().toLowerCase() === previousTitle.trim().toLowerCase()
    );
    if (idx !== -1) currentSectionIndex = idx;
  }

  loadedDocxSha = options.sha || "";
  loadedDocxAt = Date.now();
  loadedDocxSourceLabel = sourceLabel;

  loaderBanner.classList.add("hidden");
  refreshSyncStatus();
  syncModeButtons();
  await applyResolvedViewMode();
}

async function tryFetchLocalDocx() {
  for (const path of LOCAL_DOCX_CANDIDATES) {
    try {
      const res = await fetch(path, { cache: "no-store" });
      if (res.ok) {
        return { buffer: await res.arrayBuffer(), label: `Local (${path.replace("./", "")})` };
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

// GitHub's raw CDN caches files for ~5 minutes and ignores query-string cache
// busters, so a freshly pushed docs/main.docx can keep serving the old copy.
// Pin the download to the latest commit SHA (its CDN key changes on every push),
// with the GitHub contents API as a fresh-content fallback.
async function getLatestDocxCommitSha() {
  try {
    const commitRes = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits?path=${encodeURIComponent(
        DOCX_PATH
      )}&sha=${encodeURIComponent(REPO_BRANCH)}&per_page=1`,
      { headers: { Accept: "application/vnd.github+json" }, cache: "no-store" }
    );
    if (!commitRes.ok) return "";
    const commits = await commitRes.json();
    return Array.isArray(commits) && commits[0] ? commits[0].sha : "";
  } catch {
    return "";
  }
}

async function fetchDocxAtCommit(sha) {
  const res = await fetch(
    `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${sha}/${DOCX_PATH}`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.arrayBuffer();
}

async function fetchLatestDocx(knownSha = "") {
  const sha = knownSha || (await getLatestDocxCommitSha());

  if (sha) {
    try {
      return { buffer: await fetchDocxAtCommit(sha), sha };
    } catch {
      // Fall through to the contents API below.
    }
  }

  try {
    const apiRes = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${DOCX_PATH}?ref=${encodeURIComponent(
        REPO_BRANCH
      )}`,
      { headers: { Accept: "application/vnd.github.raw" }, cache: "no-store" }
    );
    if (apiRes.ok) return { buffer: await apiRes.arrayBuffer(), sha };
  } catch {
    // Fall through to the branch URL below.
  }

  const fallbackRes = await fetch(`${REMOTE_DOCX_URL}?t=${Date.now()}`, { cache: "no-store" });
  if (!fallbackRes.ok) throw new Error(`HTTP ${fallbackRes.status}`);
  return { buffer: await fallbackRes.arrayBuffer(), sha };
}

async function loadManuscript(options = {}) {
  const isBackground = Boolean(options.background);

  if (!isBackground) {
    loaderBanner.classList.remove("hidden");
    syncStatus.textContent = "Loading...";
  }

  if (IS_LOCAL_DEV) {
    loaderMessage.innerHTML = "Loading local <code>docs/main.docx</code>...";
    const localHit = await tryFetchLocalDocx();
    if (localHit) {
      await processDocxArrayBuffer(localHit.buffer, localHit.label, options);
      return;
    }
  }

  if (!isBackground) {
    loaderMessage.innerHTML = "Fetching latest <code>docs/main.docx</code> from GitHub...";
    syncStatus.textContent = "Syncing...";
  }

  try {
    const { buffer, sha } = await fetchLatestDocx(options.knownSha);
    await processDocxArrayBuffer(buffer, "Synced with GitHub", { ...options, sha });
  } catch (err) {
    syncStatus.textContent = "Offline";
    if (!isBackground) {
      loaderMessage.innerHTML = `Could not fetch <code>docs/main.docx</code> (${err.message}). Click <strong>.docx</strong> in the top bar to open a local file.`;
    }
    throw err;
  }
}

async function checkForDocxUpdate() {
  if (IS_LOCAL_DEV || docxCheckInFlight) return;

  const now = Date.now();
  if (now - lastDocxCheckAt < DOCX_CHECK_THROTTLE_MS) return;
  lastDocxCheckAt = now;

  docxCheckInFlight = true;
  try {
    if (!rawDocxBuffer) {
      await loadManuscript({ background: true });
      return;
    }

    const sha = await getLatestDocxCommitSha();
    if (!sha || sha === loadedDocxSha) return;

    loadedDocxSourceLabel = "Updating manuscript";
    refreshSyncStatus();
    await loadManuscript({ background: true, preserveSection: true, knownSha: sha });
  } catch (err) {
    console.warn("Manuscript auto-sync check failed:", err);
  } finally {
    docxCheckInFlight = false;
  }
}

function startDocxAutoSync() {
  if (IS_LOCAL_DEV) return;

  if (docxSyncTimer) clearInterval(docxSyncTimer);
  docxSyncTimer = setInterval(checkForDocxUpdate, DOCX_SYNC_INTERVAL_MS);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkForDocxUpdate();
  });
  window.addEventListener("focus", checkForDocxUpdate);
  window.addEventListener("online", checkForDocxUpdate);
}

reloadBtn.addEventListener("click", () => loadManuscript({ preserveSection: true }));

localFileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  loaderBanner.classList.remove("hidden");
  loaderMessage.textContent = `Loading ${file.name}...`;
  const buffer = await file.arrayBuffer();
  await processDocxArrayBuffer(buffer, `Local: ${file.name}`);
});

// Boot
syncModeButtons();
loadManuscript()
  .catch(() => {})
  .finally(startDocxAutoSync);
syncNotesBadge();
setInterval(refreshSyncStatus, 60 * 1000);
