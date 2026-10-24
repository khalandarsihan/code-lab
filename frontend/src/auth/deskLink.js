import { links } from '../adapters/sessionAdapter.js'

/** Only admins get a way into the Frappe desk (teachers and students are Website Users and could not use it). */
export const deskLink = (session) => (session?.role === 'admin' && !session.local ? links.desk : null)
