/**
 * <ui-photo path="/photo">: one picture of a person or a thing, round (components.md 8.2), for a
 * record's side column. The preview shows the picture, else the initials of the field named by
 * `x-ui-options.nameField` (as ui-avatar draws them), else a person's outline. "Choose picture" takes
 * a file (or a paste or a drop); its centre square is drawn at `size` × `size` pixels (default 256)
 * and becomes the value:
 * - `store: "upload"` (default when the data client has uploads): sent like ui-file's (contract 13),
 *   the value is the file's address; the form waits for it;
 * - `store: "data-url"`: the picture itself, as a data: address (small pictures only).
 * "Remove" clears it.
 */
import type { UiCleanup, UiReadonlySignal } from "../../core/signal.ts";
import { effect } from "../../core/signal.ts";
import type { UiDataClient } from "../../data/client.ts";
import type { UiField, UiForm } from "../../form/form.ts";
import { consume } from "../../dom/context.ts";
import { el, UiFieldElement } from "../../dom/field-element.ts";
import { localize, t } from "../../dom/i18n.ts";
import { safeUrl } from "../../dom/safe-url.ts";
import { getAt } from "../../schema/pointer.ts";
import { initials } from "../avatar/initials.ts";
import { uploadFile } from "../file/upload.ts";

interface UiPhotoOptions {
  nameField?: string;
  size?: number;
  store?: "upload" | "data-url";
  quality?: number;
}

export class UiPhoto extends UiFieldElement {
  #box!: HTMLElement;
  #preview!: HTMLElement;
  #choose!: HTMLButtonElement;
  #remove!: HTMLButtonElement;
  #input!: HTMLInputElement;
  #live!: HTMLElement;
  #data: UiReadonlySignal<UiDataClient> | null = null;
  #stopData: UiCleanup = () => {};
  #locked = false;
  #name = "";

  protected get control(): HTMLElement {
    return this.#choose;
  }

  get #options(): UiPhotoOptions {
    return (this.field?.schema?.["x-ui-options"] ?? {}) as UiPhotoOptions;
  }

  protected build(): void {
    this.#preview = el("span", { class: "ui-photo__preview" });
    this.#preview.setAttribute("aria-hidden", "true");
    this.#input = el("input", { type: "file", accept: "image/*", class: "ui-photo__file", hidden: true });
    this.#input.addEventListener("change", () => {
      const file = this.#input.files?.[0];
      this.#input.value = "";
      if (file) void this.#take(file);
    });
    this.#choose = localize(el("button", { type: "button", class: "ui-button ui-photo__choose", id: `${this.id_}-choose` }), "ui.photo.choose", null, this);
    this.#choose.setAttribute("aria-labelledby", `${this.id_}-label ${this.id_}-choose`);
    this.#choose.addEventListener("click", () => this.#input.click());
    this.#remove = localize(el("button", { type: "button", class: "ui-button ui-photo__remove", "data-ui-quiet": "" }), "ui.photo.remove", null, this);
    this.#remove.addEventListener("click", () => {
      this.commit(undefined);
      this.#choose.focus();
    });
    this.#live = el("span", { class: "ui-visually-hidden" });
    this.#live.setAttribute("role", "status");
    this.#box = el("div", { class: "ui-photo__box" }, this.#preview, el("div", { class: "ui-photo__buttons" }, this.#choose, this.#remove), this.#input, this.#live);
    this.#box.addEventListener("dragover", (e) => {
      if (!this.#locked && e.dataTransfer?.types.includes("Files")) e.preventDefault();
    });
    this.#box.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files[0];
      if (this.#locked || !file) return;
      e.preventDefault();
      void this.#take(file);
    });
    this.addEventListener("paste", (e) => {
      const file = e.clipboardData?.files[0];
      if (this.#locked || !file?.type.startsWith("image/")) return;
      e.preventDefault();
      void this.#take(file);
    });
    this.frame(this.#box);
  }

  override connectedCallback(): void {
    this.#stopData = consume<UiDataClient>(this, "data", (d) => (this.#data = d));
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopData();
  }

  protected override bound(form: UiForm, field: UiField): UiCleanup[] {
    // The initials follow the name field.
    return [
      effect(() => {
        const at = this.#options.nameField;
        const v = at ? getAt(form.value.value, at.startsWith("/") ? at : `/${at}`) : undefined;
        this.#name = typeof v === "string" ? v : "";
        this.show(field.value.peek());
      }),
    ];
  }

  protected show(value: unknown): void {
    const src = typeof value === "string" && value ? safeUrl(value, true) : null;
    this.#remove.hidden = !src || this.#locked;
    this.#preview.replaceChildren();
    this.#preview.dataset["uiKind"] = src ? "picture" : this.#name ? "initials" : "none";
    if (src) this.#preview.append(el("img", { class: "ui-photo__img", src, alt: "" }));
    else if (this.#name) this.#preview.textContent = initials(this.#name, this.locale);
  }

  protected lock(locked: boolean): void {
    this.#locked = locked;
    this.#choose.disabled = locked;
    this.show(this.field?.value.peek());
  }

  /** The centre square of `file`, drawn at the size asked for, then stored. */
  async #take(file: File): Promise<void> {
    if (!file.type.startsWith("image/")) return;
    const o = this.#options;
    const size = Math.max(16, Math.min(2048, o.size ?? 256));
    const release = this.form?.hold(this.path);
    this.#live.textContent = t(this.locale, "ui.photo.working");
    try {
      const img = await createImageBitmap(file, { imageOrientation: "from-image" });
      const side = Math.min(img.width, img.height);
      const canvas = el("canvas", { width: size, height: size });
      canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      img.close();
      const type = file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg";
      const data = this.#data?.peek();
      const upload = (o.store ?? (data?.adapter.startUpload ? "upload" : "data-url")) === "upload";
      if (!upload) {
        this.commit(canvas.toDataURL(type, o.quality ?? 0.9));
      } else {
        if (!data) throw new Error("UI1302: no data client above ui-photo");
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), type, o.quality ?? 0.9));
        const ref = await uploadFile(data.adapter, new File([blob], file.name, { type }));
        this.commit(ref.url);
      }
      this.field?.touch();
      this.#live.textContent = t(this.locale, "ui.photo.done");
    } catch {
      this.#live.textContent = t(this.locale, "ui.photo.failed");
      this.errorEl.textContent = t(this.locale, "ui.photo.failed");
    } finally {
      release?.();
    }
  }
}

if (!customElements.get("ui-photo")) customElements.define("ui-photo", UiPhoto);
