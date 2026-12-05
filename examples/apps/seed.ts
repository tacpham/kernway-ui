// The reference apps' starting records: made by rules, so every run starts the same.
import type { UiRecord } from "../../src/data/types.ts";

const FIRST = ["Ann", "Ben", "Cara", "Dan", "Eva", "Finn", "Gail", "Hugo", "Iris", "Jack", "Kim", "Leo"];
const LAST = ["Lee", "Moore", "Park", "Reed", "Shaw", "Young"];
const CITIES = ["Springfield", "Riverton", "Lakewood", "Hillview"];
const ITEMS: [string, string, number][] = [
  ["Hammer", "tools", 18.5], ["Screwdriver set", "tools", 24], ["Tape measure", "tools", 9.9], ["Cordless drill", "tools", 129],
  ["Garden hose", "garden", 32], ["Pruning shears", "garden", 21.5], ["Watering can", "garden", 12], ["Rake", "garden", 17],
  ["Chef knife", "kitchen", 45], ["Cutting board", "kitchen", 19], ["Mixing bowls", "kitchen", 27.5], ["Kettle", "kitchen", 38],
  ["Desk lamp", "office", 34], ["Stapler", "office", 8.5], ["Notebook pack", "office", 11], ["Monitor stand", "office", 49],
];
const name = (n: number): string => `${FIRST[(n * 7) % FIRST.length]} ${LAST[n % LAST.length]}`;
const day = (n: number): string => new Date(Date.UTC(2026, 9, 1 + n)).toISOString().slice(0, 10);

export function seed(now = Date.now()): Record<string, UiRecord[]> {
  const contacts = Array.from({ length: 24 }, (_, i) => {
    const n = i + 1;
    const company = n % 4 === 0;
    const label = company ? `${LAST[n % LAST.length]} Supplies` : name(n);
    return {
      id: n, version: 1, code: `C-${String(n).padStart(3, "0")}`, name: label, kind: company ? "company" : "person",
      ...(company ? { taxId: String(100000000 + n * 7919).slice(0, 9) } : {}),
      email: `${label.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`, city: CITIES[n % CITIES.length]!,
    };
  });
  const products = ITEMS.map(([label, category, price], i) => ({
    id: i + 1, version: 1, sku: `${category.slice(0, 3).toUpperCase()}-${String(i + 101)}`, name: label, category, price,
    stock: (i * 37) % 120, status: i % 7 === 6 ? "archived" : "active",
  }));
  const departments = ["Sales", "Warehouse", "Office"].map((label, i) => ({ id: i + 1, version: 1, name: label }));
  const employees = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, version: 1, name: name(i + 30), email: `staff${i + 1}@example.com`, departmentId: (i % 3) + 1,
    ...(i >= 3 ? { managerId: (i % 3) + 1 } : {}), title: i < 3 ? "Lead" : "Associate", startDate: day(i * 20 - 400),
    homeAddress: `${i + 10} Oak Street, ${CITIES[i % CITIES.length]}`, workAddress: `1 Market Square, ${CITIES[0]}`,
    grade: ["A", "B", "C"][i % 3]!, salary: 42000 + i * 1500, bonus: (i % 4) * 2.5,
  }));
  const orders = Array.from({ length: 18 }, (_, i) => {
    const lines = Array.from({ length: (i % 3) + 1 }, (_, j) => {
      const p = products[(i * 5 + j * 3) % products.length]!;
      const qty = ((i + j) % 4) + 1;
      const discount = j === 1 ? 10 : 0;
      return { productId: p.id, qty, price: p.price, discount, total: Math.round(qty * p.price * (100 - discount)) / 100 };
    });
    return {
      id: i + 1, version: 1, number: `SO-${String(1001 + i)}`, date: day(i * 2), customerId: (i % 24) + 1,
      status: ["draft", "confirmed", "shipped"][i % 3]!, lines, total: lines.reduce((n, l) => n + l.total, 0),
    };
  });
  // Region → district → area (R8): 3 regions, 3 districts each, 4 areas each.
  const regions = ["North", "Central", "South"].map((label, i) => ({ id: i + 1, version: 1, name: `${label} Region` }));
  const districts = regions.flatMap((r) => [1, 2, 3].map((n) => ({ id: (r.id - 1) * 3 + n, version: 1, name: `${r.name.split(" ")[0]} District ${n}`, regionId: r.id })));
  const areas = districts.flatMap((d) => [1, 2, 3, 4].map((n) => ({ id: (d.id - 1) * 4 + n, version: 1, name: `${d.name} Area ${String.fromCharCode(64 + n)}`, districtId: d.id })));
  const addresses = Array.from({ length: 8 }, (_, i) => {
    const area = areas[(i * 7) % areas.length]!;
    const district = districts[area.districtId - 1]!;
    return { id: i + 1, version: 1, name: `${["Main", "Warehouse", "Shop", "Depot"][i % 4]} ${Math.floor(i / 4) + 1}`, regionId: district.regionId, districtId: district.id, areaId: area.id, street: `${i * 3 + 2} Harbor Road` };
  });
  const settings = [{ id: 1, version: 1, companyName: "Example Trading", email: "office@example.com", currency: "USD", timezone: "America/New_York", weekStart: "monday", orderPrefix: "SO-", lowStock: 10, confirmLarge: false }];
  // R9: a sale every 3 hours over the last 90 days before today (UTC), some near midnight UTC, so
  // the days they count on move with the time zone. Relative to now, so the period presets find them.
  const midnight = Math.floor(now / 86_400_000) * 86_400_000;
  const channels = ["store", "online", "phone"];
  const sales = Array.from({ length: 720 }, (_, i) => ({
    id: i + 1, version: 1, number: `S-${String(5000 + i)}`,
    at: new Date(midnight - (i + 1) * 3 * 3_600_000 + ((i * 37) % 170) * 60_000).toISOString(),
    channel: channels[(i * 7) % 3]!, customer: name(i), amount: Math.round((12 + ((i * 53) % 240) + (i % 5) * 0.75) * 100) / 100,
  }));
  return { contacts, products, departments, employees, orders, settings, regions, districts, areas, addresses, sales };
}
