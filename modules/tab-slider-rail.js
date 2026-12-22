/**
 * Horizontal overflow slider rail controller for multi-window tab strips
 * (#panel-selectors) and multi-column panel grids (#panel-grid).
 *
 * Provides:
 * - Pure geometry math (`computeSliderMetrics`, `scrollLeftFromTrackPointer`)
 * - Vertical mouse-wheel -> horizontal scroll translation (`bindHorizontalWheelScroll`)
 * - Auto-showing/enabling left/right chevron buttons + interactive draggable
 *   slider track/thumb synchronized with native horizontal scroll & ResizeObserver.
 */

export const OVERFLOW_TOLERANCE_PX = 2;
export const MIN_THUMB_WIDTH_PX = 26;

/**
 * Computes overflow state, chevron disabled states, and proportional slider thumb geometry.
 *
 * @param {{
 *   scrollLeft: number,
 *   scrollWidth: number,
 *   clientWidth: number,
 *   trackWidth?: number,
 *   minThumbWidth?: number,
 *   tolerance?: number
 * }} params
 */
export function computeSliderMetrics({
  scrollLeft = 0,
  scrollWidth = 0,
  clientWidth = 0,
  trackWidth = clientWidth,
  minThumbWidth = MIN_THUMB_WIDTH_PX,
  tolerance = OVERFLOW_TOLERANCE_PX
} = {}) {
  const safeClient = Math.max(0, Number(clientWidth) || 0);
  const safeScroll = Math.max(safeClient, Number(scrollWidth) || 0);
  const maxScrollLeft = Math.max(0, safeScroll - safeClient);
  const hasOverflow = maxScrollLeft > tolerance;
  const clampedScrollLeft = Math.min(maxScrollLeft, Math.max(0, Number(scrollLeft) || 0));
  const canScrollLeft = hasOverflow && clampedScrollLeft > 1;
  const canScrollRight = hasOverflow && clampedScrollLeft < maxScrollLeft - 1;

  const safeTrack = Math.max(0, Number(trackWidth) || 0);
  if (!hasOverflow || safeTrack <= 0) {
    return {
      hasOverflow,
      maxScrollLeft,
      scrollLeft: clampedScrollLeft,
      canScrollLeft: false,
      canScrollRight: false,
      thumbWidth: safeTrack,
      thumbLeft: 0,
      progress: 0
    };
  }

  const effectiveMinThumb = Math.min(safeTrack, Math.max(12, minThumbWidth));
  const rawThumb = Math.round((safeClient / safeScroll) * safeTrack);
  const thumbWidth = Math.min(safeTrack, Math.max(effectiveMinThumb, rawThumb));
  const maxThumbTravel = Math.max(0, safeTrack - thumbWidth);
  const progress = maxScrollLeft > 0 ? clampedScrollLeft / maxScrollLeft : 0;
  const thumbLeft = Math.round(progress * maxThumbTravel);

  return {
    hasOverflow: true,
    maxScrollLeft,
    scrollLeft: clampedScrollLeft,
    canScrollLeft,
    canScrollRight,
    thumbWidth,
    thumbLeft,
    progress
  };
}

/**
 * Converts a pointer X offset inside the slider track into a target `scrollLeft`.
 *
 * @param {{
 *   pointerOffsetX: number,
 *   trackWidth: number,
 *   thumbWidth: number,
 *   maxScrollLeft: number,
 *   grabOffsetInThumb?: number
 * }} params
 */
export function scrollLeftFromTrackPointer({
  pointerOffsetX,
  trackWidth,
  thumbWidth,
  maxScrollLeft,
  grabOffsetInThumb = thumbWidth / 2
}) {
  const safeTrack = Math.max(0, Number(trackWidth) || 0);
  const safeThumb = Math.min(safeTrack, Math.max(0, Number(thumbWidth) || 0));
  const safeMaxScroll = Math.max(0, Number(maxScrollLeft) || 0);
  const maxThumbTravel = Math.max(0, safeTrack - safeThumb);
  if (maxThumbTravel <= 0 || safeMaxScroll <= 0) {
    return 0;
  }
  const desiredThumbLeft = Math.min(
    maxThumbTravel,
    Math.max(0, (Number(pointerOffsetX) || 0) - (Number(grabOffsetInThumb) || 0))
  );
  return Math.round((desiredThumbLeft / maxThumbTravel) * safeMaxScroll);
}

