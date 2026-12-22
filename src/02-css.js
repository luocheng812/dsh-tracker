  var CSS = `
.dph-root { --dph-bg: var(--dsw-alias-bg-base, #f6f7fb); --dph-surface: var(--dsw-alias-bg-layer-1, #fff); --dph-surface-2: var(--dsw-alias-bg-layer-2, #f1f3f8); --dph-line: var(--dsw-alias-border-l2, rgba(20,30,50,.12)); --dph-text: var(--dsw-alias-label-primary, #161a23); --dph-text-2: var(--dsw-alias-label-secondary, #5d6675); --dph-text-3: var(--dsw-alias-label-tertiary, #8a93a3); --dph-accent: var(--dsw-alias-state-business-primary, #4176e6); --dph-ok: var(--dsw-alias-state-success-primary, #22a878); --dph-warn: var(--dsw-alias-state-warn-primary, #e39a1c); --dph-err: var(--dsw-alias-state-error-primary, #e04747); --dph-radius: 14px; --dph-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); background: var(--dph-bg); color: var(--dph-text); height: 100%; overflow: auto; padding: 22px 26px 40px; box-sizing: border-box; font-size: 13px; line-height: 1.5; }
.dph-root * { box-sizing: border-box; }
.dph-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.dph-title { font-size: 22px; font-weight: 650; margin: 0; letter-spacing: -.01em; }
.dph-subtitle { color: var(--dph-text-2); font-size: 12.5px; margin-top: 3px; }
.dph-btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 13px; border-radius: 9px; border: 1px solid var(--dph-line); background: var(--dph-surface); color: var(--dph-text); font-size: 12.5px; cursor: pointer; white-space: nowrap; }
.dph-btn:hover { border-color: var(--dph-accent); color: var(--dph-accent); }
.dph-btn.primary { background: var(--dph-accent); border-color: var(--dph-accent); color: #fff; }
.dph-btn.primary:hover { color: #fff; filter: brightness(1.06); }
.dph-btn.danger { color: var(--dph-err); }
.dph-btn:disabled { opacity: .5; cursor: default; }
.dph-status { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dph-chip { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--dph-line); background: var(--dph-surface); font-size: 12px; color: var(--dph-text-2); }
.dph-chip .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dph-text-3); }
.dph-chip.ok .dot { background: var(--dph-ok); }
.dph-chip.bad .dot { background: var(--dph-err); }
.dph-chip.warn .dot { background: var(--dph-warn); }
.dph-grid { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 16px; align-items: start; }
@media (max-width: 980px) { .dph-grid { grid-template-columns: 1fr; } }
.dph-card { background: var(--dph-surface); border: 1px solid var(--dph-line); border-radius: var(--dph-radius); padding: 14px 15px; min-width: 0; }
.dph-card h3 { margin: 0 0 9px; font-size: 13px; font-weight: 650; }
.dph-input, .dph-select, .dph-textarea { width: 100%; border: 1px solid var(--dph-line); border-radius: 9px; background: var(--dph-surface); color: var(--dph-text); font-size: 13px; padding: 7px 9px; font-family: inherit; }
.dph-textarea { min-height: 96px; resize: vertical; }
.dph-field { margin-bottom: 10px; }
.dph-field label { display: block; font-size: 12px; color: var(--dph-text-2); margin-bottom: 4px; }
.dph-repo { display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent; color: var(--dph-text); padding: 8px 10px; border-radius: 10px; cursor: pointer; margin-bottom: 2px; }
.dph-repo:hover { background: var(--dph-surface-2); }
.dph-repo.active { background: color-mix(in srgb, var(--dph-accent) 12%, transparent); border-color: color-mix(in srgb, var(--dph-accent) 35%, transparent); }
.dph-repo .name { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.dph-repo .meta { font-size: 11.5px; color: var(--dph-text-3); margin-top: 1px; }
.dph-badge { display: inline-block; font-size: 11px; padding: 0 7px; line-height: 18px; height: 18px; border-radius: 999px; background: var(--dph-surface-2); color: var(--dph-text-2); margin-left: 6px; vertical-align: 1px; }
.dph-badge.github { background: #24292f; color: #fff; }
.dph-badge.gitee { background: #c71d23; color: #fff; }
.dph-badge.open { background: color-mix(in srgb, var(--dph-ok) 16%, transparent); color: var(--dph-ok); }
.dph-badge.closed { background: var(--dph-surface-2); color: var(--dph-text-3); }
.dph-badge.merged { background: color-mix(in srgb, #8e6ce6 16%, transparent); color: #7a54e0; }
.dph-tabs { display: inline-flex; gap: 3px; padding: 3px; border-radius: 11px; border: 1px solid var(--dph-line); background: var(--dph-surface); margin-bottom: 10px; }
.dph-tab { height: 30px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; color: var(--dph-text-2); font-size: 12.5px; cursor: pointer; }
.dph-tab.active { background: color-mix(in srgb, var(--dph-accent) 13%, transparent); color: var(--dph-accent); font-weight: 600; }
.dph-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }
.dph-toolbar .grow { flex: 1 1 auto; }
.dph-list { display: flex; flex-direction: column; gap: 6px; }
.dph-row { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--dph-line); border-radius: 11px; background: var(--dph-surface); cursor: pointer; text-align: left; width: 100%; color: inherit; }
.dph-row:hover { border-color: color-mix(in srgb, var(--dph-accent) 45%, var(--dph-line)); }
.dph-row .title { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.dph-row .meta { color: var(--dph-text-3); font-size: 11.5px; margin-top: 3px; display: flex; flex-wrap: wrap; gap: 8px; }
.dph-row .num { color: var(--dph-text-3); font-family: var(--dph-mono); font-size: 12px; min-width: 34px; }
.dph-empty { color: var(--dph-text-3); padding: 26px 10px; text-align: center; }
.dph-error { background: color-mix(in srgb, var(--dph-err) 10%, transparent); border: 1px solid color-mix(in srgb, var(--dph-err) 35%, transparent); color: var(--dph-err); padding: 9px 11px; border-radius: 10px; margin-bottom: 10px; white-space: pre-wrap; }
.dph-note { background: color-mix(in srgb, var(--dph-warn) 10%, transparent); border: 1px solid color-mix(in srgb, var(--dph-warn) 35%, transparent); color: #9a6a08; padding: 9px 11px; border-radius: 10px; margin-bottom: 10px; }
.dph-pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-surface-2); border: 1px solid var(--dph-line); border-radius: 10px; padding: 12px; font-family: var(--dph-mono); font-size: 12px; line-height: 1.55; max-height: 62vh; overflow: auto; }
.dph-detail-head { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
.dph-detail-title { font-size: 17px; font-weight: 650; margin: 4px 0 8px; overflow-wrap: anywhere; }
.dph-prose { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-surface-2); border: 1px solid var(--dph-line); border-radius: 10px; padding: 11px; max-height: 42vh; overflow: auto; }
.dph-kv { display: flex; flex-wrap: wrap; gap: 6px 14px; color: var(--dph-text-2); font-size: 12px; margin: 6px 0 10px; }
.dph-bar { height: 6px; border-radius: 999px; background: var(--dph-surface-2); overflow: hidden; margin: 6px 0 4px; }
.dph-bar > span { display: block; height: 100%; background: var(--dph-ok); }
.dph-form { border: 1px dashed var(--dph-line); border-radius: 11px; padding: 12px; margin-bottom: 10px; background: var(--dph-surface); }
.dph-row-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 10px 0; }
.dph-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.dph-pager { display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 12px; }
.dph-pageinfo { color: var(--dph-text-2); font-size: 12px; }
.dph-comment { border: 1px solid var(--dph-line); border-radius: 10px; padding: 9px 11px; margin-bottom: 8px; background: var(--dph-surface); }
.dph-comment .dph-prose { border: 0; padding: 0; background: transparent; max-height: 40vh; }
.dph-comment .dph-kv { margin: 0 0 4px; }
`
