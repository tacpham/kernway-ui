// ui-signature: pointer strokes become an SVG data URL in the form, "Clear" empties it (required
// then fails), "Type instead" makes a signature from the keyboard, a value from outside shows as
// an image, read-only stops drawing, and png() gives a PNG.
import "../../src/components/signature/ui-signature.ts";
import type { UiSignature } from "../../src/components/signature/ui-signature.ts";
import { createForm } from "../../src/form/form.ts";
import { signal } from "../../src/core/signal.ts";
import { provide } from "../../src/dom/context.ts";

export const signatureTests: [string, () => Promise<void>][] = [
  [
    "ui-signature: drawn or typed into an SVG value, cleared, shown from outside, read-only, PNG export",
    async () => {
      const form = createForm({ schema: { type: "object", required: ["sig"], properties: { sig: { type: "string", title: "Signature", widget: "signature" } } } as never, value: {} });
      const box = document.createElement("div");
      box.setAttribute("lang", "en-US");
      provide(box, "form", signal(form));
      const sig = document.createElement("ui-signature") as UiSignature;
      sig.setAttribute("path", "/sig");
      box.append(sig);
      document.getElementById("stage")?.append(box);
      try {
        const pad = sig.querySelector<SVGSVGElement>(".ui-signature__pad")!;
        const group = sig.querySelector<HTMLElement>("[role=group]")!;
        if (group.getAttribute("aria-labelledby") !== sig.querySelector("label")?.id || pad.getAttribute("aria-label")?.startsWith("Not signed") !== true) throw new Error("names");
        const [clear, type] = [...sig.querySelectorAll<HTMLButtonElement>(".ui-signature__tools button")].reverse();
        if (!clear!.disabled) throw new Error("clear starts disabled");
        // Draw a stroke.
        const r = pad.getBoundingClientRect();
        const at = (fx: number, fy: number, kind: string): void =>
          void pad.dispatchEvent(new PointerEvent(kind, { bubbles: true, pointerId: 7, button: 0, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy, pointerType: "pen" }));
        at(0.1, 0.5, "pointerdown");
        at(0.3, 0.3, "pointermove");
        at(0.5, 0.6, "pointermove");
        at(0.7, 0.4, "pointerup");
        const v = form.get("/sig") as string;
        if (typeof v !== "string" || !v.startsWith("data:image/svg+xml,") || !sig.svg.includes("<path d=\"M40 75Q")) throw new Error(`drawn: ${String(v).slice(0, 80)} / ${sig.svg.slice(0, 160)}`);
        if (pad.getAttribute("aria-label") !== "Signed" || clear!.disabled) throw new Error("signed state");
        const png = await sig.png(1);
        if (!png || png.type !== "image/png" || png.size < 100) throw new Error("png");
        // Clear: empty again, and required now fails once touched.
        clear!.click();
        form.field("/sig").touch();
        if (form.get("/sig") !== undefined || group.getAttribute("aria-invalid") !== "true") throw new Error("cleared and invalid");
        // Type instead.
        type!.click();
        const input = sig.querySelector<HTMLInputElement>(".ui-signature__typed")!;
        if (input.hidden || document.activeElement !== input || type!.getAttribute("aria-pressed") !== "true") throw new Error("typing mode");
        input.value = "Ann Lee";
        input.dispatchEvent(new Event("input"));
        if (!sig.svg.includes(">Ann Lee</text>") || group.hasAttribute("aria-invalid")) throw new Error(`typed: ${sig.svg}`);
        // A value from outside shows as it is.
        const outside = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 150"><path d="M0 0L9 9"/></svg>');
        form.set("/sig", outside);
        await Promise.resolve();
        if (sig.querySelector("image")?.getAttribute("href") !== outside || input.value !== "") throw new Error("outside value");
        // Read-only: no drawing.
        const ro = createForm({ schema: { type: "object", properties: { sig: { type: "string", widget: "signature", readOnly: true } } } as never, value: { sig: outside } });
        provide(box, "form", signal(ro));
        const sig2 = document.createElement("ui-signature") as UiSignature;
        sig2.setAttribute("path", "/sig");
        box.append(sig2);
        const pad2 = sig2.querySelector<SVGSVGElement>(".ui-signature__pad")!;
        const r2 = pad2.getBoundingClientRect();
        pad2.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 8, clientX: r2.left + 10, clientY: r2.top + 10 }));
        pad2.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 8 }));
        if (ro.get("/sig") !== outside || !pad2.hasAttribute("data-ui-locked")) throw new Error("read-only");
      } finally {
        box.remove();
      }
    },
  ],
];
