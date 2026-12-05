// R6 Quick sale: a screen written by hand (roadmap F5), no schema. The page lays out what it wants
// (a product grid, a cart, payment) and keeps its state in a form of its own (`createForm` with its
// own `validate`), given to the widgets inside through `<ui-context>.form`: `<ui-number>` and
// `<ui-money>` bind to it, show its errors and mark it dirty like in a generated form. The sale is
// saved as an order through the same data client, so the server checks it with the orders schema.
import { computed, createForm, effect, signal } from "kernway-ui";
import { addMessages, el, onLocaleChange, t } from "kernway-ui/dom";

addMessages("en", {
  "app.sale.title": "Quick sale",
  "app.sale.search": "Find a product",
  "app.sale.cart": "Cart",
  "app.sale.emptyCart": "Tap a product to add it.",
  "app.sale.qty": "Quantity of {name}",
  "app.sale.remove": "Remove {name}",
  "app.sale.customer": "Customer",
  "app.sale.payment": "Payment",
  "app.sale.cash": "Cash",
  "app.sale.card": "Card",
  "app.sale.paid": "Paid",
  "app.sale.total": "Total",
  "app.sale.change": "Change",
  "app.sale.charge": "Charge {total}",
  "app.sale.saved": "Order {number} saved.",
  "app.sale.failed": "Not saved: {reason}",
  "app.sale.empty": "Add at least one product.",
  "app.sale.short": "Less than the total.",
});

const round = (n) => Math.round(n * 100) / 100;
/** A widget bound to the form at `path` (path and label are attributes). */
const widget = (tag, path, label = "") => {
  const w = document.createElement(tag);
  w.setAttribute("path", path);
  if (label) w.setAttribute("label", label);
  return w;
};

