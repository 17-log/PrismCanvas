import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSliderMetrics,
  scrollLeftFromTrackPointer,
  bindHorizontalWheelScroll,
  scrollItemIntoHorizontalView,
  createHorizontalSliderRail
} from '../modules/tab-slider-rail.js';

function createMockElement({
  clientWidth = 400,
  scrollWidth = 400,
  scrollLeft = 0,
  rect = { left: 0, right: clientWidth, width: clientWidth }
} = {}) {
  const listeners = new Map();
  const classes = new Set();
  const el = {
    clientWidth,
    scrollWidth,
    scrollLeft,
    hidden: false,
    disabled: false,
    textContent: '',
    dataset: {},
    style: {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type, event = {}) {
      const ev = {
        type,
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        ...event
      };
      for (const fn of listeners.get(type) || []) {
        fn(ev);
      }
      return ev;
    },
    contains(other) {
      return other === el;
    },
    getBoundingClientRect() {
      return { ...rect };
    },
    scrollTo({ left }) {
      this.scrollLeft = left;
    }
  };
  return el;
}

test('computeSliderMetrics reports non-overflowing state when 1-4 tabs fit', () => {
  const fit = computeSliderMetrics({
    scrollLeft: 0,
    scrollWidth: 520,
    clientWidth: 520,
    trackWidth: 520
  });
  assert.equal(fit.hasOverflow, false);
  assert.equal(fit.canScrollLeft, false);
  assert.equal(fit.canScrollRight, false);
  assert.equal(fit.maxScrollLeft, 0);
});

test('computeSliderMetrics computes accurate chevron states and thumb geometry for 5, 8, and 12 tabs', () => {
  // 5 tabs overflowing at start
  const start5 = computeSliderMetrics({
    scrollLeft: 0,
    scrollWidth: 740,
    clientWidth: 560,
    trackWidth: 500
  });
  assert.equal(start5.hasOverflow, true);
  assert.equal(start5.canScrollLeft, false);
  assert.equal(start5.canScrollRight, true);
  assert.equal(start5.thumbLeft, 0);
  assert.ok(start5.thumbWidth > 300 && start5.thumbWidth < 400);

  // 8 tabs scrolled midway
  const mid8 = computeSliderMetrics({
    scrollLeft: 310,
    scrollWidth: 1180,
    clientWidth: 560,
    trackWidth: 500
  });
  assert.equal(mid8.hasOverflow, true);
  assert.equal(mid8.canScrollLeft, true);
  assert.equal(mid8.canScrollRight, true);
  assert.ok(mid8.thumbLeft > 100 && mid8.thumbLeft < 250);

  // 12 tabs scrolled to far right
  const end12 = computeSliderMetrics({
    scrollLeft: 1240,
    scrollWidth: 1800,
    clientWidth: 560,
    trackWidth: 500
  });
  assert.equal(end12.hasOverflow, true);
  assert.equal(end12.canScrollLeft, true);
  assert.equal(end12.canScrollRight, false);
  assert.equal(end12.thumbLeft + end12.thumbWidth, 500);
});

test('scrollLeftFromTrackPointer maps track clicks and thumb drag offsets accurately', () => {
  assert.equal(
    scrollLeftFromTrackPointer({
      pointerOffsetX: 0,
      trackWidth: 400,
      thumbWidth: 100,
      maxScrollLeft: 600
    }),
    0
  );
  assert.equal(
    scrollLeftFromTrackPointer({
      pointerOffsetX: 200,
      trackWidth: 400,
      thumbWidth: 100,
      maxScrollLeft: 600
    }),
    300
  );
  assert.equal(
    scrollLeftFromTrackPointer({
      pointerOffsetX: 400,
      trackWidth: 400,
      thumbWidth: 100,
      maxScrollLeft: 600
    }),
    600
  );
});

test('bindHorizontalWheelScroll translates vertical mouse wheel to horizontal scroll without hijacking zoom', () => {
  const scroller = createMockElement({ clientWidth: 500, scrollWidth: 1200, scrollLeft: 100 });
  const cleanup = bindHorizontalWheelScroll(scroller);

  // Standard vertical wheel down scrolls right
  const downEv = scroller.dispatch('wheel', { deltaX: 0, deltaY: 120, deltaMode: 0 });
  assert.equal(downEv.defaultPrevented, true);
  assert.equal(scroller.scrollLeft, 220);

  // Ctrl+wheel (browser zoom) is never hijacked
  const zoomEv = scroller.dispatch('wheel', { deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: true });
  assert.equal(zoomEv.defaultPrevented, false);
  assert.equal(scroller.scrollLeft, 220);

  // Line-mode wheel (deltaMode = 1) scales cleanly
  const lineEv = scroller.dispatch('wheel', { deltaX: 0, deltaY: 3, deltaMode: 1 });
  assert.equal(lineEv.defaultPrevented, true);
  assert.equal(scroller.scrollLeft, 304);

  cleanup();
});

