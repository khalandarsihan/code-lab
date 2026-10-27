// Stars, points, level and badges from the server. The server works them out; the page only shows them.
import { camelKeys } from '../camelKeys.js'
import { get } from './api.js'

export const getRewards = async () => camelKeys(await get('get_rewards'))
