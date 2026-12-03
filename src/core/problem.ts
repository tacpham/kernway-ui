/**
 * A failed call, as backend-contract.md 3 describes it (RFC 9457 + `errors[]`). Adapters throw it;
 * the form puts its `errors` on fields (422), screens show the rest (400, 403, 404, 409).
 */
import type { UiError } from "../schema/types.ts";

export class UiProblem extends Error {
  readonly status: number;
  readonly errors: UiError[];
  constructor(status: number, errors: UiError[] = [], title = "Request failed") {
    super(title);
    this.name = "UiProblem";
    this.status = status;
    this.errors = errors;
  }
}