test('scrollItemIntoHorizontalView reveals clipped right and left tabs with padding', () => {
  const scroller = createMockElement({
    clientWidth: 500,
    scrollWidth: 1200,
    scrollLeft: 0,
    rect: { left: 100, right: 600, width: 500 }
  });
  const fifthTab = createMockElement({
    rect: { left: 540, right: 680, width: 140 }
  });

  scrollItemIntoHorizontalView(scroller, fifthTab, { behavior: 'instant', padding: 10 });
  assert.equal(scroller.scrollLeft, 90);

  const firstTab = createMockElement({
    rect: { left: 30, right: 170, width: 140 }
  });
  scrollItemIntoHorizontalView(scroller, firstTab, { behavior: 'instant', padding: 10 });
  assert.equal(scroller.scrollLeft, 10);
});

test('createHorizontalSliderRail toggles controls on overflow and scrolls via chevrons', () => {
  globalThis.window ??= createMockElement();
  const rail = createMockElement({ clientWidth: 560, scrollWidth: 560 });
  const viewport = createMockElement({ clientWidth: 500, scrollWidth: 500 });
  const scroller = createMockElement({ clientWidth: 500, scrollWidth: 480, scrollLeft: 0 });
  const prevBtn = createMockElement();
  const nextBtn = createMockElement();
  const sliderTrack = createMockElement({ clientWidth: 500, rect: { left: 0, right: 500, width: 500 } });
  const sliderThumb = createMockElement({ clientWidth: 100, rect: { left: 0, right: 100, width: 100 } });

  const controller = createHorizontalSliderRail({
    rail,
    viewport,
    scroller,
    prevBtn,
    nextBtn,
    sliderTrack,
    sliderThumb,
    hideRailWhenFit: true
  });

  // 3 tabs fit: rail and chevrons hidden
  assert.equal(rail.hidden, true);
  assert.equal(prevBtn.hidden, true);
  assert.equal(nextBtn.hidden, true);
  assert.equal(sliderTrack.hidden, true);

  // 8 tabs open: rail, chevrons, and slider track become active
  scroller.scrollWidth = 1200;
  controller.sync();
  assert.equal(rail.hidden, false);
  assert.equal(prevBtn.hidden, false);
  assert.equal(nextBtn.hidden, false);
  assert.equal(sliderTrack.hidden, false);
  assert.equal(prevBtn.disabled, true);
  assert.equal(nextBtn.disabled, false);

  // Click next chevron scrolls right
  nextBtn.dispatch('click');
  controller.sync();
  assert.ok(scroller.scrollLeft >= 350);
  assert.equal(prevBtn.disabled, false);

  controller.destroy();
});

test('createHorizontalSliderRail circuit-breaker latches overflow on adversarial width feedback loops', () => {
  globalThis.window ??= createMockElement();
  const rail = createMockElement({ clientWidth: 400, scrollWidth: 400 });
  const scroller = createMockElement({ clientWidth: 340, scrollWidth: 385, scrollLeft: 0 });
  scroller.children = [{}, {}, {}];
  const prevBtn = createMockElement();
  const nextBtn = createMockElement();
  const sliderTrack = createMockElement({ clientWidth: 340 });
  const sliderThumb = createMockElement({ clientWidth: 100 });

  const controller = createHorizontalSliderRail({
    rail,
    scroller,
    prevBtn,
    nextBtn,
    sliderTrack,
    sliderThumb
  });

  // Simulate an external sibling width feedback loop where overflow="true" frees +80px
  // and overflow="false" squeezes -80px across 20 consecutive ResizeObserver frames.
  const history = [];
  for (let frame = 0; frame < 20; frame += 1) {
    scroller.clientWidth = rail.dataset.overflow === 'true' ? 420 : 340;
    controller.sync();
    history.push(rail.dataset.overflow);
  }

  // Must latch cleanly and stay completely stable ('true') for the remaining frames!
  assert.equal(controller.isOverflowLatched(), true);
  assert.deepEqual(new Set(history.slice(4)), new Set(['true']), `Must stop oscillating after latch, got: ${history.join(',')}`);

  controller.destroy();
});