/**
 * Translates vertical mouse-wheel deltas into horizontal scroll when the target
 * element has horizontal overflow and no nested vertically scrollable child owns the event.
 *
 * @param {HTMLElement | null} scroller
 * @param {{ listenTarget?: HTMLElement | null }} [options]
 * @returns {() => void} Cleanup callback
 */
export function bindHorizontalWheelScroll(scroller, { listenTarget = scroller } = {}) {
  if (!scroller || !listenTarget) {
    return () => {};
  }
  const onWheel = (event) => {
    if (event.ctrlKey || event.metaKey) return;
    const maxScrollLeft = scroller.scrollWidth - scroller.clientWidth;
    if (maxScrollLeft <= OVERFLOW_TOLERANCE_PX) return;

    const deltaX = Number(event.deltaX) || 0;
    const deltaY = Number(event.deltaY) || 0;
    const primaryDelta = Math.abs(deltaX) >= Math.abs(deltaY) && deltaX !== 0 ? deltaX : deltaY;
    if (primaryDelta === 0) return;

    // Normalize line/page wheel modes into CSS pixels.
    const multiplier = event.deltaMode === 1 ? 28 : event.deltaMode === 2 ? scroller.clientWidth * 0.85 : 1;
    const pixelDelta = primaryDelta * multiplier;
    const prev = scroller.scrollLeft;
    const next = Math.min(maxScrollLeft, Math.max(0, prev + pixelDelta));
    if (Math.abs(next - prev) < 0.5 && Math.abs(deltaX) < Math.abs(deltaY)) {
      return;
    }
    event.preventDefault();
    scroller.scrollLeft = next;
  };
  listenTarget.addEventListener('wheel', onWheel, { passive: false });
  return () => listenTarget.removeEventListener('wheel', onWheel);
}

/**
 * Smoothly scrolls `itemEl` into horizontal view inside `scroller` without
 * disturbing vertical page scroll (`window.scrollY`).
 *
 * @param {HTMLElement | null} scroller
 * @param {HTMLElement | null} itemEl
 * @param {{ behavior?: ScrollBehavior, padding?: number }} [options]
 */
export function scrollItemIntoHorizontalView(
  scroller,
  itemEl,
  { behavior = 'smooth', padding = 10 } = {}
) {
  if (!scroller || !itemEl) return;
  const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
  if (maxScroll <= 0) return;

  const scrollerRect = scroller.getBoundingClientRect();
  const itemRect = itemEl.getBoundingClientRect();
  if (scrollerRect.width <= 0 || itemRect.width <= 0) return;

  const leftDelta = itemRect.left - scrollerRect.left;
  const rightDelta = itemRect.right - scrollerRect.right;
  let targetScrollLeft = scroller.scrollLeft;

  if (leftDelta < padding) {
    targetScrollLeft = scroller.scrollLeft + leftDelta - padding;
  } else if (rightDelta > -padding) {
    targetScrollLeft = scroller.scrollLeft + rightDelta + padding;
  } else {
    return;
  }

  const clamped = Math.min(maxScroll, Math.max(0, Math.round(targetScrollLeft)));
  if (Math.abs(clamped - scroller.scrollLeft) < 1) return;
  if (typeof scroller.scrollTo === 'function') {
    scroller.scrollTo({ left: clamped, behavior });
  } else {
    scroller.scrollLeft = clamped;
  }
}

/**
 * Binds a complete horizontal slider rail (left/right chevron buttons + clickable/draggable
 * slider track & thumb + wheel support + ResizeObserver) to a horizontal scroll container.
 *
 * @param {{
 *   rail: HTMLElement | null,
 *   viewport?: HTMLElement | null,
 *   scroller: HTMLElement | null,
 *   prevBtn: HTMLButtonElement | null,
 *   nextBtn: HTMLButtonElement | null,
 *   sliderTrack: HTMLElement | null,
 *   sliderThumb: HTMLElement | null,
 *   rangeLabel?: HTMLElement | null,
 *   hideRailWhenFit?: boolean,
 *   enableWheelOnRail?: boolean,
 *   getStepPx?: (scroller: HTMLElement) => number,
 *   formatRangeText?: (scroller: HTMLElement, metrics: ReturnType<typeof computeSliderMetrics>) => string
 * }} config
 */
