/**
 * <ui-watermark text="Confidential · Ann Lee · 2027-03-09"> (coverage.md): its content with a faint
 * text repeated across it, tilted, on screen and on paper. It is a mark, not a lock: the text is a
 * drawing over the content (no clicks taken, not read out), and anyone with the page can remove it;
 * the server decides who sees what.
 */
export class UiWatermark extends HTMLElement {
  static readonly observedAttributes = ["text"];

  connectedCallback(): void {
    this.classList.add("ui-watermark");
    this.attributeChangedCallback();
  }

  attributeChangedCallback(): void {
    const text = (this.getAttribute("text") ?? "").replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
    // One tile: the text, tilted; currentColor would not reach into a background image, so the CSS
    // colours it through a mask instead.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><text x="120" y="60" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif" font-size="14" transform="rotate(-18 120 60)">${text}</text></svg>`;
    this.style.setProperty("--_mark", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
    this.toggleAttribute("data-ui-empty", !text);
  }
}

if (!customElements.get("ui-watermark")) customElements.define("ui-watermark", UiWatermark);
