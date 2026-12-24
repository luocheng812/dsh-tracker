  /* ---- DSH Settings page: tokens (via credentials service) + governance policy (via configEditor) ---- */

  var REPO_PART_RE = /^[\p{L}\p{N}_.-]{1,100}$/u
  var HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i
  var PLATFORM_LABEL = { github: 'GitHub', gitee: 'Gitee' }

  function settingsList(text) {
    return String(text || '')
      .split(/[\n,]+/)
      .map(function (line) { return line.trim() })
      .filter(function (line) { return line.length > 0 })
  }

  function settingsFormOf(data) {
    var values = data.values || {}
    var github = values.github || {}
    var gitee = values.gitee || {}
    return {
      writeEnabled: values.writeEnabled === true,
      agentWrites: values.agentWrites === true,
      dryRun: values.dryRun === true,
      allowRepos: (values.allowRepos || []).join('\n'),
      allowHosts: (values.allowHosts || []).join('\n'),
      localRoots: (values.localRoots || []).join('\n'),
      localAttentionBehind: values.localAttentionBehind === true,
      localAttentionNoUpstream: values.localAttentionNoUpstream === true,
      localAttentionStaleDays: String(values.localAttentionStaleDays || 0),
      ticketsEnabled: values.ticketsEnabled === true,
      ticketAutoPr: values.ticketAutoPr === true,
      ticketAutoRun: values.ticketAutoRun === true,
      ticketCleanup: values.ticketCleanup === true,
      ticketVerifyCommand: values.ticketVerifyCommand || '',
      ticketVerifyTimeoutSec: String(values.ticketVerifyTimeoutSec || 600),
      ticketLabels: (values.ticketLabels || []).join(', '),
      ticketMentions: (values.ticketMentions || []).join(', '),
      ticketRepos: (values.ticketRepos || []).join('\n'),
      ticketPreset: values.ticketPreset || 'standard',
      ticketTimeoutSec: String(values.ticketTimeoutSec || 1200),
      github: { enabled: github.enabled !== false, tokenRef: github.tokenRef || '', apiBase: github.apiBase || '', ghCommand: github.ghCommand || '' },
      gitee: { enabled: gitee.enabled !== false, tokenRef: gitee.tokenRef || '', apiBase: gitee.apiBase || '' }
    }
  }

  function sourceLabel(source) {
    var key = 'settings.token.source.' + String(source || 'unknown')
    var label = t(key)
    return label === key ? t('settings.token.source.unknown') : label
  }

  function TrackerSettingsSection(props) {
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var formHook = React.useState(null)
    var form = formHook[0]
    var setForm = formHook[1]
    var loadingHook = React.useState(true)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var savingHook = React.useState('')
    var saving = savingHook[0]
    var setSaving = savingHook[1]
    var messageHook = React.useState(null)
    var message = messageHook[0]
    var setMessage = messageHook[1]
    var tokenHook = React.useState({ github: '', gitee: '' })
    var tokenDraft = tokenHook[0]
    var setTokenDraft = tokenHook[1]
    var advancedHook = React.useState(false)
    var advanced = advancedHook[0]
    var setAdvanced = advancedHook[1]

    var load = React.useCallback(function () {
      setLoading(true)
      setError(null)
      api('settings')
        .then(function (value) { setData(value); setForm(settingsFormOf(value)); setLoading(false) })
        .catch(function (err) { setError(err); setLoading(false) })
    }, [])
    React.useEffect(function () { load() }, [load])

    function patchForm(updater) { setForm(function (prev) { return Object.assign({}, prev, updater(prev)) }) }
    function patchPlatform(platform, patch) { patchForm(function (prev) { var next = Object.assign({}, prev[platform], patch); var out = {}; out[platform] = next; return out }) }

    function savePolicy() {
      if (!form || !data) return
      var repos = settingsList(form.allowRepos)
      for (var i = 0; i < repos.length; i++) {
        var parts = repos[i].split('/')
        if (parts.length !== 2 || !parts.every(function (s) { return REPO_PART_RE.test(s) && s !== '.' && s !== '..' })) { setMessage({ kind: 'err', text: t('settings.validation.repos') }); return }
      }
      var hosts = settingsList(form.allowHosts).map(function (h) { return h.toLowerCase() })
      var roots = settingsList(form.localRoots)
      for (var j = 0; j < hosts.length; j++) {
        if (hosts[j].indexOf('://') >= 0 || !HOST_RE.test(hosts[j])) { setMessage({ kind: 'err', text: t('settings.validation.hosts') }); return }
      }
      var payload = {
        writeEnabled: form.writeEnabled === true,
        agentWrites: form.agentWrites === true,
        dryRun: form.dryRun === true,
        allowRepos: repos,
        allowHosts: hosts,
        localRoots: roots,
        localAttentionBehind: form.localAttentionBehind === true,
        localAttentionNoUpstream: form.localAttentionNoUpstream === true,
        localAttentionStaleDays: Number(form.localAttentionStaleDays || 0),
        ticketsEnabled: form.ticketsEnabled === true,
        ticketAutoPr: form.ticketAutoPr === true,
        ticketAutoRun: form.ticketAutoRun === true,
        ticketCleanup: form.ticketCleanup === true,
        ticketVerifyCommand: String(form.ticketVerifyCommand || '').trim(),
        ticketVerifyTimeoutSec: Number(form.ticketVerifyTimeoutSec || 600),
        ticketLabels: settingsList(form.ticketLabels),
        ticketMentions: settingsList(form.ticketMentions),
        ticketRepos: settingsList(form.ticketRepos),
        ticketPreset: String(form.ticketPreset || 'standard').trim(),
        ticketTimeoutSec: Number(form.ticketTimeoutSec || 1200),
        github: { enabled: form.github.enabled !== false, tokenRef: String(form.github.tokenRef || '').trim(), apiBase: String(form.github.apiBase || '').trim() },
        gitee: { enabled: form.gitee.enabled !== false, tokenRef: String(form.gitee.tokenRef || '').trim(), apiBase: String(form.gitee.apiBase || '').trim() }
      }
      if (form.github.ghCommand && String(form.github.ghCommand).trim()) payload.github.ghCommand = String(form.github.ghCommand).trim()
      setSaving('policy')
      setMessage(null)
      api('settings', { method: 'POST', body: payload })
        .then(function (result) {
          setSaving('')
          setMessage({ kind: 'ok', text: t('settings.saved') + (result && result.changed && result.changed.length ? ' ' + t('settings.changed') + result.changed.join(', ') : '') })
          load()
        })
        .catch(function (err) { setSaving(''); setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message }) })
    }

    function saveToken(platform) {
      var value = tokenDraft[platform]
      if (!value || !value.trim()) { setMessage({ kind: 'err', text: t('settings.token.placeholder').replace('{platform}', PLATFORM_LABEL[platform]) }); return }
      var body = { tokens: {} }
      body.tokens[platform] = value.trim()
      setSaving('token-' + platform)
      setMessage(null)
      api('settings', { method: 'POST', body: body })
        .then(function () {
          setSaving('')
          var next = Object.assign({}, tokenDraft); next[platform] = ''; setTokenDraft(next)
          setMessage({ kind: 'ok', text: t('settings.token.updated') })
          load()
        })
        .catch(function (err) { setSaving(''); setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message }) })
    }

    function clearToken(platform) {
      if (typeof window !== 'undefined' && window.confirm && !window.confirm(t('settings.token.clear') + ' ' + PLATFORM_LABEL[platform] + '?')) return
      var body = { clearTokens: [platform] }
      setSaving('token-' + platform)
      setMessage(null)
      api('settings', { method: 'POST', body: body })
        .then(function () { setSaving(''); setMessage({ kind: 'ok', text: t('settings.token.cleared') }); load() })
        .catch(function (err) { setSaving(''); setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message }) })
    }

    if (loading && !data) {
      return h('div', { className: 'dtr-root dtr-set-root' }, h('style', null, CSS), h('div', { className: 'dtr-set-shell' }, h('p', { className: 'dtr-set-sub', role: 'status' }, t('settings.loading'))))
    }
    if (error && !data) {
      return h('div', { className: 'dtr-root dtr-set-root' }, h('style', null, CSS),
        h('div', { className: 'dtr-set-shell' },
          h('div', { className: 'dtr-set-msg err', role: 'alert' }, t('settings.save.failed') + '：' + error.message),
          h('div', { className: 'dtr-set-actions' }, h('button', { type: 'button', className: 'dtr-btn', onClick: load }, t('refresh')))))
    }
    if (!data || !form) return null
    var tokens = data.tokens || {}
    var writableConfig = !!(data.writable && data.writable.config)
    var writableTokens = !!(data.writable && data.writable.tokens)

    function tokenRow(platform) {
      var info = tokens[platform] || {}
      var label = PLATFORM_LABEL[platform]
      var configured = info.configured === true
      var busy = saving === 'token-' + platform
      return h('div', { className: 'dtr-set-row', key: 'token-' + platform },
        h('div', { className: 'dtr-set-row-text' },
          h('div', { className: 'dtr-set-label' }, label + ' ' + t('settings.tokens'), h('span', { className: 'dtr-set-pill ' + (configured ? 'ok' : 'muted') }, configured ? t('settings.token.configured') : t('settings.token.missing'))),
          h('div', { className: 'dtr-set-hint' }, h('span', { className: 'dtr-set-code' }, info.tokenRef || ''), configured ? ' · ' + sourceLabel(info.source) : ''),
          configured && info.masked ? h('div', { className: 'dtr-set-hint' }, h('span', { className: 'dtr-set-code' }, info.masked)) : null,
          h('div', { className: 'dtr-set-hint' }, t('settings.env.hint').replace('{env}', info.envName || ''))),
        h('div', { className: 'dtr-set-token-state' },
          h('div', { className: 'dtr-set-field' },
            h('input', { className: 'dtr-input dtr-set-input', type: 'password', autoComplete: 'off', 'aria-label': label + ' token', disabled: !writableTokens || busy, placeholder: t('settings.token.placeholder').replace('{platform}', label), value: tokenDraft[platform], onChange: function (e) { var next = Object.assign({}, tokenDraft); next[platform] = fieldValue(e); setTokenDraft(next) } })),
          h('div', { className: 'dtr-set-actions' },
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableTokens || busy || !tokenDraft[platform].trim(), onClick: function () { saveToken(platform) } }, busy ? '…' : t('settings.token.save')),
            configured ? h('button', { type: 'button', className: 'dtr-btn danger', disabled: !writableTokens || busy, onClick: function () { clearToken(platform) } }, t('settings.token.clear')) : null)))
    }

    function toggleRow(key, label, hint, checked, onChange) {
      return h('div', { className: 'dtr-set-row', key: key },
        h('div', { className: 'dtr-set-row-text' }, h('div', { className: 'dtr-set-label' }, label), hint ? h('div', { className: 'dtr-set-hint' }, hint) : null),
        h('label', { className: 'dtr-set-toggle' }, h('input', { className: 'dtr-set-check', type: 'checkbox', checked: checked, disabled: !writableConfig || saving !== '', onChange: function (e) { onChange(fieldChecked(e)) } })))
    }

    function platformFields(platform) {
      var p = form[platform]
      var label = PLATFORM_LABEL[platform]
      return h('div', { className: 'dtr-set-card', key: platform },
        h('div', { className: 'dtr-set-grid' },
          h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, label + ' ' + t('settings.tokenRef')),
            h('input', { className: 'dtr-input dtr-set-input', value: p.tokenRef, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { tokenRef: fieldValue(e) }) } }),
            h('span', { className: 'dtr-set-hint' }, t('settings.tokenRef.hint').replace('{P}', platform.toUpperCase()).replace('{ENV}', platform === 'github' ? 'GITHUB_TOKEN' : 'GITEE_TOKEN'))),
          h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, label + ' ' + t('settings.apiBase')),
            h('input', { className: 'dtr-input dtr-set-input', value: p.apiBase, placeholder: (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '', disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { apiBase: fieldValue(e) }) } }),
            h('span', { className: 'dtr-set-hint' }, t('settings.apiBase.hint').replace('{url}', (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '')))),
        platform === 'github' ? h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ghCommand')),
          h('input', { className: 'dtr-input dtr-set-input', value: p.ghCommand, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { ghCommand: fieldValue(e) }) } }),
          h('span', { className: 'dtr-set-hint' }, t('settings.ghCommand.hint'))) : null,
        h('label', { className: 'dtr-set-toggle' }, h('input', { className: 'dtr-set-check', type: 'checkbox', checked: p.enabled !== false, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { enabled: fieldChecked(e) }) } }), h('span', null, t('settings.enabled').replace('{platform}', label))))
    }

    return h('div', { className: 'dtr-root dtr-set-root' },
      h('style', null, CSS),
      h('div', { className: 'dtr-set-shell' },
        h('header', { className: 'dtr-set-header' },
          h('div', { className: 'dtr-set-eyebrow' }, 'DSH · dsh-tracker'),
          h('h1', { className: 'dtr-set-title' }, t('settings.title')),
          h('p', { className: 'dtr-set-sub' }, t('settings.sub'))),
        message ? h('div', { className: 'dtr-set-msg ' + (message.kind === 'ok' ? 'ok' : 'err'), role: message.kind === 'ok' ? 'status' : 'alert' }, message.text) : null,
        error ? h('div', { className: 'dtr-set-msg err', role: 'alert' }, error.message) : null,
        !writableConfig ? h('div', { className: 'dtr-set-msg err' }, t('settings.readonly.config')) : null,
        !writableTokens ? h('div', { className: 'dtr-set-msg err' }, t('settings.readonly.tokens')) : null,
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.tokens')),
          h('p', { className: 'dtr-set-hint' }, t('settings.tokens.hint')),
          h('div', { className: 'dtr-set-card' }, tokenRow('github'), h('div', { className: 'dtr-set-divider' }), tokenRow('gitee'))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.policy')),
          h('p', { className: 'dtr-set-hint' }, t('settings.policy.hint')),
          h('div', { className: 'dtr-set-card' },
            toggleRow('write', t('settings.writeEnabled'), t('settings.writeEnabled.hint'), form.writeEnabled, function (v) { patchForm(function () { return { writeEnabled: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('agentwrite', t('settings.agentWrites'), t('settings.agentWrites.hint'), form.agentWrites, function (v) { patchForm(function () { return { agentWrites: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('dry', t('settings.dryRun'), t('settings.dryRun.hint'), form.dryRun, function (v) { patchForm(function () { return { dryRun: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.allowRepos')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 3, placeholder: 'owner/repo', value: form.allowRepos, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { allowRepos: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.allowRepos.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.allowHosts')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 2, placeholder: 'api.github.com', value: form.allowHosts, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { allowHosts: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.allowHosts.hint'))),
            h('div', { className: 'dtr-set-actions' },
              h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy }, saving === 'policy' ? '…' : t('settings.save'))))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.localRoots')),
          h('p', { className: 'dtr-set-hint' }, t('settings.localRoots.hint')),
          h('div', { className: 'dtr-set-card' },
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.localRoots')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 3, placeholder: 'D:\\Projects', value: form.localRoots, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { localRoots: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.localRoots.example')))),
          h('div', { className: 'dtr-set-card' },
            h('h3', { className: 'dtr-set-label' }, t('settings.localAttention.title')),
            h('p', { className: 'dtr-set-hint' }, t('settings.localAttention.hint')),
            toggleRow('localAttentionBehind', t('settings.localAttentionBehind'), t('settings.localAttentionBehind.hint'), form.localAttentionBehind, function (v) { patchForm(function () { return { localAttentionBehind: v } }) }),
            toggleRow('localAttentionNoUpstream', t('settings.localAttentionNoUpstream'), t('settings.localAttentionNoUpstream.hint'), form.localAttentionNoUpstream, function (v) { patchForm(function () { return { localAttentionNoUpstream: v } }) }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.localAttentionStaleDays')),
              h('input', { className: 'dtr-input dtr-set-input', type: 'number', min: 0, max: 3650, value: form.localAttentionStaleDays, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { localAttentionStaleDays: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.localAttentionStaleDays.hint'))),
            h('div', { className: 'dtr-set-actions' }, h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy }, saving === 'policy' ? '…' : t('settings.save'))))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.advanced')),
          h('div', { className: 'dtr-set-actions' }, h('button', { type: 'button', className: 'dtr-btn', 'aria-expanded': advanced, onClick: function () { setAdvanced(!advanced) } }, t('settings.advanced') + (advanced ? ' ▴' : ' ▾'))),
          advanced ? h('div', null, platformFields('github'), h('div', { style: { height: '10px' } }), platformFields('gitee')) : null),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('tickets.settings.title')),
          h('p', { className: 'dtr-set-hint' }, t('tickets.settings.hint')),
          h('div', { className: 'dtr-set-card' },
            toggleRow('ticketsEnabled', t('settings.ticketsEnabled'), t('settings.ticketsEnabled.hint'), form.ticketsEnabled, function (v) { patchForm(function () { return { ticketsEnabled: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('ticketAutoPr', t('settings.ticketAutoPr'), t('settings.ticketAutoPr.hint'), form.ticketAutoPr, function (v) { patchForm(function () { return { ticketAutoPr: v } }) }),
            toggleRow('ticketCleanup', t('settings.ticketCleanup'), t('settings.ticketCleanup.hint'), form.ticketCleanup, function (v) { patchForm(function () { return { ticketCleanup: v } }) }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketVerifyCommand')),
              h('input', { className: 'dtr-input dtr-set-input', value: form.ticketVerifyCommand, disabled: !writableConfig || saving !== '', placeholder: 'pnpm run check', onChange: function (e) { patchForm(function () { return { ticketVerifyCommand: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketVerifyCommand.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketVerifyTimeoutSec')),
              h('input', { className: 'dtr-input dtr-set-input', type: 'number', min: 10, max: 3600, value: form.ticketVerifyTimeoutSec, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketVerifyTimeoutSec: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketVerifyTimeoutSec.hint'))),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('ticketAutoRun', t('settings.ticketAutoRun'), t('settings.ticketAutoRun.hint'), form.ticketAutoRun, function (v) { patchForm(function () { return { ticketAutoRun: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketLabels')),
              h('input', { className: 'dtr-input dtr-set-input', value: form.ticketLabels, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketLabels: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketLabels.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketMentions')),
              h('input', { className: 'dtr-input dtr-set-input', value: form.ticketMentions, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketMentions: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketMentions.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketRepos')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 2, placeholder: 'owner/repo', value: form.ticketRepos, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketRepos: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketRepos.hint'))),
            h('div', { className: 'dtr-set-grid' },
              h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketPreset')),
                h('input', { className: 'dtr-input dtr-set-input', value: form.ticketPreset, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketPreset: fieldValue(e) } }) } }),
                h('span', { className: 'dtr-set-hint' }, t('settings.ticketPreset.hint'))),
              h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketTimeoutSec')),
                h('input', { className: 'dtr-input dtr-set-input', type: 'number', min: 30, max: 3600, value: form.ticketTimeoutSec, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketTimeoutSec: fieldValue(e) } }) } }),
                h('span', { className: 'dtr-set-hint' }, t('settings.ticketTimeoutSec.hint')))),
            h('div', { className: 'dtr-set-actions' },
              h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy }, saving === 'policy' ? '…' : t('settings.save'))))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.more')),
          h('p', { className: 'dtr-set-hint' }, t('settings.more.body')))))
  }
