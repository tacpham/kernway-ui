// Touch targets: data-ui-input="touch" raises controls to --ui-touch-target, which an app can set.
const equal = (actual: unknown, expected: unknown, what: string): void => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
};

export const touchTests: [string, () => Promise<void>][] = [
  [
    "data-ui-input=\"touch\" makes controls at least --ui-touch-target tall",
    async () => {
      const region = document.createElement("div");
      region.dataset["uiDensity"] = "compact";
      const probe = document.createElement("div");
      probe.style.blockSize = "var(--ui-control-height)";
      region.append(probe);
      document.getElementById("stage")?.append(region);
      try {
        const px = () => Math.round(probe.getBoundingClientRect().height);
        const fine = matchMedia("(pointer: coarse)").matches ? 44 : px();
        region.dataset["uiInput"] = "touch";
        equal(px(), Math.max(44, fine), "44px by default");
        region.style.setProperty("--ui-touch-target", "3rem");
        equal(px(), 48, "48px once the app sets 3rem");
      } finally {
        region.remove();
      }
    },
  ],
];
