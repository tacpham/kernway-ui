/**
 * <ui-file path="/contract">: attach files (components.md 8.1). An object field holds one file, an
 * array field several; each is the server's `UiFileRef` (`{ id, name, url, size, type }`, contract 13).
 * - Choose with the button, drop on the field, or paste. `x-ui-options`: `accept` ("image/*,.pdf"),
 *   `maxSize` (bytes, checked here and again by the server), `maxFiles` (or the array's `maxItems`).
 *   A file outside them is listed with the reason, never sent.
 * - Each file is sent in chunks through the adapter (data/upload.ts), with progress and Cancel; after
 *   a network drop it waits until the page is online, asks the server what it holds and sends the
 *   rest. A failed file has Retry; an upload cut off by a reload resumes (the id is kept in
 *   localStorage). While any file is on its way the form is held (`x-ui-pending`): it cannot be saved.
 * - Subclasses (ui-image) change a file before it goes (`prepare`) and how a row looks (`decorate`).
 */
import type { UiCleanup, UiReadonlySignal } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiFileRef } from "../../data/types.ts";
import { uploadFile } from "./upload.ts";
import { UiProblem } from "../../core/problem.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { consume } from "../../dom/context.ts";
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { errorText, t } from "../../dom/i18n.ts";
import { safeUrl } from "../../dom/safe-url.ts";

export interface UiFileOptions {
  accept?: string;
  maxSize?: number;
  maxFiles?: number;
}

export interface UiFileItem {
  key: number;
  name: string;
  size: number;
  type: string;
  state: "uploading" | "done" | "failed" | "rejected";
  file?: Blob;
  ref?: UiFileRef;
  sent: number;
  message: string;
  stop?: AbortController;
  release?: () => void;
}

/** Whether a file matches an `accept` list ("image/*,.pdf,application/zip"). */
export function accepts(accept: string | undefined, name: string, type: string): boolean {
  if (!accept?.trim()) return true;
  const lower = name.toLowerCase();
  return accept.split(",").map((a) => a.trim().toLowerCase()).some((a) => (a.startsWith(".") ? lower.endsWith(a) : a.endsWith("/*") ? type.startsWith(a.slice(0, -1)) : a === type));
}

/** "1.5 MB" in the locale. */
export function fileSize(bytes: number, locale: string): string {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;
  let i = 0;
  let n = bytes;
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000;
    i++;
  }
  return new Intl.NumberFormat(locale, { style: "unit", unit: units[i], unitDisplay: i ? "short" : "long", maximumFractionDigits: i ? 1 : 0 }).format(n);
}

const isRef = (v: unknown): v is UiFileRef => v !== null && typeof v === "object" && typeof (v as UiFileRef).id === "string";

