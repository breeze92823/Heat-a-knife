// Pet thumbnails for the egg panel, Items and Daily cards: each pet model (pets.js) rendered once,
// three-quarter view, into a cached PNG data URL. One small offscreen renderer, made on first use.
import { AmbientLight, Box3, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three'
import { buildPet } from '../pets.js'

const SIZE = 192
const cache = new Map() // pet id -> data URL
let renderer = null
let scene = null
let camera = null

function setup() {
  renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(SIZE, SIZE, false)
  renderer.outputColorSpace = SRGBColorSpace
  scene = new Scene()
  scene.add(new HemisphereLight('#ffffff', '#8a7a9a', 1.6), new AmbientLight('#ffffff', 0.4))
  const key = new DirectionalLight('#ffffff', 2.2)
  key.position.set(2, 4, 5)
  const rim = new DirectionalLight('#bfe0ff', 1.2)
  rim.position.set(-4, 2, -3)
  scene.add(key, rim)
  camera = new PerspectiveCamera(28, 1, 0.1, 50)
}

const box = new Box3()
const size = new Vector3()
const center = new Vector3()

// info: an EGGS pet entry. Returns '' where WebGL is unavailable.
export function petThumb(info) {
  if (!info) return ''
  const hit = cache.get(info.id)
  if (hit !== undefined) return hit
  let url = ''
  try {
    if (!renderer) setup()
    const pet = buildPet(info)
    pet.rotation.y = -0.45
    scene.add(pet)
    box.setFromObject(pet)
    box.getSize(size)
    box.getCenter(center)
    const fit = Math.max(size.y, size.x * 0.9) * 0.5 / Math.tan((camera.fov * Math.PI) / 360) * 1.18
    camera.position.set(center.x, center.y + size.y * 0.12, center.z + fit)
    camera.lookAt(center)
    renderer.render(scene, camera)
    url = renderer.domElement.toDataURL('image/png')
    scene.remove(pet)
  } catch {
    url = ''
  }
  cache.set(info.id, url)
  return url
}

// <img> markup, with an emoji-free fallback circle when there is no WebGL.
export function petImg(info, cls = '') {
  const url = petThumb(info)
  if (url) return `<img class="kx-petimg ${cls}" src="${url}" alt="" draggable="false">`
  return `<span class="kx-petimg ${cls}" style="background:radial-gradient(circle at 50% 60%, ${info?.core ?? '#fff'}, ${info?.outer ?? '#888'})"></span>`
}
