/**
 * <ui-image path="/photo">: attach images (components.md 4.7): ui-file with a preview in each row and
 * an editor before sending. The editor (a modal dialog) turns the picture by quarters and crops it:
 * a frame dragged by pointer (its corner resizes it), or moved by the arrow keys (Shift resizes);
 * `x-ui-options.aspect` ("1:1", "16:9") keeps its shape. Then the picture is drawn at most
 * `maxWidth` × `maxHeight` (default 2048) and sent as JPEG (`quality`, default 0.85), or PNG / WebP
 * when it was one (they may be transparent), or as `format` says. `edit: false` skips the editor;
 * closing it drops the file. The orientation a camera wrote (EXIF) is applied first.
 */
import { el } from "../../dom/field-element.ts";
import { t } from "../../dom/i18n.ts";
import { UiFile, type UiFileItem, type UiFileOptions } from "../file/ui-file.ts";
import { aspectOf, centreCrop, cropPixels, fitSize, moveCrop, outputType, resizeCrop, turnedSize, type UiCrop } from "./image-model.ts";

export interface UiImageOptions extends UiFileOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  format?: string;
  aspect?: string;
  edit?: boolean;
}

/** The picture turned by `quarter` × 90° clockwise, drawn on a canvas at `scale`. */
function turned(img: ImageBitmap, quarter: number, scale = 1): HTMLCanvasElement {
  const size = turnedSize(img.width, img.height, quarter);
  const c = el("canvas", { width: Math.max(1, Math.round(size.w * scale)), height: Math.max(1, Math.round(size.h * scale)) });
  const g = c.getContext("2d")!;
  g.translate(c.width / 2, c.height / 2);
  g.rotate((quarter * Math.PI) / 2);
  const w = img.width * scale;
  const h = img.height * scale;
  g.drawImage(img, -w / 2, -h / 2, w, h);
  return c;
}

export class UiImage extends UiFile {
  #urls = new Map<number, string>();
  protected override noun = "image";

  protected override get options(): UiImageOptions {
    return { accept: "image/*", ...super.options };
  }

