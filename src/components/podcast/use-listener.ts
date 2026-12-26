import { useCallback, useEffect, useRef, useState } from "react";
import { listenerState, saveListenerState, type ListenerChange } from "@/lib/api/podcast";
import { readProgress, saveProgress } from "@/lib/podcast-playback";

export function useListener(account: string) {
  const localKey = "tnb-podcast-favorites:v1:" + account;
  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const data: unknown = JSON.parse(localStorage.getItem(localKey) ?? "[]");
      return new Set(Array.isArray(data) ? data.filter(id => typeof id === "string") : []);
    } catch { return new Set(); }
  });
  const [localOnly, setLocalOnly] = useState(account === "guest");
  const [storageError, setStorageError] = useState(false);
  const touched = useRef(new Set<string>());
  const remoteReady = useRef(false);
  const pending = useRef(new Map<string, { id: string; change: ListenerChange }>());
  const writes = useRef(Promise.resolve());
  const last = useRef(new Map<string, number>());
  const flush = useCallback(() => {
    if (!remoteReady.current) return;
    for (const [key, {id, change}] of pending.current) {
      pending.current.delete(key);
      writes.current = writes.current.then(() => saveListenerState(id, change, account)).catch(() => {
        setLocalOnly(true);
      });
    }
  }, [account]);
  const schedule = useCallback((id: string, change: ListenerChange) => {
    if (account === "guest") return;
    const key = change.kind + id;
    touched.current.add(key);
    pending.current.set(key, {id,change});
    flush();
  }, [account, flush]);
  useEffect(() => {
    if (account === "guest") return;
    let active = true;
    listenerState(account).then(rows => {
      if (!active) return;
      const changes = rows.filter(row => !touched.current.has("favorite" + row.episode_id));
      for (const row of rows) {
        if (!touched.current.has("position" + row.episode_id)) {
          saveProgress(account, row.episode_id, row.position_seconds, 86406);
        }
      }
      setFavorites(previous => {
        const ids = new Set(previous);
        for (const row of changes) {
          if (row.favorite) ids.add(row.episode_id);
          else ids.delete(row.episode_id);
        }
        return ids;
      });
      remoteReady.current = true;
      flush();
    }).catch(() => { if (active) setLocalOnly(true); });
    return () => { active = false; remoteReady.current = false; };
  }, [account, flush]);
  useEffect(() => {
    try {
      if (favorites.size) localStorage.setItem(localKey, JSON.stringify([...favorites]));
      else localStorage.removeItem(localKey);
    }
    catch { setStorageError(true); }
  }, [favorites,localKey]);
  const toggleFavorite = (id: string) => {
    const ids = new Set(favorites);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setFavorites(ids);
    schedule(id, {kind:"favorite", value:ids.has(id)});
  };
  const remember = useCallback((id: string, time: number, duration: number, force = false) => {
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(time)) return;
    saveProgress(account,id,time,duration);
    const value = time < 5 || duration - time < 5 ? 0 : Math.floor(time);
    const previous = last.current.get(id);
    if (previous === value || (!force && Math.abs(value - (previous ?? 0)) < 20)) return;
    last.current.set(id,value);
    schedule(id, {kind:"position",value});
  }, [account,schedule]);
  const position = useCallback((id: string) => readProgress(account,id), [account]);
  return {favorites,toggleFavorite,remember,position,localOnly,storageError};
}
