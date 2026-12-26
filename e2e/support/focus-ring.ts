import type { Locator } from "@playwright/test";

/** By how many pixels the boxes around `target` that do not show their overflow cut its outline off at the left and right. */
export function ringCut(target: Locator): Promise<number> {
  return target.evaluate((element) => {
    const style = getComputedStyle(element);
    const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
    const own = element.getBoundingClientRect();
    let cut = 0;
    for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
      if (getComputedStyle(box).overflowX === "visible") continue;
      const left = box.getBoundingClientRect().left + box.clientLeft;
      cut = Math.max(cut, left - (own.left - ring), own.right + ring - (left + box.clientWidth));
    }
    return Math.round(cut);
  });
}