  protected override async prepare(file: File): Promise<Blob & { name?: string }> {
    if (!file.type.startsWith("image/")) return file;
    const o = this.options;
    const img = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      let quarter = 0;
      let crop: UiCrop = centreCrop(img.width, img.height, aspectOf(o.aspect));
      if (o.edit !== false) {
        const done = await this.#edit(img, aspectOf(o.aspect), file.name);
        if (!done) throw new DOMException("closed", "AbortError");
        ({ quarter, crop } = done);
      }
      const full = turned(img, quarter);
      const px = cropPixels(crop, full.width, full.height);
      const size = fitSize(px.w, px.h, o.maxWidth ?? 2048, o.maxHeight ?? 2048);
      const out = el("canvas", { width: size.w, height: size.h });
      out.getContext("2d")!.drawImage(full, px.x, px.y, px.w, px.h, 0, 0, size.w, size.h);
      const type = outputType(file.type, o.format);
      const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, type, o.quality ?? 0.85));
      if (!blob) throw new Error("UI1303: the image could not be encoded");
      const ext = type.split("/")[1] === "jpeg" ? "jpg" : type.split("/")[1];
      return new File([blob], file.name.replace(/(\.[^.]*)?$/, `.${ext}`), { type, lastModified: file.lastModified });
    } finally {
      img.close();
    }
  }

  /** The editor: resolves with the turn and the crop, or null when closed. */
  #edit(img: ImageBitmap, aspect: number | null, name: string): Promise<{ quarter: number; crop: UiCrop } | null> {
    const locale = this.locale;
    let quarter = 0;
    let crop = centreCrop(img.width, img.height, aspect);
    const dialog = el("dialog", { class: "ui-surface ui-image__editor" });
    const title = el("h2", { class: "ui-image__title", id: `${this.id_}-edit` }, `${t(locale, "ui.image.edit")}: ${name}`);
    dialog.setAttribute("aria-labelledby", title.id);
    const stage = el("div", { class: "ui-image__stage" });
    const frame = el("div", { class: "ui-image__crop", tabIndex: 0 });
    const help = el("p", { class: "ui-image__help", id: `${this.id_}-help` }, t(locale, "ui.image.cropHelp"));
    frame.setAttribute("role", "group");
    frame.setAttribute("aria-label", t(locale, "ui.image.crop"));
    frame.setAttribute("aria-describedby", help.id);
    const handle = el("span", { class: "ui-image__handle" });
    frame.append(handle);
    let preview: HTMLCanvasElement | null = null;
    const size = (): { w: number; h: number } => turnedSize(img.width, img.height, quarter);
    const place = (): void => {
      Object.assign(frame.style, { left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` });
      const px = cropPixels(crop, size().w, size().h);
      frame.setAttribute("aria-valuetext", `${px.w} × ${px.h}`);
      frame.title = `${px.w} × ${px.h}`;
    };
    const paint = (): void => {
      const s = size();
      preview?.remove();
      preview = turned(img, quarter, Math.min(1, 1024 / Math.max(s.w, s.h)));
      preview.className = "ui-image__canvas";
      stage.prepend(preview);
      place();
    };
    const button = (key: string, run: () => void, primary = false): HTMLButtonElement => {
      const b = el("button", { class: "ui-button", type: "button" }, t(locale, `ui.image.${key}`));
      if (primary) b.dataset["uiPrimary"] = "";
      b.addEventListener("click", run);
      return b;
    };
    const turn = (by: number): void => {
      quarter = (quarter + by + 4) % 4;
      crop = centreCrop(size().w, size().h, aspect);
      paint();
    };
    // Pointer: drag the frame, or its corner to resize.
    frame.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      frame.focus();
      frame.setPointerCapture(e.pointerId);
      const box = stage.getBoundingClientRect();
      const start = { x: e.clientX, y: e.clientY, crop };
      const resizing = e.target === handle;
      const move = (m: PointerEvent): void => {
        const dx = (m.clientX - start.x) / box.width;
        const dy = (m.clientY - start.y) / box.height;
        crop = resizing ? resizeCrop(start.crop, dx, dy, size().w, size().h, aspect) : moveCrop(start.crop, dx, dy);
        place();
      };
      const up = (): void => {
        frame.removeEventListener("pointermove", move);
        frame.removeEventListener("pointerup", up);
        frame.removeEventListener("pointercancel", up);
      };
      frame.addEventListener("pointermove", move);
      frame.addEventListener("pointerup", up);
      frame.addEventListener("pointercancel", up);
    });
    frame.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      const step = 0.02;
      crop = e.shiftKey ? resizeCrop(crop, d[0]! * step, d[1]! * step, size().w, size().h, aspect) : moveCrop(crop, d[0]! * step, d[1]! * step);
      place();
    });
    stage.append(frame);
    return new Promise((resolve) => {
      const close = (result: { quarter: number; crop: UiCrop } | null): void => {
        dialog.close();
        dialog.remove();
        resolve(result);
      };
      dialog.addEventListener("cancel", (e) => {
        e.preventDefault();
        close(null);
      });
      const tools = el("div", { class: "ui-image__tools" }, button("turnLeft", () => turn(-1)), button("turnRight", () => turn(1)));
      const actions = el("div", { class: "ui-image__actions" }, button("cancel", () => close(null)), button("use", () => close({ quarter, crop }), true));
      dialog.append(title, stage, help, tools, actions);
      this.append(dialog);
      paint();
      dialog.showModal();
      frame.focus();
    });
  }

  protected override decorate(li: HTMLLIElement, item: UiFileItem): void {
    const url = item.ref?.url ?? (item.file && item.type.startsWith("image/") ? (this.#urls.get(item.key) ?? this.#keep(item)) : undefined);
    if (!url || item.state === "rejected") return;
    const img = el("img", { class: "ui-image__thumb", src: url, alt: "", loading: "lazy", decoding: "async" });
    li.prepend(img);
  }

  #keep(item: UiFileItem): string {
    const url = URL.createObjectURL(item.file!);
    this.#urls.set(item.key, url);
    return url;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const url of this.#urls.values()) URL.revokeObjectURL(url);
    this.#urls.clear();
  }
}

if (!customElements.get("ui-image")) customElements.define("ui-image", UiImage);
