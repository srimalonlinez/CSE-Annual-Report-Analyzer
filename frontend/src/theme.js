/* Light / dark theme: follows the system unless the user picked one (kept in localStorage). */
const KEY = "theme";
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

export const storedTheme = () => localStorage.getItem(KEY) || "system";

export function applyTheme(choice = storedTheme()) {
  const dark = choice === "dark" || (choice === "system" && media().matches);
  document.documentElement.classList.toggle("dark", dark);
  return dark;
}

export function setTheme(choice) {
  if (choice === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, choice);
  return applyTheme(choice);
}

media().addEventListener?.("change", () => { if (storedTheme() === "system") applyTheme("system"); });