export function createHorizontalSliderRail({
  rail,
  viewport = null,
  scroller,
  prevBtn,
  nextBtn,
  sliderTrack,
  sliderThumb,
  rangeLabel = null,
  hideRailWhenFit = false,
  enableWheelOnRail = true,
  getStepPx = (el) => Math.max(180, Math.round(el.clientWidth * 0.72)),
  formatRangeText = null
}) {
  if (!scroller) {
    return { sync() {}, scrollToItem() {}, destroy() {} };
  }

  let rafId = 0;
  let lastMetrics = computeSliderMetrics();
  let activeDrag = null;
  let isOverflowActive = false;
  let overflowLatched = false;
  let lastChildCount = -1;
  let lastWindowWidth = -1;
  let flipTimestamps = [];

  const getChildCount = () => {
    if (scroller.children && typeof scroller.children.length === 'number') {
      return scroller.children.length;
    }
    if (typeof scroller.childElementCount === 'number') {
      return scroller.childElementCount;
    }
    return 0;
  };

  const getWindowWidth = () => {
    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number') {
      return window.innerWidth;
    }
    return 0;
  };

  const syncNow = () => {
    rafId = 0;
    const childCount = getChildCount();
    const winWidth = getWindowWidth();
    if (childCount !== lastChildCount || (lastWindowWidth >= 0 && Math.abs(winWidth - lastWindowWidth) > 2)) {
      overflowLatched = false;
      flipTimestamps = [];
    }
    lastChildCount = childCount;
    lastWindowWidth = winWidth;

    const rawOverflowPx = scroller.scrollWidth - scroller.clientWidth;
    let nextOverflow;
    if (overflowLatched) {
      // Release latch only if content genuinely fits with generous margin (> 64px spare)
      if (rawOverflowPx < -64) {
        overflowLatched = false;
        nextOverflow = false;
      } else {
        nextOverflow = true;
      }
    } else if (isOverflowActive) {
      // Hysteresis: once active, stay active until overflow drops to <= 0.5px
      nextOverflow = rawOverflowPx > 0.5;
    } else {
      nextOverflow = rawOverflowPx > OVERFLOW_TOLERANCE_PX;
    }

    if (nextOverflow !== isOverflowActive) {
      const now = typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
      flipTimestamps = flipTimestamps.filter((t) => now - t < 400);
      flipTimestamps.push(now);
      if (flipTimestamps.length >= 3) {
        overflowLatched = true;
        nextOverflow = true;
      }
      isOverflowActive = nextOverflow;
    }

    const preOverflow = isOverflowActive;
    if (rail) {
      if (rail.dataset.overflow !== String(preOverflow)) {
        rail.dataset.overflow = String(preOverflow);
      }
      if (hideRailWhenFit && rail.hidden !== !preOverflow) {
        rail.hidden = !preOverflow;
      }
    }
    if (prevBtn && prevBtn.hidden !== !preOverflow) prevBtn.hidden = !preOverflow;
    if (nextBtn && nextBtn.hidden !== !preOverflow) nextBtn.hidden = !preOverflow;
    if (sliderTrack && sliderTrack.hidden !== !preOverflow) sliderTrack.hidden = !preOverflow;

    const trackWidth = sliderTrack && preOverflow
      ? (sliderTrack.clientWidth || scroller.clientWidth)
      : scroller.clientWidth;

    const metrics = computeSliderMetrics({
      scrollLeft: scroller.scrollLeft,
      scrollWidth: scroller.scrollWidth,
      clientWidth: scroller.clientWidth,
      trackWidth,
      tolerance: preOverflow ? 0 : OVERFLOW_TOLERANCE_PX
    });
    lastMetrics = metrics;

    if (prevBtn) prevBtn.disabled = !metrics.canScrollLeft;
    if (nextBtn) nextBtn.disabled = !metrics.canScrollRight;

    const edgeHost = viewport || rail;
    if (edgeHost) {
      edgeHost.dataset.canScrollLeft = String(metrics.canScrollLeft);
      edgeHost.dataset.canScrollRight = String(metrics.canScrollRight);
    }

    if (sliderThumb && metrics.hasOverflow) {
      sliderThumb.style.width = `${metrics.thumbWidth}px`;
      sliderThumb.style.transform = `translate3d(${metrics.thumbLeft}px, 0, 0)`;
    } else if (sliderThumb) {
      sliderThumb.style.width = preOverflow ? `${Math.max(0, trackWidth)}px` : '0px';
      sliderThumb.style.transform = 'translate3d(0, 0, 0)';
    }

    if (rangeLabel && typeof formatRangeText === 'function') {
      rangeLabel.textContent = metrics.hasOverflow ? formatRangeText(scroller, metrics) : '';
    }
  };

  const scheduleSync = () => {
    if (rafId) return;
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(syncNow);
    } else {
      syncNow();
    }
  };

  const scrollByStep = (direction) => {
    const step = Math.max(80, Number(getStepPx(scroller)) || 200);
    const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const target = Math.min(maxScroll, Math.max(0, scroller.scrollLeft + direction * step));
    if (typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ left: target, behavior: 'smooth' });
    } else {
      scroller.scrollLeft = target;
    }
    scheduleSync();
  };

  const onPrevClick = () => scrollByStep(-1);
  const onNextClick = () => scrollByStep(1);
  prevBtn?.addEventListener('click', onPrevClick);
  nextBtn?.addEventListener('click', onNextClick);

  const onScroll = () => scheduleSync();
  scroller.addEventListener('scroll', onScroll, { passive: true });

  const unbindWheel = enableWheelOnRail
    ? bindHorizontalWheelScroll(scroller, { listenTarget: rail || scroller })
    : () => {};

  const onTrackPointerDown = (event) => {
    if (!sliderTrack || !sliderThumb || event.button !== 0) return;
    const trackRect = sliderTrack.getBoundingClientRect();
    if (trackRect.width <= 0) return;

    syncNow();
    if (!lastMetrics.hasOverflow) return;

    event.preventDefault();
    const thumbRect = sliderThumb.getBoundingClientRect();
    const clickedThumb = event.target === sliderThumb || sliderThumb.contains(event.target);
    const grabOffsetInThumb = clickedThumb
      ? event.clientX - thumbRect.left
      : lastMetrics.thumbWidth / 2;

    const applyPointerX = (clientX) => {
      const rect = sliderTrack.getBoundingClientRect();
      const currentMetrics = computeSliderMetrics({
        scrollLeft: scroller.scrollLeft,
        scrollWidth: scroller.scrollWidth,
        clientWidth: scroller.clientWidth,
        trackWidth: rect.width
      });
      const nextScrollLeft = scrollLeftFromTrackPointer({
        pointerOffsetX: clientX - rect.left,
        trackWidth: rect.width,
        thumbWidth: currentMetrics.thumbWidth,
        maxScrollLeft: currentMetrics.maxScrollLeft,
        grabOffsetInThumb
      });
      scroller.scrollLeft = nextScrollLeft;
      syncNow();
    };

    activeDrag = { pointerId: event.pointerId };
    scroller.classList.add('is-rail-dragging');
    rail?.classList.add('is-rail-dragging');
    try {
      sliderTrack.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic pointer events in headless tests may omit active pointer capture.
    }
    applyPointerX(event.clientX);

    const onPointerMove = (moveEvent) => {
      if (!activeDrag || moveEvent.pointerId !== activeDrag.pointerId) return;
      moveEvent.preventDefault();
      applyPointerX(moveEvent.clientX);
    };

    const finishDrag = (endEvent) => {
      if (!activeDrag || (endEvent && endEvent.pointerId !== activeDrag.pointerId)) return;
      try {
        sliderTrack.releasePointerCapture?.(activeDrag.pointerId);
      } catch {
        // Ignore if already released.
      }
      activeDrag = null;
      scroller.classList.remove('is-rail-dragging');
      rail?.classList.remove('is-rail-dragging');
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      scheduleSync();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
  };

  sliderTrack?.addEventListener('pointerdown', onTrackPointerDown);

  let resizeObserver = null;
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(() => scheduleSync());
    resizeObserver.observe(scroller);
    if (rail && rail !== scroller) resizeObserver.observe(rail);
  }
  window.addEventListener('resize', scheduleSync, { passive: true });

  syncNow();

  return {
    sync: syncNow,
    scheduleSync,
    isOverflowLatched: () => overflowLatched,
    scrollToItem(itemEl, options) {
      scrollItemIntoHorizontalView(scroller, itemEl, options);
      scheduleSync();
    },
    destroy() {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      prevBtn?.removeEventListener('click', onPrevClick);
      nextBtn?.removeEventListener('click', onNextClick);
      scroller.removeEventListener('scroll', onScroll);
      sliderTrack?.removeEventListener('pointerdown', onTrackPointerDown);
      unbindWheel();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', scheduleSync);
    }
  };
}
