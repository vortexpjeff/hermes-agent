import { type HermesPlugin, icons, PALETTE_AREA, ROUTES_AREA, SIDEBAR_NAV_AREA } from '@hermes/plugin-sdk'

import { AchievementsPage } from './achievements-page'

const ID = 'hermes-achievements'
const ROUTE = '/achievements'

const plugin: HermesPlugin = {
  id: ID,
  name: 'Hermes Achievements',
  defaultEnabled: false,
  register(ctx) {
    ctx.i18n.register({
      en: {
        page: {
          command: 'Open Achievements',
          nav: 'Achievements'
        }
      }
    })

    ctx.registerMany([
      {
        id: 'page',
        area: ROUTES_AREA,
        data: { path: ROUTE },
        render: () => <AchievementsPage ctx={ctx} />
      },
      {
        id: 'nav',
        area: SIDEBAR_NAV_AREA,
        data: { codicon: 'star', label: ctx.i18n.t('page.nav'), path: ROUTE }
      },
      {
        id: 'open',
        area: PALETTE_AREA,
        data: {
          icon: icons.Starmap,
          id: 'hermes-achievements.open',
          keywords: ['badges', 'gamerscore', 'history'],
          label: ctx.i18n.t('page.command'),
          run: () => window.location.hash = ROUTE
        }
      }
    ])
  }
}

export default plugin
