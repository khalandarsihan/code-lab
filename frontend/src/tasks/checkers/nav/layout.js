// Where the robot's sensors sit, shared by the simulator (which reads them) and the arena picture (which draws them).
import { dirOf } from './geometry.js'

/** Distance sensors: name -> [mount, angle in degrees from the heading]. */
export const distanceMounts = (R) => ({ distance: ['front', 0], distance_left: ['left', -R.distanceAngle], distance_right: ['right', R.distanceAngle] })

/** Line sensors: name -> sideways offset in cm (positive = to the robot's right). */
export const lineMounts = (R) => ({ line_left: -R.lineSpacing, line_center: 0, line_right: R.lineSpacing })

/** Where a distance ray starts (on the robot's edge) and its direction, for a pose and a mounting angle. */
export function rayOf(R, pose, angle) {
  const [dx, dy] = dirOf(pose.heading + angle)
  return { ox: pose.x + dx * R.radius, oy: pose.y + dy * R.radius, dx, dy }
}

/** The floor spot a line sensor looks at, `lateral` cm to the right of the robot's middle line and `lineAhead` cm ahead. */
export function floorSpot(R, pose, lateral) {
  const [fx, fy] = dirOf(pose.heading)
  const [rx, ry] = dirOf(pose.heading + 90)
  return { x: pose.x + fx * R.lineAhead + rx * lateral, y: pose.y + fy * R.lineAhead + ry * lateral }
}
