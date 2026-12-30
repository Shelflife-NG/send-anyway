// Shared email-code policy. All durations are seconds.
export const CODE_RESEND_SECONDS = 60;
export const CODE_WINDOW_SECONDS = 600;
export const SIGNIN_CODE_LIMIT = 5;
export const CLAIM_CODE_LIMIT = 3;

export async function codeSendRetryAfter(rateLimited, scope, limit) {
  // Atomic shared database counter; rapid retries do not consume the longer quota.
  if (await rateLimited(scope + ":cooldown", 1, CODE_RESEND_SECONDS * 1000)) return CODE_RESEND_SECONDS;
  if (await rateLimited(scope, limit, CODE_WINDOW_SECONDS * 1000)) return CODE_WINDOW_SECONDS;
  return 0;
}

export function remainingCodeSeconds(deadline, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function codeRetryDelay(retryAfter) {
  const seconds = Number(retryAfter);
  if (Number.isInteger(seconds) && seconds > 0 && seconds <= CODE_WINDOW_SECONDS) return seconds;
  return CODE_RESEND_SECONDS;
}

// Prevent simultaneous requests even before React renders disabled controls.
export function createCodeRequestGate(now = Date.now) {
  let active = false, deadline = 0;
  return {
    begin() {
      if (active || remainingCodeSeconds(deadline, now()) > 0) return false;
      active = true;
      return true;
    },
    finish(seconds = CODE_RESEND_SECONDS) {
      deadline = now() + seconds * 1000;
      active = false;
      return deadline;
    },
  };
}
