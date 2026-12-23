window.__ModuleLoader__.load({
  id: 'dsh-install-proxy',
  factory(require) {
    const { createElement: h, useId, useState } = require('react')
    const { Button, Input, Switch } = require('@deepseek-ai/dsh-client-ui-primitives/client')
    const id = 'dsh-install-proxy'
    const defaultProxy = '127.0.0.1:10808'
    const dictionaries = {
      zh: {
        title: '安装代理', enabled: '使用 HTTP 代理', scope: '仅在手动安装或更新插件时使用。',
        address: '代理地址', reset: '恢复默认地址',
        invalid: '请输入主机和端口，例如 127.0.0.1:10808 或 http://localhost:10808。',
        loading: '正在读取设置…', loadFailed: '无法读取安装代理设置。', retry: '重试', readOnly: '当前设置只读。',
        save: '保存', saving: '正在保存…', saved: '已保存，下次安装或更新插件时生效。', saveFailed: '保存失败，请重试。',
        conflict: '设置已在别处更改。载入最新设置将放弃当前编辑。', reload: '载入最新设置',
      },
      en: {
        title: 'Installation proxy', enabled: 'Use HTTP proxy', scope: 'Only when you manually install or update a plugin.',
        address: 'Proxy address', reset: 'Restore default address',
        invalid: 'Enter a host and port, such as 127.0.0.1:10808 or http://localhost:10808.',
        loading: 'Loading settings…', loadFailed: 'Couldn’t load proxy settings.', retry: 'Retry', readOnly: 'Settings are read-only.',
        save: 'Save', saving: 'Saving…', saved: 'Saved. Applies to the next plugin install or update.', saveFailed: 'Couldn’t save. Try again.',
        conflict: 'Settings changed elsewhere. Loading the latest settings will discard your edits.', reload: 'Load latest settings',
      },
    }

    function validAddress(text) {
      const address = text.replace(/^http:\/\//i, '')
      const match = /^(?:\[[a-f\d:.]+\]|[^\s\\/:?#@%\[\]]+):(\d+)\/?$/i.exec(address)
      return Boolean(match && Number(match[1]) > 0 && URL.canParse('http://' + address))
    }

    const css = `
      .dip-page { display: grid; gap: 16px; padding: 8px 0; min-width: 0; grid-template-columns: minmax(0, 1fr);
        color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 22px; overflow-wrap: anywhere; }
      .dip-page h2 { font-size: 18px; line-height: 28px; font-weight: 500; margin: 0; }
      .dip-card { padding: 0 16px; border: .5px solid var(--dsw-alias-settings-card-stroke);
        border-radius: var(--dsw-radius-xl); background: var(--dsw-alias-settings-card-fill); }
      .dip-row { display: flex; align-items: center; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; }
      .dip-card > .dip-row { flex-wrap: nowrap; padding: 14px 0; }
      .dip-field { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px;
        padding: 12px 0 16px; border-top: .5px solid var(--dsw-alias-border-l2); }
      .dip-field input { font-family: var(--ds-font-family-code, ui-monospace, monospace); }
      .dip-note { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .dip-page [role=alert] { color: var(--dsw-alias-state-error-primary); }
      .dip-footer { margin-top: 16px; }
      .dip-footer > .dip-note { flex: 1 1 160px; }
    `

    function Settings({ t, useProxyConfig, useSettingsStatus, retry, saveConfig }) {
      const field = useId()
      const current = useProxyConfig(snapshot => snapshot)
      const status = useSettingsStatus(snapshot => snapshot.status)
      const [draft, setDraft] = useState(null)
      const [feedback, setFeedback] = useState(null)
      const saving = feedback === 'saving'
      const page = (...children) => h('div', { className: 'dip-page' },
        h('style', null, css), h('h2', null, t('title')), ...children)
      if (current.status !== 'ready') {
        const loading = status === 'loading'
        return page(h('div', { className: 'dip-row' },
          h('span', { role: loading ? 'status' : 'alert' }, t(loading ? 'loading' : 'loadFailed')),
          status === 'idle' && h(Button, { onClick: retry }, t('retry')),
        ))
      }

      const value = draft?.value ?? current.value
      const proxy = value.proxy.trim()
      const invalid = !validAddress(proxy)
      const conflict = draft && !saving && draft.revision !== current.revision
      const disabled = saving || !current.writable || Boolean(conflict)
      const changed = value.enabled !== current.value.enabled || proxy !== current.value.proxy
      const canSave = Boolean(draft) && changed && !invalid && !disabled

      function edit(patch) {
        setFeedback(null)
        setDraft({ revision: draft?.revision ?? current.revision, value: { ...value, ...patch } })
      }

      async function save(event) {
        event.preventDefault()
        if (!canSave) return
        setFeedback('saving')
        try {
          const accepted = await saveConfig(value.enabled, proxy, draft.revision)
          if (accepted) setDraft(null)
          setFeedback(accepted ? 'saved' : 'saveFailed')
        } catch {
          setFeedback('saveFailed')
        }
      }

      let message = feedback
      if (conflict) message = 'conflict'
      else if (!current.writable) message = 'readOnly'

      return page(h('form', { onSubmit: save, 'aria-busy': saving },
        h('div', { className: 'dip-card' },
          h('div', { className: 'dip-row' },
            h('div', null, t('enabled'), h('div', { id: field + '-scope', className: 'dip-note' }, t('scope'))),
            h(Switch, { label: t('enabled'), describedBy: field + '-scope', checked: value.enabled, disabled,
              onChange: enabled => edit({ enabled }) }),
          ),
          h('div', { className: 'dip-field' },
            h('div', { className: 'dip-row' },
              h('label', { htmlFor: field }, t('address')),
              h(Button, { size: 'sm', disabled: disabled || value.proxy === defaultProxy,
                onClick: () => edit({ proxy: defaultProxy }) }, t('reset')),
            ),
            h(Input, { id: field, type: 'text', autoComplete: 'off', spellCheck: false, disabled,
              placeholder: defaultProxy, value: value.proxy, 'aria-invalid': invalid,
              'aria-describedby': invalid ? field + '-error' : undefined,
              onChange: event => edit({ proxy: event.target.value }),
            }),
            invalid && h('div', { id: field + '-error', className: 'dip-note', role: 'alert' }, t('invalid')),
          ),
        ),
        h('div', { className: 'dip-row dip-footer' },
          h('div', { className: 'dip-note', role: conflict || feedback === 'saveFailed' ? 'alert' : 'status' },
            message && !saving && t(message)),
          conflict
            ? h(Button, { onClick: () => { setDraft(null); setFeedback(null) } }, t('reload'))
            : h(Button, { type: 'submit', variant: 'primary', disabled: !canSave }, t(saving ? 'saving' : 'save')),
        ),
      ))
    }

    return {
      name: id,
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(id, dictionaries), 'Installation proxy settings')
        const t = ctx.locale.bind(id)
        const form = ctx.configForms.get(id)
        const settings = ctx.configForms.describe()
        function saveConfig(enabled, proxy, revision) {
          return form.mutate([
            { op: 'set', path: ['enabled'], value: enabled },
            { op: 'set', path: ['proxy'], value: proxy },
          ], revision)
        }
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id, locale: id, order: 16, label: () => t('title'),
          inject: () => ({ hooks: { proxyConfig: form, settingsStatus: settings }, retry: () => settings.ensure(), saveConfig }),
        }, Settings))
      },
    }
  },
})
