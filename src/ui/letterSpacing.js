// Text with right-to-left characters draws without letter spacing (scripts/patch-renderer.mjs, rtl
// ignores letterSpacing), so its width leaves the spacing out too. The renderer patch has the same ranges.
export const RTL_CHARS = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

// How many of a text's characters take letter spacing.
export const spacedLength = (text) => {
  const str = String(text == null ? '' : text)
  return RTL_CHARS.test(str) ? 0 : str.length
}
