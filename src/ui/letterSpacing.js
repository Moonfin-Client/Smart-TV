// Text with right-to-left letters draws without letter spacing (scripts/patch-renderer.mjs, rtl
// ignores letterSpacing), so its width leaves the spacing out too. Arabic digits on their own keep
// it, since drawn as one run the canvas would swap the two ends of a range such as 1-2. The
// renderer patch has the same ranges.
export const RTL_CHARS = /[\u0590-\u065f\u066a-\u06ef\u06fa-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

// How many of a text's characters take letter spacing.
export const spacedLength = (text) => {
  const str = String(text == null ? '' : text)
  return RTL_CHARS.test(str) ? 0 : str.length
}
