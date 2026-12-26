export const defaults = { fonts:false, youtube:false, instagram:false, progress:false };
export type Choices = typeof defaults;
const key = "tnb:privacy:v1";
const lifetime = 180 * 86400000;
let until = 0;
function read(): Choices | null {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!data || !Number.isSafeInteger(data.at) || data.at > Date.now() ||
        data.at + lifetime <= Date.now() ||
        Object.keys(defaults).some(k => typeof data[k] !== "boolean")) return null;
    until = data.at + lifetime;
    return { fonts:data.fonts, youtube:data.youtube, instagram:data.instagram, progress:data.progress };
  } catch { return null; }
}
let current = read();
const subscribers = new Set<() => void>();
export const snapshot = () => current;
export function subscribe(callback: () => void) {
  subscribers.add(callback);
  return () => { subscribers.delete(callback); };
}
function notify() {
  if (!current?.progress) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k?.startsWith("tnb-podcast-progress:v1:")) localStorage.removeItem(k);
      }
    } catch { /* Browser storage is unavailable. */ }
  }
  subscribers.forEach(fn => fn());
}
export function choose(value: Choices) {
  const at = Date.now();
  until = at + lifetime;
  current = value;
  let stored = false;
  try {
    localStorage.setItem(key, JSON.stringify({ ...value, at }));
    stored = true;
  } catch {
    try { localStorage.removeItem(key); } catch { /* blocked */ }
  }
  notify();
  return stored;
}
export function observeChoices() {
  function refresh(event: StorageEvent) {
    if (event.key !== key && event.key !== null) return;
    current = read();
    notify();
  }
  function check() {
    if (current && Date.now() >= until) {
      current = null;
      notify();
    }
  }
  notify();
  window.addEventListener("storage", refresh);
  window.addEventListener("pageshow", check);
  const timer = window.setInterval(check, 60000);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("pageshow", check);
    window.clearInterval(timer);
  };
}
