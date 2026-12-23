import z from '@deepseek-ai/schemastery'
import { intercept } from './proxy.js'

export const name = 'dsh-install-proxy'
export const inject = ['pluginManager']

export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  proxy: z.string().default('127.0.0.1:10808').volatile(),
})

export function apply(ctx, config) {
  const manager = ctx.pluginManager.typertRemote?.service
  ctx.effect(function* () {
    for (const method of ['inspect', 'installBundle', 'updateBundle']) {
      yield intercept(manager, method, config)
    }
  }, 'DSH plugin installation proxy')

  ctx.inject(['settings'], scope => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
  })
}
