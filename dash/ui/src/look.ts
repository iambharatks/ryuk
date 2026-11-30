/**
 * Two looks over the same data and the same API: "classic" (the Ryuk notebook) and "quest" (a light, gamified,
 * phone-first app). The choice is kept on this device; ?ui=quest or ?ui=classic in the address sets it too.
 */
export type Look = "classic" | "quest";
const KEY = "ryuk.ui";

// Demo data only on ?demo or when opened from a local file / localhost (never silently in production).
export const DEMO = import.meta.env.VITE_DEMO === "1" || /[?&]demo\b/.test(location.search) || ["localhost", "127.0.0.1", ""].includes(location.hostname);

export function currentLook(): Look {
  const asked = new URLSearchParams(location.search).get("ui");
  if (asked === "quest" || asked === "classic") { try { localStorage.setItem(KEY, asked); } catch { /* private mode */ } return asked; }
  try { return localStorage.getItem(KEY) === "quest" ? "quest" : "classic"; } catch { return "classic"; }
}

/** Switch and reload (the session cookie and an unlocked vault on this device survive a reload). */
export function switchLook(to: Look) {
  try { localStorage.setItem(KEY, to); } catch { /* */ }
  const u = new URL(location.href);
  u.searchParams.delete("ui"); u.hash = "";
  location.replace(u.toString());
}
