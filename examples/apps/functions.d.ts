import type { UiRecord } from "../../src/data/types.ts";
import type { UiRegistry } from "../../src/schema/types.ts";

export declare const functions: UiRegistry & { actions: Record<string, (record: UiRecord) => UiRecord> };
