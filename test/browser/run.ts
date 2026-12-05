// Browser tests: code that needs a real DOM (node --test has none). Served by the dev server at
// /test/; flows/browser-tests.flow.yaml opens it in Chrome through Reins and reads the summary.
// Each test is an async function that throws on failure; they run one after another.
import { customWidgetTests } from "./custom-widget.ts";
import { navMenuTests } from "./nav-menu.ts";
import { screenTests } from "./screen.ts";
import { tableColumnTests } from "./table-columns.ts";
import { tableExpandTests } from "./table-expand.ts";
import { tableExportJobTests } from "./table-export-job.ts";
import { tablePrintTests } from "./table-print.ts";
import { importTests } from "./import.ts";
import { treeTests } from "./tree.ts";
import { transferTests } from "./transfer.ts";
import { calendarTests } from "./calendar.ts";
import { fileTests } from "./files.ts";
import { imageViewTests } from "./image-view.ts";
import { shapedTests } from "./shaped.ts";
import { pickedTests } from "./picked.ts";
import { layoutExtraTests } from "./layout-extra.ts";
import { playgroundTests } from "./playground.ts";
import { chartTests } from "./charts.ts";
import { recurrenceTests } from "./recurrence.ts";
import { schedulerTests } from "./scheduler.ts";
import { kanbanTests } from "./kanban.ts";
import { richTextTests } from "./rich-text.ts";
import { tableWhereTests } from "./table-where.ts";
import { tableEditTests } from "./table-edit.ts";
import { tableGroupTests } from "./table-group.ts";
import { pivotTests } from "./pivot.ts";
import { codeTests } from "./codes.ts";
import { signatureTests } from "./signature.ts";
import { cameraTests } from "./camera.ts";
import { mentionTests } from "./mention.ts";
import { paletteTests } from "./palette.ts";
import { liveTests } from "./live.ts";
import { devtoolsTests } from "./devtools.ts";
import { ganttTests } from "./gantt.ts";
import { tourTests } from "./tour.ts";
import { shellTests } from "./shell.ts";
import { dashboardTests } from "./dashboard.ts";
import { designerTests } from "./designer.ts";
import { partsTests } from "./parts.ts";
import { pageOptionTests } from "./page-options.ts";
import { datePickerTests } from "./date-picker.ts";
import { recordScreenTests } from "./record-screen.ts";
import { recordExtrasTests } from "./record-extras.ts";
import { referenceMapTests } from "./reference-map.ts";
import { localeTests } from "./locale-switch.ts";
import { contextTests } from "./context.ts";
import { overlayTests } from "./overlays.ts";
import { reportTests } from "./report.ts";
import { bulkTests } from "./bulk.ts";
import { tableSelectionTests } from "./table-selection.ts";
import { tableTotalsTests } from "./table-totals.ts";
import { tableSizeTests } from "./table-size.ts";
import { tableVirtualTests } from "./table-virtual.ts";
import { touchTests } from "./touch.ts";

type Case = [name: string, fn: () => Promise<void>];
const cases: Case[] = [...screenTests, ...navMenuTests, ...customWidgetTests, ...touchTests, ...tableSizeTests, ...tableVirtualTests, ...tableColumnTests, ...tableExpandTests, ...tableTotalsTests, ...tableSelectionTests, ...tableExportJobTests, ...tablePrintTests, ...importTests, ...treeTests, ...transferTests, ...calendarTests, ...fileTests, ...imageViewTests, ...shapedTests, ...pickedTests, ...layoutExtraTests, ...playgroundTests, ...chartTests, ...recurrenceTests, ...schedulerTests, ...kanbanTests, ...richTextTests, ...tableWhereTests, ...tableEditTests, ...tableGroupTests, ...pivotTests, ...codeTests, ...signatureTests, ...cameraTests, ...mentionTests, ...paletteTests, ...liveTests, ...devtoolsTests, ...ganttTests, ...tourTests, ...shellTests, ...dashboardTests, ...designerTests, ...partsTests, ...pageOptionTests, ...datePickerTests, ...recordScreenTests, ...recordExtrasTests, ...referenceMapTests, ...localeTests, ...contextTests, ...bulkTests, ...overlayTests, ...reportTests];

// `?only=text`: the tests whose name contains it.
const only = new URLSearchParams(location.search).get("only");
if (only) cases.splice(0, cases.length, ...cases.filter(([name]) => name.includes(only)));
const results = document.getElementById("results") as HTMLElement;
const summary = document.getElementById("summary") as HTMLElement;
let failed = 0;
for (const [name, fn] of cases) {
  const li = document.createElement("li");
  try {
    await fn();
    li.textContent = `ok: ${name}`;
  } catch (e) {
    failed++;
    li.textContent = `FAILED: ${name}: ${e instanceof Error ? e.message : String(e)}`;
    console.error(e);
  }
  results.append(li);
}
summary.textContent = `browser-tests: done (${cases.length - failed} passed, ${failed} failed)`;
