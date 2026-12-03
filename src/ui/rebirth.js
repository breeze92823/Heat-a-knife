// Rebirth window: current -> next heat multiplier, the level bar toward the rebirth level, Rebirth.
import { GAME } from '../config.js'
import { canRebirth, rebirth, rebirthLevel, state } from '../state.js'
import * as audio from '../audio.js'
import * as icons from './icons.js'
import { h, ic, o, onTap, setHtml, toast } from './dom.js'
import { createWindow } from './window.js'
import { mult } from './format.js'

export function createRebirth() {
  const win = createWindow({ id: 'rebirth', title: 'Rebirth', icon: icons.rebirth(), head: ['#ff5c97', '#ec2a68'], width: 'min(88vmin, 940px)' })
  const scroll = h('div', 'kx-scroll')
  scroll.innerHTML = `
    <div class="kx-rb-cards">
      <div class="kx-rb-card" data-k="cur"></div>
      <div class="kx-rb-arrow">${icons.arrowRight()}</div>
      <div class="kx-rb-card" data-k="next"></div>
    </div>
    <div class="kx-rb-box">
      <div>${o('Rebirthing resets your heat!')}</div>
      <div class="kx-sub" data-k="sub"></div>
      <div class="kx-bar"><div class="kx-bar-fill"></div><div class="kx-bar-txt"></div></div>
    </div>
    <div class="kx-center"><button class="kx-btn kx-big">${o('Rebirth')}</button></div>`
  win.body.appendChild(scroll)
  const q = (k) => scroll.querySelector(`[data-k="${k}"]`)
  const fill = scroll.querySelector('.kx-bar-fill')
  const barTxt = scroll.querySelector('.kx-bar-txt')
  const btn = scroll.querySelector('.kx-btn')

  onTap(btn, () => {
    if (!canRebirth()) {
      audio.error()
      toast(`Reach level ${rebirthLevel()} to rebirth!`, 'bad')
      return
    }
    if (rebirth()) toast(`Rebirth ${state.rebirths}! Heat x${mult(1 + GAME.rebirthHeatBonus * state.rebirths)}`, 'good')
  })

  win.update = () => {
    const r = state.rebirths
    const flame = ic(icons.flame())
    setHtml(q('cur'), `${flame}${o(`${mult(1 + GAME.rebirthHeatBonus * r)}x Heat`)}`)
    setHtml(q('next'), `${flame}${o(`${mult(1 + GAME.rebirthHeatBonus * (r + 1))}x Heat`)}`)
    setHtml(q('sub'), `Level and trophies reset too. You keep knives, pets, trails and flames, and get x${mult(1 + GAME.rebirthTrophyBonus * (r + 1))} trophies.`)
    const need = rebirthLevel()
    fill.style.width = `${Math.min(100, (state.level / need) * 100)}%`
    setHtml(barTxt, o(canRebirth() ? 'Ready to rebirth!' : `Level ${state.level}/${need}`))
    btn.classList.toggle('kx-green', canRebirth())
  }
  return win
}
