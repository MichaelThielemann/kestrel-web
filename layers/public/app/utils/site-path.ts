/** The site path a URL path stands for: `/about/` and `/about` are both `/about`; the home page stays `/`. A file path such as `/about/index.html` stays as it is. */
export function sitePath(path: string): string {
  let end = path.length
  while (path[end - 1] === '/') end--
  return end === 0 ? '/' : path.slice(0, end)
}
