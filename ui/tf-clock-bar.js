/**
 * ui/tf-clock-bar.js
 * Floating compact bottom Time Ribbon controller for TIMEFLOW (Stage 2 / v5.4.0).
 * Keeps essential Live UTC / Reverse / Pause / Speed / Time-Sheet controls pinned
 * inside the locked spatial viewport without blocking the 3D sky.
 */

export function createTimeflowClockBar({
  ribbonEl,
  formatSpeedTag,
  clockModes,
  syncStatuses,
  onTogglePlay,
  onReverse,
  onFaster,
  onSlower,
  onReturnLive,
  onOpenTimeSheet,
} = {}) {
  if (!ribbonEl) {
    return { update() {}, destroy() {} };
  }

  const revBtn = ribbonEl.querySelector('#tf-rib-rev');
  const playBtn = ribbonEl.querySelector('#tf-rib-play');
  const slowerBtn = ribbonEl.querySelector('#tf-rib-slower');
  const fasterBtn = ribbonEl.querySelector('#tf-rib-fwd');
  const speedBtn = ribbonEl.querySelector('#tf-rib-speed-btn');
  const nowBtn = ribbonEl.querySelector('#tf-rib-now');
  const timeBtn = ribbonEl.querySelector('#tf-rib-time-btn');

  const handleRev = () => onReverse?.();
  const handlePlay = () => onTogglePlay?.();
  const handleSlower = () => onSlower?.();
  const handleFaster = () => onFaster?.();
  const handleSpeed = () => onOpenTimeSheet?.('speed');
  const handleNow = () => onReturnLive?.();
  const handleTime = () => onOpenTimeSheet?.('epoch');

  revBtn?.addEventListener('click', handleRev);
  playBtn?.addEventListener('click', handlePlay);
  slowerBtn?.addEventListener('click', handleSlower);
  fasterBtn?.addEventListener('click', handleFaster);
  speedBtn?.addEventListener('click', handleSpeed);
  nowBtn?.addEventListener('click', handleNow);
  timeBtn?.addEventListener('click', handleTime);

  function formatCompactEpoch(clockSnap) {
    const conv = clockSnap?.utcConversion;
    const cal = conv?.utcOrUt1?.calendar;
    if (!conv?.utcOrUt1) return 'UTC Synced';
    if (cal && cal.year < 1) {
      return `${cal.astronomicalYearLabel} ${conv.utcOrUt1.scaleLabel}`;
    }
    const iso = conv.utcOrUt1.iso || '';
    const datePart = iso.slice(0, 10);
    const timePart = iso.slice(11, 16);
    return `${datePart} ${timePart}`;
  }

  function update({ clockSnap, accState, syncStatus, isHypothetical = false } = {}) {
    if (!clockSnap || !accState) return;
    const playing = !accState.paused && accState.speed > 0;
    const isRev = accState.direction < 0;
    const isLive =
      clockSnap.mode === clockModes?.LIVE &&
      syncStatus === syncStatuses?.LIVE &&
      !accState.paused;

    if (playBtn) {
      playBtn.textContent = playing ? '❚❚' : '▶';
      playBtn.setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');
      playBtn.setAttribute('aria-pressed', String(!playing));
      playBtn.className = `btn btn-sm ${playing ? 'btn-primary' : 'btn-exact'}`;
    }
    if (revBtn) {
      revBtn.setAttribute('aria-pressed', String(isRev));
      revBtn.className = `btn btn-sm ${isRev ? 'btn-sr' : ''}`;
    }
    if (speedBtn) {
      const tag = typeof formatSpeedTag === 'function' ? formatSpeedTag(accState, syncStatus) : `${accState.speed}x`;
      speedBtn.textContent = tag;
      speedBtn.className = `pill-btn tf-rib-speed ${
        syncStatus === syncStatuses?.OUT_OF_SYNC || isHypothetical
          ? 'active-warn'
          : isLive
            ? 'active-exact'
            : isRev
              ? 'active-sr'
              : 'active'
      }`;
    }
    if (nowBtn) {
      nowBtn.style.display = isLive ? 'none' : '';
    }
    if (timeBtn) {
      const scaleTag = clockSnap.utcConversion?.utcOrUt1?.scaleLabel || 'UTC';
      timeBtn.textContent = `${formatCompactEpoch(clockSnap)} ${scaleTag}`;
    }
    ribbonEl.classList.toggle('is-live', isLive);
    ribbonEl.classList.toggle('is-rev', isRev);
    ribbonEl.classList.toggle('is-paused', !playing);
    ribbonEl.classList.toggle('is-hypothetical', Boolean(isHypothetical));
  }

  function destroy() {
    revBtn?.removeEventListener('click', handleRev);
    playBtn?.removeEventListener('click', handlePlay);
    slowerBtn?.removeEventListener('click', handleSlower);
    fasterBtn?.removeEventListener('click', handleFaster);
    speedBtn?.removeEventListener('click', handleSpeed);
    nowBtn?.removeEventListener('click', handleNow);
    timeBtn?.removeEventListener('click', handleTime);
  }

  return { update, destroy };
}
