function replyColorHue(hex) {
  const [red, green, blue] = hex.slice(1).match(/../g).map(channel => parseInt(channel, 16));
  const max = Math.max(red, green, blue);
  const chroma = max - Math.min(red, green, blue);
  if (chroma < 12) return null;
  if (max === red) return (((green - blue) / chroma + 6) % 6) * 60;
  if (max === green) return ((blue - red) / chroma + 2) * 60;
  return ((red - green) / chroma + 4) * 60;
}

export function buildPrismCss(settings = {}, effectiveTheme = 'dark', palette, surface = 'codex') {
  const glass = Number.isFinite(Number(settings.glassStrength)) ? Math.min(1, Math.max(0, Number(settings.glassStrength))) : 0.78;
  const blurPx = Math.round(4 + glass * 18);
  const widthPct = Number.isFinite(Number(settings.chatWidthPercent)) ? Math.min(96, Math.max(50, Number(settings.chatWidthPercent))) : 78;
  const wp = settings.wallpaper || {};
  const hasWallpaper = Boolean(wp.enabled && (wp.preset || wp.dataUrl || (surface === 'codex' && wp.videoId)));
  const summaryCard = 'html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-summary-panel-variant="summary"]';
  const summaryToggle = 'html[data-ccp-enabled="1"][data-ccp-surface="codex"] button[data-thread-summary-panel-toggle]:has(> .ccp-summary-label)';
  const composerRail = 'html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-composer-rail]';
  const goalMetrics = 'span[class~="ms-1.5"].shrink-0.whitespace-nowrap.text-codex-description.tabular-nums';
  const composerRailItem = '[data-composer-rail-item="present"]';
  const codexSidebar = 'html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-sidebar-navigation-root]';
  const projectRow = '[data-app-action-sidebar-project-row]';
  const threadRow = '[data-app-action-sidebar-thread-row]';
  const projectCard = `${codexSidebar} [data-sidebar-project-kind][data-sidebar-project-container-id]:has(${projectRow})`;
  const projectChats = `${projectCard} [data-app-action-sidebar-project-list-id]:has(${threadRow})`;
  const currentSidebarItem = ':is([aria-current="page"], [data-app-action-sidebar-thread-selected="true"])';
  const replyColors = (palette?.mode ?? effectiveTheme) === 'light'
    ? ['#7B351A', '#176044', '#563488', '#6E4B0B', '#7F315E', '#15536C']
    : ['#FFC7AA', '#A7EBC6', '#DCC4FA', '#FFE3A4', '#F9B9D7', '#A9E5FA'];
  const backgroundHue = palette ? replyColorHue(palette.colors[0]) : null;
  const replyStops = replyColors.filter(color => {
    if (backgroundHue === null) return true;
    const distance = Math.abs(replyColorHue(color) - backgroundHue);
    return Math.min(distance, 360 - distance) >= 45;
  }).slice(0, 4);
  const replyGradient = [...replyStops, replyStops[0]].join(', ');

  const surfaceAlphaDark = hasWallpaper
    ? (0.58 + (1 - glass) * 0.24).toFixed(2)
    : (0.76 + (1 - glass) * 0.2).toFixed(2);
  const surfaceAlphaLight = hasWallpaper
    ? (0.64 + (1 - glass) * 0.24).toFixed(2)
    : (0.82 + (1 - glass) * 0.16).toFixed(2);
  const sidebarAlphaDark = hasWallpaper
    ? (0.54 + (1 - glass) * 0.26).toFixed(2)
    : (0.86 + (1 - glass) * 0.12).toFixed(2);
  const sidebarAlphaLight = hasWallpaper
    ? (0.62 + (1 - glass) * 0.24).toFixed(2)
    : (0.88 + (1 - glass) * 0.1).toFixed(2);

  let paletteCss = '';
  if (palette) {
    const [background, sidebar, panel, border, foreground, muted, accent, secondaryAccent] = palette.colors;
    const dark = palette.mode === 'dark';
    const surfaceAlpha = dark ? surfaceAlphaDark : surfaceAlphaLight;
    const sidebarAlpha = dark ? sidebarAlphaDark : sidebarAlphaLight;
    paletteCss = `
html[data-ccp-theme][data-ccp-palette="${settings.palette}"] {
  --ccp-bg: ${background};
  --ccp-bg-translucent: color-mix(in oklab, ${background} ${Math.round(Number(surfaceAlpha) * 100)}%, transparent);
  --ccp-sidebar-bg: color-mix(in oklab, ${sidebar} ${Math.round(Number(sidebarAlpha) * 100)}%, transparent);
  --ccp-card-bg: color-mix(in oklab, ${panel} 86%, transparent);
  --ccp-panel-bg: color-mix(in oklab, ${panel} 94%, transparent);
  --ccp-popover-bg: var(--ccp-panel-bg);
  --ccp-pill-bg: color-mix(in oklab, ${foreground} 7%, ${panel});
  --ccp-bubble-bg: color-mix(in oklab, ${accent} ${dark ? 14 : 8}%, ${panel});
  --ccp-code-bg: ${sidebar};
  --ccp-fg: ${foreground};
  --ccp-fg-secondary: color-mix(in oklab, ${foreground} 75%, ${muted});
  --ccp-fg-muted: color-mix(in oklab, ${foreground} 35%, ${muted});
  --ccp-border: color-mix(in oklab, ${foreground} 14%, ${border});
  --ccp-border-strong: color-mix(in oklab, ${foreground} 26%, ${border});
  --ccp-specular: inset 0 1px 0 #ffffff${dark ? '13' : 'b3'};
  --ccp-shadow: 0 12px 32px -10px #0a1020${dark ? 'a0' : '30'};
  --ccp-diff-add: #2ea76a33;
  --ccp-diff-del: #e2535933;
  --ccp-accent: ${accent};
  --ccp-accent-soft: color-mix(in oklab, var(--ccp-accent) 15%, transparent);
  --ccp-woodfish-secondary: ${secondaryAccent};
}

html[data-ccp-enabled="1"][data-ccp-palette="${settings.palette}"] {
  color-scheme: ${palette.mode};
  --app-color-accent-blue: var(--ccp-accent) !important;
  --app-color-background-shell: var(--ccp-sidebar-bg) !important;
  --color-background-text-selection: color-mix(in oklab, var(--ccp-accent) 28%, var(--ccp-bg)) !important;
}
`;
  }

  return `/* chatgpt-codex-powertools: theme styles */
html[data-ccp-theme] {
  --ccp-blur: ${blurPx}px;
  --ccp-chat-width: min(${widthPct}vw, 76rem);
  --ccp-sans: var(--font-sans, system-ui, sans-serif);
  --ccp-mono: var(--font-mono, ui-monospace, monospace);
  --ccp-ease-out: cubic-bezier(0.16, 1, 0.3, 1);
  --ccp-ease-spring: cubic-bezier(0.34, 1.32, 0.64, 1);
  --ccp-prism-cobalt: #4285F4;
  --ccp-prism-iris: #9B72CB;
  --ccp-prism-coral: #EA4335;
  --ccp-prism-amber: #FBBC04;
  --ccp-prism-grad: conic-gradient(from 130deg, #4285F4, #9B72CB 110deg, #EA4335 205deg, #FBBC04 290deg, #34A853 335deg, #4285F4);
}

/* Obsidian Dark (Default) */
html[data-ccp-theme="dark"][data-ccp-palette="obsidian"] {
  --ccp-bg: #0B0B0E;
  --ccp-bg-translucent: rgba(11, 11, 14, ${surfaceAlphaDark});
  --ccp-sidebar-bg: rgba(9, 9, 12, ${sidebarAlphaDark});
  --ccp-card-bg: rgba(20, 21, 28, ${(0.68 + glass * 0.16).toFixed(2)});
  --ccp-panel-bg: rgba(17, 19, 25, 0.88);
  --ccp-popover-bg: rgba(22, 24, 32, 0.92);
  --ccp-pill-bg: rgba(28, 30, 40, 0.72);
  --ccp-bubble-bg: rgba(255, 255, 255, 0.055);
  --ccp-code-bg: rgba(12, 14, 20, 0.78);
  --ccp-fg: #F2F2F5;
  --ccp-fg-secondary: #C4C4CE;
  --ccp-fg-muted: #8E92A4;
  --ccp-border: rgba(218, 228, 255, 0.11);
  --ccp-border-strong: rgba(218, 228, 255, 0.2);
  --ccp-specular: inset 0 1px 0 rgba(255, 255, 255, 0.09);
  --ccp-shadow: 0 12px 34px -10px rgba(0, 0, 0, 0.62), 0 2px 8px -2px rgba(0, 0, 0, 0.42);
  --ccp-diff-add: rgba(52, 168, 83, 0.18);
  --ccp-diff-del: rgba(234, 67, 53, 0.18);
  --ccp-accent: #669DF6;
  --ccp-accent-soft: rgba(102, 157, 246, 0.16);
}

/* Crystal Light */
html[data-ccp-theme="light"][data-ccp-palette="obsidian"] {
  --ccp-bg: #F4F7FB;
  --ccp-bg-translucent: rgba(244, 247, 251, ${surfaceAlphaLight});
  --ccp-sidebar-bg: rgba(232, 238, 246, ${sidebarAlphaLight});
  --ccp-card-bg: rgba(255, 255, 255, ${(0.76 + (1 - glass) * 0.14).toFixed(2)});
  --ccp-panel-bg: rgba(252, 253, 255, 0.92);
  --ccp-popover-bg: rgba(255, 255, 255, 0.95);
  --ccp-pill-bg: rgba(238, 243, 250, 0.85);
  --ccp-bubble-bg: rgba(37, 99, 235, 0.065);
  --ccp-code-bg: rgba(241, 245, 251, 0.88);
  --ccp-fg: #0F172A;
  --ccp-fg-secondary: #334155;
  --ccp-fg-muted: #52627A;
  --ccp-border: rgba(15, 23, 42, 0.11);
  --ccp-border-strong: rgba(15, 23, 42, 0.2);
  --ccp-specular: inset 0 1px 0 rgba(255, 255, 255, 0.92);
  --ccp-shadow: 0 12px 32px -10px rgba(30, 58, 138, 0.15), 0 2px 6px rgba(15, 23, 42, 0.06);
  --ccp-diff-add: rgba(16, 185, 129, 0.15);
  --ccp-diff-del: rgba(239, 68, 68, 0.14);
  --ccp-accent: #2563EB;
  --ccp-accent-soft: rgba(37, 99, 235, 0.12);
}

/* Warm Stone Dark */
html[data-ccp-theme="dark"][data-ccp-palette="warm"] {
  --ccp-bg: #141413;
  --ccp-bg-translucent: rgba(20, 20, 19, ${surfaceAlphaDark});
  --ccp-sidebar-bg: rgba(16, 16, 15, ${sidebarAlphaDark});
  --ccp-card-bg: rgba(27, 26, 24, 0.84);
  --ccp-panel-bg: rgba(26, 25, 23, 0.92);
  --ccp-popover-bg: rgba(32, 30, 27, 0.94);
  --ccp-pill-bg: rgba(38, 35, 31, 0.78);
  --ccp-bubble-bg: rgba(245, 240, 230, 0.065);
  --ccp-code-bg: rgba(18, 17, 15, 0.84);
  --ccp-fg: #F2EFE9;
  --ccp-fg-secondary: #CEC8BC;
  --ccp-fg-muted: #9E988C;
  --ccp-border: rgba(245, 240, 230, 0.11);
  --ccp-border-strong: rgba(245, 240, 230, 0.22);
  --ccp-specular: inset 0 1px 0 rgba(255, 248, 236, 0.08);
  --ccp-shadow: 0 14px 36px -10px rgba(0, 0, 0, 0.68);
  --ccp-diff-add: rgba(86, 168, 126, 0.18);
  --ccp-diff-del: rgba(229, 83, 75, 0.18);
  --ccp-accent: #D97757;
  --ccp-accent-soft: rgba(217, 119, 87, 0.16);
}

/* Warm Alabaster Light */
html[data-ccp-theme="light"][data-ccp-palette="warm"] {
  --ccp-bg: #F6F4EE;
  --ccp-bg-translucent: rgba(246, 244, 238, ${surfaceAlphaLight});
  --ccp-sidebar-bg: rgba(235, 230, 220, ${sidebarAlphaLight});
  --ccp-card-bg: rgba(255, 253, 249, 0.88);
  --ccp-panel-bg: rgba(253, 251, 247, 0.94);
  --ccp-popover-bg: rgba(255, 255, 255, 0.96);
  --ccp-pill-bg: rgba(239, 236, 227, 0.86);
  --ccp-bubble-bg: rgba(42, 32, 20, 0.055);
  --ccp-code-bg: rgba(241, 236, 226, 0.9);
  --ccp-fg: #1C1814;
  --ccp-fg-secondary: #3F3830;
  --ccp-fg-muted: #645B50;
  --ccp-border: rgba(42, 32, 20, 0.12);
  --ccp-border-strong: rgba(42, 32, 20, 0.22);
  --ccp-specular: inset 0 1px 0 rgba(255, 255, 255, 0.9);
  --ccp-shadow: 0 12px 30px -10px rgba(68, 52, 32, 0.16);
  --ccp-diff-add: rgba(21, 128, 61, 0.14);
  --ccp-diff-del: rgba(220, 38, 38, 0.14);
  --ccp-accent: #C25934;
  --ccp-accent-soft: rgba(194, 89, 52, 0.13);
}

${paletteCss}

/* Accent Overrides */
html[data-ccp-theme][data-ccp-accent="cobalt"] { --ccp-accent: ${effectiveTheme === 'light' ? '#2563EB' : '#669DF6'}; --ccp-accent-soft: ${effectiveTheme === 'light' ? 'rgba(37, 99, 235, 0.13)' : 'rgba(102, 157, 246, 0.17)'}; }
html[data-ccp-theme][data-ccp-accent="iris"]   { --ccp-accent: ${effectiveTheme === 'light' ? '#7C3AED' : '#A58AF8'}; --ccp-accent-soft: ${effectiveTheme === 'light' ? 'rgba(124, 58, 237, 0.13)' : 'rgba(165, 138, 248, 0.17)'}; }
html[data-ccp-theme][data-ccp-accent="amber"]  { --ccp-accent: ${effectiveTheme === 'light' ? '#D97706' : '#F2B84B'}; --ccp-accent-soft: ${effectiveTheme === 'light' ? 'rgba(217, 119, 6, 0.13)' : 'rgba(242, 184, 75, 0.17)'}; }
html[data-ccp-theme][data-ccp-accent="mono"]   { --ccp-accent: ${effectiveTheme === 'light' ? '#334155' : '#D4D7E0'}; --ccp-accent-soft: ${effectiveTheme === 'light' ? 'rgba(51, 65, 85, 0.12)' : 'rgba(212, 215, 224, 0.14)'}; }

/* =========================================================
   1. Codex Desktop Token Bridge (app://-)
   ========================================================= */
html[data-ccp-enabled="1"][data-ccp-surface="codex"] {
  --app-color-background-surface: var(--ccp-bg-translucent) !important;
  --app-color-background-surface-under: var(--ccp-sidebar-bg) !important;
  --app-color-background-elevated-primary: var(--ccp-card-bg) !important;
  --app-color-background-elevated-secondary: var(--ccp-bubble-bg) !important;
  --app-color-background-application-menu: var(--ccp-panel-bg) !important;
  --app-color-background-editor-opaque: var(--ccp-code-bg) !important;
  --app-color-border: var(--ccp-border) !important;
  --app-color-border-heavy: var(--ccp-border-strong) !important;
  --app-color-border-light: var(--ccp-border) !important;
  --app-color-border-focus: var(--ccp-accent) !important;
  --app-color-text-foreground: var(--ccp-fg) !important;
  --app-color-text-foreground-secondary: var(--ccp-fg-secondary) !important;
  --app-color-text-foreground-tertiary: var(--ccp-fg-muted) !important;
  --app-color-editor-added: var(--ccp-diff-add) !important;
  --app-color-editor-deleted: var(--ccp-diff-del) !important;
  --color-token-main-surface-primary: var(--ccp-bg-translucent) !important;
  --color-token-side-bar-background: var(--ccp-sidebar-bg) !important;
  --color-token-bg-primary: var(--ccp-sidebar-bg) !important;
  --color-token-bg-secondary: var(--ccp-card-bg) !important;
  --color-token-diff-surface: var(--ccp-card-bg) !important;
  --color-token-text-code-block-background: var(--ccp-code-bg) !important;
  --color-surface: var(--ccp-bg-translucent) !important;
  --color-surface-canvas: var(--ccp-bg-translucent) !important;
  --color-surface-card: var(--ccp-card-bg) !important;
  --color-surface-elevated: var(--ccp-panel-bg) !important;
  --color-surface-elevated-secondary: var(--ccp-card-bg) !important;
  --color-surface-secondary: var(--ccp-sidebar-bg) !important;
  --color-surface-tertiary: color-mix(in oklab, var(--ccp-bg) 84%, transparent) !important;
  --color-background-user-message: color-mix(in oklab, var(--ccp-card-bg) 78%, var(--ccp-bubble-bg)) !important;
  --color-background-composer-primary: var(--ccp-card-bg) !important;
  --composer-background-color: var(--ccp-card-bg) !important;
  --color-text: var(--ccp-fg) !important;
  --color-text-emphasis: var(--ccp-fg) !important;
  --color-text-prose: var(--ccp-fg) !important;
  --color-text-secondary: var(--ccp-fg-secondary) !important;
  --color-text-tertiary: var(--ccp-fg-muted) !important;
  --color-text-accent: var(--ccp-accent) !important;
  --color-codex-diff-added: var(--ccp-diff-add) !important;
  --color-codex-diff-deleted: var(--ccp-diff-del) !important;
  --thread-content-max-width: var(--ccp-chat-width) !important;
  --thread-content-expanded-max-width: var(--ccp-chat-width) !important;
  --wide-block-max-width: min(92vw, 84rem) !important;
}

/* =========================================================
   2. ChatGPT Web Token Bridge (chatgpt.com)
   ========================================================= */
html[data-ccp-enabled="1"][data-ccp-surface="chatgpt"] {
  --main-surface-primary: var(--ccp-bg-translucent) !important;
  --main-surface-secondary: var(--ccp-card-bg) !important;
  --main-surface-tertiary: var(--ccp-pill-bg) !important;
  --sidebar-surface-primary: var(--ccp-sidebar-bg) !important;
  --sidebar-surface-secondary: var(--ccp-card-bg) !important;
  --composer-surface: var(--ccp-card-bg) !important;
  --message-surface: var(--ccp-bubble-bg) !important;
  --text-primary: var(--ccp-fg) !important;
  --text-secondary: var(--ccp-fg-secondary) !important;
  --text-tertiary: var(--ccp-fg-muted) !important;
  --border-light: var(--ccp-border) !important;
  --border-medium: var(--ccp-border-strong) !important;
  --border-heavy: var(--ccp-border-strong) !important;
}

html[data-ccp-enabled="1"] body {
  color: var(--ccp-fg);
}

/* Wallpaper Backdrop Canvas + Transparent Pass-through */
#ccp-wallpaper-root {
  position: fixed;
  inset: 0;
  z-index: -1;
  background: var(--ccp-bg);
  pointer-events: none;
  overflow: hidden;
  opacity: 0;
  visibility: hidden;
  transition: opacity 220ms ease;
}

html[data-ccp-enabled="1"][data-ccp-wallpaper="on"] {
  background: var(--ccp-bg);
}

html[data-ccp-enabled="1"][data-ccp-wallpaper="on"] #ccp-wallpaper-root {
  opacity: 1;
  visibility: visible;
}

#ccp-wallpaper-root .ccp-wp-scene {
  position: absolute;
  inset: 0;
}

#ccp-wallpaper-root .ccp-wp-media {
  position: absolute;
  inset: calc(-1 * var(--ccp-wp-pad, 14px));
  width: calc(100% + 2 * var(--ccp-wp-pad, 14px));
  height: calc(100% + 2 * var(--ccp-wp-pad, 14px));
  max-width: none;
  max-height: none;
  object-fit: var(--ccp-wp-fit, cover);
  object-position: center;
  opacity: var(--ccp-wp-opacity, 0.26);
  filter: var(--ccp-wp-filter, blur(10px));
  transform: translateZ(0);
}

#ccp-wallpaper-root .ccp-wp-dim {
  position: absolute;
  inset: 0;
  background: rgba(8, 10, 14, var(--ccp-wp-dim, 0.48));
}

html[data-ccp-enabled="1"][data-ccp-theme="light"] #ccp-wallpaper-root .ccp-wp-dim {
  background: rgba(244, 247, 251, var(--ccp-wp-dim, 0.48));
}

#ccp-wallpaper-root .ccp-wp-media[hidden] { display: none; }

/* A shared Codex workspace puts the active page inside the pane. A standalone page
   wraps its own pane with display:contents. The last anchor with a box wins. */
html[data-ccp-wallpaper="on"][data-ccp-surface="codex"]
:is([data-app-shell-active-page="true"], [data-app-shell-active-page="true"] [data-app-shell-main-pane]) {
  anchor-name: --ccp-chat-pane;
}

#ccp-wallpaper-root[data-prism="on"] .ccp-wp-scene {
  inset: ${wp.fit === 'contain' && !wp.preset ? 'max(12px, 1.2vmax)' : 'min(-12px, -1.2vmax)'};
  transform: perspective(max(135vw, 145vh, 1100px)) rotateX(-0.22deg) rotateY(0.26deg) translate3d(0, 0, 0);
}

#ccp-wallpaper-root:not([data-prism="on"]) .ccp-wp-frame { display: none; }

#ccp-wallpaper-root .ccp-wp-frame {
  position: fixed;
  inset: 0;
  position-anchor: --ccp-chat-pane;
  inset: anchor(top, 0px) anchor(right, 0px) anchor(bottom, 0px) anchor(left, 0px);
  margin: clamp(7px, 0.52vmax, 13px);
  border-radius: clamp(15px, 1.3vmax, 26px);
  transform: perspective(max(135vw, 145vh, 1100px)) rotateX(-0.22deg) rotateY(0.26deg);
  background:
    linear-gradient(117deg, transparent 2%, #8ffeff14 5%, #b5a2ff1a 7%, #ffa6d915 8%, #ffe5a810 9%, transparent 12% 88%, #69e9ff12 91%, #e5a7ff16 94%, transparent 97%),
    radial-gradient(ellipse 39% 15% at 1% 0%, #91f6ff24, transparent 95%),
    radial-gradient(ellipse 22% 33% at 100% 0%, #c6a0ff1a, transparent 86%),
    radial-gradient(ellipse 38% 19% at 92% 103%, #97edff1f, transparent);
  box-shadow:
    0 2px 0 #02092766, 0 6px 18px #01061e66, 0 0 0 1px #18205540,
    inset 0 1px 5px #f2fcff26, inset 0 -2px 12px #6188df22,
    inset 0 0 38px #101e4e20;
}

/* A thin dispersive edge with an inset bevel. No blend/filter pass over the transcript. */
#ccp-wallpaper-root .ccp-wp-frame::before,
#ccp-wallpaper-root .ccp-wp-frame::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1.5px;
  background: linear-gradient(127deg,
    #f1ffff 0%, #6af9ffe6 5%, #9785ffda 8%, #ff92df 11%, #ffe593e6 13%, #eaffff73 16%,
    #95c3ff52 24%, #bfb1ff96 32%, #fda3e09e 36%, #e9fcff26 42%, #bdeeff55 64%,
    #81faffaf 75%, #c4caffb8 80%, #8e7aff 88%, #ff92db 91%, #ffe69dda 94%, #ecffff 100%);
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
}

#ccp-wallpaper-root .ccp-wp-frame::after {
  inset: 3px;
  padding: 1px;
  border-radius: clamp(12px, calc(1.3vmax - 3px), 23px);
  background: linear-gradient(148deg, #eaffeeb0, #95e6ff42 9%, transparent 23% 67%, #ffdcff63 89%, #baf9ffad);
}

#ccp-wallpaper-root .ccp-wp-glint {
  position: absolute;
  left: 38%;
  width: 24%;
  inset-block: 0;
  opacity: .8;
  background:
    linear-gradient(90deg, transparent, #9efcff94 32%, #ffffffed, #ffc6fc96 68%, transparent) top / 100% 1px,
    linear-gradient(90deg, transparent, #f5a2ffa8, #fff, #89edffb8, transparent) bottom / 100% 1px;
  background-repeat: no-repeat;
}

#ccp-wallpaper-root .ccp-wp-star {
  position: absolute;
  translate: -50% -50%;
  color: #b3f7ff;
  background: radial-gradient(circle, #fff 6%, currentColor 14%, transparent 61%);
  opacity: .68;
}

#ccp-wallpaper-root .ccp-wp-star:nth-child(3n) { color: #ffcefb; }
#ccp-wallpaper-root .ccp-wp-star:nth-child(3n+1) { color: #e6dcff; }
#ccp-wallpaper-root .ccp-wp-star::after {
  content: "";
  position: absolute;
  inset: 0;
  background: white;
  clip-path: polygon(50% 0, 58% 40%, 100% 50%, 58% 60%, 50% 100%, 42% 60%, 0 50%, 42% 40%);
}

#ccp-wallpaper-root[data-motion="on"] :is(.ccp-wp-scene, .ccp-wp-frame, .ccp-wp-glint) {
  transition: transform 260ms cubic-bezier(.2,.7,.3,1);
}

#ccp-wallpaper-root[data-motion="on"] .ccp-wp-star {
  animation-name: ccp-prism-twinkle;
  animation-iteration-count: infinite;
  animation-timing-function: ease-in-out;
}

@keyframes ccp-prism-twinkle {
  0%, 42%, 100% { transform: scale(.64); opacity: .33; }
  60% { transform: scale(1.16); opacity: 1; }
  75% { transform: scale(.84); opacity: .58; }
}

html[data-ccp-enabled="1"][data-ccp-wallpaper="on"] body {
  background: transparent !important;
  background-color: transparent !important;
}

html[data-ccp-enabled="1"][data-ccp-wallpaper="on"] :is(#root, #__next, main, .thread-scroll-container, [data-paragen-scroll-root]) {
  background-color: transparent !important;
}

html[data-ccp-enabled="1"][data-ccp-wallpaper="on"][data-ccp-surface="codex"]
[data-app-shell-frame][data-app-shell-page-surface="true"] {
  background-image: none !important;
}

html[data-ccp-enabled="1"][data-ccp-wallpaper="on"][data-ccp-surface="codex"]
:is([data-app-shell-surface-backing], [data-new-tab-scroll-root],
    [data-app-shell-tabs] > :has(> [data-app-shell-tab-panel-controller] [data-new-tab-scroll-root])) {
  background-color: transparent !important;
}

html[data-ccp-enabled="1"][data-ccp-wallpaper="on"][data-ccp-surface="chatgpt"] :is(nav, aside, [class*="sidebar"]),
html[data-ccp-enabled="1"][data-ccp-wallpaper="on"][data-ccp-surface="codex"] [data-sidebar-navigation-root] {
  backdrop-filter: blur(var(--ccp-blur)) saturate(140%);
}

/* =========================================================
   3. Glassmorphic Cards, User Bubbles, Diffs & Composer Aura
   ========================================================= */
html[data-ccp-enabled="1"][data-ccp-surface="chatgpt"] [data-testid^="conversation-turn-"] .mx-auto,
html[data-ccp-enabled="1"][data-ccp-surface="chatgpt"] main .mx-auto[class*="max-w-"] {
  max-width: var(--ccp-chat-width) !important;
}

html[data-ccp-enabled="1"][data-ccp-surface="chatgpt"] [data-message-author-role="user"] > div,
html[data-ccp-enabled="1"] [data-markdown-user-message]:not([data-user-message-bubble="true"] *),
html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-user-message-bubble="true"] {
  background: var(--ccp-bubble-bg) !important;
  backdrop-filter: blur(calc(var(--ccp-blur) * 0.7)) saturate(135%);
  border: 1px solid var(--ccp-border) !important;
  box-shadow: var(--ccp-specular);
  border-radius: 14px !important;
}

html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-user-message-bubble="true"] {
  background: var(--color-background-user-message) !important;
}

${summaryToggle} {
  flex: 0 0 auto;
  aspect-ratio: auto;
  inline-size: max-content !important;
  min-inline-size: 0;
  max-inline-size: 100%;
  gap: 5px;
  padding-inline: 0 !important;
  border-radius: 7px;
  background-color: var(--ccp-pill-bg);
  box-shadow: inset 0 0 0 1px var(--ccp-border);
  -webkit-app-region: no-drag;
}

${summaryToggle}:is(:hover, [aria-pressed="true"], [aria-expanded="true"]) {
  background-color: var(--ccp-accent-soft);
}

${summaryToggle} > svg {
  flex: none;
  inline-size: 13px;
  block-size: 13px;
  margin-inline-start: 7px;
}

${summaryToggle} > .ccp-summary-label {
  padding-inline-end: 7px;
  color: var(--ccp-fg);
  font: 550 12px/1.3 var(--ccp-sans);
  white-space: nowrap;
}

${summaryCard} {
  background-color: var(--color-surface-elevated-secondary) !important;
  border: 1px solid var(--ccp-border) !important;
  border-radius: 12px !important;
  box-shadow: var(--ccp-specular), var(--ccp-shadow);
  backdrop-filter: blur(var(--ccp-blur)) saturate(126%);
}

${summaryCard} > .ccp-summary-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 8px 11px;
  border-block-end: 1px solid var(--ccp-border);
  color: var(--ccp-fg);
  background: linear-gradient(105deg, var(--ccp-accent-soft), transparent 72%);
  font-family: var(--ccp-sans);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.65;
}

${summaryCard} > .ccp-summary-heading::before {
  content: "";
  flex: none;
  inline-size: 11px;
  block-size: 13px;
  border: 1px solid var(--ccp-accent);
  border-radius: 3px;
  background: linear-gradient(var(--ccp-accent) 0 0) center 42% / 5px 1px no-repeat,
    linear-gradient(var(--ccp-accent) 0 0) center 70% / 5px 1px no-repeat;
}

${summaryCard} section[role="presentation"] > header > button[aria-expanded] {
  border-radius: 6px;
  color: var(--ccp-fg);
  font-weight: 600;
}

${summaryCard} :is([data-slot="thread-summary-panel-item-trigger"], [data-slot="thread-summary-panel-item-button"]) {
  border-radius: 7px;
}

${summaryCard} :is(header > button[aria-expanded], [data-slot="thread-summary-panel-item-trigger"],
  [data-slot="thread-summary-panel-item-button"]):hover {
  background-color: var(--ccp-accent-soft);
}

${summaryCard} :is(header > button[aria-expanded], [data-slot="thread-summary-panel-item-trigger"],
  [data-slot="thread-summary-panel-item-button"]):focus-visible {
  outline: 2px solid var(--ccp-accent);
  outline-offset: -2px;
}

${summaryCard} .ccp-summary-validation {
  margin: 4px 8px 8px;
  padding: 8px 6px 2px;
  border-block-start: 1px solid var(--ccp-border);
  color: var(--ccp-fg);
  font: 12px/1.5 var(--ccp-sans);
}

${summaryCard} .ccp-summary-validation h3 {
  margin: 0 0 5px;
  font-size: 12px;
  font-weight: 650;
}

${summaryCard} .ccp-summary-validation ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 5px;
}

${summaryCard} .ccp-summary-validation li {
  padding: 5px 8px;
  border-inline-start: 2px solid var(--ccp-border-strong);
  border-radius: 4px;
  background-color: var(--ccp-pill-bg);
}

${summaryCard} .ccp-summary-validation [data-tone="success"] { border-inline-start-color: #4cb486; }
${summaryCard} .ccp-summary-validation [data-tone="danger"] { border-inline-start-color: #e56f7e; }
${summaryCard} .ccp-summary-validation li span { font-weight: 600; }
${summaryCard} .ccp-summary-validation p {
  margin: 0;
  color: var(--ccp-fg-secondary);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

/* The settings cat keeps its perch independently of the winter effects. */
[data-ccp-cat-anchor="1"] {
  position: relative;
  margin-block-start: 35px;
  overflow: visible !important;
}
html[data-ccp-enabled="1"] [data-ccp-winter-host="1"] {
  --ccp-winter-tint: color-mix(in oklab, var(--ccp-accent) 12%, transparent);
  --ccp-winter-fill: var(--ccp-card-bg);
  --ccp-winter-edge: #318771;
  --ccp-winter-focus: #4ed5b3;
  --ccp-winter-halo: #3bccaa32;
  --ccp-winter-ink: #69dab1;
  background: linear-gradient(150deg, var(--ccp-winter-tint), transparent 56%, var(--ccp-accent-soft)),
    var(--ccp-winter-fill) !important;
  border: 1px solid var(--ccp-winter-edge) !important;
  border-radius: 15px !important;
  box-shadow: var(--ccp-specular), 0 4px 16px -7px var(--ccp-winter-halo) !important;
}
html[data-ccp-theme="light"][data-ccp-enabled="1"] [data-ccp-winter-host="1"] {
  --ccp-winter-edge: #448d7e;
  --ccp-winter-focus: #117961;
  --ccp-winter-halo: #24887438;
  --ccp-winter-ink: #137259;
}

@media (prefers-reduced-transparency: reduce) {
  html[data-ccp-enabled="1"][data-ccp-surface="codex"] :is([data-user-message-bubble="true"], [data-summary-panel-variant="summary"]) {
    background-color: var(--ccp-bg) !important;
    backdrop-filter: none;
  }
  html[data-ccp-enabled="1"] [data-ccp-winter-host="1"] {
    --ccp-winter-fill: var(--ccp-bg);
  }
}

@media (forced-colors: active) {
  html[data-ccp-enabled="1"][data-ccp-surface="codex"] :is([data-user-message-bubble="true"], [data-summary-panel-variant="summary"]) {
    background-color: Canvas !important;
    border-color: CanvasText !important;
    box-shadow: none;
    backdrop-filter: none;
  }
}
html[data-ccp-enabled="1"] [data-ccp-winter-host="1"]:focus-within {
  border-color: var(--ccp-winter-focus) !important;
  box-shadow: var(--ccp-specular), 0 0 0 1px var(--ccp-winter-halo), 0 4px 18px -5px var(--ccp-winter-halo) !important;
}
@property --ccp-work-rim-angle {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}
html[data-ccp-enabled="1"] [data-ccp-winter-host="1"]::after {
  content: "";
  position: absolute;
  inset: -1px;
  z-index: 1;
  padding: 2px;
  border-radius: inherit;
  pointer-events: none;
  background: conic-gradient(from var(--ccp-work-rim-angle),
    transparent 0deg 186deg,
    #888eff33 220deg, #32a7eb93 252deg,
    #4dc9f0 279deg, #51ffd5 305deg, #ecfff9 322deg,
    #4affcc 330deg, #28d5a557 347deg, transparent 360deg);
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  opacity: 0;
  transition: opacity 280ms ease-out;
  animation: ccp-work-rim-spin 2.8s linear infinite paused;
}
html[data-ccp-enabled="1"] [data-ccp-winter-host="1"][data-ccp-working="1"]::after {
  opacity: 1;
  animation-play-state: running;
}
@keyframes ccp-work-rim-spin {
  to { --ccp-work-rim-angle: 360deg; }
}
/* Keep the goal status card visibly rounded even when the native rail tucks under the composer. */
${composerRail} > ${composerRailItem}:has(${goalMetrics}) {
  border: 1px solid var(--ccp-border) !important;
  border-radius: var(--radius-2xl, 16px);
}
${composerRail}[data-composer-rail-placement="above"]:has(> ${composerRailItem}:nth-last-child(1 of [data-composer-rail-item]) ${goalMetrics}) {
  margin-block-end: 4px;
  padding-block-end: 0;
}
${composerRail}:has(> ${composerRailItem}:only-child ${goalMetrics})::after {
  content: none;
}

/* Place the home workspace controls below the composer and its winter scene. */
html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-codex-composer-root][data-composer-placement="home"]:has(> [data-composer-rail] > [data-composer-utility-rail]) {
  display: flex;
  flex-direction: column;
  reading-flow: flex-visual;
}
html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-codex-composer-root][data-composer-placement="home"] > [data-composer-rail]:has(> [data-composer-utility-rail]) {
  order: 1;
  margin-block: 4px 0;
  padding-block-end: 0;
  border-radius: 0 0 16px 16px;
}
html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-codex-composer-root][data-composer-placement="home"] > [data-composer-rail] > [data-composer-utility-rail] {
  border-radius: 0 0 16px 16px;
}

.ccp-winter-scene {
  position: absolute;
  inset-inline: 8px;
  top: -36px;
  height: 40px;
  z-index: 2;
  pointer-events: none;
  user-select: none;
}
.ccp-winter-scene[data-winter-enabled="1"]::before,
.ccp-winter-scene[data-winter-enabled="1"]::after {
  content: "";
  position: absolute;
  inset-inline: 0;
  pointer-events: none;
}
.ccp-winter-scene[data-winter-enabled="1"]::before {
  inset-block: -30px 6px;
  background: radial-gradient(ellipse at 51% 100%, #758fb229, transparent 72%);
}
.ccp-winter-snowfall {
  position: absolute;
  inset: -30px 0 6px;
  overflow: hidden;
  pointer-events: none;
}
.ccp-snowflake {
  position: absolute;
  top: 0;
  width: var(--ccp-flake-size);
  height: var(--ccp-flake-size);
  border-radius: 50%;
  background: #e8f3ff;
  animation: ccp-snowfall 6s linear infinite;
}
html[data-ccp-theme="light"] .ccp-snowflake {
  background: #83a3c1;
}
@keyframes ccp-snowfall {
  0% { opacity: 0; transform: translate(0, -4px); }
  18% { opacity: 0.78; }
  52% { transform: translate(calc(var(--ccp-flake-drift) * -0.45), 32px); }
  83% { opacity: 0.6; }
  100% { opacity: 0; transform: translate(var(--ccp-flake-drift), calc(64px - var(--ccp-flake-depth) - var(--ccp-flake-size))); }
}
.ccp-winter-scene[data-winter-enabled="1"]::after {
  bottom: 6px;
  height: 18px;
  background: linear-gradient(#fbfdff, #e6eef9 74%, #b7cbe1);
  clip-path: var(--ccp-snow-profile);
  opacity: 0;
  transition: clip-path 180ms ease-out, opacity 180ms ease-out;
}
.ccp-winter-scene[data-winter-enabled="1"][data-ccp-snow-present="1"]::after {
  opacity: 1;
}
.ccp-winter-scene[data-winter-enabled="1"][data-ccp-snow-melting="1"]::after {
  transition: clip-path 480ms ease-in, opacity 480ms ease-in;
}
.ccp-winter-cat {
  appearance: none !important;
  position: absolute;
  bottom: -2px;
  z-index: 1;
  width: 44px;
  height: 34px;
  padding: 0 !important;
  border: 0 !important;
  border-radius: 3px;
  background: transparent !important;
  box-shadow: none !important;
  pointer-events: auto;
  touch-action: none;
  -webkit-app-region: no-drag;
  cursor: grab !important;
}
.ccp-winter-cat::before {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--ccp-pet-art, none) center bottom / contain no-repeat;
  pointer-events: none;
  transform: scale(var(--ccp-wall-scale-x, 1), var(--ccp-wall-scale-y, 1));
  transform-origin: var(--ccp-wall-origin, center bottom);
}
.ccp-winter-cat:is([data-pet="powertools-cat"], [data-pet="powertools-clawd"])::before {
  inset-block-start: auto;
  aspect-ratio: var(--ccp-pet-aspect-ratio);
  background-image: var(--ccp-pet-strip);
  background-size: 100% var(--ccp-pet-strip-size);
  background-position: center var(--ccp-pet-frame, 0%);
  image-rendering: pixelated;
}
@media (prefers-reduced-motion: no-preference) {
  .ccp-winter-scene[data-winter-enabled="1"] .ccp-winter-cat::before,
  .ccp-winter-cat[data-expression]::before {
    animation: var(--ccp-pet-animation, none);
  }
}
.ccp-winter-cat[data-cat="lilac"] { --ccp-pet-idle-delay: -1370ms; }
.ccp-winter-cat[data-cat="prism"] { --ccp-pet-idle-delay: -2780ms; }
.ccp-winter-cat[data-cat="prism"]:hover::before { filter: brightness(1.18); }
.ccp-pet-reaction {
  display: none;
  position: absolute;
  inset-inline-end: -3px;
  top: -1px;
  width: 10px;
  height: 10px;
  pointer-events: none;
  background: #f085af;
  clip-path: polygon(50% 25%, 69% 5%, 88% 7%, 100% 27%, 99% 49%, 50% 98%, 1% 49%, 0 27%, 12% 7%, 31% 5%);
}
.ccp-winter-cat[data-expression="love"] .ccp-pet-reaction {
  display: block;
  animation: ccp-pet-heart 900ms var(--ccp-ease-out) both;
}
@keyframes ccp-pet-heart {
  0% { opacity: 0; transform: scale(0.5); }
  24% { opacity: 1; transform: translateY(-3px) scale(1); }
  70% { opacity: 0.95; }
  100% { opacity: 0; transform: translateY(-9px) scale(0.86); }
}
.ccp-winter-cat[hidden] { display: none !important; }
.ccp-winter-scene[data-winter-enabled="1"] .ccp-winter-cat {
  width: clamp(16px, calc((100% - 16px) / 3), 44px);
}
.ccp-winter-cat[data-front="1"] { z-index: 2; }
.ccp-winter-cat[data-stack-top="1"] { bottom: calc(-2px + var(--ccp-cat-stack-lift, 0px)); }
.ccp-winter-cat[data-throwing="1"] { z-index: 3; }
.ccp-winter-cat[data-dragging="1"] { z-index: 3; cursor: grabbing !important; }
.ccp-winter-cat:focus-visible { outline: 2px solid #56e3b9; outline-offset: 1px; }
@media (prefers-reduced-motion: reduce) {
  .ccp-winter-cat[data-expression="love"] .ccp-pet-reaction { animation: none; }
  .ccp-winter-scene[data-winter-enabled="1"]::after,
  .ccp-winter-scene[data-winter-enabled="1"][data-ccp-snow-melting="1"]::after { transition: none; }
  .ccp-snowflake {
    opacity: 0.65;
    animation: none;
    transform: translateY(var(--ccp-flake-rest));
  }
  html[data-ccp-enabled="1"] [data-ccp-winter-host="1"]::after {
    background: linear-gradient(120deg, #40eac5, #42a1cc 45%, #55ecc8);
    animation: none;
    transition: none;
  }
}
.ccp-composer-usage {
  display: inline-flex;
  align-items: center;
  gap: 0.65em;
  padding-inline: 5px;
  max-width: 100%;
  color: var(--ccp-fg-muted);
  font: 500 11px/1.4 var(--ccp-sans);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.ccp-composer-usage [data-metric] { display: inline-flex; align-items: baseline; gap: 0.28em; }
.ccp-composer-usage [data-metric="speed"] { color: var(--ccp-winter-ink, var(--ccp-fg-secondary)); }
.ccp-composer-usage .ccp-metric-label { font-size: 0.9em; }
.ccp-composer-usage[data-placement="footer"] {
  display: flex;
  grid-column: 1 / -1;
  padding: 1px 10px 6px;
}
@media (max-width: 480px) {
  .ccp-composer-usage { gap: 0.4em; font-size: 10px; padding-inline: 2px; }
}

/* Typography & Code Ligatures */
html[data-ccp-enabled="1"][data-ccp-surface="codex"]
:is([data-final-response], [data-local-conversation-final-assistant], [data-turn-response="answer"]) [data-markdown-text-style="assistant-message"] {
  font-weight: 600;

  & :is(strong, b) { font-weight: 700; }
}

html[data-ccp-enabled="1"][data-ccp-surface="codex"] [data-markdown-text-style="assistant-message"]
a:is([href^="https://"], [href^="http://"]) > [data-appearance="inline-mention"] {
  color: color-mix(in oklab, var(--ccp-accent) 58%, var(--ccp-fg));
  text-decoration-line: underline;
  text-underline-offset: 0.16em;
}

html[data-ccp-enabled="1"][data-ccp-cjk="1"] :is([data-message-author-role], [data-markdown-text-style="assistant-message"], .markdown, .prose) :is(p, li, blockquote) {
  line-height: 1.72;
  letter-spacing: 0.006em;
}

html[data-ccp-enabled="1"][data-ccp-ligatures="1"] :is(pre, code, [data-markdown-copy="code-block"]) {
  font-variant-ligatures: contextual common-ligatures !important;
  font-feature-settings: "calt" 1, "liga" 1 !important;
  tab-size: 2;
}

/* Code Blocks & Diff Cards */
html[data-ccp-enabled="1"][data-ccp-code-enh="1"] :is(pre, [data-markdown-copy="code-block"], [class*="CodeBlock--"]) {
  position: relative;
  border: 1px solid var(--ccp-border) !important;
  border-radius: 10px !important;
  box-shadow: var(--ccp-specular), 0 6px 20px -10px rgba(0, 0, 0, 0.4);
  overflow: hidden;
}

.ccp-code-collapsed > pre,
.ccp-code-collapsed pre {
  max-height: 220px !important;
  overflow: hidden !important;
  mask-image: linear-gradient(to bottom, #000 68%, transparent 100%);
}

.ccp-code-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px;
  font-family: var(--ccp-sans);
  font-size: 11px;
  color: var(--ccp-fg-muted);
  background: var(--ccp-pill-bg);
  border-bottom: 1px solid var(--ccp-border);
  user-select: none;
}

.ccp-code-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.ccp-code-badge {
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-accent-soft);
  color: var(--ccp-fg);
  font-family: var(--ccp-mono);
  font-size: 10px;
}

.ccp-code-toggle {
  appearance: none;
  border: 1px solid var(--ccp-border);
  background: transparent;
  color: var(--ccp-fg-secondary);
  border-radius: 6px;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.ccp-code-toggle:hover {
  background: var(--ccp-accent-soft);
  border-color: var(--ccp-accent);
  color: var(--ccp-fg);
}

/* Diff line highlight enhancement */
html[data-ccp-enabled="1"][data-ccp-code-enh="1"] :is([class*="diff-added"], [data-diff-line="added"], .diff-line-addition) {
  background-color: var(--ccp-diff-add) !important;
  border-left: 2px solid #34A853;
}

html[data-ccp-enabled="1"][data-ccp-code-enh="1"] :is([class*="diff-deleted"], [data-diff-line="deleted"], .diff-line-deletion) {
  background-color: var(--ccp-diff-del) !important;
  border-left: 2px solid #EA4335;
}

/* Group native Codex projects without wrapping or moving their rows. */
${projectCard} {
  --ccp-project-outline: color-mix(in oklab, var(--ccp-fg) 25%, transparent);
  margin-block-end: 6px;
  border-radius: 10px;
  background-color: color-mix(in oklab, var(--ccp-bg) 60%, transparent);
  box-shadow: inset 0 0 0 1px var(--ccp-project-outline);
}

${projectCard}:has(${projectRow}[aria-current="page"], ${threadRow}${currentSidebarItem}) {
  --ccp-project-outline: color-mix(in oklab, var(--ccp-accent) 67%, transparent);
}

${projectCard} ${projectRow} {
  background-image: linear-gradient(to bottom, color-mix(in oklab, var(--ccp-accent) 13%, transparent), transparent);
}

${codexSidebar} ${projectRow} span.truncate.select-none {
  color: var(--ccp-fg);
  font-size: 14px;
  font-weight: 650;
}

${projectChats} {
  margin-inline: 10px 4px;
  padding-inline-start: 4px;
  border-inline-start: 1px solid var(--ccp-project-outline);
}

${codexSidebar} ${threadRow} [data-thread-title] {
  color: var(--ccp-fg-secondary);
  font-size: 13px;
  font-weight: 450;
}

${codexSidebar} ${threadRow}${currentSidebarItem} [data-thread-title] {
  color: var(--ccp-fg);
  font-weight: 590;
}

@media (forced-colors: active) {
  ${projectCard} { outline: 1px solid CanvasText; outline-offset: -1px; }
  ${projectChats} { border-inline-start-color: GrayText; }
}

/* Compact Sidebar + Quick Filter */
html[data-ccp-enabled="1"][data-ccp-sidebar-compact="1"] :is(nav, aside) :is(a, button)[class*="px-"],
html[data-ccp-enabled="1"][data-ccp-sidebar-compact="1"] [data-sidebar-cycle-item] {
  padding-top: 4px !important;
  padding-bottom: 4px !important;
  border-radius: 8px !important;
}

.ccp-sidebar-filter-wrap {
  padding: 6px 8px;
  position: relative;
}

.ccp-sidebar-filter {
  width: 100%;
  box-sizing: border-box;
  height: 28px;
  padding: 0 24px 0 9px;
  border-radius: 8px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-pill-bg);
  color: var(--ccp-fg);
  font-family: var(--ccp-sans);
  font-size: 12px;
  outline: none;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}

.ccp-sidebar-filter::placeholder {
  color: var(--ccp-fg-muted);
}

.ccp-sidebar-filter:focus {
  border-color: var(--ccp-accent);
  box-shadow: 0 0 0 2px var(--ccp-accent-soft);
}

/* Custom Thin Scrollbars */
html[data-ccp-enabled="1"] ::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}

html[data-ccp-enabled="1"] ::-webkit-scrollbar-track {
  background: transparent;
}

html[data-ccp-enabled="1"] ::-webkit-scrollbar-thumb {
  background: rgba(130, 140, 165, 0.34);
  border-radius: 999px;
}

html[data-ccp-enabled="1"] ::-webkit-scrollbar-thumb:hover {
  background: rgba(130, 140, 165, 0.56);
}

/* =========================================================
   4. Quick Prompt Capsules Bar above Composer
   ========================================================= */
.ccp-prompts-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 4px 2px 6px;
  font-family: var(--ccp-sans);
  user-select: none;
}

.ccp-prompt-pill {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-pill-bg);
  backdrop-filter: blur(10px);
  color: var(--ccp-fg-secondary);
  font-size: 11.5px;
  line-height: 17px;
  cursor: pointer;
  box-shadow: var(--ccp-specular);
  transition: transform 140ms var(--ccp-ease-spring), border-color 140ms ease, color 140ms ease, background-color 140ms ease;
}

.ccp-prompt-pill:hover {
  transform: translateY(-1px);
  color: var(--ccp-fg);
  border-color: var(--ccp-accent);
  background: var(--ccp-accent-soft);
}

/* =========================================================
   5. Floating Conversation Outline & Navigator Rail
   ========================================================= */
.ccp-outline-host {
  position: fixed;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  font-family: var(--ccp-sans);
  pointer-events: none;
}

.ccp-outline-rail {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 8px 6px;
  border-radius: 999px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-panel-bg);
  backdrop-filter: blur(var(--ccp-blur)) saturate(140%);
  box-shadow: var(--ccp-specular), var(--ccp-shadow);
  max-height: 48vh;
  overflow-y: auto;
}

.ccp-outline-tick {
  appearance: none;
  width: 12px;
  height: 5px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: var(--ccp-fg-muted);
  opacity: 0.45;
  cursor: pointer;
  transition: width 140ms var(--ccp-ease-spring), opacity 140ms ease, background-color 140ms ease;
}

.ccp-outline-tick:hover,
.ccp-outline-tick[data-active="1"] {
  width: 20px;
  opacity: 1;
  background: var(--ccp-accent);
  box-shadow: 0 0 8px var(--ccp-accent);
}

.ccp-outline-actions {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ccp-icon-btn {
  appearance: none;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-panel-bg);
  backdrop-filter: blur(var(--ccp-blur));
  color: var(--ccp-fg-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  cursor: pointer;
  box-shadow: var(--ccp-specular), var(--ccp-shadow);
  transition: transform 140ms var(--ccp-ease-spring), border-color 140ms ease, color 140ms ease;
}

.ccp-icon-btn:hover {
  transform: scale(1.06);
  color: var(--ccp-fg);
  border-color: var(--ccp-accent);
}

.ccp-outline-drawer {
  pointer-events: auto;
  position: fixed;
  right: 54px;
  top: 50%;
  transform: translateY(-50%);
  width: 292px;
  max-height: 62vh;
  z-index: 2147483001;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border-radius: 14px;
  border: 1px solid var(--ccp-border-strong);
  background: var(--ccp-popover-bg);
  backdrop-filter: blur(calc(var(--ccp-blur) + 4px)) saturate(145%);
  box-shadow: var(--ccp-specular), var(--ccp-shadow);
  color: var(--ccp-fg);
}

.ccp-outline-drawer[hidden] {
  display: none !important;
}

.ccp-outline-search {
  width: 100%;
  box-sizing: border-box;
  height: 28px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-pill-bg);
  color: var(--ccp-fg);
  font-size: 12px;
  outline: none;
}

.ccp-outline-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  overflow-y: auto;
  max-height: 44vh;
}

.ccp-outline-item {
  appearance: none;
  display: flex;
  align-items: flex-start;
  gap: 7px;
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ccp-fg-secondary);
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
}

.ccp-outline-item:hover,
.ccp-outline-item[data-active="1"] {
  background: var(--ccp-accent-soft);
  border-color: color-mix(in srgb, var(--ccp-accent) 34%, transparent);
  color: var(--ccp-fg);
}

.ccp-outline-num {
  flex: none;
  font-family: var(--ccp-mono);
  font-size: 10.5px;
  color: var(--ccp-accent);
  padding-top: 1px;
}

.ccp-outline-text {
  flex: 1 1 auto;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

/* =========================================================
   6. Settings Cat Fallback & Optical Glass Settings Modal
   ========================================================= */
.ccp-winter-cat.ccp-prism-fallback {
  position: fixed;
  right: 14px;
  bottom: 16px;
  z-index: 2147483002;
  cursor: pointer !important;
}

.ccp-modal-logo {
  width: 8px;
  height: 8px;
  flex: none;
  border-radius: 999px;
  background: var(--ccp-prism-grad);
  box-shadow: 0 0 8px var(--ccp-accent);
}

.ccp-modal {
  box-sizing: border-box;
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 0;
  width: min(640px, calc(100% - 32px));
  max-height: min(760px, calc(100dvh - 32px));
  flex-direction: column;
  border-radius: 20px;
  border: 1px solid var(--ccp-border-strong);
  background: linear-gradient(145deg, var(--ccp-accent-soft), transparent 45%), var(--ccp-bg);
  box-shadow: var(--ccp-specular), var(--ccp-shadow);
  color: var(--ccp-fg);
  color-scheme: dark;
  accent-color: var(--ccp-accent);
  font: 13px/1.45 var(--ccp-sans);
  overflow: hidden;
  overscroll-behavior: contain;
}

.ccp-modal[open] { display: flex; }

.ccp-modal::backdrop {
  background: #080b136e;
  overflow: hidden;
  overscroll-behavior: contain;
}

html[data-ccp-theme="light"] .ccp-modal { color-scheme: light; }
html[data-ccp-theme="light"] .ccp-modal::backdrop { background: #14213c4d; }

@supports (backdrop-filter: blur(1px)) {
  .ccp-modal {
    background: linear-gradient(145deg, var(--ccp-accent-soft), transparent 45%), var(--ccp-popover-bg);
    backdrop-filter: blur(var(--ccp-blur)) saturate(135%);
  }
}

@supports (corner-shape: squircle) {
  .ccp-modal { border-radius: 30px; corner-shape: squircle; }
  .ccp-modal .ccp-card { border-radius: 16px; corner-shape: squircle; }
}

@media (prefers-reduced-transparency: reduce) {
  .ccp-modal {
    background: var(--ccp-bg);
    backdrop-filter: none;
  }
}

@media (prefers-reduced-motion: no-preference) {
  @supports (transition-behavior: allow-discrete) and (overlay: auto) {
    .ccp-modal {
      opacity: 0;
      transform: translateY(5px) scale(.99);
      transition: opacity 160ms ease, transform 180ms var(--ccp-ease-out),
        display 180ms allow-discrete, overlay 180ms allow-discrete;
    }
    .ccp-modal[open] { opacity: 1; transform: none; }
    .ccp-modal::backdrop {
      opacity: 0;
      transition: opacity 160ms ease, display 180ms allow-discrete, overlay 180ms allow-discrete;
    }
    .ccp-modal[open]::backdrop { opacity: 1; }
    @starting-style {
      .ccp-modal[open] { opacity: 0; transform: translateY(5px) scale(.99); }
      .ccp-modal[open]::backdrop { opacity: 0; }
    }
  }
}

.ccp-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 16px 20px 8px;
}

.ccp-modal-title-wrap {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
}

.ccp-modal-close { width: 32px; padding-inline: 0; }

.ccp-modal-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
}

.ccp-modal-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-accent-soft);
  color: var(--ccp-accent);
}

.ccp-modal-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 20px;
  border-bottom: 1px solid var(--ccp-border);
}

.ccp-tab-btn {
  appearance: none;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--ccp-fg-muted);
  font-size: 12.5px;
  font-weight: 500;
  padding: 8px 10px 9px;
  cursor: pointer;
}

.ccp-tab-btn[data-active="1"] {
  color: var(--ccp-fg);
  border-bottom-color: var(--ccp-accent);
}

.ccp-tab-btn:hover { color: var(--ccp-fg); }

.ccp-modal-body {
  min-height: 0;
  padding: 14px 20px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ccp-card {
  padding: 10px 14px;
  border-radius: 12px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-card-bg);
  box-shadow: var(--ccp-specular);
  display: flex;
  flex-direction: column;
}

.ccp-card-title {
  margin: 0;
  padding: 3px 0 7px;
  color: var(--ccp-fg);
  font-size: 13px;
  font-weight: 650;
}

.ccp-card > .ccp-row {
  min-height: 40px;
  padding-block: 7px;
}

.ccp-card > .ccp-row + .ccp-row {
  border-top: 1px solid var(--ccp-border);
}

.ccp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ccp-row-label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  overflow-wrap: anywhere;
}

.ccp-label-main {
  font-size: 13px;
  font-weight: 500;
  color: var(--ccp-fg);
}

.ccp-label-sub {
  font-size: 11.5px;
  color: var(--ccp-fg-muted);
}

.ccp-seg {
  display: inline-flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  padding: 2px;
  border-radius: 9px;
  border: 1px solid var(--ccp-border);
  background: var(--ccp-pill-bg);
  gap: 2px;
}

.ccp-seg-btn {
  appearance: none;
  border: 0;
  border-radius: 7px;
  min-height: 28px;
  padding: 4px 8px;
  background: transparent;
  color: var(--ccp-fg-muted);
  font-size: 12px;
  cursor: pointer;
}

.ccp-seg-btn[data-active="1"] {
  background: var(--ccp-accent-soft);
  box-shadow: inset 0 0 0 1px var(--ccp-border-strong);
  color: var(--ccp-fg);
  font-weight: 600;
}

.ccp-btn {
  appearance: none;
  border: 1px solid var(--ccp-border-strong);
  background: var(--ccp-pill-bg);
  color: var(--ccp-fg);
  flex-shrink: 0;
  min-height: 30px;
  padding: 5px 12px;
  border-radius: 8px;
  font-size: 12px;
  cursor: pointer;
}

.ccp-btn:hover {
  border-color: var(--ccp-accent);
  background: var(--ccp-accent-soft);
}

.ccp-btn-primary {
  border-color: var(--ccp-accent);
  background: var(--ccp-accent-soft);
  font-weight: 600;
}

.ccp-range-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ccp-range-value {
  color: var(--ccp-fg-secondary);
  min-width: 4ch;
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.ccp-modal .ccp-slider {
  appearance: auto;
  width: clamp(80px, 25vw, 150px);
  min-width: 0;
  cursor: pointer;
}

@media (forced-colors: none) {
  .ccp-modal .ccp-slider {
    --ccp-range-track-size: 6px;
    --ccp-range-thumb-size: 14px;
    --ccp-range-track: #858795;
    --ccp-range-track: color-mix(in oklab, var(--ccp-fg) 52%, var(--ccp-bg));
    --ccp-range-stop: calc(var(--ccp-range-thumb-size) / 2 + (100% - var(--ccp-range-thumb-size)) * var(--ccp-range-progress, 0));
    --ccp-range-direction: to right;
    appearance: none;
    height: 26px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
  }

  .ccp-modal .ccp-slider:dir(rtl) { --ccp-range-direction: to left; }

  .ccp-modal .ccp-slider::-webkit-slider-runnable-track {
    height: var(--ccp-range-track-size);
    border: 0;
    border-radius: 999px;
    background: linear-gradient(var(--ccp-range-direction),
      var(--ccp-accent) var(--ccp-range-stop), var(--ccp-range-track) var(--ccp-range-stop));
  }

  .ccp-modal .ccp-slider::-webkit-slider-thumb {
    appearance: none;
    width: var(--ccp-range-thumb-size);
    height: var(--ccp-range-thumb-size);
    margin-top: calc((var(--ccp-range-track-size) - var(--ccp-range-thumb-size)) / 2);
    border: 0;
    border-radius: 50%;
    background: var(--ccp-accent);
    box-shadow: 0 0 0 2px var(--ccp-bg);
  }

  .ccp-modal .ccp-slider::-moz-range-track {
    height: var(--ccp-range-track-size);
    border: 0;
    border-radius: 999px;
    background: var(--ccp-range-track);
  }

  .ccp-modal .ccp-slider::-moz-range-progress {
    height: var(--ccp-range-track-size);
    border-radius: 999px;
    background: var(--ccp-accent);
  }

  .ccp-modal .ccp-slider::-moz-range-thumb {
    width: var(--ccp-range-thumb-size);
    height: var(--ccp-range-thumb-size);
    border: 0;
    border-radius: 50%;
    background: var(--ccp-accent);
    box-shadow: 0 0 0 2px var(--ccp-bg);
  }
}

.ccp-pet-select {
  max-width: 65%;
  min-height: 30px;
  padding: 3px 9px;
  font: 500 12px var(--ccp-sans);
  color: var(--ccp-fg);
  background: var(--ccp-panel-bg);
  border: 1px solid var(--ccp-border-strong);
  border-radius: 8px;
}
.ccp-pet-credit {
  color: var(--ccp-accent);
  font-size: 11px;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.ccp-modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 20px;
  border-top: 1px solid var(--ccp-border);
  font-size: 11.5px;
  color: var(--ccp-fg-muted);
}

.ccp-modal-actions,
.ccp-prompt-form {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ccp-prompt-form { flex-wrap: wrap; }
.ccp-prompt-form .ccp-outline-search { flex: 1 1 9rem; min-width: 0; }

.ccp-switch {
  width: 36px;
  height: 20px;
  flex: none;
  margin: 0;
  appearance: none;
  border: 1px solid var(--ccp-fg-muted);
  border-radius: 999px;
  background: var(--ccp-border-strong);
  position: relative;
  cursor: pointer;
}

.ccp-switch::after {
  content: "";
  position: absolute;
  top: 1px;
  left: 1px;
  width: 16px;
  height: 16px;
  border-radius: 999px;
  background: #ffffff;
}

.ccp-switch:checked {
  background: var(--ccp-accent);
  border-color: var(--ccp-accent);
}

.ccp-switch:checked::after {
  transform: translateX(16px);
}

.ccp-modal :is(button, input, select, a):focus-visible {
  outline: 2px solid var(--ccp-accent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: no-preference) {
  .ccp-switch { transition: background-color 150ms ease; }
  .ccp-switch::after { transition: transform 150ms var(--ccp-ease-out); }
}

@media (max-width: 540px) {
  .ccp-modal { width: calc(100% - 16px); max-height: calc(100dvh - 16px); }
  .ccp-modal-head, .ccp-modal-tabs, .ccp-modal-body, .ccp-modal-foot { padding-inline: 12px; }
  .ccp-card > .ccp-row:has(.ccp-seg, .ccp-range-group) { flex-wrap: wrap; gap: 6px; }
  .ccp-card > .ccp-row:has(.ccp-seg, .ccp-range-group) > .ccp-row-label { flex-basis: 100%; }
  .ccp-modal-foot { flex-wrap: wrap; }
}

@media (forced-colors: active) {
  .ccp-modal :is(button, input, select, a):focus-visible { outline-color: Highlight; }
  .ccp-modal .ccp-switch { appearance: auto; }
  .ccp-modal .ccp-switch::after { display: none; }
  .ccp-modal .ccp-seg-btn[data-active="1"] { border: 1px solid Highlight; }
}

@media (forced-colors: none) {
  @supports (background-clip: text) and (color: color-mix(in oklab, black, white)) {
    html[data-ccp-woodfish-reply-color="1"][data-ccp-wallpaper="on"] {
      --ccp-reply-wallpaper-filter: drop-shadow(0 0 1.2px var(--ccp-bg));
    }
    html[data-ccp-woodfish-reply-color="1"] [data-markdown-text-style="assistant-message"]
    li:not(:where([data-ccp-woodfish-revealing], [data-ccp-woodfish-revealing] *)) {
      color: ${replyStops[0]};
    }
    html[data-ccp-woodfish-reply-color="1"] [data-markdown-text-style="assistant-message"]
    :is(p, h1, h2, h3, h4, h5, h6, td, th, li > :where(span, strong, em, del)):not(:where([data-ccp-woodfish-revealing], [data-ccp-woodfish-revealing] *, pre *, code *, .katex, .katex *, [role="math"])) {
      background-image: linear-gradient(to right in oklab, ${replyGradient});
      background-size: min(40ch, 100%) 100%;
      background-repeat: repeat-x;
      background-clip: text;
      -webkit-text-fill-color: transparent;
      &:not(:has(p)) {
        filter: var(--ccp-reply-wallpaper-filter, none);
      }
    }
    html[data-ccp-woodfish-reply-color="1"] [data-markdown-text-style="assistant-message"]
    :is(a, pre, code, mark, button, svg, .katex, [role="math"]) {
      -webkit-text-fill-color: currentColor;
    }

    html[data-ccp-woodfish-code-color="1"] :is([data-code-block-source="true"], pre code)
    span:is([class^="hljs-"], [class*=" hljs-"]):not(:has(span)) {
      background-image: linear-gradient(115deg in oklab, currentColor 10%,
        color-mix(in oklab, currentColor 84%, var(--ccp-accent)));
      background-clip: text;
      -webkit-text-fill-color: transparent;
    }
  }
}
`;
}
