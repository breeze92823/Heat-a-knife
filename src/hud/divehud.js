// The slice dive's screen text (dive.js drives it): a big depth readout at the top ("92 m")
// that counts up as the player plunges and bumps on every layer, and the result banner in the
// lower middle ("STUCK IN CHEESE!" + trophy + "+16"). Lives on its own layer over the HUD;
// while it shows, <html> carries .hk-diving so the objective banner steps aside.
import './dive.css'
import { ICON } from './icons.js'

function el(tag, cls, html) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html != null) e.innerHTML = html
  return e
}

export function createDiveHud() {
  const root = el('div', 'hk-dive')
  const depth = el('div', 'hk-dive-depth', '<b>0</b><i>m</i>')
  const result = el('div', 'hk-dive-result', `<div class="title"></div><div class="gain">${ICON.trophy}<b></b></div>`)
  const callout = el('div', 'hk-dive-callout')
  root.append(depth, result, callout)
  let calloutTimer = 0
  document.body.appendChild(root)
  const depthNum = depth.querySelector('b')
  const title = result.querySelector('.title')
  const gain = result.querySelector('.gain b')
  let shown = -1
  let hideTimer = 0

  const restart = (e, cls) => {
    e.classList.remove(cls)
    void e.offsetWidth
    e.classList.add(cls)
  }

  return {
    // A new dive: clear the last result, show 0 m.
    begin() {
      clearTimeout(hideTimer)
      shown = -1
      result.classList.remove('on')
      root.classList.add('on')
      document.documentElement.classList.add('hk-diving')
      this.setDepth(0)
    },
    // metres: the readout (whole numbers). It only ever counts up within a dive.
    setDepth(metres) {
      const m = Math.max(0, Math.floor(metres))
      if (m <= shown) return
      shown = m
      depthNum.textContent = m.toLocaleString('en-US')
      depth.classList.add('on')
    },
    // A layer gave way (or the knife hit the stack): the readout jumps.
    bump() {
      restart(depth, 'bump')
    },
    // The banner. text: "STUCK IN CHEESE!"; trophies: the total this dive paid (0 hides the line).
    result(text, trophies, fmt) {
      title.textContent = text
      title.dataset.t = text
      gain.textContent = `+${fmt(trophies)}`
      result.classList.toggle('none', !(trophies > 0))
      result.classList.remove('on')
      void result.offsetWidth
      result.classList.add('on')
    },
    // A moment worth naming mid-dive ("FIRST CUT: CHEESE!"): slams in, fades after a while.
    callout(text) {
      clearTimeout(calloutTimer)
      callout.textContent = text
      restart(callout, 'on')
      calloutTimer = setTimeout(() => callout.classList.remove('on'), 1700)
    },
    // The dive is over: everything fades out.
    end() {
      root.classList.remove('on')
      document.documentElement.classList.remove('hk-diving')
      hideTimer = setTimeout(() => {
        result.classList.remove('on')
        depth.classList.remove('on')
      }, 400)
    },
  }
}
