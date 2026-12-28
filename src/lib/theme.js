/** Browser storage is used only for the display preference. */
export const THEME_STORAGE_KEY = "vbc-care-theme";

// Runs before first paint in Next.js and in the standalone HTML export.
export const themeBootstrap = `(() => {
  const key = '${THEME_STORAGE_KEY}';
  const root = document.documentElement;
  const apply = value => {
    root.dataset.theme = value === "dark" ? "dark" : "light";
  };
  apply("light");
  try {
    const saved = localStorage.getItem(key);
    // Honour a previously chosen Home Cell theme when the office has no preference.
    const legacy = localStorage.getItem("hco-reference-theme");
    apply(saved ?? legacy);
    if (legacy !== null) {
      if (saved === null) localStorage.setItem(key, root.dataset.theme);
      localStorage.removeItem("hco-reference-theme");
    }
  } catch {}
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) {
      try { apply(localStorage.getItem(key)); } catch {}
    }
  });
})();`;

export function isDarkTheme() {
  return document.documentElement.dataset.theme === "dark";
}

export function setDarkTheme(dark) {
  const value = dark ? "dark" : "light";
  document.documentElement.dataset.theme = value;
  try { localStorage.setItem(THEME_STORAGE_KEY, value); } catch {}
}

export function subscribeTheme(sync) {
  const observer = new window.MutationObserver(sync);
  observer.observe(document.documentElement, {
    attributes: true, attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

export function mountThemeToggle(root) {
  const button = root.querySelector("#theme-toggle");
  if (!button) return () => {};

  const sun =
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  const moon = '<path d="M20.9 13.2A9 9 0 0 1 10.8 3.1 9 9 0 1 0 20.9 13.2Z"/>';

  function sync() {
    const dark = isDarkTheme();
    const label = dark ? "Switch to light mode" : "Switch to dark mode";
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", String(dark));
    button.setAttribute("title", label);
    button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${dark ? sun : moon}</svg><span>${dark ? "Light mode" : "Dark mode"}</span>`;
  }

  function toggle() {
    setDarkTheme(!isDarkTheme());
    sync();
  }
  sync();
  const unsubscribe = subscribeTheme(sync);
  button.addEventListener("click", toggle);
  return () => {
    button.removeEventListener("click", toggle);
    unsubscribe();
  };
}
