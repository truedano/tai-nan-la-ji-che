export interface Favorite {
  id: number;
  label: string;
  address: string;
  lat: number;
  lng: number;
}

const STORAGE_KEY = "tainan-trash:favorites:v1";

export function loadFavorites(): Favorite[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is Favorite =>
        typeof x === "object" &&
        x !== null &&
        typeof (x as Favorite).id === "number" &&
        typeof (x as Favorite).label === "string" &&
        typeof (x as Favorite).address === "string" &&
        typeof (x as Favorite).lat === "number" &&
        typeof (x as Favorite).lng === "number",
    );
  } catch {
    return [];
  }
}

export function saveFavorite(item: Omit<Favorite, "id">): Favorite[] {
  const list = loadFavorites();
  const nextId = list.reduce((max, x) => Math.max(max, x.id), 0) + 1;
  const updated = [...list, { ...item, id: nextId }];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function removeFavorite(id: number): Favorite[] {
  const updated = loadFavorites().filter((x) => x.id !== id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}
