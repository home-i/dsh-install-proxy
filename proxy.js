const loopback = 'localhost,127.0.0.1,::1,[::1]'

function proxyUrl(text) {
  const address = text.trim().replace(/^http:\/\//i, '')
  const match = /^(?:\[[a-f\d:.]+\]|[^\s\\/:?#@%\[\]]+):(\d+)\/?$/i.exec(address)
  if (!match || Number(match[1]) === 0 || !URL.canParse('http://' + address)) {
    throw new Error('请在「设置 → 安装代理」中填写有效的 HTTP 代理地址和端口。')
  }
  const url = new URL('http://' + address)
  return 'http://' + url.hostname + ':' + (url.port || '80')
}

export function proxyEnvironment(env, address) {
  const proxy = proxyUrl(address)
  // DSH scrubs ambient GIT_CONFIG_KEY_n. Extend only the profile's explicit Git options.
  const index = Number(env?.GIT_CONFIG_COUNT ?? 0)
  return {
    ...env,
    HTTP_PROXY: proxy,
    http_proxy: proxy,
    HTTPS_PROXY: proxy,
    https_proxy: proxy,
    NO_PROXY: loopback,
    no_proxy: loopback,
    NODE_USE_ENV_PROXY: '1',
    PNPM_CONFIG_HTTP_PROXY: proxy,
    PNPM_CONFIG_HTTPS_PROXY: proxy,
    PNPM_CONFIG_NO_PROXY: loopback,
    GIT_CONFIG_COUNT: String(index + 2),
    ['GIT_CONFIG_KEY_' + index]: 'http.proxy',
    ['GIT_CONFIG_VALUE_' + index]: proxy,
    ['GIT_CONFIG_KEY_' + (index + 1)]: 'http.https://github.com/.proxy',
    ['GIT_CONFIG_VALUE_' + (index + 1)]: proxy,
  }
}

function isManualAction(request, method, args) {
  if (request?.namespace !== 'pluginManager' || request.method !== method) return false
  // The install dialog checks the package first, then assigns a requestId.
  if (method === 'inspect') return Object.hasOwn(args[1] ?? {}, 'registry')
  return Boolean(args.at(-1)?.requestId)
}

export function intercept(manager, method, config) {
  const original = manager?.[method]
  if (typeof original !== 'function' || !manager.profile) {
    throw new Error('安装代理与当前 DSH 插件管理器不兼容。')
  }
  const descriptor = Object.getOwnPropertyDescriptor(manager, method)
  let active = true

  function wrapped(...args) {
    if (!active || !isManualAction(this.ctx.invocation?.request, method, args) || !config.enabled.get()) {
      return original.apply(this, args)
    }

    const packageManager = this.profile.packageManager ?? { command: this.pnpmCommand }
    const env = proxyEnvironment(packageManager.env, config.proxy.get())
    const profile = { ...this.profile, packageManager: { ...packageManager, env } }
    // Scope the profile to this receiver. DSH's cancellation map and operation
    // tracking stay shared, and update retries and rollback inherit this profile.
    const scoped = Object.create(this, { profile: { value: profile } })
    return original.apply(scoped, args)
  }

  Object.defineProperty(manager, method, { value: wrapped, configurable: true, writable: true })
  return () => {
    active = false
    if (manager[method] !== wrapped) return
    if (descriptor) Object.defineProperty(manager, method, descriptor)
    else delete manager[method]
  }
}
