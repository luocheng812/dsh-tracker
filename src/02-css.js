  var CSS = `
/* ─────────────────────────────────────────────────────────────
   项目看板 · dsh-project-hub — visual system
   Scoped to .dph-root (hub) and .dph-set-root (DSH Settings).
   All colours resolve from DSH alias tokens so light / dark both hold.
   ───────────────────────────────────────────────────────────── */
.dph-root {
  --dph-bg: var(--dsw-alias-bg-base, #ffffff);
  --dph-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --dph-well: color-mix(in srgb, var(--dph-text) 4.5%, transparent);
  --dph-well-strong: color-mix(in srgb, var(--dph-text) 8%, transparent);
  --dph-line: var(--dsw-alias-border-l2, rgba(20, 30, 50, 0.1));
  --dph-line-soft: var(--dsw-alias-border-l1, rgba(20, 30, 50, 0.05));
  --dph-line-strong: var(--dsw-alias-border-l3, rgba(20, 30, 50, 0.15));
  --dph-text: var(--dsw-alias-label-primary, #0f1115);
  --dph-text-2: var(--dsw-alias-label-secondary, #5d6675);
  --dph-text-3: var(--dsw-alias-label-tertiary, #81858c);
  --dph-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --dph-accent-soft: color-mix(in srgb, var(--dph-accent) 9%, transparent);
  --dph-accent-line: color-mix(in srgb, var(--dph-accent) 34%, transparent);
  --dph-ok: var(--dsw-alias-state-success-primary, #22c55e);
  --dph-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --dph-err: var(--dsw-alias-state-error-primary, #ec1313);
  --dph-idle: var(--dsw-alias-state-idle-primary, #adb2b8);
  --dph-merged: #8a63d2;
  --dph-ok-ink: color-mix(in srgb, var(--dph-ok) 56%, var(--dph-text));
  --dph-warn-ink: color-mix(in srgb, var(--dph-warn) 58%, var(--dph-text));
  --dph-err-ink: color-mix(in srgb, var(--dph-err) 58%, var(--dph-text));
  --dph-merged-ink: color-mix(in srgb, var(--dph-merged) 62%, var(--dph-text));
  --dph-primary-fill: var(--dsw-alias-button-primary-fill, #0f1115);
  --dph-primary-hover: var(--dsw-alias-button-primary-hover, #43454a);
  --dph-on-primary: var(--dsw-alias-label-primary-inverted, #ffffff);
  --dph-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
  --dph-tab-active: color-mix(in srgb, var(--dph-surface) 86%, var(--dph-text));
  --dph-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  --dph-font: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif);
  --dph-radius-card: 16px;
  --dph-radius: 12px;
  --dph-shadow-sm: 0 1px 2px rgba(15, 17, 21, 0.04), 0 2px 8px -4px rgba(15, 17, 21, 0.06);
  --dph-shadow-md: 0 1px 2px rgba(15, 17, 21, 0.04), 0 18px 40px -24px rgba(15, 17, 21, 0.22);
  position: relative;
  height: 100%;
  overflow: auto;
  box-sizing: border-box;
  padding: 0;
  background:
    radial-gradient(1100px 420px at 12% -10%, color-mix(in srgb, var(--dph-accent) 9%, transparent), transparent 72%),
    radial-gradient(900px 380px at 94% -14%, color-mix(in srgb, var(--dph-accent) 6%, transparent), transparent 70%),
    var(--dph-bg);
  color: var(--dph-text);
  font-family: var(--dph-font);
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.dph-root *, .dph-root *::before, .dph-root *::after { box-sizing: border-box; }
.dph-root button, .dph-root input, .dph-root select, .dph-root textarea { font-family: inherit; }
.dph-root button { -webkit-tap-highlight-color: transparent; }
.dph-root a { color: var(--dph-accent); text-decoration: none; }
.dph-root a:hover { text-decoration: underline; }
.dph-root :focus-visible { outline: 2px solid var(--dph-accent); outline-offset: 2px; }
.dph-root ::selection { background: color-mix(in srgb, var(--dph-accent) 24%, transparent); }
.dph-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.dph-root ::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dph-text) 16%, transparent); border-radius: 99px; border: 3px solid transparent; background-clip: content-box; }
.dph-root ::-webkit-scrollbar-track { background: transparent; }

/* ── Shell ─────────────────────────────────────────────────── */
.dph-shell { width: 100%; max-width: 1300px; margin: 0 auto; padding: 28px 32px 52px; }

/* ── Header ────────────────────────────────────────────────── */
.dph-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 16px; }
.dph-heading { display: flex; align-items: center; gap: 14px; min-width: 0; }
.dph-brand {
  flex: none; width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center;
  color: var(--dph-accent);
  background: linear-gradient(155deg, color-mix(in srgb, var(--dph-accent) 16%, var(--dph-surface)), color-mix(in srgb, var(--dph-accent) 5%, var(--dph-surface)));
  border: 1px solid color-mix(in srgb, var(--dph-accent) 22%, var(--dph-line));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), var(--dph-shadow-sm);
}
.dph-eyebrow { font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dph-text-3); margin: 0 0 3px; }
.dph-title { font-size: 28px; line-height: 1.16; font-weight: 700; letter-spacing: -0.025em; margin: 0; color: var(--dph-text); }
.dph-subtitle { color: var(--dph-text-2); font-size: 13px; line-height: 1.5; margin-top: 4px; }
.dph-header-actions { display: flex; align-items: center; gap: 8px; flex: none; padding-top: 4px; }

/* ── Buttons ───────────────────────────────────────────────── */
.dph-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 13px;
  border-radius: 10px; border: 1px solid var(--dph-line); background: var(--dph-surface); color: var(--dph-text);
  font-size: 12.5px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer;
  box-shadow: var(--dph-shadow-sm);
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
}
.dph-btn:hover { background: color-mix(in srgb, var(--dph-text) 4%, var(--dph-surface)); border-color: var(--dph-line-strong); }
.dph-btn:active { transform: translateY(0.5px); }
.dph-btn.primary { background: var(--dph-primary-fill); border-color: var(--dph-primary-fill); color: var(--dph-on-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(15, 17, 21, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.08); }
.dph-btn.primary:hover { background: var(--dph-primary-hover); border-color: var(--dph-primary-hover); color: var(--dph-on-primary); }
.dph-btn.danger { color: var(--dph-err-ink); border-color: color-mix(in srgb, var(--dph-err) 30%, var(--dph-line)); background: transparent; box-shadow: none; }
.dph-btn.danger:hover { background: color-mix(in srgb, var(--dph-err) 9%, transparent); border-color: color-mix(in srgb, var(--dph-err) 46%, var(--dph-line)); color: var(--dph-err-ink); }
.dph-btn:disabled, .dph-btn:disabled:hover { opacity: 0.42; cursor: default; background: var(--dph-surface); border-color: var(--dph-line); color: var(--dph-text); box-shadow: none; transform: none; }
.dph-btn.primary:disabled, .dph-btn.primary:disabled:hover { background: var(--dph-primary-fill); border-color: var(--dph-primary-fill); color: var(--dph-on-primary); }
.dph-btn.danger:disabled { background: transparent; color: var(--dph-err-ink); border-color: color-mix(in srgb, var(--dph-err) 30%, var(--dph-line)); }
.dph-btn .dph-glyph { flex: none; }
.dph-glyph { display: inline-block; vertical-align: -2px; flex: none; }

/* ── Status chips ──────────────────────────────────────────── */
.dph-status { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 16px; }
.dph-chip {
  display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--dph-line); background: color-mix(in srgb, var(--dph-surface) 72%, transparent);
  font-size: 11.5px; font-weight: 500; color: var(--dph-text-2); white-space: nowrap;
  backdrop-filter: blur(6px);
}
.dph-chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dph-idle); flex: none; }
.dph-chip.ok .dot { background: var(--dph-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-ok) 16%, transparent); }
.dph-chip.bad .dot { background: var(--dph-err); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-err) 16%, transparent); }
.dph-chip.warn .dot { background: var(--dph-warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-warn) 16%, transparent); }
.dph-chip.ok { color: color-mix(in srgb, var(--dph-ok) 42%, var(--dph-text)); }
.dph-chip.bad { color: var(--dph-err-ink); }

/* ── Layout / cards ────────────────────────────────────────── */
.dph-grid { display: grid; grid-template-columns: 288px minmax(0, 1fr); gap: 20px; align-items: start; }
.dph-card {
  background: var(--dph-surface); border: 1px solid var(--dph-line); border-radius: var(--dph-radius-card);
  padding: 16px; min-width: 0; box-shadow: var(--dph-shadow-md);
}
.dph-card > h3 { margin: 2px 2px 11px; font-size: 11.5px; font-weight: 650; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dph-text-3); }
.dph-root h3 { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dph-text-3); margin: 22px 0 10px; }
.dph-root .dph-form > h3 { font-size: 13px; letter-spacing: -0.005em; text-transform: none; color: var(--dph-text); margin: 0 0 12px; }
.dph-root .dph-ms-head h3 { margin: 0; }
.dph-main { padding: 20px 22px 22px; }

/* ── Repositories sidebar ──────────────────────────────────── */
.dph-repo {
  position: relative; display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent;
  color: var(--dph-text); padding: 9px 11px; border-radius: 12px; cursor: pointer; margin-bottom: 2px;
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.dph-repo:hover { background: var(--dph-hover); }
.dph-repo.active {
  background: var(--dph-accent-soft); border-color: var(--dph-accent-line);
  box-shadow: inset 2px 0 0 var(--dph-accent);
}
.dph-repo .name { font-weight: 600; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
.dph-repo.active .name { color: var(--dph-text); }
.dph-repo .meta { font-size: 11.5px; color: var(--dph-text-3); margin-top: 4px; display: flex; align-items: center; flex-wrap: wrap; gap: 5px 6px; }

/* ── Badges ────────────────────────────────────────────────── */
.dph-badge {
  display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 550; padding: 0 7px; height: 19px; line-height: 1;
  border-radius: 6px; background: var(--dph-well); color: var(--dph-text-2); margin-left: 6px; vertical-align: middle; letter-spacing: 0.005em;
}
.dph-badge.github, .dph-badge.gitee { background: var(--dph-well); color: var(--dph-text-2); font-weight: 550; }
.dph-badge.github::before, .dph-badge.gitee::before { content: ''; width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dph-text-2); }
.dph-badge.gitee::before { background: var(--dph-err); }
.dph-badge.open { background: color-mix(in srgb, var(--dph-ok) 13%, transparent); color: var(--dph-ok-ink); }
.dph-badge.closed { background: var(--dph-well); color: var(--dph-text-2); }
.dph-badge.merged { background: color-mix(in srgb, var(--dph-merged) 15%, transparent); color: var(--dph-merged-ink); }
.dph-repo .dph-badge { margin-left: 2px; }
.dph-repo .meta .dph-badge { margin-left: 0; }

/* ── Tabs (segmented) ──────────────────────────────────────── */
.dph-tabs {
  display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 12px;
  border: 1px solid var(--dph-line); background: color-mix(in srgb, var(--dph-text) 4.5%, transparent);
  margin-bottom: 12px; max-width: 100%; overflow-x: auto;
}
.dph-tab {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 14px; border: 0; border-radius: 9px;
  background: transparent; color: var(--dph-text-2); font-size: 12.5px; font-weight: 500; white-space: nowrap; cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.dph-tab:hover { color: var(--dph-text); }
.dph-tab.active {
  background: var(--dph-tab-active); color: var(--dph-text); font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 17, 21, 0.12), 0 0 0 1px var(--dph-line-soft);
}
.dph-tab .dph-glyph { opacity: 0.75; }
.dph-tab.active .dph-glyph { color: var(--dph-accent); opacity: 1; }

/* ── Toolbar ───────────────────────────────────────────────── */
.dph-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dph-toolbar .grow { flex: 1 1 auto; }
.dph-toolbar .dph-tabs { margin-bottom: 0; }
.dph-toolbar .dph-input { width: 236px; max-width: 100%; height: 32px; flex: 0 1 236px; }

/* ── Inputs ────────────────────────────────────────────────── */
.dph-input, .dph-select, .dph-textarea {
  width: 100%; border: 1px solid var(--dph-line); border-radius: 10px; background: var(--dph-surface);
  color: var(--dph-text); font-size: 13px; padding: 8px 10px; line-height: 1.4;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.dph-input::placeholder, .dph-textarea::placeholder { color: var(--dph-text-3); opacity: 1; }
.dph-input:hover, .dph-select:hover, .dph-textarea:hover { border-color: var(--dph-line-strong); }
.dph-input:focus, .dph-select:focus, .dph-textarea:focus,
.dph-input:focus-visible, .dph-select:focus-visible, .dph-textarea:focus-visible {
  outline: none; border-color: var(--dph-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-accent) 18%, transparent);
  background: var(--dph-surface);
}
.dph-input:disabled, .dph-select:disabled, .dph-textarea:disabled { opacity: 0.55; cursor: not-allowed; }
.dph-textarea { min-height: 104px; resize: vertical; line-height: 1.6; padding: 9px 11px; }
.dph-select { appearance: none; padding-right: 28px; cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--dph-text-3) 50%), linear-gradient(135deg, var(--dph-text-3) 50%, transparent 50%);
  background-position: calc(100% - 14px) calc(50% - 2px), calc(100% - 10px) calc(50% - 2px); background-size: 4px 4px, 4px 4px; background-repeat: no-repeat; }
.dph-field { margin-bottom: 13px; }
.dph-field > label { display: block; font-size: 12px; font-weight: 600; color: var(--dph-text-2); margin-bottom: 5px; letter-spacing: 0.005em; }
.dph-field .dph-textarea { min-height: 120px; }

/* ── List / rows ───────────────────────────────────────────── */
.dph-list { display: flex; flex-direction: column; gap: 8px; }
.dph-row {
  display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border: 1px solid var(--dph-line); border-radius: 14px;
  background: var(--dph-surface); cursor: pointer; text-align: left; width: 100%; color: inherit; font-size: 13px;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.dph-row:hover { border-color: var(--dph-accent-line); background: color-mix(in srgb, var(--dph-accent) 3%, var(--dph-surface)); box-shadow: var(--dph-shadow-sm); }
.dph-row:focus-visible { outline-offset: 1px; }
.dph-row::after { content: '›'; align-self: center; flex: none; font-size: 19px; line-height: 1; color: var(--dph-text-3); opacity: 0.6; margin-left: 2px; transition: transform 0.15s ease, color 0.15s ease, opacity 0.15s ease; }
.dph-row:hover::after { color: var(--dph-accent); opacity: 1; transform: translateX(2px); }
.dph-row .num {
  flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 44px; height: 24px; padding: 0 8px;
  border-radius: 8px; border: 1px solid var(--dph-line-soft); background: var(--dph-well); color: var(--dph-text-2);
  font-family: var(--dph-mono); font-size: 11.5px; font-weight: 500; letter-spacing: -0.02em; margin-top: 1px; font-variant-numeric: tabular-nums;
}
.dph-row .title { font-weight: 600; font-size: 14px; line-height: 1.42; letter-spacing: -0.006em; overflow-wrap: anywhere; color: var(--dph-text); }
.dph-row .meta { color: var(--dph-text-3); font-size: 12px; line-height: 1.5; margin-top: 5px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dph-row .meta .dph-tag { color: var(--dph-text-2); background: var(--dph-well); border: 1px solid var(--dph-line-soft); border-radius: 6px; padding: 0 6px; height: 19px; display: inline-flex; align-items: center; font-size: 11px; font-weight: 500; }
.dph-row .meta .dph-count { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.dph-row .meta .dph-count .dph-glyph { opacity: 0.8; }
.dph-state { display: inline-flex; align-items: center; gap: 5px; font-weight: 500; }
.dph-state-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dph-idle); flex: none; }
.dph-state.s-open { color: var(--dph-ok-ink); }
.dph-state.s-open .dph-state-dot { background: var(--dph-ok); }
.dph-state.s-closed .dph-state-dot { background: var(--dph-idle); }
.dph-state.s-merged { color: var(--dph-merged-ink); }
.dph-state.s-merged .dph-state-dot { background: var(--dph-merged); }

/* ── Row metadata details ─────────────────────────────────── */
.dph-repos { display: flex; flex-direction: column; gap: 2px; }
.dph-branch { display: inline-flex; align-items: center; gap: 4px; color: var(--dph-text-3); font-size: 11.5px; }
.dph-branch .dph-glyph { opacity: 0.7; }
.dph-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.dph-time { color: var(--dph-text-3); font-size: 11.5px; font-variant-numeric: tabular-nums; margin-left: auto; }
.dph-milestone { display: inline-flex; align-items: center; gap: 4px; color: var(--dph-text-2); font-size: 12px; }
.dph-milestone .dph-glyph { opacity: 0.7; }
.dph-author { color: var(--dph-text-2); font-size: 12px; font-weight: 500; }
.dph-repo .dph-branch { font-size: 11.5px; }

/* ── Milestone cards ──────────────────────────────────────── */
.dph-ms-card { display: flex; gap: 16px; align-items: flex-start; justify-content: space-between; padding: 16px 18px; border-radius: 16px; box-shadow: var(--dph-shadow-sm); }
.dph-ms-body { flex: 1 1 auto; min-width: 0; }
.dph-ms-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dph-ms-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: var(--dph-accent-soft); color: var(--dph-accent); flex: none; }
.dph-ms-title { font-size: 14px; font-weight: 650; letter-spacing: -0.005em; line-height: 1.4; }
.dph-ms-desc { color: var(--dph-text-2); font-size: 12.5px; line-height: 1.55; margin: 6px 0 0 36px; white-space: pre-wrap; }
.dph-ms-meta { margin: 10px 0 8px 36px; gap: 4px 14px; }
.dph-ms-card .dph-bar { margin-left: 36px; }
.dph-ms-meta .dph-due { display: inline-flex; align-items: center; gap: 4px; }
.dph-progress-label { font-variant-numeric: tabular-nums; }

/* ── Empty / loading ───────────────────────────────────────── */
.dph-empty { color: var(--dph-text-3); padding: 30px 12px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; font-size: 12.5px; }
.dph-empty-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--dph-well); color: var(--dph-text-3); }
.dph-empty-text { line-height: 1.5; }
.dph-loading { flex-direction: row; gap: 8px; padding: 22px 12px; }
.dph-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--dph-well-strong); border-top-color: var(--dph-accent); animation: dph-spin 0.7s linear infinite; flex: none; }
@keyframes dph-spin { to { transform: rotate(360deg); } }

/* ── Banners ───────────────────────────────────────────────── */
.dph-error { background: color-mix(in srgb, var(--dph-err) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dph-err) 28%, transparent); color: var(--dph-err-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; white-space: pre-wrap; font-size: 12.5px; }
.dph-note { background: color-mix(in srgb, var(--dph-warn) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dph-warn) 26%, transparent); color: var(--dph-warn-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; font-size: 12.5px; line-height: 1.55; }

/* ── Detail surfaces ───────────────────────────────────────── */
.dph-detail-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }
.dph-detail-head > .dph-btn:first-child {
  background: transparent; border-color: transparent; box-shadow: none; padding: 0 8px 0 4px; margin-left: -4px; color: var(--dph-text-2); font-weight: 500;
}
.dph-detail-head > .dph-btn:first-child:hover { background: var(--dph-hover); color: var(--dph-text); }
.dph-detail-head .dph-badge { margin-left: 0; }
.dph-detail-head .dph-btn + .dph-badge { margin-left: 2px; }
.dph-repo-head { gap: 8px; margin-bottom: 14px; }
.dph-repo-title { font-size: 19px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.3; overflow-wrap: anywhere; }
.dph-repo-head .dph-badge { margin-left: 0; }
.dph-repo-head > a { display: inline-flex; align-items: center; height: 24px; padding: 0 6px; border-radius: 7px; color: var(--dph-text-3); font-size: 12px; }
.dph-repo-head > a:hover { background: var(--dph-hover); color: var(--dph-accent); text-decoration: none; }
.dph-detail-title { font-size: 23px; line-height: 1.32; font-weight: 700; letter-spacing: -0.02em; margin: 6px 0 10px; overflow-wrap: anywhere; color: var(--dph-text); }
.dph-prose { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-well); border: 1px solid var(--dph-line-soft); border-radius: 14px; padding: 15px 17px; max-height: 42vh; overflow: auto; font-size: 13.5px; line-height: 1.72; color: var(--dph-text); }
.dph-kv { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; color: var(--dph-text-2); font-size: 12px; margin: 8px 0 12px; }
.dph-kv .dph-chip { height: 22px; padding: 0 8px; font-size: 11px; background: var(--dph-well); border-color: transparent; }
.dph-comments > h3, .dph-root h3.dph-section-title { font-size: 12px !important; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dph-text-3); margin: 22px 0 10px !important; }
.dph-comment { border: 1px solid var(--dph-line); border-radius: 14px; padding: 11px 14px; margin-bottom: 8px; background: var(--dph-surface); }
.dph-comment .dph-kv { margin: 0 0 5px; gap: 4px 10px; font-size: 11.5px; color: var(--dph-text-3); }
.dph-comment .dph-prose { border: 0; padding: 0; background: transparent; max-height: 40vh; font-size: 13px; line-height: 1.68; }
.dph-pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-well); border: 1px solid var(--dph-line); border-radius: 14px; padding: 14px 16px; font-family: var(--dph-mono); font-size: 12px; line-height: 1.6; max-height: 62vh; overflow: auto; margin: 0; }
.dph-bar { height: 6px; border-radius: 999px; background: var(--dph-well-strong); overflow: hidden; margin: 8px 0 4px; }
.dph-bar > span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, color-mix(in srgb, var(--dph-ok) 72%, var(--dph-accent)), var(--dph-ok)); }

/* ── Forms ─────────────────────────────────────────────────── */
.dph-form {
  border: 1px solid var(--dph-line); border-radius: 16px; padding: 18px 18px 16px; margin-bottom: 14px;
  background: color-mix(in srgb, var(--dph-accent) 3.5%, var(--dph-surface));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--dph-surface) 70%, transparent);
}
.dph-form > h3 { font-size: 13px !important; font-weight: 650; letter-spacing: -0.005em; margin: 0 0 12px !important; color: var(--dph-text); }
.dph-form .dph-row-actions { margin-top: 14px; padding-top: 13px; border-top: 1px solid var(--dph-line-soft); justify-content: flex-end; }
.dph-form .dph-field:last-of-type { margin-bottom: 0; }
.dph-row-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 12px 0; }
.dph-root label { cursor: pointer; }
.dph-root input[type='checkbox'] { accent-color: var(--dph-accent); width: 14px; height: 14px; cursor: pointer; }

/* ── Detail action panels ─────────────────────────────────── */
.dph-detail > .dph-prose { margin-bottom: 14px; }
.dph-detail .dph-row-actions { margin: 10px 0 14px; }
.dph-comment-box { margin-top: 16px; }
.dph-comment-box .dph-row-actions { margin: 0; justify-content: flex-end; }
.dph-action-panel { margin-top: 18px; padding-top: 2px; }
.dph-action-panel.dph-merge-panel .dph-row-actions { padding: 10px 12px; border: 1px solid var(--dph-line); border-radius: 12px; background: var(--dph-well); margin-top: 8px; }
.dph-detail > h3 .dph-glyph, .dph-comments > h3 .dph-glyph { margin-right: 2px; opacity: 0.85; }
.dph-pull-detail .dph-pre { max-height: 40vh; }

/* ── Pager ─────────────────────────────────────────────────── */
.dph-pager { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 16px; }
.dph-pageinfo { color: var(--dph-text-2); font-size: 12px; font-variant-numeric: tabular-nums; }
.dph-pager .dph-btn { height: 30px; box-shadow: none; }

/* ── Utilities ─────────────────────────────────────────────── */
.dph-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ─────────────────────────────────────────────────────────────
   DSH Settings section (same tokens, calmer column)
   ───────────────────────────────────────────────────────────── */
.dph-root.dph-set-root { max-width: 840px; margin: 0 auto; height: auto; overflow: visible; }
.dph-set-shell { padding: 4px 2px 36px; }
.dph-set-header { margin-bottom: 18px; }
.dph-set-eyebrow { display: inline-flex; align-items: center; gap: 6px; font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dph-text-3); margin-bottom: 6px; }
.dph-set-title { font-size: 25px; line-height: 1.2; font-weight: 700; letter-spacing: -0.025em; margin: 0 0 5px; color: var(--dph-text); }
.dph-set-sub { font-size: 13px; line-height: 1.55; color: var(--dph-text-2); margin: 0; max-width: 640px; }
.dph-set-section { margin-top: 24px; }
.dph-set-section-title { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dph-text-3); margin: 0 0 5px; }
.dph-set-section > .dph-set-hint { margin: 0 0 10px; }
.dph-set-card {
  background: var(--dph-surface); border: 1px solid var(--dph-line); border-radius: 16px; padding: 16px 18px;
  box-shadow: var(--dph-shadow-sm); margin-top: 10px;
}
.dph-set-row { display: flex; gap: 18px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }
.dph-set-row-text { flex: 1 1 300px; min-width: 0; }
.dph-set-label { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--dph-text); }
.dph-set-hint { font-size: 12px; line-height: 1.6; color: var(--dph-text-2); margin-top: 3px; overflow-wrap: anywhere; }
.dph-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-bottom: 4px; }
.dph-set-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.dph-set-field > .dph-set-label { font-size: 12px; font-weight: 600; color: var(--dph-text-2); }
.dph-set-field .dph-hint, .dph-set-field > .dph-set-hint { margin-top: 0; }
.dph-set-card > .dph-set-field { margin-top: 14px; }
.dph-set-card > .dph-set-grid + .dph-set-field { margin-top: 12px; }
.dph-set-token-state { flex: 1 1 280px; max-width: 330px; min-width: 220px; display: flex; flex-direction: column; gap: 8px; }
.dph-set-token-state .dph-set-field { gap: 0; }
.dph-set-token-state .dph-set-actions { margin-top: 0; }
.dph-set-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.dph-set-divider { height: 1px; background: var(--dph-line); margin: 16px 0; }
.dph-set-toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--dph-text-2); cursor: pointer; margin-top: 12px; }
.dph-set-row > .dph-set-toggle { margin-top: 2px; }
.dph-set-check { width: 16px !important; height: 16px !important; accent-color: var(--dph-accent); cursor: pointer; flex: none; }
.dph-set-msg { font-size: 12.5px; line-height: 1.55; padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; border: 1px solid var(--dph-line); background: var(--dph-well); color: var(--dph-text-2); overflow-wrap: anywhere; }
.dph-set-msg.ok { background: color-mix(in srgb, var(--dph-ok) 9%, transparent); border-color: color-mix(in srgb, var(--dph-ok) 28%, transparent); color: var(--dph-ok-ink); }
.dph-set-msg.err { background: color-mix(in srgb, var(--dph-err) 8%, transparent); border-color: color-mix(in srgb, var(--dph-err) 28%, transparent); color: var(--dph-err-ink); }
.dph-set-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.02em; background: var(--dph-well); color: var(--dph-text-2); }
.dph-set-pill.ok { background: color-mix(in srgb, var(--dph-ok) 13%, transparent); color: var(--dph-ok-ink); }
.dph-set-pill.muted { background: var(--dph-well); color: var(--dph-text-3); }
.dph-set-code { font-family: var(--dph-mono); font-size: 11.5px; background: var(--dph-well); border: 1px solid var(--dph-line-soft); border-radius: 5px; padding: 1px 5px; color: var(--dph-text-2); overflow-wrap: anywhere; }
.dph-set-textarea { min-height: 72px !important; resize: vertical; font-family: var(--dph-mono); font-size: 12px; line-height: 1.6; }
.dph-set-root .dph-input { min-height: 34px; }
.dph-set-root .dph-input:focus-visible { outline: none; border-color: var(--dph-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-accent) 18%, transparent); }
.dph-set-toggle input[type='checkbox'] { accent-color: var(--dph-accent); }

/* ── Responsive ────────────────────────────────────────────── */
@media (max-width: 980px) {
  .dph-shell { padding: 22px 20px 44px; }
  .dph-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .dph-header { flex-wrap: wrap; }
}
@media (max-width: 640px) {
  .dph-shell { padding: 18px 14px 36px; }
  .dph-header { margin-bottom: 12px; }
  .dph-heading { gap: 10px; }
  .dph-brand { width: 38px; height: 38px; border-radius: 11px; }
  .dph-title { font-size: 23px; }
  .dph-subtitle { font-size: 12.5px; }
  .dph-grid { gap: 12px; }
  .dph-card { padding: 14px; border-radius: 14px; }
  .dph-main { padding: 16px 14px 16px; }
  .dph-detail-title { font-size: 20px; }
  .dph-repo-title { font-size: 17px; }
  .dph-toolbar .dph-input { flex: 1 1 100%; width: 100%; }
  .dph-row { padding: 11px 12px; gap: 10px; }
  .dph-row::after { display: none; }
  .dph-row .num { min-width: 40px; }
  .dph-set-grid { grid-template-columns: minmax(0, 1fr); }
  .dph-set-title { font-size: 22px; }
  .dph-set-token-state { max-width: none; flex-basis: 100%; }
  .dph-form { padding: 14px 13px 13px; }
  .dph-form .dph-row-actions { justify-content: stretch; }
  .dph-form .dph-row-actions .dph-btn { flex: 1 1 auto; }
  .dph-pager { gap: 8px; flex-wrap: wrap; }
}

@media (prefers-reduced-motion: reduce) {
  .dph-root *, .dph-root *::before, .dph-root *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }
  .dph-spinner { animation: none; border-top-color: var(--dph-accent); }
}

/* ── Mode switch: local-first "My projects" ─────────────────── */
.dph-modebar { display: inline-flex; gap: 3px; padding: 4px; margin: 2px 0 16px; border-radius: 12px;
  background: color-mix(in srgb, var(--dph-text) 5%, transparent); border: 1px solid var(--dph-line-soft); }
.dph-modebtn { appearance: none; border: 1px solid transparent; background: transparent; color: var(--dph-text-2);
  font-size: 12.5px; font-weight: 600; padding: 7px 15px; border-radius: 9px; cursor: pointer; white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease; }
.dph-modebtn:hover { color: var(--dph-text); }
.dph-modebtn.active { background: var(--dph-surface); color: var(--dph-text); border-color: var(--dph-line);
  box-shadow: var(--dph-shadow-sm); }

/* ── Local workbench ─────────────────────────────────────────── */
.dph-local { display: flex; flex-direction: column; gap: 14px; }
.dph-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.dph-stat { background: var(--dph-surface); border: 1px solid var(--dph-line); border-radius: 14px; padding: 13px 15px 12px;
  box-shadow: var(--dph-shadow-sm); min-width: 0; }
.dph-stat.alert { border-color: color-mix(in srgb, var(--dph-warn) 36%, var(--dph-line));
  background: color-mix(in srgb, var(--dph-warn) 5%, var(--dph-surface)); }
.dph-stat-num { font-size: 24px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; color: var(--dph-text);
  font-variant-numeric: tabular-nums; }
.dph-stat.alert .dph-stat-num { color: var(--dph-warn-ink); }
.dph-stat-label { font-size: 11.5px; color: var(--dph-text-2); margin-top: 3px; font-weight: 550; }
.dph-stat-hint { font-size: 10.5px; color: var(--dph-text-3); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dph-lgrid { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 18px; align-items: start; }
.dph-lside { padding: 15px 14px 14px; }
.dph-lside-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 2px 10px; }
.dph-lside-head h3 { margin: 0; }
.dph-lcount { font-size: 11px; color: var(--dph-text-3); font-variant-numeric: tabular-nums; }
.dph-lfilter { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 9px; }
.dph-lfilter-btn { appearance: none; border: 1px solid var(--dph-line); background: transparent; color: var(--dph-text-2);
  font-size: 11px; font-weight: 550; padding: 4px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
.dph-lfilter-btn:hover { border-color: var(--dph-line-strong); color: var(--dph-text); }
.dph-lfilter-btn.active { background: var(--dph-accent-soft); border-color: var(--dph-accent-line); color: var(--dph-text); }
.dph-lrepos { display: flex; flex-direction: column; gap: 2px; }
.dph-lrepo { display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent; color: var(--dph-text);
  padding: 9px 10px; border-radius: 12px; cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease; }
.dph-lrepo:hover { background: var(--dph-hover); }
.dph-lrepo.active { background: var(--dph-accent-soft); border-color: var(--dph-accent-line); box-shadow: inset 2px 0 0 var(--dph-accent); }
.dph-lrepo-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dph-lrepo-name { font-size: 13px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dph-lrepo-date { font-size: 10.5px; color: var(--dph-text-3); flex: none; font-variant-numeric: tabular-nums; }
.dph-lrepo-meta { display: flex; align-items: center; gap: 8px; margin-top: 2px; font-size: 11px; color: var(--dph-text-2); min-width: 0; }
.dph-lrepo-branch { display: inline-flex; align-items: center; gap: 3px; font-family: var(--dph-mono); font-size: 10.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dph-lrepo-host { color: var(--dph-text-3); font-size: 10.5px; flex: none; }
.dph-lrepo-flags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.dph-lrepo-subject { font-size: 11px; color: var(--dph-text-3); margin-top: 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dph-lbadge { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; line-height: 1; padding: 3px 7px; border-radius: 999px;
  border: 1px solid var(--dph-line); color: var(--dph-text-2); background: color-mix(in srgb, var(--dph-surface) 70%, transparent); white-space: nowrap; }
.dph-lbadge.clean { color: var(--dph-ok-ink); border-color: color-mix(in srgb, var(--dph-ok) 26%, var(--dph-line)); }
.dph-lbadge.dirty { color: var(--dph-warn-ink); border-color: color-mix(in srgb, var(--dph-warn) 36%, var(--dph-line)); background: color-mix(in srgb, var(--dph-warn) 8%, transparent); }
.dph-lbadge.ahead { color: color-mix(in srgb, var(--dph-accent) 60%, var(--dph-text)); border-color: var(--dph-accent-line); background: var(--dph-accent-soft); }
.dph-lbadge.muted { color: var(--dph-text-2); }
.dph-ldetail { padding: 20px 22px 22px; }
.dph-ldetail-head { margin-bottom: 8px; }
.dph-ldetail-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dph-ldetail-name { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
.dph-ldetail-path { margin-top: 3px; font-family: var(--dph-mono); font-size: 10.5px; color: var(--dph-text-3); overflow-wrap: anywhere; }
.dph-ldetail-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 8px; }
.dph-ldetail-slug { font-family: var(--dph-mono); font-size: 11px; color: var(--dph-text-3); margin-left: 3px; }
.dph-ldetail-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.dph-ldetail-remote-hint { font-size: 11px; color: var(--dph-text-3); }
.dph-lsec { border-top: 1px solid var(--dph-line-soft); margin-top: 16px; padding-top: 13px; }
.dph-lsec-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.dph-lsec-head h4 { margin: 0; font-size: 12px; font-weight: 650; letter-spacing: 0.04em; text-transform: uppercase; color: var(--dph-text-3); }
.dph-lsec-count { font-size: 11px; color: var(--dph-text-3); font-variant-numeric: tabular-nums; }
.dph-lzero { margin: 0; font-size: 12px; color: var(--dph-text-3); }
.dph-filelist, .dph-commits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.dph-file { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 8px; font-size: 12px; min-width: 0; }
.dph-file:hover { background: var(--dph-hover); }
.dph-codechip { flex: none; font-family: var(--dph-mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.03em; padding: 2px 5px; border-radius: 5px;
  border: 1px solid var(--dph-line); color: var(--dph-text-2); min-width: 34px; text-align: center; }
.dph-codechip.mod { color: var(--dph-warn-ink); border-color: color-mix(in srgb, var(--dph-warn) 32%, var(--dph-line)); }
.dph-codechip.new { color: var(--dph-ok-ink); border-color: color-mix(in srgb, var(--dph-ok) 30%, var(--dph-line)); }
.dph-codechip.del { color: var(--dph-err-ink); border-color: color-mix(in srgb, var(--dph-err) 30%, var(--dph-line)); }
.dph-codechip.ren { color: color-mix(in srgb, var(--dph-accent) 60%, var(--dph-text)); border-color: var(--dph-accent-line); }
.dph-file-name { flex: 1 1 auto; min-width: 0; font-family: var(--dph-mono); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dph-filediff { flex: none; font-family: var(--dph-mono); font-size: 10.5px; display: inline-flex; gap: 5px; }
.dph-filediff .plus { color: var(--dph-ok-ink); }
.dph-filediff .minus { color: var(--dph-err-ink); }
.dph-commits li { display: flex; align-items: baseline; gap: 8px; padding: 5px 8px; border-radius: 8px; font-size: 12px; }
.dph-commits li:hover { background: var(--dph-hover); }
.dph-commits code { flex: none; font-family: var(--dph-mono); font-size: 10.5px; color: var(--dph-accent); background: var(--dph-accent-soft);
  padding: 1px 5px; border-radius: 5px; }
.dph-commit-subject { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dph-commit-meta { flex: none; font-size: 10.5px; color: var(--dph-text-3); }
.dph-branch-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.dph-branchchip { font-family: var(--dph-mono); font-size: 10.5px; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--dph-line);
  color: var(--dph-text-2); background: color-mix(in srgb, var(--dph-surface) 70%, transparent); }
.dph-branchchip.current { color: var(--dph-text); border-color: var(--dph-accent-line); background: var(--dph-accent-soft); font-weight: 600; }
.dph-remoteurl { display: inline-block; font-family: var(--dph-mono); font-size: 11px; color: var(--dph-text-2); overflow-wrap: anywhere; }
.dph-lnote { margin: 2px 2px 0; font-size: 11px; color: var(--dph-text-3); }

@media (max-width: 1040px) {
  .dph-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dph-lgrid { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .dph-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dph-shell { padding: 18px 14px 40px; }
  .dph-modebar { width: 100%; }
  .dph-modebtn { flex: 1 1 0; }
}

/* CI checks, submitted reviews, inline review comments */
.dph-checks, .dph-reviews, .dph-inline-reviews { margin-top: 18px; }
.dph-checks h3, .dph-reviews h3, .dph-inline-reviews h3 { font-size: 14px; margin: 0 0 8px; display: flex; align-items: center; gap: 6px; }
.dph-check-list, .dph-review-list, .dph-review-comments { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.dph-check { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--dph-border); border-radius: 8px; font-size: 12px; }
.dph-check-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--dph-text-3); }
.dph-check-dot.success { background: #2da44e; }
.dph-check-dot.failure { background: #cf222e; }
.dph-check-dot.pending { background: #d29922; }
.dph-check-name { font-weight: 600; }
.dph-check-state { color: var(--dph-text-3); }
.dph-check-state.failure { color: #cf222e; }
.dph-check-state.success { color: #2da44e; }
.dph-check a, .dph-review-comment a { margin-left: auto; font-size: 12px; }
.dph-review { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--dph-border); border-radius: 8px; font-size: 12px; flex-wrap: wrap; }
.dph-review-body { color: var(--dph-text-2); white-space: pre-wrap; }
.dph-review-comment { border: 1px solid var(--dph-border); border-radius: 8px; padding: 8px 10px; }
.dph-inline-path { font-family: var(--dph-mono, ui-monospace, monospace); font-size: 11px; }
.dph-review-comment .dph-comment-body { margin-top: 4px; white-space: pre-wrap; font-size: 12px; }
.dph-inline-form { margin-top: 10px; padding: 10px; border: 1px dashed var(--dph-border); border-radius: 8px; }
`
