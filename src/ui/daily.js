// Daily Rewards window: a 7-day calendar. The server unlocks one day per UTC day (net.js / meta.js);
// unlocked days show CLAIM, claimed ones a tick, later ones a lock. Day 7 is the big Meteor Egg.
import { DAILY, RARITIES } from '../config.js'
import { on } from '../state.js'
import * as audio from '../audio.js'
import { claimDailyDay, daily, dailyLeft, dailyReady } from '../meta.js'
import * as icons from './icons.js'
import { clock, esc, h, ic, o, onTap, setHtml, toast } from './dom.js'
import { createWindow } from './window.js'
import { eggById, rewardView } from './rewards.js'
import { petImg } from './petThumbs.js'

export function createDaily() {
  const win = createWindow({ id: 'daily', title: 'Daily Rewards', icon: icons.calendar(), head: ['#4ab0ff', '#1f80f2'], width: 'min(96vmin, 1140px)' })
  const scroll = h('div', 'kx-scroll')
  const grid = h('div', 'kx-cards kx-daily-grid')
  const foot = h('div', 'kx-foot')
  scroll.append(grid, foot)
  win.body.appendChild(scroll)

  const last = DAILY.days.length - 1
  const cards = DAILY.days.map((r, i) => {
    const v = rewardView(r)
    const c = h('div', `kx-card ${i === last ? 'kx-day7' : ''}`)
    if (i === last && r.egg) {
      // The big egg with its four best odds.
      const egg = eggById(r.egg)
      const total = egg.flames.reduce((a, f) => a + f.chance, 0)
      const odds = egg.flames
        .slice(0, 4)
        .map((f) => `<div class="kx-d7-odd"><span class="kx-ic">${petImg(f)}</span><span class="kx-o" style="color:${RARITIES[f.rarity]?.color ?? '#fff'}">${Math.max(1, Math.round((f.chance / total) * 100))}%</span></div>`)
        .join('')
      c.innerHTML = `<div class="kx-d7-egg">${ic(v.icon)}</div><div class="kx-d7-main"><div class="kx-card-top">${o(`DAY ${i + 1}`)}</div><div class="kx-d7-odds">${odds}</div><div class="kx-card-name">${o(v.name, v.cls)}</div><div class="kx-act" style="width:100%;margin-top:auto"></div></div>`
    } else {
      c.innerHTML = `<div class="kx-card-top">${o(`DAY ${i + 1}`)}</div>${ic(v.icon, 'kx-card-ic')}<div class="kx-card-name">${o(v.name, v.cls)}</div><div class="kx-act" style="width:100%;margin-top:auto"></div>`
    }
    grid.appendChild(c)
    return { c, act: c.querySelector('.kx-act'), i, r }
  })

  async function claim(i) {
    audio.click()
    const v = rewardView(DAILY.days[i])
    if (await claimDailyDay(i)) {
      audio.buy()
      toast(`Day ${i + 1}: ${v.name}!`, 'good')
    }
    win.update()
  }

  on('dailyChanged', () => win.open && win.update())

  win.update = () => {
    for (const { c, act, i } of cards) {
      const ready = dailyReady(i)
      const done = daily.claimed.includes(i)
      const pending = daily.pending === i
      const key = pending ? 'wait' : ready ? 'ready' : done ? 'done' : 'lock'
      c.classList.toggle('kx-ready', ready)
      c.classList.toggle('kx-done', done)
      if (act.dataset.key === key) continue
      act.dataset.key = key
      if (key === 'ready' || key === 'wait') {
        setHtml(act, `<button class="kx-btn kx-green" ${pending ? 'disabled' : ''}>${o(pending ? '...' : 'CLAIM')}</button>`)
        onTap(act.querySelector('button'), () => claim(i))
      } else if (key === 'done') {
        setHtml(act, `<button class="kx-btn kx-dark" disabled>${ic(icons.check())}</button>`)
      } else {
        setHtml(act, `<button class="kx-btn kx-dark" disabled aria-label="Locked">${ic(icons.lock())}</button>`)
      }
    }
    const left = dailyLeft()
    const allDone = daily.claimed.length >= DAILY.days.length
    const text = left > 0 ? `${allDone ? 'New calendar' : 'Next day'} in ${clock(left)}` : 'Come back tomorrow for the next day!'
    setHtml(foot, `<span class="kx-o kx-gold">${esc(text)}</span>`)
  }
  return win
}
