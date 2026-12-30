/** DSH Settings page: tokens (via credentials service) + governance policy (via configEditor). */
import { h, React } from './h.ts'
import { api } from './api.ts'
import { CSS } from './styles.ts'
import { t } from './i18n.ts'
import { PLATFORM_IDS, PLATFORM_META } from '../shared/platforms-meta.ts'
import { isValidProjectEntry } from '../shared/project-path.ts'
import { platformName, fieldValue, fieldChecked } from './components/common.ts'

const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i

export function settingsList(text: any) {
  return String(text || '')
    .split(/[\n,]+/)
    .map(function (line: any) {
      return line.trim()
    })
    .filter(function (line: any) {
      return line.length > 0
    })
}

function platformsOf(values: any): Record<string, any> {
  const out: Record<string, any> = {}
  for (let i = 0; i < PLATFORM_IDS.length; i++) {
    const id = PLATFORM_IDS[i]
    const raw = (values && values[id]) || {}
    out[id] = {
      enabled: raw.enabled !== false,
      tokenRef: raw.tokenRef || '',
      apiBase: raw.apiBase || '',
      ...(id === 'github' ? { ghCommand: raw.ghCommand || '' } : {})
    }
  }
  return out
}

export function settingsFormOf(data: any) {
  const values = data.values || {}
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
    ticketWaitForChecks: values.ticketWaitForChecks === true,
    ticketAutoRun: values.ticketAutoRun === true,
    ticketCleanup: values.ticketCleanup === true,
    ticketArchiveSession: values.ticketArchiveSession !== false,
    ticketVerifyCommand: values.ticketVerifyCommand || '',
    ticketVerifyTimeoutSec: String(values.ticketVerifyTimeoutSec || 600),
    ticketChecksTimeoutSec: String(values.ticketChecksTimeoutSec || 600),
    ticketChecksIntervalSec: String(values.ticketChecksIntervalSec || 30),
    ticketLabels: (values.ticketLabels || []).join(', '),
    ticketMentions: (values.ticketMentions || []).join(', '),
    ticketRepos: (values.ticketRepos || []).join('\n'),
    ticketPreset: values.ticketPreset || 'standard',
    ticketTimeoutSec: String(values.ticketTimeoutSec || 1200),
    ticketMaxConcurrent: String(values.ticketMaxConcurrent || 1),
    ticketAutoRework: values.ticketAutoRework === true,
    ticketMaxReworkRounds: String(values.ticketMaxReworkRounds || 2),
    ticketAutoReady: values.ticketAutoReady === true,
    ticketOrchestratorSessionId: values.ticketOrchestratorSessionId || '',
    ticketRouterEnabled: values.ticketRouterEnabled === true,
    ticketRouterSessionId: values.ticketRouterSessionId || '',
    ticketRouterCwd: values.ticketRouterCwd || '',
    ticketRouterPreset: values.ticketRouterPreset || 'standard',
    ticketLeadSessionId: values.ticketLeadSessionId || '',
    ticketHelpTimeoutSec: String(values.ticketHelpTimeoutSec || 3600),
    ticketHelpTimeoutAction: values.ticketHelpTimeoutAction || 'failed',
    ...platformsOf(values)
  }
}

export function sourceLabel(source: any) {
  const key = 'settings.token.source.' + String(source || 'unknown')
  const label = t(key)
  return label === key ? t('settings.token.source.unknown') : label
}

