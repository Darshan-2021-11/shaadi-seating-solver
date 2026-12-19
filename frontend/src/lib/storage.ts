const key = (eventId: string) => `shaadi.token.${eventId}`;

export function getToken(eventId: string): string | null {
  try {
    return window.localStorage.getItem(key(eventId));
  } catch {
    return null;
  }
}

export function setToken(eventId: string, token: string): void {
  try {
    window.localStorage.setItem(key(eventId), token);
  } catch {
    // Storage unavailable (private mode or blocked); the token is lost for this browser.
  }
}
