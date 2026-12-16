// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Camera, clampZoom, DRAG_THRESHOLD, FOCUS_MAX_ZOOM, fitRect, zoomRect } from '../../src/render/camera'
import type { Rect } from '../../src/render/geometry'

const NS = 'http://www.w3.org/2000/svg'

describe('fitRect', () => {
  it('letterboxes wide content vertically in a tall viewport', () => {
    const r = fitRect({ x: 0, y: 0, w: 400, h: 100 }, { w: 200, h: 400 })
    expect(r.w).toBe(400)
    expect(r.h).toBe(800)
    expect(r.x).toBe(0)
    expect(r.y).toBe(-350)
  })
  it('letterboxes tall content horizontally in a wide viewport', () => {
    const r = fitRect({ x: 10, y: 20, w: 100, h: 200 }, { w: 400, h: 200 })
    expect(r.h).toBe(200)
    expect(r.w).toBe(400)
    expect(r.x + r.w / 2).toBe(60)
    expect(r.y).toBe(20)
  })
})

describe('zoomRect', () => {
  const view: Rect = { x: 0, y: 0, w: 200, h: 100 }
  it('halves size around the center', () => {
    expect(zoomRect(view, 2, { x: 100, y: 50 })).toEqual({ x: 50, y: 25, w: 100, h: 50 })
  })
  it('keeps a corner fixed', () => {
    expect(zoomRect(view, 2, { x: 0, y: 0 })).toEqual({ x: 0, y: 0, w: 100, h: 50 })
    expect(zoomRect(view, 4, { x: 200, y: 100 })).toEqual({ x: 150, y: 75, w: 50, h: 25 })
  })
})

describe('clampZoom', () => {
  const fit: Rect = { x: 0, y: 0, w: 1000, h: 500 }
  it('limits zoom-in to 4x of fit', () => {
    const r = clampZoom({ x: 450, y: 225, w: 10, h: 5 }, fit)
    expect(r.w).toBeCloseTo(250)
    expect(r.h).toBeCloseTo(125)
    expect(r.x + r.w / 2).toBeCloseTo(455)
  })
  it('limits zoom-out to 0.2x of fit', () => {
    const r = clampZoom({ x: -5000, y: 0, w: 20000, h: 10000 }, fit)
    expect(r.w).toBeCloseTo(5000)
    expect(r.h).toBeCloseTo(2500)
  })
  it('leaves in-range views alone', () => {
    const v = { x: 1, y: 2, w: 500, h: 250 }
    expect(clampZoom(v, fit)).toEqual(v)
  })
})