export function TrackerSettingsSection(_props: any) {
  const dataHook = React.useState<any>(null)
  const data = dataHook[0]
  const setData = dataHook[1]
  const formHook = React.useState<any>(null)
  const form = formHook[0]
  const setForm = formHook[1]
  const loadingHook = React.useState<any>(true)
  const loading = loadingHook[0]
  const setLoading = loadingHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const savingHook = React.useState<any>('')
  const saving = savingHook[0]
  const setSaving = savingHook[1]
  const messageHook = React.useState<any>(null)
  const message = messageHook[0]
  const setMessage = messageHook[1]
  const tokenHook = React.useState<any>(function () {
    const init: Record<string, string> = {}
    PLATFORM_IDS.forEach(function (id) {
      init[id] = ''
    })
    return init
  })
  const tokenDraft = tokenHook[0]
  const setTokenDraft = tokenHook[1]
  const advancedHook = React.useState<any>(false)
  const advanced = advancedHook[0]
  const setAdvanced = advancedHook[1]

  const load = React.useCallback(function () {
    setLoading(true)
    setError(null)
    api('settings')
      .then(function (value: any) {
        setData(value)
        setForm(settingsFormOf(value))
        setLoading(false)
      })
      .catch(function (err: any) {
        setError(err)
        setLoading(false)
      })
  }, [])
  React.useEffect(
    function () {
      load()
    },
    [load]
  )

  function patchForm(updater: any) {
    setForm(function (prev: any) {
      return Object.assign({}, prev, updater(prev))
    })
  }
  function patchPlatform(platform: any, patch: any) {
    patchForm(function (prev: any) {
      const next = Object.assign({}, prev[platform], patch)
      const out: any = {}
      out[platform] = next
      return out
    })
  }

  function savePolicy() {
    if (!form || !data) return
    const repos = settingsList(form.allowRepos)
    for (let i = 0; i < repos.length; i++) {
      if (repos[i] !== '*' && !isValidProjectEntry(repos[i])) {
        setMessage({ kind: 'err', text: t('settings.validation.repos') })
        return
      }
    }
    const hosts = settingsList(form.allowHosts).map(function (h: any) {
      return h.toLowerCase()
    })
    const roots = settingsList(form.localRoots)
    for (let j = 0; j < hosts.length; j++) {
      if (hosts[j].indexOf('://') >= 0 || !HOST_RE.test(hosts[j])) {
        setMessage({ kind: 'err', text: t('settings.validation.hosts') })
        return
      }
    }
    const platformPayload: Record<string, any> = {}
    for (let pi = 0; pi < PLATFORM_IDS.length; pi++) {
      const pid = PLATFORM_IDS[pi]
      const pf = form[pid] || {}
      platformPayload[pid] = {
        enabled: pf.enabled !== false,
        tokenRef: String(pf.tokenRef || '').trim(),
        apiBase: String(pf.apiBase || '').trim()
      }
      if (pid === 'github' && pf.ghCommand && String(pf.ghCommand).trim()) platformPayload[pid].ghCommand = String(pf.ghCommand).trim()
    }
    const payload = {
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
      ticketWaitForChecks: form.ticketWaitForChecks === true,
      ticketAutoRun: form.ticketAutoRun === true,
      ticketCleanup: form.ticketCleanup === true,
      ticketArchiveSession: form.ticketArchiveSession === true,
      ticketVerifyCommand: String(form.ticketVerifyCommand || '').trim(),
      ticketVerifyTimeoutSec: Number(form.ticketVerifyTimeoutSec || 600),
      ticketChecksTimeoutSec: Number(form.ticketChecksTimeoutSec || 600),
      ticketChecksIntervalSec: Number(form.ticketChecksIntervalSec || 30),
      ticketLabels: settingsList(form.ticketLabels),
      ticketMentions: settingsList(form.ticketMentions),
      ticketRepos: settingsList(form.ticketRepos),
      ticketPreset: String(form.ticketPreset || 'standard').trim(),
      ticketTimeoutSec: Number(form.ticketTimeoutSec || 1200),
      ticketMaxConcurrent: Number(form.ticketMaxConcurrent || 1),
      ticketAutoRework: form.ticketAutoRework === true,
      ticketMaxReworkRounds: Number(form.ticketMaxReworkRounds || 2),
      ticketAutoReady: form.ticketAutoReady === true,
      ticketOrchestratorSessionId: String(form.ticketOrchestratorSessionId || '').trim(),
      ticketRouterEnabled: form.ticketRouterEnabled === true,
      ticketRouterSessionId: String(form.ticketRouterSessionId || '').trim(),
      ticketRouterCwd: String(form.ticketRouterCwd || '').trim(),
      ticketRouterPreset: String(form.ticketRouterPreset || 'standard').trim(),
      ticketLeadSessionId: String(form.ticketLeadSessionId || '').trim(),
      ticketHelpTimeoutSec: Number(form.ticketHelpTimeoutSec || 3600),
      ticketHelpTimeoutAction: String(form.ticketHelpTimeoutAction || 'failed').trim(),
      ...platformPayload
    }
    setSaving('policy')
    setMessage(null)
    api('settings', { method: 'POST', body: payload })
      .then(function (result: any) {
        setSaving('')
        setMessage({
          kind: 'ok',
          text:
            t('settings.saved') +
            (result && result.changed && result.changed.length ? ' ' + t('settings.changed') + result.changed.join(', ') : '')
        })
        load()
      })
      .catch(function (err: any) {
        setSaving('')
        setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message })
      })
  }

  function saveToken(platform: any) {
    const value = tokenDraft[platform]
    if (!value || !value.trim()) {
      setMessage({ kind: 'err', text: t('settings.token.placeholder').replace('{platform}', platformName(platform)) })
      return
    }
    const body: { tokens: Record<string, string> } = { tokens: {} }
    body.tokens[platform] = value.trim()
    setSaving('token-' + platform)
    setMessage(null)
    api('settings', { method: 'POST', body: body })
      .then(function () {
        setSaving('')
        const next: any = Object.assign({}, tokenDraft)
        next[platform] = ''
        setTokenDraft(next)
        setMessage({ kind: 'ok', text: t('settings.token.updated') })
        load()
      })
      .catch(function (err: any) {
        setSaving('')
        setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message })
      })
  }

  function clearToken(platform: any) {
    if (typeof window !== 'undefined' && window.confirm && !window.confirm(t('settings.token.clear') + ' ' + platformName(platform) + '?'))
      return
    const body = { clearTokens: [platform] }
    setSaving('token-' + platform)
    setMessage(null)
    api('settings', { method: 'POST', body: body })
      .then(function () {
        setSaving('')
        setMessage({ kind: 'ok', text: t('settings.token.cleared') })
        load()
      })
      .catch(function (err: any) {
        setSaving('')
        setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message })
      })
  }

  if (loading && !data) {
    return h(
      'div',
      { className: 'dtr-root dtr-set-root' },
      h('style', null, CSS),
      h('div', { className: 'dtr-set-shell' }, h('p', { className: 'dtr-set-sub', role: 'status' }, t('settings.loading')))
    )
  }
  if (error && !data) {
    return h(
      'div',
      { className: 'dtr-root dtr-set-root' },
      h('style', null, CSS),
      h(
        'div',
        { className: 'dtr-set-shell' },
        h('div', { className: 'dtr-set-msg err', role: 'alert' }, t('settings.save.failed') + '：' + error.message),
        h('div', { className: 'dtr-set-actions' }, h('button', { type: 'button', className: 'dtr-btn', onClick: load }, t('refresh')))
      )
    )
  }
  if (!data || !form) return null
  const tokens = data.tokens || {}
  const writableConfig = !!(data.writable && data.writable.config)
  const writableTokens = !!(data.writable && data.writable.tokens)

  function tokenRow(platform: any) {
    const info = tokens[platform] || {}
    const label = platformName(platform)
    const configured = info.configured === true
    const busy = saving === 'token-' + platform
    return h(
      'div',
      { className: 'dtr-set-row', key: 'token-' + platform },
      h(
        'div',
        { className: 'dtr-set-row-text' },
        h(
          'div',
          { className: 'dtr-set-label' },
          label + ' ' + t('settings.tokens'),
          h(
            'span',
            { className: 'dtr-set-pill ' + (configured ? 'ok' : 'muted') },
            configured ? t('settings.token.configured') : t('settings.token.missing')
          )
        ),
        h(
          'div',
          { className: 'dtr-set-hint' },
          h('span', { className: 'dtr-set-code' }, info.tokenRef || ''),
          configured ? ' · ' + sourceLabel(info.source) : ''
        ),
        configured && info.masked ? h('div', { className: 'dtr-set-hint' }, h('span', { className: 'dtr-set-code' }, info.masked)) : null,
        h('div', { className: 'dtr-set-hint' }, t('settings.env.hint').replace('{env}', info.envName || ''))
      ),
      h(
        'div',
        { className: 'dtr-set-token-state' },
        h(
          'div',
          { className: 'dtr-set-field' },
          h('input', {
            className: 'dtr-input dtr-set-input',
            type: 'password',
            autoComplete: 'off',
            'aria-label': label + ' token',
            disabled: !writableTokens || busy,
            placeholder: t('settings.token.placeholder').replace('{platform}', label),
            value: tokenDraft[platform],
            onChange: function (e: any) {
              const next = Object.assign({}, tokenDraft)
              next[platform] = fieldValue(e)
              setTokenDraft(next)
            }
          })
        ),
        h(
          'div',
          { className: 'dtr-set-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn primary',
              disabled: !writableTokens || busy || !tokenDraft[platform].trim(),
              onClick: function () {
                saveToken(platform)
              }
            },
            busy ? '…' : t('settings.token.save')
          ),
          configured
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dtr-btn danger',
                  disabled: !writableTokens || busy,
                  onClick: function () {
                    clearToken(platform)
                  }
                },
                t('settings.token.clear')
              )
            : null
        )
      )
    )
  }

  function toggleRow(key: any, label: any, hint: any, checked: any, onChange: any) {
    return h(
      'div',
      { className: 'dtr-set-row', key: key },
      h(
        'div',
        { className: 'dtr-set-row-text' },
        h('div', { className: 'dtr-set-label' }, label),
        hint ? h('div', { className: 'dtr-set-hint' }, hint) : null
      ),
      h(
        'label',
        { className: 'dtr-set-toggle' },
        // Copied behavior from @deepseek-ai/dsh-client-ui-primitives@0.3.0-rc.4 Switch.tsx:
        // a button with role=switch/aria-checked/aria-label, fully controlled, disabled during writes.
        h(
          'button',
          {
            className: 'dtr-set-toggle dtr-set-switch',
            type: 'button',
            role: 'switch',
            'aria-checked': !!checked,
            'aria-label': label,
            disabled: !writableConfig || saving !== '',
            onClick: function () {
              onChange(!checked)
            }
          },
          h('span', { className: 'dtr-set-switch-thumb' })
        )
      )
    )
  }

  function platformFields(platform: any) {
    const p = form[platform]
    const label = platformName(platform)
    return h(
      'div',
      { className: 'dtr-set-card', key: platform },
      h(
        'div',
        { className: 'dtr-set-grid' },
        h(
          'label',
          { className: 'dtr-set-field' },
          h('span', { className: 'dtr-set-label' }, label + ' ' + t('settings.tokenRef')),
          h('input', {
            className: 'dtr-input dtr-set-input',
            value: p.tokenRef,
            disabled: !writableConfig || saving !== '',
            onChange: function (e: any) {
              patchPlatform(platform, { tokenRef: fieldValue(e) })
            }
          }),
          h(
            'span',
            { className: 'dtr-set-hint' },
            t('settings.tokenRef.hint')
              .replace('{P}', platform.toUpperCase())
              .replace(
                '{ENV}',
                (data.defaults && data.defaults.envNames && data.defaults.envNames[platform]) || (PLATFORM_META as any)[platform].envName
              )
          )
        ),
        h(
          'label',
          { className: 'dtr-set-field' },
          h('span', { className: 'dtr-set-label' }, label + ' ' + t('settings.apiBase')),
          h('input', {
            className: 'dtr-input dtr-set-input',
            value: p.apiBase,
            placeholder: (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '',
            disabled: !writableConfig || saving !== '',
            onChange: function (e: any) {
              patchPlatform(platform, { apiBase: fieldValue(e) })
            }
          }),
          h(
            'span',
            { className: 'dtr-set-hint' },
            t('settings.apiBase.hint').replace('{url}', (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '')
          )
        )
      ),
      platform === 'github'
        ? h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.ghCommand')),
            h('input', {
              className: 'dtr-input dtr-set-input',
              value: p.ghCommand,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchPlatform(platform, { ghCommand: fieldValue(e) })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.ghCommand.hint'))
          )
        : null,
      h(
        'label',
        { className: 'dtr-set-toggle' },
        h('input', {
          className: 'dtr-set-check',
          type: 'checkbox',
          checked: p.enabled !== false,
          disabled: !writableConfig || saving !== '',
          onChange: function (e: any) {
            patchPlatform(platform, { enabled: fieldChecked(e) })
          }
        }),
        h('span', null, t('settings.enabled').replace('{platform}', label))
      )
    )
  }

  return h(
    'div',
    { className: 'dtr-root dtr-set-root' },
    h('style', null, CSS),
    h(
      'div',
      { className: 'dtr-set-shell' },
      h(
        'header',
        { className: 'dtr-set-header' },
        h('div', { className: 'dtr-set-eyebrow' }, 'DSH · dsh-tracker'),
        h('h1', { className: 'dtr-set-title' }, t('settings.title')),
        h('p', { className: 'dtr-set-sub' }, t('settings.sub'))
      ),
      message
        ? h(
            'div',
            { className: 'dtr-set-msg ' + (message.kind === 'ok' ? 'ok' : 'err'), role: message.kind === 'ok' ? 'status' : 'alert' },
            message.text
          )
        : null,
      error ? h('div', { className: 'dtr-set-msg err', role: 'alert' }, error.message) : null,
      !writableConfig ? h('div', { className: 'dtr-set-msg err' }, t('settings.readonly.config')) : null,
      !writableTokens ? h('div', { className: 'dtr-set-msg err' }, t('settings.readonly.tokens')) : null,
      h(
        'section',
        { className: 'dtr-set-section' },
        h('h2', { className: 'dtr-set-section-title' }, t('settings.tokens')),
        h('p', { className: 'dtr-set-hint' }, t('settings.tokens.hint')),
        h(
          'div',
          { className: 'dtr-set-card' },
          PLATFORM_IDS.map(function (id: any, idx: number) {
            return h(React.Fragment, { key: id }, idx > 0 ? h('div', { className: 'dtr-set-divider' }) : null, tokenRow(id))
          })
        )
      ),
      h(
        'section',
        { className: 'dtr-set-section' },
        h('h2', { className: 'dtr-set-section-title' }, t('settings.policy')),
        h('p', { className: 'dtr-set-hint' }, t('settings.policy.hint')),
        h(
          'div',
          { className: 'dtr-set-card' },
          toggleRow('write', t('settings.writeEnabled'), t('settings.writeEnabled.hint'), form.writeEnabled, function (v: any) {
            patchForm(function () {
              return { writeEnabled: v }
            })
          }),
          h('div', { className: 'dtr-set-divider' }),
          toggleRow('agentwrite', t('settings.agentWrites'), t('settings.agentWrites.hint'), form.agentWrites, function (v: any) {
            patchForm(function () {
              return { agentWrites: v }
            })
          }),
          h('div', { className: 'dtr-set-divider' }),
          toggleRow('dry', t('settings.dryRun'), t('settings.dryRun.hint'), form.dryRun, function (v: any) {
            patchForm(function () {
              return { dryRun: v }
            })
          }),
          h('div', { className: 'dtr-set-divider' }),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.allowRepos')),
            h('textarea', {
              className: 'dtr-input dtr-set-input dtr-set-textarea',
              rows: 3,
              placeholder: 'owner/repo',
              value: form.allowRepos,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { allowRepos: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.allowRepos.hint'))
          ),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.allowHosts')),
            h('textarea', {
              className: 'dtr-input dtr-set-input dtr-set-textarea',
              rows: 2,
              placeholder: 'api.github.com',
              value: form.allowHosts,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { allowHosts: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.allowHosts.hint'))
          ),
          h(
            'div',
            { className: 'dtr-set-actions' },
            h(
              'button',
              { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy },
              saving === 'policy' ? '…' : t('settings.save')
            )
          )
        )
      ),
      h(
        'section',
        { className: 'dtr-set-section' },
        h('h2', { className: 'dtr-set-section-title' }, t('settings.localRoots')),
        h('p', { className: 'dtr-set-hint' }, t('settings.localRoots.hint')),
        h(
          'div',
          { className: 'dtr-set-card' },
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.localRoots')),
            h('textarea', {
              className: 'dtr-input dtr-set-input dtr-set-textarea',
              rows: 3,
              placeholder: 'D:\\Projects',
              value: form.localRoots,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { localRoots: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.localRoots.example'))
          )
        ),
        h(
          'div',
          { className: 'dtr-set-card' },
          h('h3', { className: 'dtr-set-label' }, t('settings.localAttention.title')),
          h('p', { className: 'dtr-set-hint' }, t('settings.localAttention.hint')),
          toggleRow(
            'localAttentionBehind',
            t('settings.localAttentionBehind'),
            t('settings.localAttentionBehind.hint'),
            form.localAttentionBehind,
            function (v: any) {
              patchForm(function () {
                return { localAttentionBehind: v }
              })
            }
          ),
          toggleRow(
            'localAttentionNoUpstream',
            t('settings.localAttentionNoUpstream'),
            t('settings.localAttentionNoUpstream.hint'),
            form.localAttentionNoUpstream,
            function (v: any) {
              patchForm(function () {
                return { localAttentionNoUpstream: v }
              })
            }
          ),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.localAttentionStaleDays')),
            h('input', {
              className: 'dtr-input dtr-set-input',
              type: 'number',
              min: 0,
              max: 3650,
              value: form.localAttentionStaleDays,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { localAttentionStaleDays: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.localAttentionStaleDays.hint'))
          ),
          h(
            'div',
            { className: 'dtr-set-actions' },
            h(
              'button',
              { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy },
              saving === 'policy' ? '…' : t('settings.save')
            )
          )
        )
      ),
      h(
        'section',
        { className: 'dtr-set-section' },
        h('h2', { className: 'dtr-set-section-title' }, t('settings.advanced')),
        h(
          'div',
          { className: 'dtr-set-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn',
              'aria-expanded': advanced,
              onClick: function () {
                setAdvanced(!advanced)
              }
            },
            t('settings.advanced') + (advanced ? ' ▴' : ' ▾')
          )
        ),
        advanced
          ? h(
              'div',
              null,
              PLATFORM_IDS.map(function (id: any, idx: number) {
                return h(React.Fragment, { key: id }, idx > 0 ? h('div', { style: { height: '10px' } }) : null, platformFields(id))
              })
            )
          : null
      ),
      h(
        'section',
        { className: 'dtr-set-section' },
        h('h2', { className: 'dtr-set-section-title' }, t('tickets.settings.title')),
        h('p', { className: 'dtr-set-hint' }, t('tickets.settings.hint')),
        h(
          'div',
          { className: 'dtr-set-card' },
          toggleRow(
            'ticketsEnabled',
            t('settings.ticketsEnabled'),
            t('settings.ticketsEnabled.hint'),
            form.ticketsEnabled,
            function (v: any) {
              patchForm(function () {
                return { ticketsEnabled: v }
              })
            }
          ),
          h('div', { className: 'dtr-set-divider' }),
          toggleRow('ticketAutoPr', t('settings.ticketAutoPr'), t('settings.ticketAutoPr.hint'), form.ticketAutoPr, function (v: any) {
            patchForm(function () {
              return { ticketAutoPr: v }
            })
          }),
          toggleRow(
            'ticketWaitForChecks',
            t('settings.ticketWaitForChecks'),
            t('settings.ticketWaitForChecks.hint'),
            form.ticketWaitForChecks,
            function (v: any) {
              patchForm(function () {
                return { ticketWaitForChecks: v }
              })
            }
          ),
          toggleRow('ticketCleanup', t('settings.ticketCleanup'), t('settings.ticketCleanup.hint'), form.ticketCleanup, function (v: any) {
            patchForm(function () {
              return { ticketCleanup: v }
            })
          }),
          toggleRow(
            'ticketArchiveSession',
            t('settings.ticketArchiveSession'),
            t('settings.ticketArchiveSession.hint'),
            form.ticketArchiveSession,
            function (v: any) {
              patchForm(function () {
                return { ticketArchiveSession: v }
              })
            }
          ),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.ticketVerifyCommand')),
            h('input', {
              className: 'dtr-input dtr-set-input',
              value: form.ticketVerifyCommand,
              disabled: !writableConfig || saving !== '',
              placeholder: 'pnpm run check',
              onChange: function (e: any) {
                patchForm(function () {
                  return { ticketVerifyCommand: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.ticketVerifyCommand.hint'))
          ),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.ticketVerifyTimeoutSec')),
            h('input', {
              className: 'dtr-input dtr-set-input',
              type: 'number',
              min: 10,
              max: 3600,
              value: form.ticketVerifyTimeoutSec,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { ticketVerifyTimeoutSec: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.ticketVerifyTimeoutSec.hint'))
          ),
          h(
            'div',
            { className: 'dtr-set-grid' },
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketChecksTimeoutSec')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                type: 'number',
                min: 60,
                max: 3600,
                value: form.ticketChecksTimeoutSec,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketChecksTimeoutSec: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketChecksTimeoutSec.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketChecksIntervalSec')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                type: 'number',
                min: 10,
                max: 300,
                value: form.ticketChecksIntervalSec,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketChecksIntervalSec: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketChecksIntervalSec.hint'))
            )
          ),
          h('div', { className: 'dtr-set-divider' }),
          toggleRow('ticketAutoRun', t('settings.ticketAutoRun'), t('settings.ticketAutoRun.hint'), form.ticketAutoRun, function (v: any) {
            patchForm(function () {
              return { ticketAutoRun: v }
            })
          }),
          h('div', { className: 'dtr-set-divider' }),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.ticketLabels')),
            h('input', {
              className: 'dtr-input dtr-set-input',
              value: form.ticketLabels,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { ticketLabels: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.ticketLabels.hint'))
          ),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.ticketMentions')),
            h('input', {
              className: 'dtr-input dtr-set-input',
              value: form.ticketMentions,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { ticketMentions: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.ticketMentions.hint'))
          ),
          h(
            'label',
            { className: 'dtr-set-field' },
            h('span', { className: 'dtr-set-label' }, t('settings.ticketRepos')),
            h('textarea', {
              className: 'dtr-input dtr-set-input dtr-set-textarea',
              rows: 2,
              placeholder: 'owner/repo',
              value: form.ticketRepos,
              disabled: !writableConfig || saving !== '',
              onChange: function (e: any) {
                patchForm(function () {
                  return { ticketRepos: fieldValue(e) }
                })
              }
            }),
            h('span', { className: 'dtr-set-hint' }, t('settings.ticketRepos.hint'))
          ),
          h(
            'div',
            { className: 'dtr-set-grid' },
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketPreset')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                value: form.ticketPreset,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketPreset: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketPreset.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketTimeoutSec')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                type: 'number',
                min: 30,
                max: 3600,
                value: form.ticketTimeoutSec,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketTimeoutSec: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketTimeoutSec.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketMaxConcurrent')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                type: 'number',
                min: 1,
                max: 32,
                value: form.ticketMaxConcurrent,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketMaxConcurrent: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketMaxConcurrent.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketRouterEnabled')),
              h('input', {
                type: 'checkbox',
                checked: form.ticketRouterEnabled === true,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketRouterEnabled: !!e.target.checked }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketRouterEnabled.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketAutoRework')),
              h('input', {
                type: 'checkbox',
                checked: form.ticketAutoRework === true,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketAutoRework: !!e.target.checked }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketAutoRework.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketMaxReworkRounds')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                type: 'number',
                min: 1,
                max: 5,
                value: form.ticketMaxReworkRounds,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketMaxReworkRounds: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketMaxReworkRounds.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketAutoReady')),
              h('input', {
                type: 'checkbox',
                checked: form.ticketAutoReady === true,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketAutoReady: !!e.target.checked }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketAutoReady.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketOrchestratorSessionId')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                value: form.ticketOrchestratorSessionId,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketOrchestratorSessionId: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketOrchestratorSessionId.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketLeadSessionId')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                value: form.ticketLeadSessionId,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketLeadSessionId: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketLeadSessionId.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketHelpTimeoutSec')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                type: 'number',
                min: 60,
                max: 86400,
                value: form.ticketHelpTimeoutSec,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketHelpTimeoutSec: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketHelpTimeoutSec.hint'))
            ),
            h(
              'label',
              { className: 'dtr-set-field' },
              h('span', { className: 'dtr-set-label' }, t('settings.ticketHelpTimeoutAction')),
              h('input', {
                className: 'dtr-input dtr-set-input',
                value: form.ticketHelpTimeoutAction,
                disabled: !writableConfig || saving !== '',
                onChange: function (e: any) {
                  patchForm(function () {
                    return { ticketHelpTimeoutAction: fieldValue(e) }
                  })
                }
              }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketHelpTimeoutAction.hint'))
            )
          ),
          h(
            'div',
            { className: 'dtr-set-actions' },
            h(
              'button',
              { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy },
              saving === 'policy' ? '…' : t('settings.save')
            )
          )
        )
      ),
      h(
        'section',
        { className: 'dtr-set-section' },
        h('h2', { className: 'dtr-set-section-title' }, t('settings.more')),
        h('p', { className: 'dtr-set-hint' }, t('settings.more.body'))
      )
    )
  )
}
