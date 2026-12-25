export const f2 = (n) => n == null || Number.isNaN(n) ? "—" : n.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const sg = (n) => (n >= 0 ? "+" : "") + f2(n) + "%";
export function seed(str) { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export const big = (n, d = 2) => {
  if (n == null || Number.isNaN(n)) return "—";
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  for (const [v, u] of [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]]) if (a >= v) return s + (a / v).toFixed(d) + u;
  return s + a.toFixed(a < 100 ? d : 0);
};
export const pc = (n, d = 1) => (n == null || Number.isNaN(n) ? "—" : n.toFixed(d) + "%");
export const nx = (n, d = 2) => (n == null || Number.isNaN(n) ? "—" : n.toFixed(d));
export const xx = (n, d = 2) => (n == null || Number.isNaN(n) ? "—" : n.toFixed(d) + "x");
export const hm = (ms) => new Date(ms).toLocaleTimeString("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" });
/* Tailwind text colour for a signed number (green up, red down). */
export const tone = (n) => (n == null || Number.isNaN(n) ? "" : n >= 0 ? "text-up" : "text-down");
