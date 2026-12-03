// Settings window: Music, Sound Effects, Low Effects, Reduced Motion toggles and Reminders
// (browser notifications when a reward is ready while the tab is in the background).
import * as audio from '../audio.js'
import { enableReminders, notificationsSupported, setSetting, settings } from '../meta.js'
import * as icons from './icons.js'
import { h, o, onTap, setHtml } from './dom.js'
import { createWindow } from './window.js'

const TOGGLES = [
  { key: 'music', label: 'Music' },
  { key: 'sfx', label: 'Sound Effects' },
  { key: 'lowFx', label: 'Low Effects' },
  { key: 'reducedMotion', label: 'Reduced Motion' },
]

export function createSettings() {
  const win = createWindow({ id: 'settings', title: 'Settings', icon: icons.gear(), head: ['#4ab0ff', '#1f80f2'], width: 'min(80vmin, 760px)' })
  const scroll = h('div', 'kx-scroll')
  const rows = h('div', 'kx-rows')
  scroll.appendChild(rows)
  win.body.appendChild(scroll)

  const toggles = TOGGLES.map(({ key, label }) => {
    const row = h('div', 'kx-row')
    row.innerHTML = `<div class="kx-row-main"><div class="kx-row-name">${o(label)}</div></div>`
    const t = h('button', 'kx-toggle', '<span class="kx-tt"></span><span class="kx-knob"></span>')
    t.setAttribute('role', 'switch')
    t.setAttribute('aria-label', label)
    onTap(t, () => {
      setSetting(key, !settings()[key])
      audio.click()
      win.update()
    })
    row.appendChild(t)
    rows.appendChild(row)
    return { key, t }
  })

  const rem = h('div', 'kx-row')
  rem.innerHTML = `<div class="kx-row-main"><div class="kx-row-name">${o('Reminders')}</div></div>`
  const remBtn = h('button', 'kx-btn kx-green')
  remBtn.style.minWidth = '30%'
  onTap(remBtn, async () => {
    audio.click()
    await enableReminders(!settings().reminders)
    win.update()
  })
  rem.appendChild(remBtn)
  rows.appendChild(rem)

  win.update = () => {
    const s = settings()
    for (const { key, t } of toggles) {
      t.classList.toggle('kx-on', !!s[key])
      t.setAttribute('aria-checked', String(!!s[key]))
      setHtml(t.firstChild, o(s[key] ? 'ON' : 'OFF'))
    }
    const on = s.reminders
    remBtn.classList.toggle('kx-green', !on)
    remBtn.classList.toggle('kx-red', on)
    remBtn.disabled = !notificationsSupported()
    setHtml(remBtn, o(!notificationsSupported() ? 'Unavailable' : on ? 'Turn Off' : 'Turn On'))
  }
  return win
}
