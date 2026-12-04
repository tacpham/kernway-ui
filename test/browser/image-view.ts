// ui-image-view and ui-gallery: zoom by buttons, keys and at a point, panning kept inside; the
// carousel by buttons, keys and thumbnails; the viewer goes through the pictures and comes back.
import "../../src/components/image-view/ui-image-view.ts";
import { UiGallery } from "../../src/components/image-view/ui-gallery.ts";
import type { UiImageView } from "../../src/components/image-view/ui-image-view.ts";

const until = async (ok: () => boolean, what: string): Promise<void> => {
  for (let i = 0; i < 150; i++, await new Promise((r) => setTimeout(r, 20))) if (ok()) return;
  throw new Error(`timed out: ${what}`);
};
const key = (target: Element, k: string): void => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
const svg = (w: number, h: number, fill: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/></svg>`)}`;

export const imageViewTests: [string, () => Promise<void>][] = [
  [
    "ui-image-view: fitted, zoomed by buttons, keys and a double click at a point, panned within the edges; ui-gallery: buttons, keys, thumbnails, the viewer and back",
    async () => {
      const stage = document.getElementById("stage")!;
      const view = document.createElement("ui-image-view") as UiImageView;
      view.style.inlineSize = "400px";
      view.setAttribute("src", svg(800, 400, "#c33"));
      view.setAttribute("alt", "Plan");
      const gallery = new UiGallery();
      gallery.style.inlineSize = "320px";
      gallery.setAttribute("label", "Photos");
      gallery.images = ["#c33", "#3c3", "#33c"].map((c, i) => ({ src: svg(400, 300, c), alt: `Photo ${i + 1}` }));
      stage.append(view, gallery);
      try {
        const box = view.querySelector<HTMLElement>(".ui-image-view__box")!;
        const img = view.querySelector("img")!;
        await until(() => img.naturalWidth > 0 && img.style.width === "400px", `fitted: ${img.style.width}`);
        if (box.getAttribute("role") !== "img" || box.getAttribute("aria-label") !== "Plan") throw new Error("the box is the image");
        [...view.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Zoom in")!.click();
        [...view.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Zoom in")!.click();
        if (Math.abs(view.zoom.scale - 2) > 1e-9) throw new Error(`two steps double: ${view.zoom.scale}`);
        if (!view.textContent!.includes("200%")) throw new Error("the zoom shown");
        // Pan far right: stops at the edge (800 wide in 400 → 200).
        for (let i = 0; i < 20; i++) key(box, "ArrowLeft");
        if (!near(view.zoom.x, 200)) throw new Error(`panned to the edge: ${view.zoom.x}`);
        key(box, "0");
        if (!near(view.zoom.scale, 1) || !near(view.zoom.x, 0)) throw new Error("0 resets");
        // A double click at a point keeps it under the pointer.
        const r = box.getBoundingClientRect();
        box.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: r.left + r.width / 2 + 100, clientY: r.top + r.height / 2 }));
        if (Math.abs(view.zoom.scale - 2) > 1e-9 || Math.abs(view.zoom.x + 100) > 1e-6) throw new Error(`zoomed at the point: ${JSON.stringify(view.zoom)}`);
        // The gallery.
        await until(() => gallery.querySelectorAll(".ui-gallery__slide").length === 3, "slides");
        const slide = (n: number): HTMLElement => gallery.querySelectorAll<HTMLElement>(".ui-gallery__slide")[n]!;
        if (gallery.getAttribute("aria-roledescription") !== "carousel" || slide(1).getAttribute("aria-label") !== "2 of 3") throw new Error("carousel names");
        if (!slide(1).inert || slide(0).inert) throw new Error("only the slide shown is live");
        const prev = gallery.querySelector<HTMLButtonElement>("[data-ui-nav=prev]")!;
        if (!prev.disabled) throw new Error("no Previous on the first");
        let told = -1;
        gallery.addEventListener("ui-change", (e) => (told = (e as CustomEvent<{ index: number }>).detail.index));
        gallery.querySelector<HTMLButtonElement>("[data-ui-nav=next]")!.click();
        if (gallery.index !== 1 || told !== 1) throw new Error("Next");
        key(gallery.querySelector(".ui-gallery__thumb")!, "End");
        if ((gallery.index as number) !== 2 || gallery.querySelectorAll(".ui-gallery__thumb")[2]!.getAttribute("aria-current") !== "true") throw new Error("End, the thumbnail marked");
        if (document.activeElement !== gallery.querySelectorAll(".ui-gallery__thumb")[2]) throw new Error("focus follows on the thumbnails");
        (gallery.querySelectorAll<HTMLButtonElement>(".ui-gallery__thumb")[0]!).click();
        if ((gallery.index as number) !== 0) throw new Error("a thumbnail");
        // The viewer: from the first, ArrowRight to the second, Escape back on it.
        slide(0).querySelector("button")!.click();
        const dialog = document.querySelector<HTMLDialogElement>("dialog.ui-image-view__dialog[open]");
        if (!dialog || !dialog.textContent!.includes("1 of 3")) throw new Error("the viewer opens at 1 of 3");
        key(dialog.querySelector(".ui-image-view__box")!, "ArrowRight");
        if (!dialog.textContent!.includes("2 of 3") || (gallery.index as number) !== 1) throw new Error("the viewer goes on, the gallery follows");
        dialog.close();
        await until(() => !document.querySelector("dialog.ui-image-view__dialog"), "closed");
        if (document.activeElement !== slide(1).querySelector("button")) throw new Error("focus on the picture last seen");
      } finally {
        view.remove();
        gallery.remove();
      }
    },
  ],
];
