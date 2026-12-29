/* Tiny hash router: #/screener, #/company/ACL.N0000/compare. Keeps deep links and the browser's back button working. */
import { useEffect, useState } from "react";

const parse = () => {
  const parts = window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  return { page: parts[0] || "overview", args: parts.slice(1) };
};

export function useRoute() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

/* go("screener"), go(["company", "ACL.N0000", "compare"]); replace: true changes the address without a history entry. */
export function go(path, { replace = false } = {}) {
  const hash = "#/" + (Array.isArray(path) ? path.map(encodeURIComponent).join("/") : path);
  if (window.location.hash === hash) return;
  if (replace) {
    window.history.replaceState(null, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else {
    window.location.hash = hash;
  }
  window.scrollTo({ top: 0 });
}