describe('Camera', () => {
  let svg: SVGSVGElement
  const content: Rect = { x: 0, y: 0, w: 800, h: 400 }
  const vb = () => svg.getAttribute('viewBox')!.split(' ').map(Number)
  /** Animation frames the camera asked for; the tests run them by hand, 16 ms apart unless they say otherwise. */
  let queue: Map<number, FrameRequestCallback>
  let clock: number
  const frame = (ms = 16): boolean => {
    const [first] = queue
    if (!first) return false
    queue.delete(first[0])
    clock += ms
    first[1](clock)
    return true
  }
  const settle = (): number => {
    let n = 0
    while (frame()) if (++n > 500) throw new Error('the animation never ends')
    return n
  }
  const wheel = (deltaY: number, clientX = 400, clientY = 200) => {
    const e = new WheelEvent('wheel', { deltaY, cancelable: true })
    // happy-dom's WheelEvent does not take the pointer position from its init.
    Object.defineProperties(e, { clientX: { value: clientX }, clientY: { value: clientY } })
    svg.dispatchEvent(e)
  }
  beforeEach(() => {
    svg = document.createElementNS(NS, 'svg') as SVGSVGElement
    document.body.appendChild(svg)
    queue = new Map()
    clock = 1000
    let id = 0
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
      queue.set(++id, fn)
      return id
    })
    vi.stubGlobal('cancelAnimationFrame', (n: number) => void queue.delete(n))
  })
  afterEach(() => {
    svg.remove()
    vi.unstubAllGlobals()
  })

  it('fit(false) sets the viewBox to fitRect(content, viewport)', () => {
    const cam = new Camera(svg, content)
    cam.fit(false)
    const f = fitRect(content, { w: 800, h: 400 })
    expect(vb()).toEqual([f.x, f.y, f.w, f.h])
    cam.destroy()
  })

  it('zoomAt(2, center) halves the viewBox width', () => {
    const cam = new Camera(svg, content)
    cam.fit(false)
    cam.zoomAt(2, 400, 200)
    expect(vb()[2]).toBe(400)
    cam.destroy()
  })

  it('panBy moves the view opposite to the drag', () => {
    const cam = new Camera(svg, content)
    cam.fit(false)
    const [x0] = vb()
    cam.panBy(100, 0)
    expect(vb()[0]).toBe(x0 - 100)
    cam.destroy()
  })

  it('focus(false) shows the rect with a margin', () => {
    const cam = new Camera(svg, content)
    cam.focus({ x: 100, y: 100, w: 100, h: 50 }, false)
    const [x, y, w, h] = vb()
    expect(x + w / 2).toBeCloseTo(150)
    expect(y + h / 2).toBeCloseTo(125)
    expect(w).toBeGreaterThanOrEqual(180)
    cam.destroy()
  })

  it('focus never zooms in beyond FOCUS_MAX_ZOOM times the fit view', () => {
    const cam = new Camera(svg, content)
    cam.fit(false)
    const fitW = vb()[2]
    cam.focus({ x: 100, y: 100, w: 10, h: 10 }, false)
    const [x, y, w, h] = vb()
    expect(w).toBeCloseTo(fitW / FOCUS_MAX_ZOOM)
    expect(x + w / 2).toBeCloseTo(105)
    expect(y + h / 2).toBeCloseTo(105)
    cam.destroy()
  })

  describe('wheel zoom', () => {
    it('a mouse notch glides over several frames to where zoomAt would jump', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      wheel(-100)
      expect(vb()[2]).toBe(800)
      frame()
      const first = vb()[2]
      expect(first).toBeLessThan(800)
      expect(first).toBeGreaterThan(800 * Math.exp(-0.15))
      expect(settle()).toBeGreaterThan(4)
      expect(vb()[2]).toBeCloseTo(800 * Math.exp(-0.15))
      cam.destroy()
    })

    it('keeps the point under the pointer in place on every frame', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      // Client (200, 100) shows the scene point (200, 100) in the fit view.
      const under = () => {
        const [x, y, w, h] = vb()
        return [x + w * 0.25, y + h * 0.25]
      }
      wheel(-300, 200, 100)
      for (let i = 0; i < 6; i++) {
        frame()
        expect(under()[0]).toBeCloseTo(200)
        expect(under()[1]).toBeCloseTo(100)
      }
      cam.destroy()
    })

    it('notches that come during the glide add up', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      wheel(-100)
      frame()
      wheel(-100)
      frame()
      wheel(100)
      wheel(-100)
      settle()
      expect(vb()[2]).toBeCloseTo(800 * Math.exp(-0.3))
      cam.destroy()
    })

    it('a running glide keeps its clock when another notch comes', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      const target = 800 * Math.exp(-0.15)
      wheel(-100)
      frame()
      const before = vb()[2]
      // A second, tiny notch 8 ms later: the next frame covers 8 ms of the way, not a fresh 16.
      wheel(-0.0001)
      frame(8)
      expect((before - vb()[2]) / (before - target)).toBeCloseTo(1 - Math.exp(-8 / 60), 2)
      cam.destroy()
    })

    it('a small step, as a touchpad sends, applies at once', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      wheel(-10)
      expect(vb()[2]).toBeCloseTo(800 * Math.exp(-0.015))
      expect(queue.size).toBe(0)
      cam.destroy()
    })

    it('stays within the zoom limits', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      for (let i = 0; i < 40; i++) wheel(-200)
      settle()
      expect(vb()[2]).toBeCloseTo(800 / 4)
      for (let i = 0; i < 80; i++) wheel(200)
      settle()
      expect(vb()[2]).toBeCloseTo(800 / 0.2)
      cam.destroy()
    })

    it('a drag during the glide moves the picture and the zoom still arrives', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      // Client (200, 100) shows the scene point (200, 100); the wheel turns there, then the pointer drags it 40 px right.
      wheel(-200, 200, 100)
      frame()
      cam.panBy(40, 0)
      const at = () => {
        const [x, , w] = vb()
        return ((200 - x) / w) * 800
      }
      expect(at()).toBeCloseTo(240)
      // The grabbed point stays under the pointer on every frame of the rest of the glide.
      for (let i = 0; i < 5; i++) {
        frame()
        expect(at()).toBeCloseTo(240)
      }
      expect(settle()).toBeGreaterThan(0)
      expect(vb()[2]).toBeCloseTo(800 * Math.exp(-0.3))
      expect(at()).toBeCloseTo(240)
      cam.destroy()
    })

    it('a pan stops an animated fit, as before', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      cam.zoomAt(2, 400, 200)
      cam.fit(true)
      frame()
      frame(100)
      const w = vb()[2]
      cam.panBy(10, 0)
      expect(settle()).toBe(0)
      expect(vb()[2]).toBe(w)
      cam.destroy()
    })

    it('a fit during the glide takes over', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      wheel(-200)
      frame()
      cam.fit(false)
      expect(settle()).toBe(0)
      expect(vb()[2]).toBe(800)
      cam.destroy()
    })

    it('tells onChange about every frame, but not about the first view', () => {
      let n = 0
      const cam = new Camera(svg, content, { onChange: () => n++ })
      expect(n).toBe(0)
      wheel(-100)
      const frames = settle()
      expect(frames).toBeGreaterThan(0)
      expect(n).toBe(frames)
      cam.destroy()
    })

    it('jumps when the reader asked for reduced motion', () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }))
      const cam = new Camera(svg, content)
      cam.fit(false)
      wheel(-100)
      expect(vb()[2]).toBeCloseTo(800 * Math.exp(-0.15))
      expect(queue.size).toBe(0)
      cam.destroy()
    })
  })

  it('userMoves counts wheel zooms and drags, not programmatic fit/focus/zoomAt', () => {
    const cam = new Camera(svg, content)
    expect(cam.userMoves).toBe(0)
    cam.fit(false)
    cam.focus({ x: 100, y: 100, w: 100, h: 50 }, false)
    cam.zoomAt(2, 400, 200)
    expect(cam.userMoves).toBe(0)
    svg.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 10, clientY: 10, cancelable: true }))
    expect(cam.userMoves).toBe(1)
    const ptr = (type: string, x: number) =>
      svg.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: 0, bubbles: true }))
    ptr('pointerdown', 0)
    ptr('pointermove', 50)
    ptr('pointerup', 50)
    expect(cam.userMoves).toBe(2)
    cam.destroy()
  })

  describe('pointer drag', () => {
    const ptr = (type: string, target: Element, x: number, y: number) =>
      target.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, bubbles: true }))
    let link: SVGGElement
    let clicks: number
    beforeEach(() => {
      link = svg.appendChild(document.createElementNS(NS, 'g') as SVGGElement)
      link.setAttribute('class', 'has-link')
      clicks = 0
      link.addEventListener('click', () => clicks++)
    })
    const click = () => link.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    it('a drag that starts on a link pans and swallows the following click', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      const [x0] = vb()
      ptr('pointerdown', link, 100, 100)
      ptr('pointermove', link, 130, 100)
      ptr('pointerup', link, 130, 100)
      expect(vb()[0]).toBeCloseTo(x0 - 30)
      click()
      expect(clicks).toBe(0)
      click()
      expect(clicks).toBe(1)
      cam.destroy()
    })

    it(`movement under ${DRAG_THRESHOLD} px is still a click and does not pan`, () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      const before = vb()
      ptr('pointerdown', link, 100, 100)
      ptr('pointermove', link, 102, 101)
      ptr('pointerup', link, 102, 101)
      expect(vb()).toEqual(before)
      click()
      expect(clicks).toBe(1)
      cam.destroy()
    })

    it('two fingers moving together pan the view (narrow screens leave one-finger vertical swipes to the page)', () => {
      const cam = new Camera(svg, content)
      cam.fit(false)
      const [x0, y0, w0] = vb()
      const touch = (type: string, id: number, x: number, y: number) =>
        svg.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true }))
      touch('pointerdown', 1, 100, 100)
      touch('pointerdown', 2, 200, 100)
      touch('pointermove', 1, 100, 140)
      touch('pointermove', 2, 200, 140)
      touch('pointerup', 1, 100, 140)
      touch('pointerup', 2, 200, 140)
      const [x1, y1, w1] = vb()
      expect(w1).toBeCloseTo(w0)
      expect(x1).toBeCloseTo(x0)
      expect(y1).toBeLessThan(y0 - 10) // content followed the fingers down
      cam.destroy()
    })

    it('a new press clears a pending click suppression', () => {
      const cam = new Camera(svg, content)
      ptr('pointerdown', link, 100, 100)
      ptr('pointermove', link, 140, 100)
      ptr('pointerup', link, 140, 100)
      ptr('pointerdown', link, 100, 100)
      ptr('pointerup', link, 100, 100)
      click()
      expect(clicks).toBe(1)
      cam.destroy()
    })
  })

  describe('first real measurement', () => {
    const resize = (cam: Camera) => (cam as unknown as { onResize(): void }).onResize()
    const layout = (w: number, h: number) => {
      svg.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h, toJSON: () => ({}) }) as DOMRect
    }

    it('refits to the laid-out viewport when constructed before layout', () => {
      const cam = new Camera(svg, content)
      layout(1000, 1000)
      resize(cam)
      const f = fitRect(content, { w: 1000, h: 1000 })
      expect(vb()).toEqual([f.x, f.y, f.w, f.h])
      cam.destroy()
    })

    it('re-applies an initial focus instead of fitting', () => {
      const cam = new Camera(svg, content)
      cam.focus({ x: 300, y: 100, w: 200, h: 200 }, false)
      layout(1000, 1000)
      resize(cam)
      const [x, , w] = vb()
      expect(x + w / 2).toBeCloseTo(400)
      cam.destroy()
    })

    it('keeps the view the user already zoomed', () => {
      const cam = new Camera(svg, content)
      wheel(-200, 0, 0)
      settle()
      const zoomedW = vb()[2]
      layout(1000, 1000)
      resize(cam)
      const f = fitRect(content, { w: 1000, h: 1000 })
      expect(vb()[2]).not.toBeCloseTo(f.w)
      expect(vb()[2] / zoomedW).toBeCloseTo(f.w / 800)
      cam.destroy()
    })

    it('a wheel zoom that is still gliding reaches the same zoom after a resize', () => {
      const cam = new Camera(svg, content)
      wheel(-200, 0, 0)
      frame()
      layout(1000, 1000)
      resize(cam)
      expect(settle()).toBeGreaterThan(0)
      const f = fitRect(content, { w: 1000, h: 1000 })
      expect(vb()[2]).toBeCloseTo(f.w * Math.exp(-0.3))
      cam.destroy()
    })
  })

  it('destroy() stops wheel zoom', () => {
    const cam = new Camera(svg, content)
    cam.fit(false)
    wheel(-200)
    frame()
    const zoomed = vb()[2]
    expect(zoomed).toBeLessThan(800)
    cam.destroy()
    expect(settle()).toBe(0)
    wheel(-200)
    expect(settle()).toBe(0)
    expect(vb()[2]).toBe(zoomed)
  })
})