export class UiFile extends UiFieldElement {
  protected box!: HTMLElement;
  protected list!: HTMLUListElement;
  #input!: HTMLInputElement;
  #choose!: HTMLButtonElement;
  #note!: HTMLElement;
  #live!: HTMLElement;
  protected items: UiFileItem[] = [];
  #nextKey = 1;
  /** The i18n group of the choose button's words (`ui.<noun>.choose`, `.chooseMany`, `.replace`). */
  protected noun = "file";
  #locked = false;
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};

  protected get control(): HTMLElement {
    return this.#choose;
  }

  get #many(): boolean {
    return this.field?.schema?.type === "array";
  }

  protected get options(): UiFileOptions {
    const s = this.field?.schema;
    const o = (s?.["x-ui-options"] ?? {}) as UiFileOptions;
    return { ...o, ...(o.maxFiles === undefined && typeof s?.maxItems === "number" ? { maxFiles: s.maxItems } : {}) };
  }

  protected build(): void {
    this.#input = el("input", { type: "file", hidden: true });
    this.#input.addEventListener("change", () => {
      this.add([...(this.#input.files ?? [])]);
      this.#input.value = "";
    });
    this.#choose = el("button", { class: "ui-button ui-file__choose", type: "button" });
    this.#choose.addEventListener("click", () => this.#input.click());
    this.#note = el("span", { class: "ui-file__note", id: `${this.id_}-note` });
    this.#choose.setAttribute("aria-describedby", `${this.#note.id} ${this.hintEl.id}`);
    this.box = el("div", { class: "ui-file__drop" }, this.#choose, this.#note, this.#input);
    this.list = el("ul", { class: "ui-file__list" });
    this.list.setAttribute("aria-labelledby", this.labelEl.id);
    this.#live = el("span", { class: "ui-visually-hidden" });
    this.#live.setAttribute("role", "status");
    this.labelEl.addEventListener("click", (e) => {
      e.preventDefault();
      this.#choose.focus();
    });
    // Drop and paste anywhere on the field.
    this.addEventListener("dragover", (e) => {
      if (this.#locked || !e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      this.box.dataset["uiDrag"] = "";
    });
    this.addEventListener("dragleave", (e) => {
      if (!this.contains(e.relatedTarget as Node | null)) delete this.box.dataset["uiDrag"];
    });
    this.addEventListener("drop", (e) => {
      delete this.box.dataset["uiDrag"];
      if (this.#locked || !e.dataTransfer?.files.length) return;
      e.preventDefault();
      this.add([...e.dataTransfer.files]);
    });
    this.addEventListener("paste", (e) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (this.#locked || !files.length) return;
      e.preventDefault();
      this.add(files);
    });
    this.append(this.labelEl, this.box, this.list, this.hintEl, this.errorEl, this.#live);
  }

  override connectedCallback(): void {
    this.#stopData = consume<UiDataClient>(this, "data", (d) => (this.#data = d));
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
    for (const item of this.items) this.#stop(item);
  }

  protected override bound(_form: UiForm, _field: UiField): UiCleanup[] {
    const locale = this.locale;
    const { accept, maxSize } = this.options;
    this.#input.multiple = this.#many;
    if (accept) this.#input.accept = accept;
    this.#choose.textContent = t(locale, `ui.${this.noun}.${this.#many ? "chooseMany" : "choose"}`);
    const limits = [maxSize ? t(locale, "ui.file.upTo", { size: fileSize(maxSize, locale) }) : "", accept ?? ""].filter(Boolean).join(" · ");
    this.#note.textContent = t(locale, "ui.file.drop") + (limits ? ` (${limits})` : "");
    return [];
  }

  /** Changes a file before it is sent (ui-image downsizes and turns it); the default keeps it. */
  protected prepare(file: File): Promise<Blob & { name?: string }> {
    return Promise.resolve(file);
  }

  /** Adds to a row (ui-image: a preview). */
  protected decorate(_li: HTMLLIElement, _item: UiFileItem): void {}

  /** Files chosen, dropped or pasted: checked, listed, sent. */
  add(files: File[]): void {
    if (this.#locked || !files.length) return;
    const locale = this.locale;
    const { accept, maxSize, maxFiles } = this.options;
    if (!this.#many) {
      files = files.slice(0, 1);
      for (const item of this.items) this.#stop(item);
      this.items = [];
    }
    for (const file of files) {
      const item: UiFileItem = { key: this.#nextKey++, name: file.name, size: file.size, type: file.type, state: "rejected", file, sent: 0, message: "" };
      const kept = this.items.filter((i) => i.state !== "rejected").length;
      if (!accepts(accept, file.name, file.type)) item.message = t(locale, "ui.file.wrongType");
      else if (maxSize !== undefined && file.size > maxSize) item.message = t(locale, "ui.file.tooLarge", { size: fileSize(maxSize, locale) });
      else if (this.#many && maxFiles !== undefined && kept >= maxFiles) item.message = t(locale, "ui.file.tooMany", { count: maxFiles });
      else item.state = "uploading";
      this.items.push(item);
      if (item.state === "uploading") void this.#send(item);
    }
    this.field?.touch();
    this.#draw();
    if (!this.#many) this.#commit();
  }

  async #send(item: UiFileItem): Promise<void> {
    const locale = this.locale;
    const data = this.#data?.peek();
    item.state = "uploading";
    item.sent = 0;
    item.message = "";
    item.stop = new AbortController();
    if (!item.release && this.form) item.release = this.form.hold(this.path);
    this.#draw();
    try {
      if (!data) throw new Error("UI1302: no data client above ui-file");
      const blob = await this.prepare(item.file as File);
      const signal = item.stop.signal;
      item.size = blob.size;
      const online = (): Promise<void> =>
        navigator.onLine ? Promise.resolve() : new Promise((resolve) => addEventListener("online", () => resolve(), { once: true, signal }));
      let store: Storage | undefined;
      try {
        store = localStorage;
      } catch {
        store = undefined;
      }
      const source = item.file as File;
      const file = blob instanceof File ? blob : new File([blob], item.name, { type: blob.type || item.type, lastModified: source.lastModified });
      const ref = await uploadFile(data.adapter, file, {
        signal,
        online,
        ...(store ? { store } : {}),
        onProgress: (sent) => {
          item.sent = sent;
          this.#progress(item);
        },
      });
      item.ref = ref;
      item.state = "done";
      this.#live.textContent = t(locale, "ui.file.done", { name: item.name });
    } catch (e) {
      if (item.stop?.signal.aborted) return;
      // `prepare` gave up (the person closed the editor): the file is dropped.
      if (e instanceof DOMException && e.name === "AbortError") return this.#remove(item);
      item.state = "failed";
      const first = e instanceof UiProblem ? e.errors[0] : undefined;
      item.message = first ? errorText(locale, first) : t(locale, "ui.file.failed");
      this.#live.textContent = `${item.name}: ${item.message}`;
    } finally {
      if (item.state !== "uploading") this.#settle(item);
    }
  }

  #stop(item: UiFileItem): void {
    item.stop?.abort(new Error("cancelled"));
    this.#settle(item);
  }

  #settle(item: UiFileItem): void {
    item.release?.();
    delete item.release;
    this.#draw();
    this.#commit();
  }

  #remove(item: UiFileItem): void {
    this.#stop(item);
    this.items = this.items.filter((i) => i !== item);
    this.#draw();
    this.#commit();
    this.#choose.focus();
  }

  #commit(): void {
    const refs = this.items.filter((i) => i.state === "done").map((i) => i.ref!);
    const value = this.#many ? (refs.length ? refs : undefined) : refs[0];
    const now = this.field?.value.peek();
    const same = this.#many ? JSON.stringify(now ?? null) === JSON.stringify(value ?? null) : (isRef(now) ? now.id : undefined) === (value as UiFileRef | undefined)?.id;
    if (!same) this.commit(value);
  }

  #progress(item: UiFileItem): void {
    const bar = this.list.querySelector<HTMLProgressElement>(`[data-ui-key="${item.key}"] progress`);
    if (bar) bar.value = item.size ? item.sent / item.size : 0;
  }

  #draw(): void {
    const locale = this.locale;
    const rows = this.items.map((item) => {
      const url = item.state === "done" && item.ref?.url ? safeUrl(item.ref.url) : null;
      const name: HTMLElement = url ? el("a", { class: "ui-file__name", href: url, target: "_blank", rel: "noopener" }, item.name) : el("span", { class: "ui-file__name" }, item.name);
      const li = el("li", { class: "ui-list-item ui-file__item", "data-ui-key": String(item.key), "data-ui-state": item.state }, name, el("span", { class: "ui-file__size" }, fileSize(item.size, locale)));
      if (item.state === "uploading") {
        const bar = el("progress", { class: "ui-file__progress", max: 1, value: item.size ? item.sent / item.size : 0 });
        bar.setAttribute("aria-label", t(locale, "ui.file.sending", { name: item.name }));
        li.append(bar);
      }
      if (item.message) {
        const msg = el("span", { class: "ui-file__message" }, item.message);
        li.setAttribute("aria-invalid", "true");
        li.append(msg);
      }
      const button = (key: string, run: () => void): HTMLButtonElement => {
        const b = el("button", { class: "ui-button ui-file__action", type: "button", "data-ui-quiet": "", "data-ui-size": "small" }, t(locale, `ui.file.${key}`));
        b.setAttribute("aria-label", `${t(locale, `ui.file.${key}`)} ${item.name}`);
        b.disabled = this.#locked;
        b.addEventListener("click", run);
        return b;
      };
      if (item.state === "failed") li.append(button("retry", () => void this.#send(item)));
      li.append(button(item.state === "uploading" ? "cancel" : "remove", () => this.#remove(item)));
      this.decorate(li, item);
      return li;
    });
    this.list.replaceChildren(...rows);
    this.list.hidden = rows.length === 0;
    const full = !this.#many && this.items.some((i) => i.state !== "rejected");
    this.#choose.textContent = t(locale, `ui.${this.noun}.${full ? "replace" : this.#many ? "chooseMany" : "choose"}`);
  }

  protected show(value: unknown): void {
    // The value's files as done rows; files still on their way, failed or rejected stay listed.
    const refs = (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).filter(isRef);
    const done = this.items.filter((i) => i.state === "done");
    if (done.length === refs.length && done.every((i, n) => i.ref!.id === refs[n]!.id)) return;
    const others = this.items.filter((i) => i.state !== "done");
    this.items = [...refs.map((ref): UiFileItem => ({ key: this.#nextKey++, name: ref.name, size: ref.size, type: ref.type ?? "", state: "done", ref, sent: ref.size, message: "" })), ...others];
    this.#draw();
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#choose.disabled = locked;
    this.#draw();
  }
}

if (!customElements.get("ui-file")) customElements.define("ui-file", UiFile);
