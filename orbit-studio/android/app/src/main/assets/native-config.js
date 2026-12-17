(() => {
  const base = window.OrbitNative?.getApiBase?.() || "";
  const token = window.OrbitNative?.getApiToken?.() || "";
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const raw = typeof input === "string" ? input : input.url;
    const target = raw.startsWith("/api/") ? base + raw : raw;
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    if (token && target.startsWith(base + "/api/")) headers.set("Authorization", "Bearer " + token);
    return originalFetch(target, { ...init, headers });
  };
})();
