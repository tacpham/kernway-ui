/**
 * <ui-switch path="/notify">: on/off that takes effect as a setting, not a choice in a list.
 * A native checkbox with role="switch" (screen readers say on/off; Space toggles); the whole
 * label row is the target, like ui-checkbox.
 */
import { UiCheckbox } from "../checkbox/ui-checkbox.ts";

export class UiSwitch extends UiCheckbox {
  protected override build(): void {
    super.build();
    this.box.setAttribute("role", "switch");
    this.box.classList.add("ui-switch__input");
  }
}

if (!customElements.get("ui-switch")) customElements.define("ui-switch", UiSwitch);
