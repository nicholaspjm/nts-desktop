/**
 * Whether this copy came from the Microsoft Store or the Mac App Store. Those
 * are updated by the store, and the app must not try to do it itself.
 */
export const fromStore = Boolean(process.windowsStore || process.mas)
