  var CSS = `
/* ─────────────────────────────────────────────────────────────
   项目追踪 · dsh-tracker — visual system
   Scoped to .dtr-root (hub) and .dtr-set-root (DSH Settings).
   All colours resolve from DSH alias tokens so light / dark both hold.
   ───────────────────────────────────────────────────────────── */
.dtr-root {
  --dtr-bg: var(--dsw-alias-bg-base, #ffffff);
  --dtr-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --dtr-well: color-mix(in srgb, var(--dtr-text) 4.5%, transparent);
  --dtr-well-strong: color-mix(in srgb, var(--dtr-text) 8%, transparent);
  --dtr-line: var(--dsw-alias-border-l2, rgba(20, 30, 50, 0.1));
  --dtr-line-soft: var(--dsw-alias-border-l1, rgba(20, 30, 50, 0.05));
  --dtr-line-strong: var(--dsw-alias-border-l3, rgba(20, 30, 50, 0.15));
  --dtr-text: var(--dsw-alias-label-primary, #0f1115);
  --dtr-text-2: var(--dsw-alias-label-secondary, #5d6675);
  --dtr-text-3: var(--dsw-alias-label-tertiary, #81858c);
  --dtr-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --dtr-accent-soft: color-mix(in srgb, var(--dtr-accent) 9%, transparent);
  --dtr-accent-line: color-mix(in srgb, var(--dtr-accent) 34%, transparent);
  --dtr-ok: var(--dsw-alias-state-success-primary, #22c55e);
  --dtr-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --dtr-err: var(--dsw-alias-state-error-primary, #ec1313);
  --dtr-idle: var(--dsw-alias-state-idle-primary, #adb2b8);
  --dtr-merged: #8a63d2;
  --dtr-ok-ink: color-mix(in srgb, var(--dtr-ok) 56%, var(--dtr-text));
  --dtr-warn-ink: color-mix(in srgb, var(--dtr-warn) 58%, var(--dtr-text));
  --dtr-err-ink: color-mix(in srgb, var(--dtr-err) 58%, var(--dtr-text));
  --dtr-merged-ink: color-mix(in srgb, var(--dtr-merged) 62%, var(--dtr-text));
  --dtr-primary-fill: var(--dsw-alias-button-primary-fill, #0f1115);
  --dtr-primary-hover: var(--dsw-alias-button-primary-hover, #43454a);
  --dtr-on-primary: var(--dsw-alias-label-primary-inverted, #ffffff);
  --dtr-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
  --dtr-tab-active: color-mix(in srgb, var(--dtr-surface) 86%, var(--dtr-text));
  --dtr-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  --dtr-font: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif);
  --dtr-radius-card: 16px;
  --dtr-radius: 12px;
  --dtr-shadow-sm: 0 1px 2px rgba(15, 17, 21, 0.04), 0 2px 8px -4px rgba(15, 17, 21, 0.06);
  --dtr-shadow-md: 0 1px 2px rgba(15, 17, 21, 0.04), 0 18px 40px -24px rgba(15, 17, 21, 0.22);
  position: relative;
  height: 100%;
  overflow: auto;
  box-sizing: border-box;
  padding: 0;
  background:
    radial-gradient(1100px 420px at 12% -10%, color-mix(in srgb, var(--dtr-accent) 9%, transparent), transparent 72%),
    radial-gradient(900px 380px at 94% -14%, color-mix(in srgb, var(--dtr-accent) 6%, transparent), transparent 70%),
    var(--dtr-bg);
  color: var(--dtr-text);
  font-family: var(--dtr-font);
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.dtr-root *, .dtr-root *::before, .dtr-root *::after { box-sizing: border-box; }
.dtr-root button, .dtr-root input, .dtr-root select, .dtr-root textarea { font-family: inherit; }
.dtr-root button { -webkit-tap-highlight-color: transparent; }
.dtr-root a { color: var(--dtr-accent); text-decoration: none; }
.dtr-root a:hover { text-decoration: underline; }
.dtr-root :focus-visible { outline: 2px solid var(--dtr-accent); outline-offset: 2px; }
.dtr-root ::selection { background: color-mix(in srgb, var(--dtr-accent) 24%, transparent); }
.dtr-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.dtr-root ::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dtr-text) 16%, transparent); border-radius: 99px; border: 3px solid transparent; background-clip: content-box; }
.dtr-root ::-webkit-scrollbar-track { background: transparent; }

/* ── Shell ─────────────────────────────────────────────────── */
.dtr-shell { width: 100%; max-width: 1300px; margin: 0 auto; padding: 28px 32px 52px; }

/* ── Header ────────────────────────────────────────────────── */
.dtr-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 16px; }
.dtr-heading { display: flex; align-items: center; gap: 14px; min-width: 0; }
.dtr-brand {
  flex: none; width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center;
  color: var(--dtr-accent);
  background: linear-gradient(155deg, color-mix(in srgb, var(--dtr-accent) 16%, var(--dtr-surface)), color-mix(in srgb, var(--dtr-accent) 5%, var(--dtr-surface)));
  border: 1px solid color-mix(in srgb, var(--dtr-accent) 22%, var(--dtr-line));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), var(--dtr-shadow-sm);
}
.dtr-eyebrow { font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dtr-text-3); margin: 0 0 3px; }
.dtr-title { font-size: 28px; line-height: 1.16; font-weight: 700; letter-spacing: -0.025em; margin: 0; color: var(--dtr-text); }
.dtr-subtitle { color: var(--dtr-text-2); font-size: 13px; line-height: 1.5; margin-top: 4px; }
.dtr-header-actions { display: flex; align-items: center; gap: 8px; flex: none; padding-top: 4px; }

/* ── Buttons ───────────────────────────────────────────────── */
.dtr-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 13px;
  border-radius: 10px; border: 1px solid var(--dtr-line); background: var(--dtr-surface); color: var(--dtr-text);
  font-size: 12.5px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer;
  box-shadow: var(--dtr-shadow-sm);
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
}
.dtr-btn:hover { background: color-mix(in srgb, var(--dtr-text) 4%, var(--dtr-surface)); border-color: var(--dtr-line-strong); }
.dtr-btn:active { transform: translateY(0.5px); }
.dtr-btn.primary { background: var(--dtr-primary-fill); border-color: var(--dtr-primary-fill); color: var(--dtr-on-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(15, 17, 21, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.08); }
.dtr-btn.primary:hover { background: var(--dtr-primary-hover); border-color: var(--dtr-primary-hover); color: var(--dtr-on-primary); }
.dtr-btn.danger { color: var(--dtr-err-ink); border-color: color-mix(in srgb, var(--dtr-err) 30%, var(--dtr-line)); background: transparent; box-shadow: none; }
.dtr-btn.danger:hover { background: color-mix(in srgb, var(--dtr-err) 9%, transparent); border-color: color-mix(in srgb, var(--dtr-err) 46%, var(--dtr-line)); color: var(--dtr-err-ink); }
.dtr-btn:disabled, .dtr-btn:disabled:hover { opacity: 0.42; cursor: default; background: var(--dtr-surface); border-color: var(--dtr-line); color: var(--dtr-text); box-shadow: none; transform: none; }
.dtr-btn.primary:disabled, .dtr-btn.primary:disabled:hover { background: var(--dtr-primary-fill); border-color: var(--dtr-primary-fill); color: var(--dtr-on-primary); }
.dtr-btn.danger:disabled { background: transparent; color: var(--dtr-err-ink); border-color: color-mix(in srgb, var(--dtr-err) 30%, var(--dtr-line)); }
.dtr-btn .dtr-glyph { flex: none; }
.dtr-glyph { display: inline-block; vertical-align: -2px; flex: none; }

/* ── Status chips ──────────────────────────────────────────── */
.dtr-status { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 16px; }
.dtr-chip {
  display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--dtr-line); background: color-mix(in srgb, var(--dtr-surface) 72%, transparent);
  font-size: 11.5px; font-weight: 500; color: var(--dtr-text-2); white-space: nowrap;
  backdrop-filter: blur(6px);
}
.dtr-chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dtr-idle); flex: none; }
.dtr-chip.ok .dot { background: var(--dtr-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-ok) 16%, transparent); }
.dtr-chip.bad .dot { background: var(--dtr-err); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-err) 16%, transparent); }
.dtr-chip.warn .dot { background: var(--dtr-warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-warn) 16%, transparent); }
.dtr-chip.ok { color: color-mix(in srgb, var(--dtr-ok) 42%, var(--dtr-text)); }
.dtr-chip.bad { color: var(--dtr-err-ink); }

/* ── Layout / cards ────────────────────────────────────────── */
.dtr-grid { display: grid; grid-template-columns: 288px minmax(0, 1fr); gap: 20px; align-items: start; }
.dtr-card {
  background: var(--dtr-surface); border: 1px solid var(--dtr-line); border-radius: var(--dtr-radius-card);
  padding: 16px; min-width: 0; box-shadow: var(--dtr-shadow-md);
}
.dtr-card > h3 { margin: 2px 2px 11px; font-size: 11.5px; font-weight: 650; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dtr-text-3); }
.dtr-root h3 { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dtr-text-3); margin: 22px 0 10px; }
.dtr-root .dtr-form > h3 { font-size: 13px; letter-spacing: -0.005em; text-transform: none; color: var(--dtr-text); margin: 0 0 12px; }
.dtr-root .dtr-ms-head h3 { margin: 0; }
.dtr-main { padding: 20px 22px 22px; }

/* ── Repositories sidebar ──────────────────────────────────── */
.dtr-repo {
  position: relative; display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent;
  color: var(--dtr-text); padding: 9px 11px; border-radius: 12px; cursor: pointer; margin-bottom: 2px;
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.dtr-repo:hover { background: var(--dtr-hover); }
.dtr-repo.active {
  background: var(--dtr-accent-soft); border-color: var(--dtr-accent-line);
  box-shadow: inset 2px 0 0 var(--dtr-accent);
}
.dtr-repo .name { font-weight: 600; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
.dtr-repo.active .name { color: var(--dtr-text); }
.dtr-repo .meta { font-size: 11.5px; color: var(--dtr-text-3); margin-top: 4px; display: flex; align-items: center; flex-wrap: wrap; gap: 5px 6px; }

/* ── Badges ────────────────────────────────────────────────── */
.dtr-badge {
  display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 550; padding: 0 7px; height: 19px; line-height: 1;
  border-radius: 6px; background: var(--dtr-well); color: var(--dtr-text-2); margin-left: 6px; vertical-align: middle; letter-spacing: 0.005em;
}
.dtr-badge.github, .dtr-badge.gitee { background: var(--dtr-well); color: var(--dtr-text-2); font-weight: 550; }
.dtr-badge.github::before, .dtr-badge.gitee::before { content: ''; width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dtr-text-2); }
.dtr-badge.gitee::before { background: var(--dtr-err); }
.dtr-badge.open { background: color-mix(in srgb, var(--dtr-ok) 13%, transparent); color: var(--dtr-ok-ink); }
.dtr-badge.closed { background: var(--dtr-well); color: var(--dtr-text-2); }
.dtr-badge.merged { background: color-mix(in srgb, var(--dtr-merged) 15%, transparent); color: var(--dtr-merged-ink); }
.dtr-repo .dtr-badge { margin-left: 2px; }
.dtr-repo .meta .dtr-badge { margin-left: 0; }

/* ── Tabs (segmented) ──────────────────────────────────────── */
.dtr-tabs {
  display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 12px;
  border: 1px solid var(--dtr-line); background: color-mix(in srgb, var(--dtr-text) 4.5%, transparent);
  margin-bottom: 12px; max-width: 100%; overflow-x: auto;
}
.dtr-tab {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 14px; border: 0; border-radius: 9px;
  background: transparent; color: var(--dtr-text-2); font-size: 12.5px; font-weight: 500; white-space: nowrap; cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.dtr-tab:hover { color: var(--dtr-text); }
.dtr-tab.active {
  background: var(--dtr-tab-active); color: var(--dtr-text); font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 17, 21, 0.12), 0 0 0 1px var(--dtr-line-soft);
}
.dtr-tab .dtr-glyph { opacity: 0.75; }
.dtr-tab.active .dtr-glyph { color: var(--dtr-accent); opacity: 1; }

/* ── Toolbar ───────────────────────────────────────────────── */
.dtr-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dtr-toolbar .grow { flex: 1 1 auto; }
.dtr-toolbar .dtr-tabs { margin-bottom: 0; }
.dtr-toolbar .dtr-input { width: 236px; max-width: 100%; height: 32px; flex: 0 1 236px; }

/* ── Inputs ────────────────────────────────────────────────── */
.dtr-input, .dtr-select, .dtr-textarea {
  width: 100%; border: 1px solid var(--dtr-line); border-radius: 10px; background: var(--dtr-surface);
  color: var(--dtr-text); font-size: 13px; padding: 8px 10px; line-height: 1.4;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.dtr-input::placeholder, .dtr-textarea::placeholder { color: var(--dtr-text-3); opacity: 1; }
.dtr-input:hover, .dtr-select:hover, .dtr-textarea:hover { border-color: var(--dtr-line-strong); }
.dtr-input:focus, .dtr-select:focus, .dtr-textarea:focus,
.dtr-input:focus-visible, .dtr-select:focus-visible, .dtr-textarea:focus-visible {
  outline: none; border-color: var(--dtr-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-accent) 18%, transparent);
  background: var(--dtr-surface);
}
.dtr-input:disabled, .dtr-select:disabled, .dtr-textarea:disabled { opacity: 0.55; cursor: not-allowed; }
.dtr-textarea { min-height: 104px; resize: vertical; line-height: 1.6; padding: 9px 11px; }
.dtr-select { appearance: none; padding-right: 28px; cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--dtr-text-3) 50%), linear-gradient(135deg, var(--dtr-text-3) 50%, transparent 50%);
  background-position: calc(100% - 14px) calc(50% - 2px), calc(100% - 10px) calc(50% - 2px); background-size: 4px 4px, 4px 4px; background-repeat: no-repeat; }
.dtr-field { margin-bottom: 13px; }
.dtr-field > label { display: block; font-size: 12px; font-weight: 600; color: var(--dtr-text-2); margin-bottom: 5px; letter-spacing: 0.005em; }
.dtr-field .dtr-textarea { min-height: 120px; }

/* ── List / rows ───────────────────────────────────────────── */
.dtr-list { display: flex; flex-direction: column; gap: 8px; }
.dtr-row {
  display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border: 1px solid var(--dtr-line); border-radius: 14px;
  background: var(--dtr-surface); cursor: pointer; text-align: left; width: 100%; color: inherit; font-size: 13px;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.dtr-row:hover { border-color: var(--dtr-accent-line); background: color-mix(in srgb, var(--dtr-accent) 3%, var(--dtr-surface)); box-shadow: var(--dtr-shadow-sm); }
.dtr-row:focus-visible { outline-offset: 1px; }
.dtr-row::after { content: '›'; align-self: center; flex: none; font-size: 19px; line-height: 1; color: var(--dtr-text-3); opacity: 0.6; margin-left: 2px; transition: transform 0.15s ease, color 0.15s ease, opacity 0.15s ease; }
.dtr-row:hover::after { color: var(--dtr-accent); opacity: 1; transform: translateX(2px); }
.dtr-row .num {
  flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 44px; height: 24px; padding: 0 8px;
  border-radius: 8px; border: 1px solid var(--dtr-line-soft); background: var(--dtr-well); color: var(--dtr-text-2);
  font-family: var(--dtr-mono); font-size: 11.5px; font-weight: 500; letter-spacing: -0.02em; margin-top: 1px; font-variant-numeric: tabular-nums;
}
.dtr-row .title { font-weight: 600; font-size: 14px; line-height: 1.42; letter-spacing: -0.006em; overflow-wrap: anywhere; color: var(--dtr-text); }
.dtr-row .meta { color: var(--dtr-text-3); font-size: 12px; line-height: 1.5; margin-top: 5px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dtr-row .meta .dtr-tag { color: var(--dtr-text-2); background: var(--dtr-well); border: 1px solid var(--dtr-line-soft); border-radius: 6px; padding: 0 6px; height: 19px; display: inline-flex; align-items: center; font-size: 11px; font-weight: 500; }
.dtr-row .meta .dtr-count { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.dtr-row .meta .dtr-count .dtr-glyph { opacity: 0.8; }
.dtr-state { display: inline-flex; align-items: center; gap: 5px; font-weight: 500; }
.dtr-state-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dtr-idle); flex: none; }
.dtr-state.s-open { color: var(--dtr-ok-ink); }
.dtr-state.s-open .dtr-state-dot { background: var(--dtr-ok); }
.dtr-state.s-closed .dtr-state-dot { background: var(--dtr-idle); }
.dtr-state.s-merged { color: var(--dtr-merged-ink); }
.dtr-state.s-merged .dtr-state-dot { background: var(--dtr-merged); }

/* ── Row metadata details ─────────────────────────────────── */
.dtr-repos { display: flex; flex-direction: column; gap: 2px; }
.dtr-branch { display: inline-flex; align-items: center; gap: 4px; color: var(--dtr-text-3); font-size: 11.5px; }
.dtr-branch .dtr-glyph { opacity: 0.7; }
.dtr-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.dtr-time { color: var(--dtr-text-3); font-size: 11.5px; font-variant-numeric: tabular-nums; margin-left: auto; }
.dtr-milestone { display: inline-flex; align-items: center; gap: 4px; color: var(--dtr-text-2); font-size: 12px; }
.dtr-milestone .dtr-glyph { opacity: 0.7; }
.dtr-author { color: var(--dtr-text-2); font-size: 12px; font-weight: 500; }
.dtr-repo .dtr-branch { font-size: 11.5px; }

/* ── Milestone cards ──────────────────────────────────────── */
.dtr-ms-card { display: flex; gap: 16px; align-items: flex-start; justify-content: space-between; padding: 16px 18px; border-radius: 16px; box-shadow: var(--dtr-shadow-sm); }
.dtr-ms-body { flex: 1 1 auto; min-width: 0; }
.dtr-ms-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dtr-ms-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: var(--dtr-accent-soft); color: var(--dtr-accent); flex: none; }
.dtr-ms-title { font-size: 14px; font-weight: 650; letter-spacing: -0.005em; line-height: 1.4; }
.dtr-ms-desc { color: var(--dtr-text-2); font-size: 12.5px; line-height: 1.55; margin: 6px 0 0 36px; white-space: pre-wrap; }
.dtr-ms-meta { margin: 10px 0 8px 36px; gap: 4px 14px; }
.dtr-ms-card .dtr-bar { margin-left: 36px; }
.dtr-ms-meta .dtr-due { display: inline-flex; align-items: center; gap: 4px; }
.dtr-progress-label { font-variant-numeric: tabular-nums; }

/* ── Empty / loading ───────────────────────────────────────── */
.dtr-empty { color: var(--dtr-text-3); padding: 30px 12px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; font-size: 12.5px; }
.dtr-empty-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--dtr-well); color: var(--dtr-text-3); }
.dtr-empty-text { line-height: 1.5; }
.dtr-loading { flex-direction: row; gap: 8px; padding: 22px 12px; }
.dtr-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--dtr-well-strong); border-top-color: var(--dtr-accent); animation: dtr-spin 0.7s linear infinite; flex: none; }
@keyframes dtr-spin { to { transform: rotate(360deg); } }

/* ── Banners ───────────────────────────────────────────────── */
.dtr-error { background: color-mix(in srgb, var(--dtr-err) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dtr-err) 28%, transparent); color: var(--dtr-err-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; white-space: pre-wrap; font-size: 12.5px; }
.dtr-note { background: color-mix(in srgb, var(--dtr-warn) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dtr-warn) 26%, transparent); color: var(--dtr-warn-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; font-size: 12.5px; line-height: 1.55; }

/* ── Detail surfaces ───────────────────────────────────────── */
.dtr-detail-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }
.dtr-detail-head > .dtr-btn:first-child {
  background: transparent; border-color: transparent; box-shadow: none; padding: 0 8px 0 4px; margin-left: -4px; color: var(--dtr-text-2); font-weight: 500;
}
.dtr-detail-head > .dtr-btn:first-child:hover { background: var(--dtr-hover); color: var(--dtr-text); }
.dtr-detail-head .dtr-badge { margin-left: 0; }
.dtr-detail-head .dtr-btn + .dtr-badge { margin-left: 2px; }
.dtr-repo-head { gap: 8px; margin-bottom: 14px; }
.dtr-repo-title { font-size: 19px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.3; overflow-wrap: anywhere; }
.dtr-repo-head .dtr-badge { margin-left: 0; }
.dtr-repo-head > a { display: inline-flex; align-items: center; height: 24px; padding: 0 6px; border-radius: 7px; color: var(--dtr-text-3); font-size: 12px; }
.dtr-repo-head > a:hover { background: var(--dtr-hover); color: var(--dtr-accent); text-decoration: none; }
.dtr-detail-title { font-size: 23px; line-height: 1.32; font-weight: 700; letter-spacing: -0.02em; margin: 6px 0 10px; overflow-wrap: anywhere; color: var(--dtr-text); }
.dtr-prose { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dtr-well); border: 1px solid var(--dtr-line-soft); border-radius: 14px; padding: 15px 17px; max-height: 42vh; overflow: auto; font-size: 13.5px; line-height: 1.72; color: var(--dtr-text); }
.dtr-kv { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; color: var(--dtr-text-2); font-size: 12px; margin: 8px 0 12px; }
.dtr-kv .dtr-chip { height: 22px; padding: 0 8px; font-size: 11px; background: var(--dtr-well); border-color: transparent; }
.dtr-comments > h3, .dtr-root h3.dtr-section-title { font-size: 12px !important; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dtr-text-3); margin: 22px 0 10px !important; }
.dtr-comment { border: 1px solid var(--dtr-line); border-radius: 14px; padding: 11px 14px; margin-bottom: 8px; background: var(--dtr-surface); }
.dtr-comment .dtr-kv { margin: 0 0 5px; gap: 4px 10px; font-size: 11.5px; color: var(--dtr-text-3); }
.dtr-comment .dtr-prose { border: 0; padding: 0; background: transparent; max-height: 40vh; font-size: 13px; line-height: 1.68; }
.dtr-pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dtr-well); border: 1px solid var(--dtr-line); border-radius: 14px; padding: 14px 16px; font-family: var(--dtr-mono); font-size: 12px; line-height: 1.6; max-height: 62vh; overflow: auto; margin: 0; }
.dtr-bar { height: 6px; border-radius: 999px; background: var(--dtr-well-strong); overflow: hidden; margin: 8px 0 4px; }
.dtr-bar > span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, color-mix(in srgb, var(--dtr-ok) 72%, var(--dtr-accent)), var(--dtr-ok)); }

/* ── Forms ─────────────────────────────────────────────────── */
.dtr-form {
  border: 1px solid var(--dtr-line); border-radius: 16px; padding: 18px 18px 16px; margin-bottom: 14px;
  background: color-mix(in srgb, var(--dtr-accent) 3.5%, var(--dtr-surface));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--dtr-surface) 70%, transparent);
}
.dtr-form > h3 { font-size: 13px !important; font-weight: 650; letter-spacing: -0.005em; margin: 0 0 12px !important; color: var(--dtr-text); }
.dtr-form .dtr-row-actions { margin-top: 14px; padding-top: 13px; border-top: 1px solid var(--dtr-line-soft); justify-content: flex-end; }
.dtr-form .dtr-field:last-of-type { margin-bottom: 0; }
.dtr-row-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 12px 0; }
.dtr-root label { cursor: pointer; }
.dtr-root input[type='checkbox'] { accent-color: var(--dtr-accent); width: 14px; height: 14px; cursor: pointer; }

/* ── Detail action panels ─────────────────────────────────── */
.dtr-detail > .dtr-prose { margin-bottom: 14px; }
.dtr-detail .dtr-row-actions { margin: 10px 0 14px; }
.dtr-comment-box { margin-top: 16px; }
.dtr-comment-box .dtr-row-actions { margin: 0; justify-content: flex-end; }
.dtr-action-panel { margin-top: 18px; padding-top: 2px; }
.dtr-action-panel.dtr-merge-panel .dtr-row-actions { padding: 10px 12px; border: 1px solid var(--dtr-line); border-radius: 12px; background: var(--dtr-well); margin-top: 8px; }
.dtr-detail > h3 .dtr-glyph, .dtr-comments > h3 .dtr-glyph { margin-right: 2px; opacity: 0.85; }
.dtr-pull-detail .dtr-pre { max-height: 40vh; }

/* ── Pager ─────────────────────────────────────────────────── */
.dtr-pager { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 16px; }
.dtr-pageinfo { color: var(--dtr-text-2); font-size: 12px; font-variant-numeric: tabular-nums; }
.dtr-pager .dtr-btn { height: 30px; box-shadow: none; }

/* ── Utilities ─────────────────────────────────────────────── */
.dtr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ─────────────────────────────────────────────────────────────
   DSH Settings section (same tokens, calmer column)
   ───────────────────────────────────────────────────────────── */
.dtr-root.dtr-set-root { max-width: 840px; margin: 0 auto; height: auto; overflow: visible; }
.dtr-set-shell { padding: 4px 2px 36px; }
.dtr-set-header { margin-bottom: 18px; }
.dtr-set-eyebrow { display: inline-flex; align-items: center; gap: 6px; font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dtr-text-3); margin-bottom: 6px; }
.dtr-set-title { font-size: 25px; line-height: 1.2; font-weight: 700; letter-spacing: -0.025em; margin: 0 0 5px; color: var(--dtr-text); }
.dtr-set-sub { font-size: 13px; line-height: 1.55; color: var(--dtr-text-2); margin: 0; max-width: 640px; }
.dtr-set-section { margin-top: 24px; }
.dtr-set-section-title { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dtr-text-3); margin: 0 0 5px; }
.dtr-set-section > .dtr-set-hint { margin: 0 0 10px; }
.dtr-set-card {
  background: var(--dtr-surface); border: 1px solid var(--dtr-line); border-radius: 16px; padding: 16px 18px;
  box-shadow: var(--dtr-shadow-sm); margin-top: 10px;
}
.dtr-set-row { display: flex; gap: 18px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }
.dtr-set-row-text { flex: 1 1 300px; min-width: 0; }
.dtr-set-label { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--dtr-text); }
.dtr-set-hint { font-size: 12px; line-height: 1.6; color: var(--dtr-text-2); margin-top: 3px; overflow-wrap: anywhere; }
.dtr-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-bottom: 4px; }
.dtr-set-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.dtr-set-field > .dtr-set-label { font-size: 12px; font-weight: 600; color: var(--dtr-text-2); }
.dtr-set-field .dtr-hint, .dtr-set-field > .dtr-set-hint { margin-top: 0; }
.dtr-set-card > .dtr-set-field { margin-top: 14px; }
.dtr-set-card > .dtr-set-grid + .dtr-set-field { margin-top: 12px; }
.dtr-set-token-state { flex: 1 1 280px; max-width: 330px; min-width: 220px; display: flex; flex-direction: column; gap: 8px; }
.dtr-set-token-state .dtr-set-field { gap: 0; }
.dtr-set-token-state .dtr-set-actions { margin-top: 0; }
.dtr-set-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.dtr-set-divider { height: 1px; background: var(--dtr-line); margin: 16px 0; }
.dtr-set-toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--dtr-text-2); cursor: pointer; margin-top: 12px; }
.dtr-set-row > .dtr-set-toggle { margin-top: 2px; }
.dtr-set-check { width: 16px !important; height: 16px !important; accent-color: var(--dtr-accent); cursor: pointer; flex: none; }
.dtr-set-msg { font-size: 12.5px; line-height: 1.55; padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; border: 1px solid var(--dtr-line); background: var(--dtr-well); color: var(--dtr-text-2); overflow-wrap: anywhere; }
.dtr-set-msg.ok { background: color-mix(in srgb, var(--dtr-ok) 9%, transparent); border-color: color-mix(in srgb, var(--dtr-ok) 28%, transparent); color: var(--dtr-ok-ink); }
.dtr-set-msg.err { background: color-mix(in srgb, var(--dtr-err) 8%, transparent); border-color: color-mix(in srgb, var(--dtr-err) 28%, transparent); color: var(--dtr-err-ink); }
.dtr-set-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.02em; background: var(--dtr-well); color: var(--dtr-text-2); }
.dtr-set-pill.ok { background: color-mix(in srgb, var(--dtr-ok) 13%, transparent); color: var(--dtr-ok-ink); }
.dtr-set-pill.muted { background: var(--dtr-well); color: var(--dtr-text-3); }
.dtr-set-code { font-family: var(--dtr-mono); font-size: 11.5px; background: var(--dtr-well); border: 1px solid var(--dtr-line-soft); border-radius: 5px; padding: 1px 5px; color: var(--dtr-text-2); overflow-wrap: anywhere; }
.dtr-set-textarea { min-height: 72px !important; resize: vertical; font-family: var(--dtr-mono); font-size: 12px; line-height: 1.6; }
.dtr-set-root .dtr-input { min-height: 34px; }
.dtr-set-root .dtr-input:focus-visible { outline: none; border-color: var(--dtr-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-accent) 18%, transparent); }
.dtr-set-toggle input[type='checkbox'] { accent-color: var(--dtr-accent); }

/* ── Responsive ────────────────────────────────────────────── */
@media (max-width: 980px) {
  .dtr-shell { padding: 22px 20px 44px; }
  .dtr-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .dtr-header { flex-wrap: wrap; }
}
@media (max-width: 640px) {
  .dtr-shell { padding: 18px 14px 36px; }
  .dtr-header { margin-bottom: 12px; }
  .dtr-heading { gap: 10px; }
  .dtr-brand { width: 38px; height: 38px; border-radius: 11px; }
  .dtr-title { font-size: 23px; }
  .dtr-subtitle { font-size: 12.5px; }
  .dtr-grid { gap: 12px; }
  .dtr-card { padding: 14px; border-radius: 14px; }
  .dtr-main { padding: 16px 14px 16px; }
  .dtr-detail-title { font-size: 20px; }
  .dtr-repo-title { font-size: 17px; }
  .dtr-toolbar .dtr-input { flex: 1 1 100%; width: 100%; }
  .dtr-row { padding: 11px 12px; gap: 10px; }
  .dtr-row::after { display: none; }
  .dtr-row .num { min-width: 40px; }
  .dtr-set-grid { grid-template-columns: minmax(0, 1fr); }
  .dtr-set-title { font-size: 22px; }
  .dtr-set-token-state { max-width: none; flex-basis: 100%; }
  .dtr-form { padding: 14px 13px 13px; }
  .dtr-form .dtr-row-actions { justify-content: stretch; }
  .dtr-form .dtr-row-actions .dtr-btn { flex: 1 1 auto; }
  .dtr-pager { gap: 8px; flex-wrap: wrap; }
}

@media (prefers-reduced-motion: reduce) {
  .dtr-root *, .dtr-root *::before, .dtr-root *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }
  .dtr-spinner { animation: none; border-top-color: var(--dtr-accent); }
}

/* ── Mode switch: local-first "My projects" ─────────────────── */
.dtr-modebar { display: inline-flex; gap: 3px; padding: 4px; margin: 2px 0 16px; border-radius: 12px;
  background: color-mix(in srgb, var(--dtr-text) 5%, transparent); border: 1px solid var(--dtr-line-soft); }
.dtr-modebtn { appearance: none; border: 1px solid transparent; background: transparent; color: var(--dtr-text-2);
  font-size: 12.5px; font-weight: 600; padding: 7px 15px; border-radius: 9px; cursor: pointer; white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease; }
.dtr-modebtn:hover { color: var(--dtr-text); }
.dtr-modebtn.active { background: var(--dtr-surface); color: var(--dtr-text); border-color: var(--dtr-line);
  box-shadow: var(--dtr-shadow-sm); }

/* ── Local workbench ─────────────────────────────────────────── */
.dtr-local { display: flex; flex-direction: column; gap: 14px; }
.dtr-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.dtr-stat { background: var(--dtr-surface); border: 1px solid var(--dtr-line); border-radius: 14px; padding: 13px 15px 12px;
  box-shadow: var(--dtr-shadow-sm); min-width: 0; }
.dtr-stat.alert { border-color: color-mix(in srgb, var(--dtr-warn) 36%, var(--dtr-line));
  background: color-mix(in srgb, var(--dtr-warn) 5%, var(--dtr-surface)); }
.dtr-stat-num { font-size: 24px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; color: var(--dtr-text);
  font-variant-numeric: tabular-nums; }
.dtr-stat.alert .dtr-stat-num { color: var(--dtr-warn-ink); }
.dtr-stat-label { font-size: 11.5px; color: var(--dtr-text-2); margin-top: 3px; font-weight: 550; }
.dtr-stat-hint { font-size: 10.5px; color: var(--dtr-text-3); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lgrid { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 18px; align-items: start; }
.dtr-lside { padding: 15px 14px 14px; }
.dtr-lside-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 2px 10px; }
.dtr-lside-head h3 { margin: 0; }
.dtr-lcount { font-size: 11px; color: var(--dtr-text-3); font-variant-numeric: tabular-nums; }
.dtr-lfilter { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 9px; }
.dtr-lfilter-btn { appearance: none; border: 1px solid var(--dtr-line); background: transparent; color: var(--dtr-text-2);
  font-size: 11px; font-weight: 550; padding: 4px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
.dtr-lfilter-btn:hover { border-color: var(--dtr-line-strong); color: var(--dtr-text); }
.dtr-lfilter-btn.active { background: var(--dtr-accent-soft); border-color: var(--dtr-accent-line); color: var(--dtr-text); }
.dtr-lrepos { display: flex; flex-direction: column; gap: 2px; }
.dtr-lrepo { display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent; color: var(--dtr-text);
  padding: 9px 10px; border-radius: 12px; cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease; }
.dtr-lrepo:hover { background: var(--dtr-hover); }
.dtr-lrepo.active { background: var(--dtr-accent-soft); border-color: var(--dtr-accent-line); box-shadow: inset 2px 0 0 var(--dtr-accent); }
.dtr-lrepo-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dtr-lrepo-name { font-size: 13px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lrepo-date { font-size: 10.5px; color: var(--dtr-text-3); flex: none; font-variant-numeric: tabular-nums; }
.dtr-lrepo-meta { display: flex; align-items: center; gap: 8px; margin-top: 2px; font-size: 11px; color: var(--dtr-text-2); min-width: 0; }
.dtr-lrepo-branch { display: inline-flex; align-items: center; gap: 3px; font-family: var(--dtr-mono); font-size: 10.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lrepo-host { color: var(--dtr-text-3); font-size: 10.5px; flex: none; }
.dtr-lrepo-flags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.dtr-lrepo-subject { font-size: 11px; color: var(--dtr-text-3); margin-top: 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lbadge { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; line-height: 1; padding: 3px 7px; border-radius: 999px;
  border: 1px solid var(--dtr-line); color: var(--dtr-text-2); background: color-mix(in srgb, var(--dtr-surface) 70%, transparent); white-space: nowrap; }
.dtr-lbadge.clean { color: var(--dtr-ok-ink); border-color: color-mix(in srgb, var(--dtr-ok) 26%, var(--dtr-line)); }
.dtr-lbadge.dirty { color: var(--dtr-warn-ink); border-color: color-mix(in srgb, var(--dtr-warn) 36%, var(--dtr-line)); background: color-mix(in srgb, var(--dtr-warn) 8%, transparent); }
.dtr-lbadge.ahead { color: color-mix(in srgb, var(--dtr-accent) 60%, var(--dtr-text)); border-color: var(--dtr-accent-line); background: var(--dtr-accent-soft); }
.dtr-lbadge.muted { color: var(--dtr-text-2); }
.dtr-ldetail { padding: 20px 22px 22px; }
.dtr-ldetail-head { margin-bottom: 8px; }
.dtr-ldetail-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dtr-ldetail-name { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
.dtr-ldetail-path { margin-top: 3px; font-family: var(--dtr-mono); font-size: 10.5px; color: var(--dtr-text-3); overflow-wrap: anywhere; }
.dtr-ldetail-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 8px; }
.dtr-ldetail-slug { font-family: var(--dtr-mono); font-size: 11px; color: var(--dtr-text-3); margin-left: 3px; }
.dtr-ldetail-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.dtr-ldetail-remote-hint { font-size: 11px; color: var(--dtr-text-3); }
.dtr-lsec { border-top: 1px solid var(--dtr-line-soft); margin-top: 16px; padding-top: 13px; }
.dtr-lsec-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.dtr-lsec-head h4 { margin: 0; font-size: 12px; font-weight: 650; letter-spacing: 0.04em; text-transform: uppercase; color: var(--dtr-text-3); }
.dtr-lsec-count { font-size: 11px; color: var(--dtr-text-3); font-variant-numeric: tabular-nums; }
.dtr-lzero { margin: 0; font-size: 12px; color: var(--dtr-text-3); }
.dtr-filelist, .dtr-commits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.dtr-file { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 8px; font-size: 12px; min-width: 0; }
.dtr-file:hover { background: var(--dtr-hover); }
.dtr-codechip { flex: none; font-family: var(--dtr-mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.03em; padding: 2px 5px; border-radius: 5px;
  border: 1px solid var(--dtr-line); color: var(--dtr-text-2); min-width: 34px; text-align: center; }
.dtr-codechip.mod { color: var(--dtr-warn-ink); border-color: color-mix(in srgb, var(--dtr-warn) 32%, var(--dtr-line)); }
.dtr-codechip.new { color: var(--dtr-ok-ink); border-color: color-mix(in srgb, var(--dtr-ok) 30%, var(--dtr-line)); }
.dtr-codechip.del { color: var(--dtr-err-ink); border-color: color-mix(in srgb, var(--dtr-err) 30%, var(--dtr-line)); }
.dtr-codechip.ren { color: color-mix(in srgb, var(--dtr-accent) 60%, var(--dtr-text)); border-color: var(--dtr-accent-line); }
.dtr-file-name { flex: 1 1 auto; min-width: 0; font-family: var(--dtr-mono); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-filediff { flex: none; font-family: var(--dtr-mono); font-size: 10.5px; display: inline-flex; gap: 5px; }
.dtr-filediff .plus { color: var(--dtr-ok-ink); }
.dtr-filediff .minus { color: var(--dtr-err-ink); }
.dtr-commits li { display: flex; align-items: baseline; gap: 8px; padding: 5px 8px; border-radius: 8px; font-size: 12px; }
.dtr-commits li:hover { background: var(--dtr-hover); }
.dtr-commits code { flex: none; font-family: var(--dtr-mono); font-size: 10.5px; color: var(--dtr-accent); background: var(--dtr-accent-soft);
  padding: 1px 5px; border-radius: 5px; }
.dtr-commit-subject { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-commit-meta { flex: none; font-size: 10.5px; color: var(--dtr-text-3); }
.dtr-branch-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.dtr-branchchip { font-family: var(--dtr-mono); font-size: 10.5px; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--dtr-line);
  color: var(--dtr-text-2); background: color-mix(in srgb, var(--dtr-surface) 70%, transparent); }
.dtr-branchchip.current { color: var(--dtr-text); border-color: var(--dtr-accent-line); background: var(--dtr-accent-soft); font-weight: 600; }
.dtr-remoteurl { display: inline-block; font-family: var(--dtr-mono); font-size: 11px; color: var(--dtr-text-2); overflow-wrap: anywhere; }
.dtr-lnote { margin: 2px 2px 0; font-size: 11px; color: var(--dtr-text-3); }

@media (max-width: 1040px) {
  .dtr-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dtr-lgrid { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .dtr-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dtr-shell { padding: 18px 14px 40px; }
  .dtr-modebar { width: 100%; }
  .dtr-modebtn { flex: 1 1 0; }
}

/* CI checks, submitted reviews, inline review comments */
.dtr-checks, .dtr-reviews, .dtr-inline-reviews { margin-top: 18px; }
.dtr-checks h3, .dtr-reviews h3, .dtr-inline-reviews h3 { font-size: 14px; margin: 0 0 8px; display: flex; align-items: center; gap: 6px; }
.dtr-check-list, .dtr-review-list, .dtr-review-comments { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.dtr-check { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--dtr-border); border-radius: 8px; font-size: 12px; }
.dtr-check-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--dtr-text-3); }
.dtr-check-dot.success { background: #2da44e; }
.dtr-check-dot.failure { background: #cf222e; }
.dtr-check-dot.pending { background: #d29922; }
.dtr-check-name { font-weight: 600; }
.dtr-check-state { color: var(--dtr-text-3); }
.dtr-check-state.failure { color: #cf222e; }
.dtr-check-state.success { color: #2da44e; }
.dtr-check a, .dtr-review-comment a { margin-left: auto; font-size: 12px; }
.dtr-review { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--dtr-border); border-radius: 8px; font-size: 12px; flex-wrap: wrap; }
.dtr-review-body { color: var(--dtr-text-2); white-space: pre-wrap; }
.dtr-review-comment { border: 1px solid var(--dtr-border); border-radius: 8px; padding: 8px 10px; }
.dtr-inline-path { font-family: var(--dtr-mono, ui-monospace, monospace); font-size: 11px; }
.dtr-review-comment .dtr-comment-body { margin-top: 4px; white-space: pre-wrap; font-size: 12px; }
.dtr-inline-form { margin-top: 10px; padding: 10px; border: 1px dashed var(--dtr-border); border-radius: 8px; }
.dtr-inbox-row { text-decoration: none; }
.dtr-root a.dtr-inbox-row:hover { text-decoration: none; }
.dtr-inbox-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.dtr-inbox-body .title { display: block; }
.dtr-inbox-body .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dtr-links { display: flex; flex-direction: column; gap: 4px; }
.dtr-link-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--dtr-line-soft); color: var(--dtr-text); text-decoration: none; }
.dtr-root a.dtr-link-row:hover { text-decoration: none; background: var(--dtr-well); }
.dtr-link-title { flex: 1; min-width: 140px; font-weight: 550; }
.dtr-link-branch { color: var(--dtr-text-3); font-size: 11px; }
.dtr-local-links .dtr-lsec-head { justify-content: space-between; }
.dtr-ms-row { border: 1px solid var(--dtr-line-soft); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 5px; }
.dtr-ms-row-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dtr-ms-row-title { font-weight: 600; color: var(--dtr-text); text-decoration: none; }
.dtr-ms-row-meta { color: var(--dtr-text-3); font-size: 11px; }
.dtr-digest-md { width: 100%; font-family: var(--dtr-mono, ui-monospace, monospace); font-size: 12px; line-height: 1.5; resize: vertical; }
.dtr-prefs { display: flex; flex-direction: column; gap: 4px; }
.dtr-prefs-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dtr-prefs-group { width: 150px; }
.dtr-prefs-filter { flex-wrap: wrap; }
`
