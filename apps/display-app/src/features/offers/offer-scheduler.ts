import {
  DEFAULT_OFFER_DISPLAY_DURATION_SECONDS,
  DEFAULT_REPEAT_AFTER_SECONDS,
  MAX_OFFER_DISPLAY_DURATION_SECONDS,
  MAX_REPEAT_AFTER_SECONDS,
  MIN_OFFER_DISPLAY_DURATION_SECONDS,
  MIN_REPEAT_AFTER_SECONDS,
  type DisplayOfferItem,
} from '@smartprice/shared';

export interface DisplayScheduleState {
  mode: 'PRICE_LIST' | 'OFFER';
  activeOfferId: string | null;
  stepStartedAtMs: number;
  stepEndsAtMs: number;
  /** Epoch ms when each promotion ID last finished playing on TV, used for independent Repeat Offer After cooldowns. */
  lastFinishedAtMsById: Record<string, number>;
}

/**
 * Returns promotions eligible right now under server-sent schedule bounds & valid pricing/media.
 */
export function getEligibleOffers(
  offers: readonly DisplayOfferItem[] | undefined | null,
  nowMs: number,
): DisplayOfferItem[] {
  if (!offers || offers.length === 0) return [];
  return offers.filter((offer) => {
    if (offer.starts_at) {
      const startMs = Date.parse(offer.starts_at);
      if (!Number.isFinite(startMs) || nowMs < startMs) return false;
    }
    if (offer.ends_at) {
      const endMs = Date.parse(offer.ends_at);
      if (!Number.isFinite(endMs) || nowMs > endMs) return false;
    }

    if (offer.promotion_type === 'POSTER') {
      return Boolean(offer.image_url?.trim());
    }

    if (
      offer.original_price === null ||
      offer.original_price === undefined ||
      offer.offer_price === null ||
      offer.offer_price === undefined ||
      !Number.isFinite(offer.original_price) ||
      !Number.isFinite(offer.offer_price) ||
      offer.original_price <= 0 ||
      offer.offer_price <= 0 ||
      offer.offer_price >= offer.original_price
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Clamps and validates per-promotion screen display duration.
 */
export function resolveOfferDurationMs(displayDurationSeconds?: number | null): number {
  const raw =
    typeof displayDurationSeconds === 'number' &&
    Number.isFinite(displayDurationSeconds)
      ? Math.round(displayDurationSeconds)
      : DEFAULT_OFFER_DISPLAY_DURATION_SECONDS;
  const clamped = Math.min(
    Math.max(raw, MIN_OFFER_DISPLAY_DURATION_SECONDS),
    MAX_OFFER_DISPLAY_DURATION_SECONDS,
  );
  return clamped * 1000;
}

/**
 * Clamps and validates per-promotion Repeat Offer After waiting duration.
 */
export function resolveRepeatAfterMs(repeatAfterSeconds?: number | null): number {
  const raw =
    typeof repeatAfterSeconds === 'number' && Number.isFinite(repeatAfterSeconds)
      ? Math.round(repeatAfterSeconds)
      : DEFAULT_REPEAT_AFTER_SECONDS;
  const clamped = Math.min(
    Math.max(raw, MIN_REPEAT_AFTER_SECONDS),
    MAX_REPEAT_AFTER_SECONDS,
  );
  return clamped * 1000;
}

/**
 * Computes initial price-list dwell before starting the first promotion on boot/refresh.
 */
export function resolvePriceListDwellMs(
  pageDurationSeconds: number | undefined,
  totalPricePages: number,
): number {
  const pageMs = Math.max(3, Math.round(pageDurationSeconds || 10)) * 1000;
  const pages = Math.max(1, totalPricePages);
  return Math.max(10_000, Math.min(pageMs * pages, 60_000));
}

export function getPromotionCooldownReadyAtMs(
  offer: DisplayOfferItem,
  lastFinishedAtMsById: Readonly<Record<string, number>>,
): number {
  const lastFinished = lastFinishedAtMsById[offer.id];
  if (lastFinished === undefined) return 0;
  return lastFinished + resolveRepeatAfterMs(offer.repeat_after_seconds);
}

export function createInitialScheduleState(
  nowMs: number,
  priceListDwellMs: number,
): DisplayScheduleState {
  return {
    mode: 'PRICE_LIST',
    activeOfferId: null,
    stepStartedAtMs: nowMs,
    stepEndsAtMs: nowMs + priceListDwellMs,
    lastFinishedAtMsById: {},
  };
}

function pruneFinishedMap(
  map: Readonly<Record<string, number>>,
  offers: readonly DisplayOfferItem[] | undefined | null,
): Record<string, number> {
  if (!offers || offers.length === 0) return {};
  const activeIds = new Set(offers.map((o) => o.id));
  const next: Record<string, number> = {};
  for (const [id, ts] of Object.entries(map)) {
    if (activeIds.has(id)) {
      next[id] = ts;
    }
  }
  return next;
}

/**
 * Deterministic single state transition supporting independent per-promotion
 * Display Duration and Repeat Offer After cooldowns.
 */
export function reconcileScheduleState(
  prev: DisplayScheduleState,
  offers: readonly DisplayOfferItem[] | undefined | null,
  nowMs: number,
  priceListDwellMs: number,
): DisplayScheduleState {
  const cleanedFinished = pruneFinishedMap(prev.lastFinishedAtMsById, offers);
  const eligible = getEligibleOffers(offers, nowMs);

  // No currently eligible active promotions -> return or stay cleanly on PRICE_LIST
  if (eligible.length === 0) {
    if (prev.mode === 'PRICE_LIST' && prev.activeOfferId === null) {
      return {
        ...prev,
        stepEndsAtMs: Math.min(prev.stepEndsAtMs, nowMs + priceListDwellMs),
        lastFinishedAtMsById: cleanedFinished,
      };
    }
    return {
      mode: 'PRICE_LIST',
      activeOfferId: null,
      stepStartedAtMs: nowMs,
      stepEndsAtMs: nowMs,
      lastFinishedAtMsById: cleanedFinished,
    };
  }

  if (prev.mode === 'PRICE_LIST') {
    if (nowMs < prev.stepEndsAtMs) {
      return cleanedFinished === prev.lastFinishedAtMsById
        ? prev
        : { ...prev, lastFinishedAtMsById: cleanedFinished };
    }

    const readyOffer = eligible.find(
      (o) => getPromotionCooldownReadyAtMs(o, cleanedFinished) <= nowMs,
    );
    if (!readyOffer) {
      return cleanedFinished === prev.lastFinishedAtMsById
        ? prev
        : { ...prev, lastFinishedAtMsById: cleanedFinished };
    }

    const durationMs = resolveOfferDurationMs(readyOffer.display_duration_seconds);
    return {
      mode: 'OFFER',
      activeOfferId: readyOffer.id,
      stepStartedAtMs: nowMs,
      stepEndsAtMs: nowMs + durationMs,
      lastFinishedAtMsById: cleanedFinished,
    };
  }

  // Currently in OFFER mode
  const currentOffer = eligible.find((o) => o.id === prev.activeOfferId);

  if (!currentOffer) {
    // Active promotion was paused, deleted, or expired mid-display -> immediately jump to next ready promotion or PRICE_LIST
    const nextReady = eligible.find(
      (o) =>
        o.id !== prev.activeOfferId &&
        getPromotionCooldownReadyAtMs(o, cleanedFinished) <= nowMs,
    );
    if (!nextReady) {
      return {
        mode: 'PRICE_LIST',
        activeOfferId: null,
        stepStartedAtMs: nowMs,
        stepEndsAtMs: nowMs,
        lastFinishedAtMsById: cleanedFinished,
      };
    }
    const durationMs = resolveOfferDurationMs(nextReady.display_duration_seconds);
    return {
      mode: 'OFFER',
      activeOfferId: nextReady.id,
      stepStartedAtMs: nowMs,
      stepEndsAtMs: nowMs + durationMs,
      lastFinishedAtMsById: cleanedFinished,
    };
  }

  // Enforce wall-clock screen duration cap (never extend indefinitely across disconnects)
  const maxStepEndMs =
    prev.stepStartedAtMs + resolveOfferDurationMs(currentOffer.display_duration_seconds);
  const effectiveEndsAtMs = Math.min(prev.stepEndsAtMs, maxStepEndMs);

  if (nowMs < effectiveEndsAtMs) {
    if (effectiveEndsAtMs !== prev.stepEndsAtMs) {
      return {
        ...prev,
        stepEndsAtMs: effectiveEndsAtMs,
        lastFinishedAtMsById: cleanedFinished,
      };
    }
    return prev;
  }

  // Current promotion finished -> record its independent cooldown timestamp at nowMs
  const updatedFinished: Record<string, number> = {
    ...cleanedFinished,
    [currentOffer.id]: nowMs,
  };

  // Pick next promotion whose independent Repeat Offer After cooldown is ready
  const nextReady = eligible.find(
    (o) => getPromotionCooldownReadyAtMs(o, updatedFinished) <= nowMs,
  );
  if (!nextReady) {
    // Wait on PRICE_LIST until the earliest promotion finishes its Repeat Offer After cooldown
    return {
      mode: 'PRICE_LIST',
      activeOfferId: null,
      stepStartedAtMs: nowMs,
      stepEndsAtMs: nowMs,
      lastFinishedAtMsById: updatedFinished,
    };
  }

  const nextDurationMs = resolveOfferDurationMs(nextReady.display_duration_seconds);
  return {
    mode: 'OFFER',
    activeOfferId: nextReady.id,
    stepStartedAtMs: nowMs,
    stepEndsAtMs: nowMs + nextDurationMs,
    lastFinishedAtMsById: updatedFinished,
  };
}

/**
 * Computes the exact timestamp when the single display-level scheduler timer should next wake up,
 * or null if no promotions are active or scheduled.
 */
export function getNextSchedulerWakeAtMs(
  state: DisplayScheduleState,
  offers: readonly DisplayOfferItem[] | undefined | null,
  nowMs: number,
): number | null {
  if (state.mode === 'OFFER') {
    return state.stepEndsAtMs + 50;
  }

  if (!offers || offers.length === 0) return null;

  let earliestMs: number | null = null;

  for (const offer of offers) {
    const startMs = offer.starts_at ? Date.parse(offer.starts_at) : 0;
    const endMs = offer.ends_at ? Date.parse(offer.ends_at) : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(startMs) || (offer.ends_at && !Number.isFinite(endMs))) {
      continue;
    }
    if (nowMs > endMs) continue;

    if (offer.promotion_type === 'POSTER') {
      if (!offer.image_url?.trim()) continue;
    } else if (
      offer.original_price === null ||
      offer.original_price === undefined ||
      offer.offer_price === null ||
      offer.offer_price === undefined ||
      offer.offer_price <= 0 ||
      offer.offer_price >= offer.original_price
    ) {
      continue;
    }

    const cooldownReadyAtMs = getPromotionCooldownReadyAtMs(
      offer,
      state.lastFinishedAtMsById,
    );
    const candidateMs = Math.max(state.stepEndsAtMs, startMs, cooldownReadyAtMs);
    if (candidateMs > endMs) {
      // Offer expires before cooldown/schedule finishes -> skip waking for it
      continue;
    }

    if (earliestMs === null || candidateMs < earliestMs) {
      earliestMs = candidateMs;
    }
  }

  if (earliestMs === null) return null;
  return earliestMs + 50;
}
