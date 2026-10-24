// The folder the built app lives in, as an absolute URL. The build uses relative paths
// (`base: './'`), so the app must not guess its location from the page URL: /codelab and
// /codelab/ and a site prefix would all resolve differently. Bundled files sit in <app>/assets/,
// so one step up from this file is the app folder. In the dev server the folder is the site root.
export const appBase = new URL(import.meta.env.DEV ? '/' : '../', import.meta.url).href