/** Draws the screen into `host`; `data` is the app's data client. */
export default async function quickSale(host, { data }) {
  const lang = () => document.documentElement.lang || "en";
  const money = (n) => new Intl.NumberFormat(lang(), { style: "currency", currency: "USD" }).format(n);
  const [products, contacts] = await Promise.all([
    data.list("products", { filter: { status: "active" }, sort: "name", size: 100 }),
    data.list("contacts", { sort: "name", size: 100 }),
  ]);
  const byId = new Map(products.items.map((p) => [p.id, p]));
  const empty = () => ({ customerId: contacts.items[0]?.id, payment: "cash", lines: [] });

  // The page's own rules: what a schema would say, written as code.
  const form = createForm({
    value: empty(),
    validate: (d) => {
      const errors = [];
      if (!d.lines?.length) errors.push({ path: "/lines", code: "app.sale.empty" });
      d.lines?.forEach((l, i) => {
        if (!Number.isInteger(l.qty) || l.qty < 1) errors.push({ path: `/lines/${i}/qty`, code: "minimum", params: { minimum: 1 } });
      });
      if (d.payment === "cash" && !(d.paid >= total.peek())) errors.push({ path: "/paid", code: "app.sale.short" });
      return errors;
    },
  });
  // Bumped on a change of language: what the screen writes itself follows.
  const language = signal(0);
  const total = computed(() => round((form.value.value.lines ?? []).reduce((n, l) => n + (Number(l.qty) || 0) * l.price, 0)));

  const ctx = el("ui-context", {});
  ctx.form = form;
  const title = el("h2", { class: "sale__title" });
  const search = el("input", { type: "search", class: "sale__search" });
  const grid = el("div", { class: "sale__grid" });
  const cartTitle = el("h3", { class: "sale__subtitle" });
  const lines = el("ul", { class: "sale__lines" });
  const linesError = el("p", { class: "sale__error", id: "sale-lines-error" });
  const customerLabel = el("label", { class: "sale__label", htmlFor: "sale-customer" });
  const customer = el("select", { id: "sale-customer", class: "sale__select" }, ...contacts.items.map((c) => el("option", { value: String(c.id) }, c.name)));
  const paymentLegend = el("legend", { class: "sale__label" });
  const payButtons = ["cash", "card"].map((p) => el("button", { type: "button", class: "ui-button sale__pay", value: p }));
  const paid = widget("ui-money", "/paid");
  const totals = el("dl", { class: "sale__totals" });
  const charge = el("button", { type: "button", class: "ui-button sale__charge" });
  charge.dataset.uiPrimary = "";
  const status = el("p", { class: "sale__status", role: "status" });

  host.replaceChildren(
    el("div", { class: "sale" },
      el("section", { class: "sale__products" }, title, search, grid),
      el("section", { class: "sale__cart" },
        cartTitle, lines, linesError,
        el("div", { class: "sale__row" }, customerLabel, customer),
        el("fieldset", { class: "sale__payment" }, paymentLegend, ...payButtons),
        paid, totals, charge, status)),
  );
  host.append(ctx);
  ctx.append(host.firstElementChild);

  // The product grid: a button per product, narrowed by the search.
  const drawGrid = () => {
    const q = search.value.trim().toLowerCase();
    grid.replaceChildren(...products.items.filter((p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).map((p) => {
      const b = el("button", { type: "button", class: "sale__product" }, el("span", { class: "sale__name" }, p.name), el("span", { class: "sale__price" }, money(p.price)));
      b.addEventListener("click", () => add(p));
      return b;
    }));
  };
  search.addEventListener("input", drawGrid);
  const add = (p) => {
    const now = form.value.peek().lines ?? [];
    const at = now.findIndex((l) => l.productId === p.id);
    if (at >= 0) form.set(`/lines/${at}/qty`, (Number(now[at].qty) || 0) + 1);
    else form.set("/lines", [...now, { productId: p.id, qty: 1, price: p.price }]);
    status.textContent = "";
  };

  // The cart: drawn again when its products change; a quantity is a ui-number bound to the form.
  let drawn = "";
  const drawLines = () => {
    const now = form.value.value.lines ?? [];
    const key = now.map((l) => l.productId).join() + lang();
    if (key === drawn) return;
    drawn = key;
    lines.replaceChildren(...now.map((l, i) => {
      const name = byId.get(l.productId)?.name ?? String(l.productId);
      const remove = el("button", { type: "button", class: "ui-button sale__remove", ariaLabel: t(lang(), "app.sale.remove", { name }) }, "×");
      remove.addEventListener("click", () => form.set("/lines", (form.value.peek().lines ?? []).filter((_, k) => k !== i)));
      const qty = widget("ui-number", `/lines/${i}/qty`, t(lang(), "app.sale.qty", { name }));
      return el("li", { class: "sale__line" }, el("span", { class: "sale__name" }, name), qty, el("span", { class: "sale__price", "data-line": String(i) }), remove);
    }));
    if (!now.length) lines.append(el("li", { class: "sale__hint" }, t(lang(), "app.sale.emptyCart")));
  };

  const texts = () => {
    title.textContent = t(lang(), "app.sale.title");
    search.placeholder = t(lang(), "app.sale.search");
    search.setAttribute("aria-label", t(lang(), "app.sale.search"));
    cartTitle.textContent = t(lang(), "app.sale.cart");
    customerLabel.textContent = t(lang(), "app.sale.customer");
    paymentLegend.textContent = t(lang(), "app.sale.payment");
    for (const b of payButtons) b.textContent = t(lang(), `app.sale.${b.value}`);
    paid.setAttribute("label", t(lang(), "app.sale.paid"));
    drawn = "";
    drawGrid();
    drawLines();
    language.value++;
  };
  const stops = [
    onLocaleChange(texts),
    effect(drawLines),
    effect(() => {
      language.value;
      const d = form.value.value;
      const sum = total.value;
      for (const b of payButtons) b.setAttribute("aria-pressed", String(d.payment === b.value));
      paid.hidden = d.payment !== "cash";
      customer.value = String(d.customerId ?? "");
      for (const span of lines.querySelectorAll("[data-line]")) {
        const l = d.lines?.[Number(span.dataset.line)];
        span.textContent = l ? money(round((Number(l.qty) || 0) * l.price)) : "";
      }
      const change = d.payment === "cash" && d.paid >= sum ? round(d.paid - sum) : null;
      totals.replaceChildren(
        el("dt", {}, t(lang(), "app.sale.total")), el("dd", {}, money(sum)),
        ...(change === null ? [] : [el("dt", {}, t(lang(), "app.sale.change")), el("dd", {}, money(change))]),
      );
      charge.textContent = t(lang(), "app.sale.charge", { total: money(sum) });
      charge.setAttribute("aria-disabled", String(!form.canSave.value || form.submitting.value));
      const error = form.errors.value.find((e) => e.path === "/lines");
      linesError.textContent = error && form.field("/lines").touched.value ? t(lang(), error.code) : "";
    }),
  ];
  texts();
  host.addEventListener("ui-screen-stop", () => stops.forEach((s) => s()), { once: true });

  customer.addEventListener("change", () => form.set("/customerId", Number(customer.value)));
  for (const b of payButtons) b.addEventListener("click", () => form.set("/payment", b.value));

  charge.addEventListener("click", async () => {
    if (charge.getAttribute("aria-disabled") === "true" && form.canSave.peek()) return;
    const count = (await data.list("orders", { size: 1 })).total ?? 0;
    const sale = await form.submit((d) =>
      data.save("orders", {
        number: `SO-${String(1001 + count).padStart(4, "0")}`,
        date: new Date().toISOString().slice(0, 10),
        customerId: d.customerId,
        status: "confirmed",
        note: d.payment === "cash" ? `Cash ${money(d.paid)}` : "Card",
        lines: d.lines.map((l) => ({ productId: l.productId, qty: l.qty, price: l.price, discount: 0 })),
      }),
    );
    if (sale.ok) {
      form.reset(empty());
      status.textContent = t(lang(), "app.sale.saved", { number: sale.result.number });
    } else {
      status.textContent = sale.errors?.length ? "" : t(lang(), "app.sale.failed", { reason: String(sale.error ?? "") });
      linesError.textContent = form.errors.peek().some((e) => e.path === "/lines") ? t(lang(), "app.sale.empty") : "";
    }
  });
}
