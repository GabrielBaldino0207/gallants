const STORAGE_KEY = "atlas_drakon_state_v1";

export function loadSavedOverrides() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

export function saveOverrides(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function clearOverrides() {
  localStorage.removeItem(STORAGE_KEY);
}