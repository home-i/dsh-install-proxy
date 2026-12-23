import assert from 'node:assert/strict'
import test from 'node:test'
import { intercept, proxyEnvironment } from '../proxy.js'

test('HTTP addresses require a valid host and explicit port', () => {
  for (const [input, expected] of [
    ['127.0.0.1:10808', 'http://127.0.0.1:10808'],
    [' http://LOCALHOST:80/ ', 'http://localhost:80'],
    ['[::1]:65535', 'http://[::1]:65535'],
  ]) {
    assert.equal(proxyEnvironment({}, input).HTTPS_PROXY, expected)
  }
  for (const input of ['', 'localhost', 'host:0', 'host:65536', 'a:80/path', 'http://u:p@a:80',
    'https://a:80', 'socks5://a:80', 'a:80?x', 'a:80#x', 'host:80\nother:90']) {
    assert.throws(() => proxyEnvironment({}, input), /HTTP/)
  }
})

test('Git and pnpm receive a fresh environment with the profile options preserved', () => {
  const base = Object.freeze({
    ELECTRON_RUN_AS_NODE: '1', PATH: 'node-bin', https_proxy: 'old', NO_PROXY: '*',
    GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'false',
  })
  const proxy = 'http://127.0.0.1:10808'
  const env = proxyEnvironment(base, proxy)
  for (const key of ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'PNPM_CONFIG_HTTP_PROXY', 'PNPM_CONFIG_HTTPS_PROXY']) {
    assert.equal(env[key], proxy)
  }
  assert.equal(env.PATH, base.PATH)
  assert.equal(env.ELECTRON_RUN_AS_NODE, '1')
  assert.equal(env.NO_PROXY, 'localhost,127.0.0.1,::1,[::1]')
  assert.equal(env.PNPM_CONFIG_NO_PROXY, env.NO_PROXY)
  assert.equal(env.GIT_CONFIG_COUNT, '3')
  assert.equal(env.GIT_CONFIG_KEY_0, 'core.autocrlf')
  assert.equal(env.GIT_CONFIG_KEY_1, 'http.proxy')
  assert.equal(env.GIT_CONFIG_KEY_2, 'http.https://github.com/.proxy')
  assert.equal(env.GIT_CONFIG_VALUE_1, proxy)
  assert.equal(env.GIT_CONFIG_VALUE_2, proxy)
})

test('only UI installs and updates use the proxy, including retries within an active update', async t => {
  const pending = Promise.withResolvers()
  const base = { packageManager: { command: 'node', args: ['pnpm.cjs'], env: {} } }
  const manager = {
    ctx: {}, profile: base,
    inspect() { return this.profile.packageManager },
    installBundle() { return this.profile.packageManager },
    async updateBundle(name, version, options) {
      await pending.promise
      return [this.installBundle(name, options), this.installBundle(name, {})]
    },
  }
  const original = manager.installBundle
  let address = '127.0.0.1:10808'
  let enabled = true
  const config = { enabled: { get: () => enabled }, proxy: { get: () => address } }
  for (const method of ['inspect', 'installBundle', 'updateBundle']) {
    t.after(intercept(manager, method, config))
  }
  function invoke(method, ...args) {
    const request = { namespace: 'pluginManager', method }
    const receiver = Object.create(manager)
    receiver.ctx = { invocation: { request } }
    return receiver[method](...args)
  }
  const envBefore = process.env.HTTPS_PROXY
  const update = invoke('updateBundle', 'example', '2.0.0', { requestId: 'update' })
  assert.equal(invoke('inspect', 'other', { registry: null }).env.HTTP_PROXY, 'http://' + address)
  assert.equal(manager.inspect('other', { registry: null }), base.packageManager)
  assert.equal(manager.installBundle('other', { requestId: 'background' }), base.packageManager)
  assert.equal(invoke('installBundle', 'other', {}), base.packageManager)
  address = 'localhost:3128'
  const install = invoke('installBundle', 'other', { requestId: 'install' })
  assert.equal(install.env.HTTP_PROXY, 'http://localhost:3128')
  assert.equal(install.args, base.packageManager.args)
  enabled = false
  assert.equal(invoke('installBundle', 'other', { requestId: 'disabled' }), base.packageManager)
  pending.resolve()
  for (const attempt of await update) assert.equal(attempt.env.HTTPS_PROXY, 'http://127.0.0.1:10808')
  assert.equal(manager.profile, base)
  assert.equal(process.env.HTTPS_PROXY, envBefore)
  t.after(() => assert.equal(manager.installBundle, original))
})
