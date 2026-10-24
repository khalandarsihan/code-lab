// The local demo has no classes.
const unavailable = async () => {
  throw new Error('The heatmap needs a Code Lab server. It is not part of the local demo.')
}
export const getClassHeatmap = unavailable
export const getHeatmapCell = unavailable
