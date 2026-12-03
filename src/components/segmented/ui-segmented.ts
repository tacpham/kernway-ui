/**
 * <ui-segmented path="/view">: one of 2–5 short options shown as joined buttons (components.md 1.1),
 * for a choice that switches a view or a mode. Underneath it is ui-radio-group: native radios, so
 * arrow keys, the group name and form reset behave as everywhere else; only the look differs.
 */
import { UiRadioGroup } from "../radio-group/ui-radio-group.ts";

export class UiSegmented extends UiRadioGroup {
  protected override build(): void {
    super.build();
    this.group.classList.add("ui-segmented");
  }
}

if (!customElements.get("ui-segmented")) customElements.define("ui-segmented", UiSegmented);
