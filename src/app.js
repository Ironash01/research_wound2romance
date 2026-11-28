/* =========================================================
   Wound2Romance Live Research Reader — Core Logic
   Fetches docs/main.docx from GitHub on the fly:
   - Mobile View: Reflowable sectioned reader via Mammoth.js
     (Splits strictly on Word Heading 1 and Heading 2 styles)
   - Word Format: Faithful Word layout & styling via docx-preview
     (Automatically active on tablet & desktop viewports >= 768px)
   ========================================================= */

(() => {
  "use strict";

  const TABLET_BREAKPOINT_PX = 768;

  const DEFAULT_REPO = {
    owner: "Ironash01",
    repo: "research_wound2romance",
    branch: "main",
    path: "docs/main.docx",
    token: ""
  };

  const DEFAULT_PREFS = {
    formatMode: "auto", // "auto" | "mobile" | "word"
    wordZoom: "fit",    // "fit" | "1" | "1.15"
    theme: "light",
    font: "serif",
    size: "md",
    leading: "comfortable",
    viewMode: "all"
  };

  const NOTES_API_URLS = ["/api/notes", "/.netlify/functions/notes"];

  const STORAGE_KEYS = {
    repo: "w2r_repo_config_v1",
    prefs: "w2r_reader_prefs_v2",
    noteAuthor: "w2r_note_author_v1",
    notesFallback: "w2r_notes_local_fallback_v1"
  };

  const state = {
    repo: loadJson(STORAGE_KEYS.repo, DEFAULT_REPO),
    prefs: loadJson(STORAGE_KEYS.prefs, DEFAULT_PREFS),
    currentArrayBuffer: null,
    wordRenderedForBuffer: false,
    sections: [],
    activeSectionIndex: 0,
    searchMatches: [],
    currentMatchIdx: -1,
    observer: null,
    isLocalFile: false,
    notes: [],
    notesStorageMode: "connecting", // "connecting" | "netlify" | "local"
    notesScopeFilter: "all",        // "all" | "current"
    notesSearchQuery: "",
    editingNoteId: null,
    confirmDeleteNoteId: null
  };

  // DOM References
  const el = {
    html: document.documentElement,
    metaThemeColor: document.getElementById("metaThemeColor"),
    progressFill: document.getElementById("readingProgressFill"),
    sourceBadge: document.getElementById("sourceBadge"),
    statusDot: document.getElementById("statusDot"),
    statusLabel: document.getElementById("statusLabel"),
    syncStatusBtn: document.getElementById("syncStatusBtn"),
    refreshBtn: document.getElementById("refreshBtn"),
    refreshIcon: document.getElementById("refreshIcon"),
    toggleSearchBtn: document.getElementById("toggleSearchBtn"),
    searchBarContainer: document.getElementById("searchBarContainer"),
    searchInput: document.getElementById("searchInput"),
    searchCount: document.getElementById("searchCount"),
    prevMatchBtn: document.getElementById("prevMatchBtn"),
    nextMatchBtn: document.getElementById("nextMatchBtn"),
    closeSearchBtn: document.getElementById("closeSearchBtn"),
    sectionPillsTrack: document.getElementById("sectionPillsTrack"),
    loadingState: document.getElementById("loadingState"),
    errorState: document.getElementById("errorState"),
    errorTitle: document.getElementById("errorTitle"),
    errorMessage: document.getElementById("errorMessage"),
    retryFetchBtn: document.getElementById("retryFetchBtn"),
    errorOpenSettingsBtn: document.getElementById("errorOpenSettingsBtn"),
    errorFileInput: document.getElementById("errorFileInput"),
    documentContainer: document.getElementById("documentContainer"),
    metaSectionCount: document.getElementById("metaSectionCount"),
    metaWordCount: document.getElementById("metaWordCount"),
    metaReadTime: document.getElementById("metaReadTime"),
    formatModeSwitch: document.getElementById("formatModeSwitch"),
    mobileSubControls: document.getElementById("mobileSubControls"),
    wordZoomControls: document.getElementById("wordZoomControls"),
    modeAllBtn: document.getElementById("modeAllBtn"),
    modeFocusBtn: document.getElementById("modeFocusBtn"),
    sectionsMount: document.getElementById("sectionsMount"),
    wordFormatShell: document.getElementById("wordFormatShell"),
    wordZoomIndicator: document.getElementById("wordZoomIndicator"),
    wordCanvasViewport: document.getElementById("wordCanvasViewport"),
    wordRenderHost: document.getElementById("wordRenderHost"),
    focusNavBar: document.getElementById("focusNavBar"),
    focusPrevBtn: document.getElementById("focusPrevBtn"),
    focusNextBtn: document.getElementById("focusNextBtn"),
    focusPrevLabel: document.getElementById("focusPrevLabel"),
    focusNextLabel: document.getElementById("focusNextLabel"),
    backToTopBtn: document.getElementById("backToTopBtn"),
    drawerBackdrop: document.getElementById("drawerBackdrop"),
    tocDrawer: document.getElementById("tocDrawer"),
    openTocBtn: document.getElementById("openTocBtn"),
    closeTocBtn: document.getElementById("closeTocBtn"),
    tocSummaryText: document.getElementById("tocSummaryText"),
    tocFilterInput: document.getElementById("tocFilterInput"),
    tocList: document.getElementById("tocList"),
    settingsDrawer: document.getElementById("settingsDrawer"),
    openSettingsBtn: document.getElementById("openSettingsBtn"),
    closeSettingsBtn: document.getElementById("closeSettingsBtn"),
    settingsFormatSelector: document.getElementById("settingsFormatSelector"),
    themeSelector: document.getElementById("themeSelector"),
    fontSelector: document.getElementById("fontSelector"),
    sizeSelector: document.getElementById("sizeSelector"),
    leadingSelector: document.getElementById("leadingSelector"),
    repoOwnerInput: document.getElementById("repoOwnerInput"),
    repoNameInput: document.getElementById("repoNameInput"),
    repoBranchInput: document.getElementById("repoBranchInput"),
    repoPathInput: document.getElementById("repoPathInput"),
    githubTokenInput: document.getElementById("githubTokenInput"),
    saveRepoConfigBtn: document.getElementById("saveRepoConfigBtn"),
    resetRepoConfigBtn: document.getElementById("resetRepoConfigBtn"),
    settingsFileInput: document.getElementById("settingsFileInput"),
    commitInfoDetails: document.getElementById("commitInfoDetails"),
    openNotesBtn: document.getElementById("openNotesBtn"),
    notesCountBadge: document.getElementById("notesCountBadge"),
    notesDrawer: document.getElementById("notesDrawer"),
    closeNotesBtn: document.getElementById("closeNotesBtn"),
    refreshNotesBtn: document.getElementById("refreshNotesBtn"),
    refreshNotesIcon: document.getElementById("refreshNotesIcon"),
    notesDbStatusDot: document.getElementById("notesDbStatusDot"),
    notesDbStatusText: document.getElementById("notesDbStatusText"),
    noteAuthorInput: document.getElementById("noteAuthorInput"),
    noteForm: document.getElementById("noteForm"),
    noteSectionSelect: document.getElementById("noteSectionSelect"),
    noteTitleInput: document.getElementById("noteTitleInput"),
    noteContentInput: document.getElementById("noteContentInput"),
    noteComposerStatus: document.getElementById("noteComposerStatus"),
    submitNoteBtn: document.getElementById("submitNoteBtn"),
    notesSearchInput: document.getElementById("notesSearchInput"),
    notesScopeSwitch: document.getElementById("notesScopeSwitch"),
    notesList: document.getElementById("notesList")
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
    } catch {
      return { ...fallback };
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota issues
    }
  }

  /* ---------------------------------------------------------
     Effective Layout Resolution (Auto = Word on Tablet/Desktop)
     --------------------------------------------------------- */
  function getEffectiveLayout() {
    const mode = state.prefs.formatMode || "auto";
    if (mode === "word" || mode === "mobile") return mode;
    return window.innerWidth >= TABLET_BREAKPOINT_PX ? "word" : "mobile";
  }

  /* ---------------------------------------------------------
     Preferences & UI Controls
     --------------------------------------------------------- */
  function applyPreferences() {
    const { formatMode, wordZoom, theme, font, size, leading, viewMode } = state.prefs;
    const effectiveLayout = getEffectiveLayout();

    el.html.setAttribute("data-theme", theme);
    el.html.setAttribute("data-font", font);
    el.html.setAttribute("data-size", size);
    el.html.setAttribute("data-leading", leading);
    el.html.setAttribute("data-layout", effectiveLayout);

    const themeColors = { light: "#ffffff", sepia: "#fbf6e9", dark: "#161b22" };
    if (el.metaThemeColor) {
      el.metaThemeColor.setAttribute("content", themeColors[theme] || "#ffffff");
    }

    // Sync Format Mode Buttons (Banner + Settings Drawer)
    el.formatModeSwitch.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.formatVal === formatMode);
    });
    syncSegmentedButtons(el.settingsFormatSelector, "formatVal", formatMode);

    // Sync Word Zoom Buttons
    el.wordZoomControls.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.zoomVal === String(wordZoom));
    });

    syncSegmentedButtons(el.themeSelector, "themeVal", theme);
    syncSegmentedButtons(el.fontSelector, "fontVal", font);
    syncSegmentedButtons(el.sizeSelector, "sizeVal", size);
    syncSegmentedButtons(el.leadingSelector, "leadingVal", leading);

    el.modeAllBtn.classList.toggle("active", viewMode === "all");
    el.modeFocusBtn.classList.toggle("active", viewMode === "focus");

    // Toggle visibility between Mobile View & Word Format containers
    const isWord = effectiveLayout === "word";
    el.mobileSubControls.classList.toggle("hidden", isWord);
    el.wordZoomControls.classList.toggle("hidden", !isWord);
    el.sectionsMount.classList.toggle("hidden", isWord);
    el.wordFormatShell.classList.toggle("hidden", !isWord);

    if (isWord) {
      el.focusNavBar.classList.add("hidden");
    } else {
      el.focusNavBar.classList.toggle("hidden", viewMode !== "focus");
    }
  }

  function syncSegmentedButtons(container, dataKey, activeVal) {
    if (!container) return;
    container.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset[dataKey] === activeVal);
    });
  }

  function populateRepoInputs() {
    el.repoOwnerInput.value = state.repo.owner;
    el.repoNameInput.value = state.repo.repo;
    el.repoBranchInput.value = state.repo.branch;
    el.repoPathInput.value = state.repo.path;
    el.githubTokenInput.value = state.repo.token || "";
  }

  /* ---------------------------------------------------------
     Drawers (TOC & Settings)
     --------------------------------------------------------- */
  function openDrawer(drawerEl) {
    closeAllDrawers();
    drawerEl.classList.add("open");
    drawerEl.setAttribute("aria-hidden", "false");
    el.drawerBackdrop.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeAllDrawers() {
    el.tocDrawer.classList.remove("open");
    el.tocDrawer.setAttribute("aria-hidden", "true");
    el.settingsDrawer.classList.remove("open");
    el.settingsDrawer.setAttribute("aria-hidden", "true");
    if (el.notesDrawer) {
      el.notesDrawer.classList.remove("open");
      el.notesDrawer.setAttribute("aria-hidden", "true");
    }
    if (el.openNotesBtn) {
      el.openNotesBtn.classList.remove("active");
    }
    el.drawerBackdrop.classList.add("hidden");
    document.body.style.overflow = "";
  }

  /* ---------------------------------------------------------
     GitHub Fetching & Commit Metadata
     --------------------------------------------------------- */
  function setSyncStatus(mode, text) {
    el.statusDot.className = "status-dot " + mode;
    el.statusLabel.textContent = text;
  }

  function formatRelativeTime(isoDateStr) {
    const date = new Date(isoDateStr);
    if (Number.isNaN(date.getTime())) return "";
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return `${diffDay}d ago`;
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  async function fetchCommitMetadata(owner, repo, branch, path, token) {
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(branch)}&per_page=1`;
    const headers = { Accept: "application/vnd.github+json" };
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const res = await fetch(apiUrl, { headers, cache: "no-store" });
      if (!res.ok) return null;
      const commits = await res.json();
      if (!Array.isArray(commits) || commits.length === 0) return null;

      const latest = commits[0];
      const sha = (latest.sha || "").slice(0, 7);
      const msg = (latest.commit?.message || "").split("\n")[0];
      const dateStr = latest.commit?.committer?.date || latest.commit?.author?.date || "";
      const author = latest.commit?.author?.name || latest.author?.login || "Author";
      return { sha, msg, dateStr, author };
    } catch {
      return null;
    }
  }

  async function fetchDocxArrayBuffer(owner, repo, branch, path, token) {
    const cleanPath = path.replace(/^\/+/, "");

    if (token) {
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${cleanPath}?ref=${encodeURIComponent(branch)}`;
      const res = await fetch(apiUrl, {
        headers: {
          Accept: "application/vnd.github.raw",
          Authorization: `Bearer ${token}`
        },
        cache: "no-store"
      });
      if (!res.ok) {
        throw new Error(`GitHub API returned ${res.status} (${res.statusText}). Verify your token, branch, and file path.`);
      }
      return await res.arrayBuffer();
    }

    const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${cleanPath}?t=${Date.now()}`;
    const rawRes = await fetch(rawUrl, { cache: "no-store" });
    if (rawRes.ok) {
      return await rawRes.arrayBuffer();
    }

    const apiFallbackUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${cleanPath}?ref=${encodeURIComponent(branch)}`;
    const apiRes = await fetch(apiFallbackUrl, {
      headers: { Accept: "application/vnd.github.raw" },
      cache: "no-store"
    });
    if (apiRes.ok) {
      return await apiRes.arrayBuffer();
    }

    if (rawRes.status === 404 || apiRes.status === 404) {
      throw new Error(`File "${cleanPath}" was not found on branch "${branch}" of ${owner}/${repo} (or the repository is private).`);
    }
    throw new Error(`Unable to fetch document (HTTP ${rawRes.status}). If this repository is private, add a GitHub token in Settings.`);
  }

  async function syncFromGitHub() {
    const { owner, repo, branch, path, token } = state.repo;
    state.isLocalFile = false;
    el.sourceBadge.textContent = "GitHub Live";

    el.refreshIcon.classList.add("spin");
    setSyncStatus("syncing", `Syncing ${path}...`);

    if (state.sections.length === 0) {
      el.loadingState.classList.remove("hidden");
      el.errorState.classList.add("hidden");
      el.documentContainer.classList.add("hidden");
    }

    try {
      const [arrayBuffer, commitMeta] = await Promise.all([
        fetchDocxArrayBuffer(owner, repo, branch, path, token),
        fetchCommitMetadata(owner, repo, branch, path, token)
      ]);

      await processDocxBuffer(arrayBuffer);

      if (commitMeta) {
        const rel = formatRelativeTime(commitMeta.dateStr);
        setSyncStatus("live", `${commitMeta.sha} • ${rel || "Latest"}`);
        el.commitInfoDetails.innerHTML = `
          <div><strong>Repo:</strong> ${escapeHtml(owner)}/${escapeHtml(repo)} (${escapeHtml(branch)})</div>
          <div><strong>File:</strong> <code>${escapeHtml(path)}</code></div>
          <div><strong>Commit:</strong> <code>${escapeHtml(commitMeta.sha)}</code> — ${escapeHtml(commitMeta.msg)}</div>
          <div><strong>Updated:</strong> ${escapeHtml(new Date(commitMeta.dateStr).toLocaleString())} (${escapeHtml(commitMeta.author)})</div>
        `;
      } else {
        setSyncStatus("live", `Synced ${path}`);
        el.commitInfoDetails.innerHTML = `
          <div><strong>Repo:</strong> ${escapeHtml(owner)}/${escapeHtml(repo)} (${escapeHtml(branch)})</div>
          <div><strong>File:</strong> <code>${escapeHtml(path)}</code></div>
          <div><strong>Status:</strong> Loaded latest file from GitHub.</div>
        `;
      }
    } catch (err) {
      console.error("Sync error:", err);
      setSyncStatus("error", "Sync failed");
      el.loadingState.classList.add("hidden");
      el.documentContainer.classList.add("hidden");
      el.errorState.classList.remove("hidden");
      el.errorTitle.textContent = "Could Not Load docs/main.docx";
      el.errorMessage.textContent = err.message || "Network or repository access error.";
    } finally {
      el.refreshIcon.classList.remove("spin");
    }
  }

  /* ---------------------------------------------------------
     Dual Pipeline: Strict Word Headings + Faithful Word Format
     --------------------------------------------------------- */
  function isWordHeadingNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    const tag = node.tagName.toLowerCase();

    // Keep Title-styled paragraphs inside the initial overview block rather than splitting
    if (node.classList.contains("doc-title")) return false;

    // Strictly split on Microsoft Word Heading 1 and Heading 2 styles only
    if (tag === "h1" || tag === "h2") {
      const txt = node.textContent.replace(/\s+/g, " ").trim();
      return txt.length > 0;
    }

    return false;
  }

  function buildSectionsFromHtml(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, "text/html");
    const bodyChildren = Array.from(doc.body.children);

    const sections = [];
    let currentSection = {
      id: "section-overview",
      title: "Title & Overview",
      nodes: []
    };

    bodyChildren.forEach((node) => {
      const text = node.textContent.replace(/\s+/g, " ").trim();
      const hasMedia = node.querySelector("img, table");
      if (!text && !hasMedia) return;

      if (isWordHeadingNode(node)) {
        if (currentSection.nodes.length > 0) {
          sections.push(currentSection);
        }
        const cleanTitle = text.replace(/\s+/g, " ").trim();
        const slug =
          "sec-" +
          (sections.length + 1) +
          "-" +
          cleanTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "")
            .slice(0, 40);

        currentSection = {
          id: slug || `sec-${sections.length + 1}`,
          title: cleanTitle,
          nodes: []
        };
      } else {
        currentSection.nodes.push(node.cloneNode(true));
      }
    });

    if (currentSection.nodes.length > 0) {
      sections.push(currentSection);
    }

    if (sections.length === 0 && bodyChildren.length > 0) {
      sections.push({
        id: "sec-1-document",
        title: "Full Manuscript",
        nodes: bodyChildren.map((n) => n.cloneNode(true))
      });
    }

    return sections.map((sec, idx) => {
      const container = document.createElement("div");
      sec.nodes.forEach((n) => {
        if (n.tagName && n.tagName.toLowerCase() === "table") {
          const wrap = document.createElement("div");
          wrap.className = "table-scroll-wrapper";
          wrap.appendChild(n);
          container.appendChild(wrap);
        } else {
          n.querySelectorAll("table").forEach((tbl) => {
            if (!tbl.parentElement.classList.contains("table-scroll-wrapper")) {
              const wrap = document.createElement("div");
              wrap.className = "table-scroll-wrapper";
              tbl.parentNode.insertBefore(wrap, tbl);
              wrap.appendChild(tbl);
            }
          });
          container.appendChild(n);
        }
      });

      const plainText = container.textContent.replace(/\s+/g, " ").trim();
      const words = plainText ? plainText.split(" ").length : 0;
      const readMinutes = Math.max(1, Math.round(words / 200));
      const isReferences = /^(references|bibliography|works cited)$/i.test(sec.title.trim());

      return {
        index: idx,
        id: sec.id,
        title: sec.title,
        html: container.innerHTML,
        words,
        readMinutes,
        isReferences
      };
    });
  }

  async function processDocxBuffer(arrayBuffer) {
    if (typeof window.mammoth === "undefined") {
      throw new Error("Document parser (Mammoth.js) failed to load. Check your internet connection and refresh.");
    }

    state.currentArrayBuffer = arrayBuffer;
    state.wordRenderedForBuffer = false;

    const preservedStyles = new Set([
      "Title",
      "Subtitle",
      "Heading 1",
      "Heading 2",
      "Heading 3",
      "Heading 4"
    ]);

    const transformParagraphIndent = window.mammoth.transforms
      ? window.mammoth.transforms.paragraph((paragraph) => {
          if (paragraph.styleName && preservedStyles.has(paragraph.styleName)) {
            return paragraph;
          }

          const indent = paragraph.indent || {};
          const hanging = parseInt(indent.hanging || "0", 10) || 0;
          const firstLine = parseInt(indent.firstLine || "0", 10) || 0;
          const start = parseInt(indent.start || indent.left || "0", 10) || 0;

          // Check if paragraph starts with a literal tab character
          let startsWithTab = false;
          if (Array.isArray(paragraph.children) && paragraph.children.length > 0) {
            const firstRun = paragraph.children[0];
            if (firstRun && Array.isArray(firstRun.children) && firstRun.children.length > 0) {
              const firstLeaf = firstRun.children[0];
              if (firstLeaf && firstLeaf.type === "tab") {
                startsWithTab = true;
              } else if (firstLeaf && typeof firstLeaf.value === "string" && /^	+/.test(firstLeaf.value)) {
                startsWithTab = true;
                firstLeaf.value = firstLeaf.value.replace(/^	+/, "");
              }
            }
          }

          let mappedStyle = paragraph.styleName;
          if (hanging >= 240) {
            mappedStyle = "W2RHanging";
          } else if ((firstLine >= 240 || startsWithTab) && start >= 360) {
            mappedStyle = "W2RLeftFirst";
          } else if (firstLine >= 240 || startsWithTab) {
            mappedStyle = "W2RFirstLine";
          } else if (start >= 720) {
            mappedStyle = "W2RLeft2";
          } else if (start >= 360) {
            mappedStyle = "W2RLeft1";
          }

          return mappedStyle !== paragraph.styleName
            ? { ...paragraph, styleName: mappedStyle }
            : paragraph;
        })
      : undefined;

    const options = {
      styleMap: [
        "p[style-name='Title'] => h1.doc-title:fresh",
        "p[style-name='Subtitle'] => p.doc-subtitle:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Heading 4'] => h4:fresh",
        "p[style-name='W2RFirstLine'] => p.w2r-indent-first:fresh",
        "p[style-name='W2RHanging'] => p.w2r-indent-hanging:fresh",
        "p[style-name='W2RLeft1'] => p.w2r-indent-left-1:fresh",
        "p[style-name='W2RLeft2'] => p.w2r-indent-left-2:fresh",
        "p[style-name='W2RLeftFirst'] => p.w2r-indent-left-first:fresh"
      ],
      ...(transformParagraphIndent ? { transformDocument: transformParagraphIndent } : {})
    };

    const result = await window.mammoth.convertToHtml({ arrayBuffer: arrayBuffer.slice(0) }, options);
    state.sections = buildSectionsFromHtml(result.value);
    state.activeSectionIndex = 0;

    renderNavigationAndDocument();

    el.loadingState.classList.add("hidden");
    el.errorState.classList.add("hidden");
    el.documentContainer.classList.remove("hidden");

    if (getEffectiveLayout() === "word") {
      await ensureWordFormatRendered();
    }

    if (el.searchInput.value.trim()) {
      runSearch(el.searchInput.value.trim());
    }
  }

  async function ensureWordFormatRendered() {
    if (!state.currentArrayBuffer) return;
    if (state.wordRenderedForBuffer) {
      applyWordCanvasZoom();
      return;
    }

    if (typeof window.docx === "undefined" || typeof window.docx.renderAsync !== "function") {
      el.wordRenderHost.innerHTML = `<div style="padding:2rem;text-align:center;color:var(--text-secondary);">Word layout renderer (docx-preview) could not load from CDN. Please check your connection or switch to Mobile View.</div>`;
      return;
    }

    el.wordRenderHost.innerHTML = `<div style="padding:2rem;text-align:center;color:var(--text-secondary);">Rendering original Word formatting...</div>`;

    try {
      await window.docx.renderAsync(
        state.currentArrayBuffer.slice(0),
        el.wordRenderHost,
        null,
        {
          className: "docx",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          experimental: true,
          trimXmlDeclaration: true,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true
        }
      );

      cleanupWordPagesAndIndents();
      state.wordRenderedForBuffer = true;
      tagWordSectionAnchors();
      applyWordCanvasZoom();
      setupWordScrollObserver();
    } catch (err) {
      console.error("Word format render error:", err);
      el.wordRenderHost.innerHTML = `<div style="padding:2rem;text-align:center;color:#ef4444;">Unable to render Word layout: ${escapeHtml(err.message)}</div>`;
    }
  }

  function cleanupWordPagesAndIndents() {
    // 1. Remove accidental completely blank pages caused by duplicate page breaks
    const pages = Array.from(el.wordRenderHost.querySelectorAll("section.docx"));
    if (pages.length > 1) {
      pages.forEach((page) => {
        const contentRoot = page.querySelector("article") || page;
        const text = (contentRoot.textContent || "").replace(/[\s\u00A0\u200B]+/g, "");
        const hasVisual = contentRoot.querySelector("img, table, svg, canvas, hr");
        if (!text && !hasVisual) {
          page.remove();
        }
      });
    }

    // 2. Normalize inconsistent paragraph indentation inside rendered Word pages
    const paragraphs = el.wordRenderHost.querySelectorAll("section.docx article p");
    paragraphs.forEach((p) => {
      const align = (p.style.textAlign || "").toLowerCase();
      if (align === "center" || align === "right") return;

      const textIndentPx = parseFloat(p.style.textIndent || "0") || 0;
      const firstChild = p.firstElementChild;

      // Case A: Paragraph already has positive first-line indent, strip extra leading spaces/tab-spacers that double-indent it
      if (textIndentPx > 4) {
        if (
          firstChild &&
          firstChild.tagName === "SPAN" &&
          !(firstChild.textContent || "").replace(/[\s\u00A0]+/g, "") &&
          firstChild.style &&
          (firstChild.style.width || firstChild.style.marginLeft || firstChild.style.paddingLeft)
        ) {
          firstChild.remove();
        }
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, null);
        const firstText = walker.nextNode();
        if (firstText && firstText.nodeValue) {
          firstText.nodeValue = firstText.nodeValue.replace(/^[\u00A0 ]+/, "");
        }
        return;
      }

      // Case B: Left/justified body paragraph using a leading tab-spacer or 4+ spaces instead of standard 0.5in text-indent
      if (textIndentPx === 0) {
        if (
          firstChild &&
          firstChild.tagName === "SPAN" &&
          !(firstChild.textContent || "").replace(/[\s\u00A0]+/g, "") &&
          firstChild.style &&
          firstChild.style.width
        ) {
          const tabWidth = parseFloat(firstChild.style.width) || 0;
          if (tabWidth >= 18 && tabWidth <= 84) {
            firstChild.remove();
            p.style.textIndent = "0.5in";
            return;
          }
        }

        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, null);
        const firstText = walker.nextNode();
        if (firstText && firstText.nodeValue && /^[\u00A0 ]{4,}\S/.test(firstText.nodeValue)) {
          firstText.nodeValue = firstText.nodeValue.replace(/^[\u00A0 ]+/, "");
          p.style.textIndent = "0.5in";
        }
      }
    });
  }

  function tagWordSectionAnchors() {
    // Match rendered Word headings to our extracted Word Heading 1/2 section titles
    const headingEls = Array.from(
      el.wordRenderHost.querySelectorAll("section.docx h1, section.docx h2, section.docx [class*='heading' i]")
    );
    const allBlockEls = Array.from(
      el.wordRenderHost.querySelectorAll("section.docx p, section.docx h1, section.docx h2, section.docx h3, section.docx h4")
    );

    const normalize = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
    let headingSearchIdx = 0;
    let blockSearchIdx = 0;

    state.sections.forEach((sec, secIdx) => {
      if (secIdx === 0 && sec.id === "section-overview") {
        const firstPage = el.wordRenderHost.querySelector("section.docx");
        if (firstPage) firstPage.dataset.w2rSectionIdx = "0";
        return;
      }

      const targetNorm = normalize(sec.title);
      if (!targetNorm) return;

      // Prefer matching actual Word heading-styled elements first
      let matched = false;
      for (let i = headingSearchIdx; i < headingEls.length; i++) {
        const candText = normalize(headingEls[i].textContent || "");
        if (candText === targetNorm) {
          headingEls[i].dataset.w2rSectionIdx = String(secIdx);
          headingSearchIdx = i + 1;
          matched = true;
          break;
        }
      }

      // Fallback to exact text match across block elements
      if (!matched) {
        for (let i = blockSearchIdx; i < allBlockEls.length; i++) {
          const candText = normalize(allBlockEls[i].textContent || "");
          if (candText === targetNorm) {
            allBlockEls[i].dataset.w2rSectionIdx = String(secIdx);
            blockSearchIdx = i + 1;
            break;
          }
        }
      }
    });
  }

  function applyWordCanvasZoom() {
    const zoomPref = String(state.prefs.wordZoom || "fit");
    const firstPage = el.wordRenderHost.querySelector("section.docx");

    // Reset transform first to measure natural page width
    el.wordRenderHost.style.transform = "";
    el.wordRenderHost.style.width = "";
    el.wordCanvasViewport.style.height = "";

    if (!firstPage) return;

    const naturalWidth = firstPage.offsetWidth || 816;
    const availableWidth = Math.max(280, el.wordCanvasViewport.clientWidth - 24);

    let scale = 1;
    if (zoomPref === "fit") {
      scale = availableWidth < naturalWidth ? availableWidth / naturalWidth : 1;
      el.wordZoomIndicator.textContent = scale < 0.99 ? `Fit (${Math.round(scale * 100)}%)` : "100% Fit";
    } else {
      scale = parseFloat(zoomPref) || 1;
      el.wordZoomIndicator.textContent = `${Math.round(scale * 100)}%`;
    }

    if (scale !== 1) {
      el.wordRenderHost.style.width = `${naturalWidth}px`;
      el.wordRenderHost.style.transform = `scale(${scale})`;
      requestAnimationFrame(() => {
        const rect = el.wordRenderHost.getBoundingClientRect();
        if (rect.height > 0) {
          el.wordCanvasViewport.style.minHeight = `${Math.ceil(rect.height + 40)}px`;
        }
      });
    } else {
      el.wordCanvasViewport.style.minHeight = "";
    }
  }

  /* ---------------------------------------------------------
     Rendering Sections, Pills & TOC
     --------------------------------------------------------- */
  function renderNavigationAndDocument() {
    const totalWords = state.sections.reduce((acc, s) => acc + s.words, 0);
    const totalMins = Math.max(1, Math.round(totalWords / 200));

    el.metaSectionCount.textContent = `${state.sections.length} section${state.sections.length === 1 ? "" : "s"}`;
    el.metaWordCount.textContent = `${totalWords.toLocaleString()} words`;
    el.metaReadTime.textContent = `~${totalMins} min read`;
    el.tocSummaryText.textContent = `${state.sections.length} sections • ${totalWords.toLocaleString()} words`;

    el.sectionPillsTrack.innerHTML = "";
    state.sections.forEach((sec, idx) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "sec-pill" + (idx === state.activeSectionIndex ? " active" : "");
      pill.dataset.index = String(idx);
      pill.textContent = `${idx + 1}. ${sec.title}`;
      pill.addEventListener("click", () => navigateToSection(idx));
      el.sectionPillsTrack.appendChild(pill);
    });

    renderTocList(el.tocFilterInput.value);
    populateNoteSectionOptions();
    renderNotesList();
    renderSectionsBody();
  }

  function renderTocList(filterText = "") {
    const q = filterText.trim().toLowerCase();
    el.tocList.innerHTML = "";

    const filtered = state.sections.filter((sec) =>
      !q || sec.title.toLowerCase().includes(q)
    );

    if (filtered.length === 0) {
      el.tocList.innerHTML = `<div style="padding:1rem;color:var(--text-muted);font-size:0.85rem;">No matching sections.</div>`;
      return;
    }

    filtered.forEach((sec) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toc-item" + (sec.index === state.activeSectionIndex ? " active" : "");
      btn.innerHTML = `
        <span class="toc-item-title">${sec.index + 1}. ${escapeHtml(sec.title)}</span>
        <span class="toc-item-meta">${sec.readMinutes}m</span>
      `;
      btn.addEventListener("click", () => {
        closeAllDrawers();
        navigateToSection(sec.index);
      });
      el.tocList.appendChild(btn);
    });
  }

  function renderSectionsBody() {
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }

    el.sectionsMount.innerHTML = "";
    const effectiveLayout = getEffectiveLayout();
    const isFocusMode = effectiveLayout === "mobile" && state.prefs.viewMode === "focus";

    const sectionsToRender = isFocusMode
      ? [state.sections[state.activeSectionIndex]].filter(Boolean)
      : state.sections;

    sectionsToRender.forEach((sec) => {
      const sectionEl = document.createElement("section");
      sectionEl.className = "paper-section";
      sectionEl.id = sec.id;
      sectionEl.dataset.index = String(sec.index);

      sectionEl.innerHTML = `
        <div class="section-header-bar">
          <div>
            <div class="section-kicker">Section ${sec.index + 1} of ${state.sections.length}</div>
            <h2 class="section-heading">${escapeHtml(sec.title)}</h2>
          </div>
          <span class="section-read-meta">${sec.words.toLocaleString()} words • ${sec.readMinutes} min</span>
        </div>
        <div class="section-body ${sec.isReferences ? "is-references" : ""}">
          ${sec.html}
        </div>
      `;

      el.sectionsMount.appendChild(sectionEl);
    });

    if (effectiveLayout === "word") {
      el.focusNavBar.classList.add("hidden");
      setupWordScrollObserver();
    } else if (isFocusMode) {
      el.focusNavBar.classList.remove("hidden");
      updateFocusPaginationButtons();
    } else {
      el.focusNavBar.classList.add("hidden");
      setupScrollObserver();
    }

    setActiveSectionUI(state.activeSectionIndex, false);
  }

  function updateFocusPaginationButtons() {
    const idx = state.activeSectionIndex;
    const prevSec = state.sections[idx - 1];
    const nextSec = state.sections[idx + 1];

    el.focusPrevBtn.disabled = !prevSec;
    el.focusPrevLabel.textContent = prevSec ? `${idx}. ${prevSec.title}` : "Start of paper";

    el.focusNextBtn.disabled = !nextSec;
    el.focusNextLabel.textContent = nextSec ? `${idx + 2}. ${nextSec.title}` : "End of paper";
  }

  function navigateToSection(index) {
    if (index < 0 || index >= state.sections.length) return;
    state.activeSectionIndex = index;

    const effectiveLayout = getEffectiveLayout();

    if (effectiveLayout === "word") {
      setActiveSectionUI(index, true);
      const anchor = el.wordRenderHost.querySelector(`[data-w2r-section-idx="${index}"]`);
      if (anchor) {
        anchor.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        const pages = el.wordRenderHost.querySelectorAll("section.docx");
        if (pages.length > 0 && state.sections.length > 1) {
          const approxPageIdx = Math.min(
            pages.length - 1,
            Math.floor((index / state.sections.length) * pages.length)
          );
          pages[approxPageIdx].scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
      return;
    }

    if (state.prefs.viewMode === "focus") {
      renderSectionsBody();
      if (el.searchInput.value.trim()) {
        runSearch(el.searchInput.value.trim(), false);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      setActiveSectionUI(index, true);
      const target = document.getElementById(state.sections[index].id);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  function setActiveSectionUI(index, scrollPillIntoView = true) {
    state.activeSectionIndex = index;

    el.sectionPillsTrack.querySelectorAll(".sec-pill").forEach((pill) => {
      const isMatch = Number(pill.dataset.index) === index;
      pill.classList.toggle("active", isMatch);
      if (isMatch && scrollPillIntoView) {
        pill.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    });

    el.tocList.querySelectorAll(".toc-item").forEach((item, idx) => {
      item.classList.toggle("active", idx === index);
    });

    if (state.notesScopeFilter === "current") {
      renderNotesList();
    }
  }

  function setupScrollObserver() {
    const sectionEls = el.sectionsMount.querySelectorAll(".paper-section");
    if (!sectionEls.length || !("IntersectionObserver" in window)) return;

    state.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible.length > 0) {
          const idx = Number(visible[0].target.dataset.index);
          if (!Number.isNaN(idx) && idx !== state.activeSectionIndex) {
            setActiveSectionUI(idx, true);
          }
        }
      },
      {
        rootMargin: "-115px 0px -65% 0px",
        threshold: 0
      }
    );

    sectionEls.forEach((sec) => state.observer.observe(sec));
  }

  function setupWordScrollObserver() {
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    const anchors = el.wordRenderHost.querySelectorAll("[data-w2r-section-idx]");
    if (!anchors.length || !("IntersectionObserver" in window)) return;

    state.observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

        if (visible.length > 0) {
          const idx = Number(visible[0].target.dataset.w2rSectionIdx);
          if (!Number.isNaN(idx) && idx !== state.activeSectionIndex) {
            setActiveSectionUI(idx, true);
          }
        }
      },
      {
        rootMargin: "-115px 0px -65% 0px",
        threshold: 0
      }
    );

    anchors.forEach((a) => state.observer.observe(a));
  }

  /* ---------------------------------------------------------
     In-Document Live Keyword Search (Works in Both Modes)
     --------------------------------------------------------- */
  function clearSearchHighlights() {
    document.querySelectorAll("mark.search-hit").forEach((mark) => {
      const parent = mark.parentNode;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
    state.searchMatches = [];
    state.currentMatchIdx = -1;
    el.searchCount.textContent = "0 / 0";
  }

  function runSearch(query, jumpToFirst = true) {
    clearSearchHighlights();
    if (!query) return;

    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(${escaped})`, "gi");

    const effectiveLayout = getEffectiveLayout();
    const roots = effectiveLayout === "word"
      ? [el.wordRenderHost]
      : Array.from(el.sectionsMount.querySelectorAll(".section-body"));

    roots.forEach((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      const textNodes = [];
      let node;
      while ((node = walker.nextNode())) {
        if (node.parentElement && (node.parentElement.tagName === "STYLE" || node.parentElement.tagName === "SCRIPT")) {
          continue;
        }
        if (node.nodeValue && regex.test(node.nodeValue)) {
          textNodes.push(node);
        }
        regex.lastIndex = 0;
      }

      textNodes.forEach((tNode) => {
        const frag = document.createDocumentFragment();
        const parts = tNode.nodeValue.split(regex);
        parts.forEach((part) => {
          if (!part) return;
          if (part.toLowerCase() === query.toLowerCase()) {
            const mark = document.createElement("mark");
            mark.className = "search-hit";
            mark.textContent = part;
            frag.appendChild(mark);
            state.searchMatches.push(mark);
          } else {
            frag.appendChild(document.createTextNode(part));
          }
        });
        tNode.parentNode.replaceChild(frag, tNode);
      });
    });

    if (state.searchMatches.length > 0) {
      if (jumpToFirst) {
        focusSearchMatch(0);
      } else {
        el.searchCount.textContent = `1 / ${state.searchMatches.length}`;
      }
    } else {
      el.searchCount.textContent = "0 / 0";
    }
  }

  function focusSearchMatch(idx) {
    if (state.searchMatches.length === 0) return;
    state.searchMatches.forEach((m) => m.classList.remove("current-hit"));

    const wrappedIdx = (idx + state.searchMatches.length) % state.searchMatches.length;
    state.currentMatchIdx = wrappedIdx;

    const activeMark = state.searchMatches[wrappedIdx];
    activeMark.classList.add("current-hit");
    activeMark.scrollIntoView({ behavior: "smooth", block: "center" });
    el.searchCount.textContent = `${wrappedIdx + 1} / ${state.searchMatches.length}`;
  }

  /* ---------------------------------------------------------
     Format Mode Switching Handler
     --------------------------------------------------------- */
  async function setFormatMode(newMode) {
    state.prefs.formatMode = newMode;
    saveJson(STORAGE_KEYS.prefs, state.prefs);
    applyPreferences();

    if (getEffectiveLayout() === "word") {
      await ensureWordFormatRendered();
    } else {
      renderSectionsBody();
    }

    if (el.searchInput.value.trim()) {
      runSearch(el.searchInput.value.trim(), false);
    }
  }

  /* ---------------------------------------------------------
     Local .docx File Handling
     --------------------------------------------------------- */
  async function handleLocalFileUpload(file) {
    if (!file) return;
    try {
      state.isLocalFile = true;
      el.sourceBadge.textContent = "Local File";
      setSyncStatus("syncing", `Reading ${file.name}...`);
      const buffer = await file.arrayBuffer();
      await processDocxBuffer(buffer);
      setSyncStatus("live", `Local: ${file.name}`);
      closeAllDrawers();
    } catch (err) {
      setSyncStatus("error", "Local parse failed");
      alert("Could not parse the selected .docx file: " + err.message);
    }
  }

  /* ---------------------------------------------------------
     Utility
     --------------------------------------------------------- */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------------------------------------------------------
     Collaborative Shared Notes (Netlify Blobs Database)
     --------------------------------------------------------- */
  function getCurrentNoteAuthor() {
    const raw = (el.noteAuthorInput && el.noteAuthorInput.value ? el.noteAuthorInput.value : "").trim();
    return raw || "Anonymous";
  }

  function loadSavedNoteAuthor() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.noteAuthor) || "";
      if (el.noteAuthorInput) el.noteAuthorInput.value = saved;
    } catch {
      // Ignore storage error
    }
  }

  function persistNoteAuthor(val) {
    try {
      localStorage.setItem(STORAGE_KEYS.noteAuthor, val.trim());
    } catch {
      // Ignore storage error
    }
  }

  function setNotesDbStatus(mode, label) {
    state.notesStorageMode = mode;
    if (el.notesDbStatusDot) {
      el.notesDbStatusDot.className = "status-dot " + (mode === "netlify" ? "live" : mode === "connecting" ? "syncing" : "error");
    }
    if (el.notesDbStatusText) {
      el.notesDbStatusText.textContent = label;
    }
  }

  function updateNotesBadge() {
    if (!el.notesCountBadge) return;
    const count = state.notes.length;
    el.notesCountBadge.textContent = count > 99 ? "99+" : String(count);
    el.notesCountBadge.classList.toggle("hidden", count === 0);
  }

  function buildSectionSelectHtml(selectedId = "general") {
    const options = [
      `<option value="general"${selectedId === "general" ? " selected" : ""}>General / Whole Paper</option>`
    ];
    state.sections.forEach((sec, idx) => {
      const isSel = sec.id === selectedId ? " selected" : "";
      options.push(
        `<option value="${escapeHtml(sec.id)}"${isSel}>${idx + 1}. ${escapeHtml(sec.title)}</option>`
      );
    });
    return options.join("");
  }

  function populateNoteSectionOptions() {
    if (!el.noteSectionSelect) return;
    const prevVal = el.noteSectionSelect.value || "general";
    el.noteSectionSelect.innerHTML = buildSectionSelectHtml(prevVal);
  }

  function resolveSectionTitleById(sectionId) {
    if (!sectionId || sectionId === "general") return "General / Whole Paper";
    const found = state.sections.find((s) => s.id === sectionId);
    return found ? `${found.index + 1}. ${found.title}` : "General / Whole Paper";
  }

  function loadFallbackNotes() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.notesFallback);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveFallbackNotes(notes) {
    try {
      localStorage.setItem(STORAGE_KEYS.notesFallback, JSON.stringify(notes));
    } catch {
      // Ignore storage error
    }
  }

  async function requestNotesApi(method, payload = null, queryStr = "") {
    let lastError = null;
    for (const baseUrl of NOTES_API_URLS) {
      try {
        const url = queryStr ? `${baseUrl}${queryStr}` : baseUrl;
        const init = {
          method,
          cache: "no-store",
          headers: { Accept: "application/json" }
        };
        if (payload !== null) {
          init.headers["Content-Type"] = "application/json";
          init.body = JSON.stringify(payload);
        }
        const res = await fetch(url, init);
        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        if (!contentType.includes("application/json")) {
          lastError = new Error(`Endpoint ${baseUrl} did not return JSON (HTTP ${res.status}).`);
          continue;
        }
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Notes API error (${res.status})`);
        }
        return data;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error("Unable to reach Netlify Notes database.");
  }

  async function fetchSharedNotes() {
    if (el.refreshNotesIcon) el.refreshNotesIcon.classList.add("spin");
    if (state.notesStorageMode === "connecting") {
      setNotesDbStatus("connecting", "Connecting...");
    }

    try {
      const data = await requestNotesApi("GET");
      state.notes = Array.isArray(data.notes) ? data.notes : [];
      setNotesDbStatus("netlify", "Netlify DB • Live");
    } catch {
      // Graceful fallback when running locally without Netlify Functions
      state.notes = loadFallbackNotes();
      setNotesDbStatus("local", "Local Preview Mode");
    } finally {
      if (el.refreshNotesIcon) el.refreshNotesIcon.classList.remove("spin");
      updateNotesBadge();
      renderNotesList();
    }
  }

  async function createSharedNote({ title, content, sectionId, sectionTitle, author }) {
    if (state.notesStorageMode !== "local") {
      try {
        const data = await requestNotesApi("POST", {
          title,
          content,
          sectionId,
          sectionTitle,
          author
        });
        state.notes = Array.isArray(data.notes) ? data.notes : state.notes;
        setNotesDbStatus("netlify", "Netlify DB • Live");
        updateNotesBadge();
        renderNotesList();
        return;
      } catch (err) {
        if (state.notesStorageMode === "netlify") {
          throw err;
        }
        setNotesDbStatus("local", "Local Preview Mode");
      }
    }

    const newNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title,
      content,
      sectionId,
      sectionTitle,
      author,
      createdAt: new Date().toISOString(),
      updatedAt: null,
      updatedBy: null
    };
    state.notes = [newNote, ...state.notes];
    saveFallbackNotes(state.notes);
    updateNotesBadge();
    renderNotesList();
  }

  async function updateSharedNote({ id, title, content, sectionId, sectionTitle, editor }) {
    if (state.notesStorageMode !== "local") {
      try {
        const data = await requestNotesApi("PUT", {
          id,
          title,
          content,
          sectionId,
          sectionTitle,
          editor
        });
        state.notes = Array.isArray(data.notes) ? data.notes : state.notes;
        setNotesDbStatus("netlify", "Netlify DB • Live");
        updateNotesBadge();
        renderNotesList();
        return;
      } catch (err) {
        if (state.notesStorageMode === "netlify") {
          throw err;
        }
        setNotesDbStatus("local", "Local Preview Mode");
      }
    }

    state.notes = state.notes.map((n) =>
      n.id === id
        ? {
            ...n,
            title,
            content,
            sectionId,
            sectionTitle,
            updatedAt: new Date().toISOString(),
            updatedBy: editor
          }
        : n
    );
    saveFallbackNotes(state.notes);
    updateNotesBadge();
    renderNotesList();
  }

  async function deleteSharedNote(id) {
    if (state.notesStorageMode !== "local") {
      try {
        const data = await requestNotesApi("DELETE", { id }, `?id=${encodeURIComponent(id)}`);
        state.notes = Array.isArray(data.notes) ? data.notes : state.notes.filter((n) => n.id !== id);
        setNotesDbStatus("netlify", "Netlify DB • Live");
        updateNotesBadge();
        renderNotesList();
        return;
      } catch (err) {
        if (state.notesStorageMode === "netlify") {
          throw err;
        }
        setNotesDbStatus("local", "Local Preview Mode");
      }
    }

    state.notes = state.notes.filter((n) => n.id !== id);
    saveFallbackNotes(state.notes);
    updateNotesBadge();
    renderNotesList();
  }

  function renderNotesList() {
    if (!el.notesList) return;

    const query = state.notesSearchQuery.trim().toLowerCase();
    const activeSec = state.sections[state.activeSectionIndex];

    const filtered = state.notes.filter((note) => {
      if (state.notesScopeFilter === "current" && activeSec) {
        if (note.sectionId !== activeSec.id) return false;
      }
      if (!query) return true;
      const haystack = [note.title, note.content, note.author, note.updatedBy, note.sectionTitle]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

    if (filtered.length === 0) {
      const msg =
        state.notes.length === 0
          ? "No notes yet. Add the first note above to share feedback or revision reminders with everyone."
          : "No notes match the current filter.";
      el.notesList.innerHTML = `<div class="notes-empty-state">${escapeHtml(msg)}</div>`;
      return;
    }

    el.notesList.innerHTML = "";

    filtered.forEach((note) => {
      const card = document.createElement("article");
      card.className = "note-card";
      card.dataset.noteId = note.id;

      // Inline Edit Mode
      if (state.editingNoteId === note.id) {
        card.innerHTML = `
          <form class="note-edit-form" data-edit-id="${escapeHtml(note.id)}">
            <select class="edit-section-select" aria-label="Section tag">
              ${buildSectionSelectHtml(note.sectionId || "general")}
            </select>
            <input type="text" class="edit-title-input" maxlength="160" placeholder="Note title (optional)..." value="${escapeHtml(note.title || "")}" />
            <textarea class="edit-content-input" rows="4" maxlength="8000" required>${escapeHtml(note.content || "")}</textarea>
            <div class="note-edit-actions">
              <button type="button" class="btn-ghost cancel-edit-btn">Cancel</button>
              <button type="submit" class="btn-primary save-edit-btn">Save Changes</button>
            </div>
          </form>
        `;

        const editForm = card.querySelector(".note-edit-form");
        const cancelBtn = card.querySelector(".cancel-edit-btn");
        const saveBtn = card.querySelector(".save-edit-btn");

        cancelBtn.addEventListener("click", () => {
          state.editingNoteId = null;
          renderNotesList();
        });

        editForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const newSectionId = editForm.querySelector(".edit-section-select").value || "general";
          const newSectionTitle = resolveSectionTitleById(newSectionId);
          const newTitle = editForm.querySelector(".edit-title-input").value.trim();
          const newContent = editForm.querySelector(".edit-content-input").value.trim();
          if (!newContent) return;

          saveBtn.disabled = true;
          saveBtn.textContent = "Saving...";
          try {
            await updateSharedNote({
              id: note.id,
              title: newTitle,
              content: newContent,
              sectionId: newSectionId,
              sectionTitle: newSectionTitle,
              editor: getCurrentNoteAuthor()
            });
            state.editingNoteId = null;
            renderNotesList();
          } catch (err) {
            alert("Could not save note edits: " + err.message);
            saveBtn.disabled = false;
            saveBtn.textContent = "Save Changes";
          }
        });

        el.notesList.appendChild(card);
        return;
      }

      // Standard Read View
      const isGeneral = !note.sectionId || note.sectionId === "general";
      const createdRel = formatRelativeTime(note.createdAt) || "just now";
      const updatedRel = note.updatedAt ? formatRelativeTime(note.updatedAt) || "just now" : "";
      const isConfirmingDelete = state.confirmDeleteNoteId === note.id;

      card.innerHTML = `
        <div class="note-card-top">
          <button type="button" class="note-section-tag ${isGeneral ? "is-general" : ""}" data-jump-section="${escapeHtml(note.sectionId || "general")}" title="${isGeneral ? "General note" : "Jump to section in paper"}">
            ${escapeHtml(note.sectionTitle || "General / Whole Paper")}
          </button>
          <div class="note-card-actions">
            <button type="button" class="note-action-btn edit-note-btn">Edit</button>
            <button type="button" class="note-action-btn danger delete-note-btn ${isConfirmingDelete ? "confirming" : ""}">
              ${isConfirmingDelete ? "Confirm?" : "Delete"}
            </button>
          </div>
        </div>
        ${note.title ? `<h4 class="note-card-title">${escapeHtml(note.title)}</h4>` : ""}
        <p class="note-card-content">${escapeHtml(note.content || "")}</p>
        <div class="note-card-meta">
          <span class="note-card-author">${escapeHtml(note.author || "Anonymous")}</span>
          <span>• ${escapeHtml(createdRel)}</span>
          ${
            note.updatedAt
              ? `<span class="note-edited-tag">• edited by ${escapeHtml(note.updatedBy || "Anonymous")} (${escapeHtml(updatedRel)})</span>`
              : ""
          }
        </div>
      `;

      // Jump to tagged section in the paper
      const tagBtn = card.querySelector(".note-section-tag");
      if (!isGeneral && tagBtn) {
        tagBtn.addEventListener("click", () => {
          const targetIdx = state.sections.findIndex((s) => s.id === note.sectionId);
          if (targetIdx !== -1) {
            closeAllDrawers();
            navigateToSection(targetIdx);
          }
        });
      }

      // Edit Note button
      card.querySelector(".edit-note-btn").addEventListener("click", () => {
        state.confirmDeleteNoteId = null;
        state.editingNoteId = note.id;
        renderNotesList();
      });

      // Delete Note button (two-step confirm)
      card.querySelector(".delete-note-btn").addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        if (state.confirmDeleteNoteId !== note.id) {
          state.confirmDeleteNoteId = note.id;
          renderNotesList();
          return;
        }
        btn.disabled = true;
        btn.textContent = "Deleting...";
        try {
          state.confirmDeleteNoteId = null;
          await deleteSharedNote(note.id);
        } catch (err) {
          alert("Could not delete note: " + err.message);
          renderNotesList();
        }
      });

      el.notesList.appendChild(card);
    });
  }

  /* ---------------------------------------------------------
     Event Bindings
     --------------------------------------------------------- */
  function bindEvents() {
    el.refreshBtn.addEventListener("click", () => syncFromGitHub());
    el.retryFetchBtn.addEventListener("click", () => syncFromGitHub());
    el.syncStatusBtn.addEventListener("click", () => openDrawer(el.settingsDrawer));

    // Drawers
    el.openTocBtn.addEventListener("click", () => openDrawer(el.tocDrawer));
    el.closeTocBtn.addEventListener("click", closeAllDrawers);
    el.openSettingsBtn.addEventListener("click", () => openDrawer(el.settingsDrawer));
    el.errorOpenSettingsBtn.addEventListener("click", () => openDrawer(el.settingsDrawer));
    el.closeSettingsBtn.addEventListener("click", closeAllDrawers);
    el.drawerBackdrop.addEventListener("click", closeAllDrawers);

    // Shared Notes Drawer & CRUD Controls
    if (el.openNotesBtn) {
      el.openNotesBtn.addEventListener("click", () => {
        openDrawer(el.notesDrawer);
        el.openNotesBtn.classList.add("active");
        fetchSharedNotes();
      });
    }
    if (el.closeNotesBtn) {
      el.closeNotesBtn.addEventListener("click", closeAllDrawers);
    }
    if (el.refreshNotesBtn) {
      el.refreshNotesBtn.addEventListener("click", () => fetchSharedNotes());
    }
    if (el.noteAuthorInput) {
      el.noteAuthorInput.addEventListener("input", (e) => persistNoteAuthor(e.target.value));
    }
    if (el.noteForm) {
      el.noteForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const content = el.noteContentInput.value.trim();
        if (!content) return;

        const sectionId = el.noteSectionSelect.value || "general";
        const sectionTitle = resolveSectionTitleById(sectionId);
        const title = el.noteTitleInput.value.trim();
        const author = getCurrentNoteAuthor();

        el.submitNoteBtn.disabled = true;
        el.submitNoteBtn.textContent = "Posting...";
        el.noteComposerStatus.textContent = "Saving to Netlify DB...";

        try {
          await createSharedNote({ title, content, sectionId, sectionTitle, author });
          el.noteTitleInput.value = "";
          el.noteContentInput.value = "";
          el.noteComposerStatus.textContent = "Saved!";
          setTimeout(() => {
            if (el.noteComposerStatus) {
              el.noteComposerStatus.textContent = "Shared with all readers";
            }
          }, 2000);
        } catch (err) {
          el.noteComposerStatus.textContent = "Failed to save note";
          alert("Could not post note: " + err.message);
        } finally {
          el.submitNoteBtn.disabled = false;
          el.submitNoteBtn.textContent = "Post Note";
        }
      });
    }
    if (el.notesSearchInput) {
      el.notesSearchInput.addEventListener("input", (e) => {
        state.notesSearchQuery = e.target.value;
        renderNotesList();
      });
    }
    if (el.notesScopeSwitch) {
      el.notesScopeSwitch.addEventListener("click", (e) => {
        const btn = e.target.closest(".mode-btn");
        if (!btn) return;
        state.notesScopeFilter = btn.dataset.scope || "all";
        el.notesScopeSwitch.querySelectorAll(".mode-btn").forEach((b) => {
          b.classList.toggle("active", b.dataset.scope === state.notesScopeFilter);
        });
        renderNotesList();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeAllDrawers();
        if (!el.searchBarContainer.classList.contains("hidden")) {
          el.searchBarContainer.classList.add("hidden");
          el.toggleSearchBtn.classList.remove("active");
          clearSearchHighlights();
        }
      }
    });

    // TOC Filter
    el.tocFilterInput.addEventListener("input", (e) => renderTocList(e.target.value));

    // Search Controls
    el.toggleSearchBtn.addEventListener("click", () => {
      const willOpen = el.searchBarContainer.classList.contains("hidden");
      el.searchBarContainer.classList.toggle("hidden", !willOpen);
      el.toggleSearchBtn.classList.toggle("active", willOpen);
      if (willOpen) {
        el.searchInput.focus();
      } else {
        clearSearchHighlights();
      }
    });

    el.closeSearchBtn.addEventListener("click", () => {
      el.searchBarContainer.classList.add("hidden");
      el.toggleSearchBtn.classList.remove("active");
      clearSearchHighlights();
    });

    el.searchInput.addEventListener("input", (e) => runSearch(e.target.value.trim(), true));
    el.prevMatchBtn.addEventListener("click", () => focusSearchMatch(state.currentMatchIdx - 1));
    el.nextMatchBtn.addEventListener("click", () => focusSearchMatch(state.currentMatchIdx + 1));

    // Format Mode Switchers (Banner + Settings Drawer)
    el.formatModeSwitch.addEventListener("click", (e) => {
      const btn = e.target.closest(".mode-btn");
      if (!btn) return;
      setFormatMode(btn.dataset.formatVal);
    });

    el.settingsFormatSelector.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      setFormatMode(btn.dataset.formatVal);
    });

    // Word Format Zoom Controls
    el.wordZoomControls.addEventListener("click", (e) => {
      const btn = e.target.closest(".mode-btn");
      if (!btn) return;
      state.prefs.wordZoom = btn.dataset.zoomVal;
      saveJson(STORAGE_KEYS.prefs, state.prefs);
      applyPreferences();
      applyWordCanvasZoom();
    });

    // Mobile View Mode Toggle (All vs Focus)
    el.modeAllBtn.addEventListener("click", () => {
      state.prefs.viewMode = "all";
      saveJson(STORAGE_KEYS.prefs, state.prefs);
      applyPreferences();
      renderSectionsBody();
    });

    el.modeFocusBtn.addEventListener("click", () => {
      state.prefs.viewMode = "focus";
      saveJson(STORAGE_KEYS.prefs, state.prefs);
      applyPreferences();
      renderSectionsBody();
    });

    el.focusPrevBtn.addEventListener("click", () => navigateToSection(state.activeSectionIndex - 1));
    el.focusNextBtn.addEventListener("click", () => navigateToSection(state.activeSectionIndex + 1));

    // Typography & Theme Controls
    el.themeSelector.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.prefs.theme = btn.dataset.themeVal;
      saveJson(STORAGE_KEYS.prefs, state.prefs);
      applyPreferences();
    });

    el.fontSelector.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.prefs.font = btn.dataset.fontVal;
      saveJson(STORAGE_KEYS.prefs, state.prefs);
      applyPreferences();
    });

    el.sizeSelector.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.prefs.size = btn.dataset.sizeVal;
      saveJson(STORAGE_KEYS.prefs, state.prefs);
      applyPreferences();
    });

    el.leadingSelector.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.prefs.leading = btn.dataset.leadingVal;
      saveJson(STORAGE_KEYS.prefs, state.prefs);
      applyPreferences();
    });

    // Repo Configuration Save / Reset
    el.saveRepoConfigBtn.addEventListener("click", () => {
      state.repo = {
        owner: el.repoOwnerInput.value.trim() || DEFAULT_REPO.owner,
        repo: el.repoNameInput.value.trim() || DEFAULT_REPO.repo,
        branch: el.repoBranchInput.value.trim() || DEFAULT_REPO.branch,
        path: el.repoPathInput.value.trim() || DEFAULT_REPO.path,
        token: el.githubTokenInput.value.trim()
      };
      saveJson(STORAGE_KEYS.repo, state.repo);
      closeAllDrawers();
      syncFromGitHub();
    });

    el.resetRepoConfigBtn.addEventListener("click", () => {
      state.repo = { ...DEFAULT_REPO };
      saveJson(STORAGE_KEYS.repo, state.repo);
      populateRepoInputs();
      syncFromGitHub();
    });

    // Local .docx Upload Inputs
    el.settingsFileInput.addEventListener("change", (e) => handleLocalFileUpload(e.target.files[0]));
    el.errorFileInput.addEventListener("change", (e) => handleLocalFileUpload(e.target.files[0]));

    // Responsive Resize Handler for Auto Mode & Word Fit-to-Width Zoom
    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(async () => {
        const prevLayout = el.html.getAttribute("data-layout");
        applyPreferences();
        const nextLayout = getEffectiveLayout();
        if (nextLayout === "word") {
          await ensureWordFormatRendered();
        } else if (prevLayout !== nextLayout) {
          renderSectionsBody();
        }
      }, 150);
    });

    // Scroll Progress & Floating Back-to-Top Button
    window.addEventListener(
      "scroll",
      () => {
        const scrollTop = window.scrollY || document.documentElement.scrollTop;
        const docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
        const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
        el.progressFill.style.width = `${pct}%`;
        el.backToTopBtn.classList.toggle("hidden", scrollTop < 380);
      },
      { passive: true }
    );

    el.backToTopBtn.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // Boot
  applyPreferences();
  populateRepoInputs();
  loadSavedNoteAuthor();
  bindEvents();
  syncFromGitHub();
  fetchSharedNotes();
})();
