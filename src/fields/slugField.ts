import type { Field, FieldHook, TextField } from 'payload'

/** Lower-case, hyphen-separated: "My First Post!" -> "my-first-post". */
const formatSlug = (input: string): string =>
  input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')

/**
 * Fills the slug from another field (the title by default) when it is left empty, and
 * normalises one that was typed in. Same behaviour as the Blog Categories slug.
 */
const slugHook =
  (sourceField: string): FieldHook =>
  ({ value, data }) => {
    if (typeof value === 'string' && value.trim()) return formatSlug(value)
    const source = data?.[sourceField]
    if (typeof source === 'string' && source.trim()) return formatSlug(source)
    return value
  }

export const slugField = (
  options: {
    localized?: boolean
    required?: boolean
    admin?: TextField['admin']
    /** Field the slug is generated from when left empty. Defaults to `title`. */
    sourceField?: string
  } = {},
): Field => ({
  name: 'slug',
  type: 'text',
  required: options.required !== false,
  unique: true,
  index: true,
  localized: options.localized || false,
  admin: {
    ...(options.admin !== undefined ? options.admin : { position: 'sidebar' }),
  },
  hooks: {
    beforeValidate: [slugHook(options.sourceField ?? 'title')],
  },
  validate: (val: string | null | undefined) => {
    const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
    if (val && !slugRegex.test(val)) {
      return 'Slugs must only contain lowercase letters, numbers, and hyphens.'
    }
    return true // Validation passed
  },
})
