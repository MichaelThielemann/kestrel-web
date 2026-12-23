/** Whether the `info` of `onErrorCaptured` names an event handler, which fails without taking what is rendered away. A production build gives the number of Vue's error reference instead of the words. */
export function isEventError(info: string): boolean {
  return /(?:event handler|#runtime-[56])$/.test(info)
}
