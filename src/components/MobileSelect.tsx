"use client";

import { useEffect } from "react";

// Android can draw the system picker in the phone's theme even when the
// workspace uses the opposite theme. Keep the select as the form control.
function showChoices(field: HTMLSelectElement) {
  const dialog = document.createElement("dialog");
  dialog.className = "vbc-choices";
  const style = getComputedStyle(field);
  dialog.style.colorScheme = style.colorScheme;
  for (const key of ["surface", "text", "active", "accent"]) {
    const prop = "--choice-" + key;
    dialog.style.setProperty(prop, style.getPropertyValue(prop));
  }

  const title = document.createElement("strong");
  const label = field.labels?.[0];
  const labelText = label && Array.from(label.childNodes)
    .find(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
  title.textContent = field.getAttribute("aria-label") || labelText?.textContent?.trim() || "Choose an option";
  dialog.setAttribute("aria-label", title.textContent);
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  cancel.onclick = () => dialog.close();
  const header = document.createElement("header");
  header.append(title, cancel);

  const list = document.createElement("div");
  for (const option of field.options) {
    if (option.hidden) continue;
    const item = document.createElement("button");
    item.type = "button";
    item.textContent = option.label;
    item.disabled = option.matches(":disabled");
    item.setAttribute("aria-pressed", String(option.selected));
    item.autofocus = option.selected && !item.disabled;
    const value = option.value;
    item.onclick = () => {
      dialog.close();
      if (!field.isConnected || field.matches(":disabled") ||
          option.closest("select") !== field || option.matches(":disabled") ||
          option.value !== value || option.selected) return;
      field.selectedIndex = option.index;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    };
    list.append(item);
  }
  dialog.append(header, list);
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close();
  };
  dialog.onclose = () => dialog.remove();
  field.focus({ preventScroll: true });
  document.body.append(dialog);
  dialog.showModal();
  list.querySelector("[autofocus]")?.scrollIntoView({ block: "nearest" });
  return dialog;
}

export default function MobileSelect() {
  useEffect(() => {
    if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) return;
    const mobile = matchMedia("(max-width: 900px), (pointer: coarse)");
    let current: HTMLDialogElement | undefined;
    function handle(event: MouseEvent) {
      const field = event.target;
      if (!(field instanceof HTMLSelectElement) || !mobile.matches ||
          event.defaultPrevented || event.button !== 0 || field.multiple ||
          field.size > 1 || !field.options.length || field.matches(":disabled") ||
          field.querySelector("optgroup")) return;
      // Cancel the native mouse picker, but open only on a completed tap.
      event.preventDefault();
      if (event.type !== "click" || current?.open) return;
      const dialog = showChoices(field);
      current = dialog;
      dialog.addEventListener("close", () => {
        if (current === dialog) current = undefined;
      });
    }
    function dismiss() {
      current?.close();
    }
    document.addEventListener("mousedown", handle, true);
    document.addEventListener("click", handle, true);
    window.addEventListener("popstate", dismiss);
    window.addEventListener("hashchange", dismiss);
    return () => {
      document.removeEventListener("mousedown", handle, true);
      document.removeEventListener("click", handle, true);
      window.removeEventListener("popstate", dismiss);
      window.removeEventListener("hashchange", dismiss);
      current?.remove();
    };
  }, []);
  return null;
}
