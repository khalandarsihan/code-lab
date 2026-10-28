// The words for a learning path. A path is just a name on its courses, so its title and description are app strings
// (paths.<path>.title / .description in en.json and ar.json). A path with no strings yet falls back to its slug, capitalised.

const capitalise = (slug) => slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, ' ')

export const pathTitle = (path, t) => t(`paths.${path}.title`, { defaultValue: capitalise(path) })
export const pathDescription = (path, t) => t(`paths.${path}.description`, { defaultValue: '' })
export const levelName = (level, t) => t(`paths.level.${level}`, { defaultValue: level })
