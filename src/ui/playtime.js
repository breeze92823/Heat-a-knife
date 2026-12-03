// Playtime Rewards window: rewards for minutes played this session (config GIFTS). Each card counts
// down on a bar, then shows CLAIM.
import { GIFTS } from '../config.js'
import { state } from '../state.js'
import * as audio from '../audio.js'
import { claimPlaytime, nextPlaytime, playtimeLeft, playtimeReady } from '../meta.js'
import * as icons from './icons.js'
import { clock, h, ic, o, onTap, setHtml, toast } from './dom.js'
import { createWindow } from './window.js'
import { rewardView } from './rewards.js'

export function createPlaytime() {
  const win = createWindow({ id: 'playtime', title: 'Playtime Rewards', icon: icons.gift(), head: ['#4cf2f2', '#18c6da'], width: 'min(96vmin, 1140px)' })
  const scroll = h('div', 'kx-scroll')
  const grid = h('div', 'kx-cards kx-play-grid')
  const foot = h('div', 'kx-foot')
  scroll.append(grid, foot)
  win.body.appendChild(scroll)

  const cards = GIFTS.map((g, i) => {
    const c = h('div', 'kx-card')
    c.innerHTML = `<div class="kx-card-top">${o(`${Math.round(g.at / 60)} MIN`)}</div><div class="kx-ic kx-card-ic"></div><div class="kx-card-name"></div><div class="kx-act" style="width:100%;margin-top:auto"></div>`
    grid.appendChild(c)
    return { c, i, g, icon: c.querySelector('.kx-card-ic'), name: c.querySelector('.kx-card-name'), act: c.querySelector('.kx-act') }
  })

  win.update = () => {
    for (const { c, i, g, icon, name, act } of cards) {
      const v = rewardView(g) // trophy / heat amounts grow with rebirths
      setHtml(icon, v.icon)
      setHtml(name, o(v.name, v.cls))
      const done = state.giftsClaimed.includes(i)
      const ready = playtimeReady(i)
      c.classList.toggle('kx-ready', ready)
      c.classList.toggle('kx-done', done)
      const key = done ? 'done' : ready ? 'ready' : 'wait'
      if (act.dataset.key !== key) {
        act.dataset.key = key
        if (key === 'ready') {
          setHtml(act, `<button class="kx-btn kx-green">${o('CLAIM')}</button>`)
          onTap(act.querySelector('button'), () => {
            if (!claimPlaytime(i)) return audio.error()
            audio.buy()
            toast(`${v.name} claimed!`, 'good')
            win.update()
          })
        } else if (key === 'done') {
          setHtml(act, `<button class="kx-btn kx-dark" disabled>${ic(icons.check())}</button>`)
        } else {
          setHtml(act, `<div class="kx-cbar"><div class="kx-bar-fill"></div><div class="kx-bar-txt"></div></div>`)
        }
      }
      if (key === 'wait') {
        act.querySelector('.kx-bar-fill').style.width = `${Math.min(100, (state.session / g.at) * 100)}%`
        setHtml(act.querySelector('.kx-bar-txt'), o(clock(playtimeLeft(i))))
      }
    }
    const n = nextPlaytime()
    const anyReady = GIFTS.some((_, i) => playtimeReady(i))
    setHtml(foot, o(anyReady ? 'Claim your rewards!' : n >= 0 ? `Next reward in ${clock(playtimeLeft(n))}` : 'All rewards claimed! Come back next session.'))
  }
  return win
}
