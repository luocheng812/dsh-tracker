/** Settings page UI + registration in DSH's official settings slots. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonResponse, mountClient, routeTable } from './harness.ts'

function settingsPayload(over = {}) {
  return {
    values: {
      writeEnabled: false,
      allowRepos: [],
      dryRun: false,
      allowHosts: [],
      github: { enabled: true, tokenRef: 'TRACKER_GITHUB_TOKEN', apiBase: '' },
      gitee: { enabled: true, tokenRef: 'TRACKER_GITEE_TOKEN', apiBase: '' },
      gongfeng: { enabled: true, tokenRef: 'TRACKER_GONGFENG_TOKEN', apiBase: '' },
      ...over
    },
    tokens: {
      github: {
        tokenRef: 'TRACKER_GITHUB_TOKEN',
        configured: true,
        source: 'file',
        masked: 'ghp_…abcd',
        writable: true,
        envName: 'GITHUB_TOKEN'
      },
      gitee: { tokenRef: 'TRACKER_GITEE_TOKEN', configured: false, source: null, masked: null, writable: true, envName: 'GITEE_TOKEN' },
      gongfeng: {
        tokenRef: 'TRACKER_GONGFENG_TOKEN',
        configured: false,
        source: null,
        masked: null,
        writable: true,
        envName: 'GONGFENG_TOKEN'
      }
    },
    writable: { config: true, tokens: true },
    defaults: {
      tokenRefs: {},
      envNames: {},
      apiBase: { github: 'https://api.github.com', gitee: 'https://gitee.com/api/v5', gongfeng: 'https://git.woa.com/api/v3' }
    },
    readonly: { stateDir: '' }
  }
}

async function openSettings(extra = {}, { lang = 'zh' } = {}) {
  const calls: any[] = []
  const routes = {
    'GET settings': () => settingsPayload(),
    'POST settings': (_q: any, body: any) => {
      calls.push(body)
      return { saved: true, changed: Object.keys(body.tokens || body.clearTokens ? { tokens: 1 } : body) }
    },
    ...extra
  }
  const handler = async (url: any, init: any) => {
    if (String(url).includes('/api/dsh-tracker/settings') && (init.method ?? 'GET') === 'POST') {
      const body = init.body ? JSON.parse(init.body) : {}
      calls.push(body)
      const fn = routes['POST settings']
      return jsonResponse({ ok: true, value: typeof fn === 'function' ? await fn({}, body) : fn })
    }
    return routeTable(routes)(url, init)
  }
  const ui = await mountClient({ lang })
  ui.setHandler(handler)
  const Settings = ui.registrations['settings.section']
  assert.ok(Settings, 'settings.section must be registered')
  await ui.render(Settings, { id: 'dsh-tracker' })
  return { ui, calls, Settings }
}

test('client registers settings.section + settings.section.icon alongside the hub page', async () => {
  const ui = await mountClient()
  try {
    assert.ok(ui.registrations['sidebar.panellist'])
    assert.ok(ui.registrations.main)
    assert.ok(ui.registrations['settings.section'])
    assert.ok(ui.registrations['settings.section.icon'])
    // The plugin manager claims a settings.section for its bundle row only when the
    // entry declares the registering package as its module (shows a Configure control).
    assert.equal(ui.registrationOptions['settings.section'].module, 'dsh-tracker')
    assert.equal(ui.registrationOptions['settings.section.icon'].module, 'dsh-tracker')
    assert.ok(ui.fetchCalls.some((c: any) => c.url.includes('api/dsh-tracker/local')))
  } finally {
    await ui.unmount()
  }
})

test('settings page renders token status without echoing the stored token, and the policy switches', async () => {
  const { ui } = await openSettings()
  try {
    const text = ui.text()
    assert.match(text, /项目追踪设置/)
    assert.match(text, /账号令牌/)
    assert.match(text, /已配置/)
    assert.match(text, /未配置/)
    assert.match(text, /ghp_…abcd/)
    assert.equal(text.includes('ghp_secret_value'), false)
    assert.match(text, /允许写操作/)
    assert.match(text, /允许 DSH agent 通过 tracker 写操作/)
    assert.match(text, /agentWrites/)
    assert.match(text, /dry-run/)
    assert.match(text, /TRACKER_GITHUB_TOKEN/)
    // Copied from the official Switch primitive: toggles are buttons with role=switch/aria-checked.
    const switches = [...ui.container.querySelectorAll('button[role=switch]')]
    assert.ok(switches.length >= 2)
    assert.equal(switches[0].getAttribute('aria-checked'), 'false')
    assert.ok(ui.container.querySelectorAll('input[type=password]').length >= 2)
  } finally {
    await ui.unmount()
  }
})

test('settings page saves policy: toggles writeEnabled and parses allowRepos/allowHosts lines', async () => {
  const { ui, calls } = await openSettings()
  try {
    const switches = [...ui.container.querySelectorAll('button[role=switch]')]
    await ui.click(switches[0])
    const textareas = [...ui.container.querySelectorAll('textarea')]
    assert.ok(textareas.length >= 2)
    await ui.setValue(textareas[0], 'alice/demo\n bob/thing ')
    await ui.setValue(textareas[1], 'API.Example.com')
    await ui.clickButton('保存设置')
    await ui.flush()
    assert.equal(calls.length, 1)
    const body = calls[0]
    assert.equal(body.writeEnabled, true)
    assert.equal(body.dryRun, false)
    assert.deepEqual(body.allowRepos, ['alice/demo', 'bob/thing'])
    assert.deepEqual(body.allowHosts, ['api.example.com'])
    assert.equal(body.github.enabled, true)
    assert.match(ui.text(), /设置已保存/)
  } finally {
    await ui.unmount()
  }
})

test('settings page saves a token via POST without displaying it afterwards', async () => {
  const { ui, calls } = await openSettings()
  try {
    const inputs = [...ui.container.querySelectorAll('input[type=password]')]
    await ui.setValue(inputs[0], 'ghp_verysecret_new_token')
    const saveButtons = ui.buttons().filter((b: any) => b.textContent.trim() === '保存令牌')
    assert.equal(saveButtons.length, 3)
    await ui.click(saveButtons[0])
    await ui.flush()
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0], { tokens: { github: 'ghp_verysecret_new_token' } })
    assert.equal(ui.text().includes('ghp_verysecret_new_token'), false)
    assert.match(ui.text(), /令牌已保存/)
  } finally {
    await ui.unmount()
  }
})

test('settings page clears a configured token and shows the read-only note when config is not writable', async () => {
  const payload = settingsPayload()
  payload.writable = { config: false, tokens: true }
  const { ui, calls } = await openSettings({ 'GET settings': () => payload })
  try {
    assert.match(ui.text(), /当前无法在此页面保存配置/)
    const clear = ui.buttons().find((b: any) => b.textContent.trim() === '清除令牌')
    assert.ok(clear)
    await ui.click(clear)
    await ui.flush()
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0], { clearTokens: ['github'] })
  } finally {
    await ui.unmount()
  }
})

test('settings page surfaces a save error message', async () => {
  const ui = await mountClient()
  try {
    ui.setHandler(async (url: any, init: any) => {
      if (String(url).includes('/settings') && (init.method ?? 'GET') === 'POST')
        return jsonResponse({ ok: false, error: { code: 'conflict', message: 'editor rejected' } }, 409)
      return routeTable({ 'GET settings': () => settingsPayload() })(url, init)
    })
    await ui.render(ui.registrations['settings.section'], { id: 'dsh-tracker' })
    const switches = [...ui.container.querySelectorAll('button[role=switch]')]
    await ui.click(switches[0])
    await ui.clickButton('保存设置')
    await ui.flush()
    assert.match(ui.text(), /保存失败/)
    assert.match(ui.text(), /editor rejected/)
  } finally {
    await ui.unmount()
  }
})

test('settings page exposes localRoots and saves it with the policy', async () => {
  const { ui, calls } = await openSettings()
  try {
    const textareas = [...ui.container.querySelectorAll('textarea')]
    assert.equal(textareas.length, 4)
    assert.match(ui.text(), /本地扫描目录/)
    const localRootsArea = textareas.find((el) => (el.closest('label')?.textContent || '').includes('本地扫描目录')) || textareas[2]
    await ui.setValue(localRootsArea, 'D:\\Projects\nD:\\Projects\\work')
    await ui.clickButton('保存设置')
    await ui.flush()
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0].localRoots, ['D:\\Projects', 'D:\\Projects\\work'])
  } finally {
    await ui.unmount()
  }
})

test('settings page exposes attention rules and saves them with the policy (#3)', async () => {
  const { ui, calls } = await openSettings({
    'GET settings': () => ({
      ...settingsPayload(),
      values: { ...settingsPayload().values, localAttentionBehind: true, localAttentionNoUpstream: false, localAttentionStaleDays: 30 }
    })
  })
  try {
    assert.match(ui.text(), /「需要注意」规则/)
    assert.match(ui.text(), /落后上游也提醒/)
    const all = [...ui.container.querySelectorAll('input')]
    assert.ok(all.length > 0)
    const staleInput = all.find((el) => el.type === 'number' && el.value === '30')
    assert.ok(staleInput, 'staleDays input prefilled from settings')
    await ui.setValue(staleInput, '45')
    await ui.clickButton('保存设置')
    await ui.flush()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].localAttentionBehind, true)
    assert.equal(calls[0].localAttentionStaleDays, 45)
  } finally {
    await ui.unmount()
  }
})

test('settings page renders a token row and platform config for every PLATFORM_IDS entry', async () => {
  const payload: any = settingsPayload()
  payload.values.gongfeng = { enabled: true, tokenRef: 'TRACKER_GONGFENG_TOKEN', apiBase: '' }
  payload.tokens.gongfeng = {
    tokenRef: 'TRACKER_GONGFENG_TOKEN',
    configured: true,
    source: 'env',
    masked: 'gf_…wxyz',
    writable: true,
    envName: 'GONGFENG_TOKEN'
  }
  const { ui, calls } = await openSettings({ 'GET settings': () => payload })
  try {
    const text = ui.text()
    assert.match(text, /工蜂 账号令牌/)
    assert.match(text, /TRACKER_GONGFENG_TOKEN/)
    assert.match(text, /GONGFENG_TOKEN/)
    assert.equal(ui.container.querySelectorAll('input[type=password]').length, 3)
    const inputs = [...ui.container.querySelectorAll('input[type=password]')]
    await ui.setValue(inputs[2], 'gf_secret_value')
    const saveButtons = ui.buttons().filter((b: any) => b.textContent.trim() === '保存令牌')
    assert.equal(saveButtons.length, 3)
    await ui.click(saveButtons[2])
    await ui.flush()
    assert.deepEqual(calls[0], { tokens: { gongfeng: 'gf_secret_value' } })
    assert.equal(ui.text().includes('gf_secret_value'), false)
  } finally {
    await ui.unmount()
  }
})

test('settings policy save includes gongfeng config and English UI labels it Gongfeng', async () => {
  const { ui, calls } = await openSettings()
  try {
    await ui.clickButton('高级')
    await ui.flush()
    assert.match(ui.text(), /工蜂/)
    const gongfengInputs = [...ui.container.querySelectorAll('input')].filter((el: any) =>
      (el.getAttribute('placeholder') || '').includes('git.woa.com')
    )
    assert.equal(gongfengInputs.length, 1)
    await ui.setValue(gongfengInputs[0], 'https://git.woa.com/api/v3')
    await ui.clickButton('保存设置')
    await ui.flush()
    assert.equal(calls[0].gongfeng.apiBase, 'https://git.woa.com/api/v3')
    assert.equal(calls[0].gongfeng.enabled, true)
  } finally {
    await ui.unmount()
  }
  const en = await openSettings({}, { lang: 'en' })
  try {
    assert.equal(en.ui.container.querySelector('input[aria-label="Gongfeng token"]') !== null, true)
  } finally {
    await en.ui.unmount()
  }
})

test('settings page exposes the CI wait gate switch + two numeric fields and saves them', async () => {
  const { ui, calls } = await openSettings({
    'GET settings': () => ({
      ...settingsPayload(),
      values: { ...settingsPayload().values, ticketWaitForChecks: true, ticketChecksTimeoutSec: 900, ticketChecksIntervalSec: 20 }
    })
  })
  try {
    const text = ui.text()
    assert.match(text, /等待 PR 的 CI 检查/)
    assert.match(text, /CI 等待超时/)
    assert.match(text, /CI 轮询间隔/)
    const numbers = [...ui.container.querySelectorAll('input[type=number]')]
    assert.ok(numbers.some((el: any) => el.value === '900'))
    assert.ok(numbers.some((el: any) => el.value === '20'))
    await ui.clickButton('保存设置')
    await ui.flush()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].ticketWaitForChecks, true)
    assert.equal(calls[0].ticketChecksTimeoutSec, 900)
    assert.equal(calls[0].ticketChecksIntervalSec, 20)
  } finally {
    await ui.unmount()
  }
})
