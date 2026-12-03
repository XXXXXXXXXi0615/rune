/**
 * Focus Runtime Shared Constants — Single source of truth for voyage validity.
 * All modules MUST reference these constants; no magic numbers allowed.
 */

/** Minimum elapsed focus seconds for a session to count as a valid voyage. */
export const MINIMUM_VALID_FOCUS_SECONDS = 30;

/** Count-up (正計時) sessions auto-pause here; nothing beyond this is ever counted. */
export const COUNTUP_MAX_SECONDS = 4 * 60 * 60;
