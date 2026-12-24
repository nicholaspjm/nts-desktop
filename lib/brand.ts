// Set by the build. See scripts/store.mjs.
declare const __STORE__: boolean

/** Whether this is the version made for the app stores. */
export const forStores = typeof __STORE__ !== "undefined" && __STORE__

/**
 * What the app calls itself. The stores do not take another company's name or
 * logo without its permission, so the version made for them has its own.
 */
export const APP_NAME = forStores ? "Slow Dial" : "NTS Desktop"

/** The window's title when nothing is playing. */
export const SHORT_NAME = forStores ? APP_NAME : "NTS"
