import { labelOf, varLabel } from './describe.js'

/** A condition of a `never` rule in words. */
function condText(t, env, c, lang) {
  if (c.actuator !== undefined) {
    const a = env.actuators[env.actIndex[c.actuator]]
    const state = c.is === 'on' || c.is === 'off' ? t(`auto.state.${c.is}`) : c.is
    return t('auto.cond.machine', { machine: labelOf(a, lang), state })
  }
  return t('auto.cond.var', { thing: varLabel(env, c.var, lang), op: t(`auto.op.${{ '<': 'lt', '<=': 'le', '>': 'gt', '>=': 'ge', '==': 'eq', '!=': 'ne' }[c.op]}`), value: c.value, unit: env.vars[c.var].unit ?? '' })
}

/** One goal rule as a sentence for the checklist. `env` is the normalised environment of the task. */
export default function goalText(t, goal, env, lang) {
  if (goal.label) return lang === 'ar' && goal.ar ? goal.ar : goal.label
  const thing = goal.var ? varLabel(env, goal.var, lang) : ''
  const unit = goal.var ? env.vars[goal.var].unit ?? '' : ''
  const machine = goal.actuator && goal.actuator !== '*' ? labelOf(env.actuators[env.actIndex[goal.actuator]], lang) : ''
  switch (goal.rule) {
    case 'inRange': {
      const window = goal.from !== undefined || goal.to !== undefined ? t('auto.goal.window', { from: goal.from ?? 0, to: goal.to ?? 24 }) : ''
      return t('auto.goal.inRange', { thing, min: goal.min, max: goal.max, unit, percent: goal.atLeast, window })
    }
    case 'maxValue': return t('auto.goal.maxValue', { thing, value: goal.atMost, unit })
    case 'minValue': return t('auto.goal.minValue', { thing, value: goal.atLeast, unit })
    case 'maxOvershoot': return t('auto.goal.maxOvershoot', { thing, above: goal.above, value: goal.atMost, unit })
    case 'endsInRange': return t('auto.goal.endsInRange', { thing, min: goal.min, max: goal.max, unit })
    case 'maxStarts': return t('auto.goal.maxStarts', { machine, count: goal.atMost })
    case 'maxSwitches': return goal.actuator === '*' ? t('auto.goal.maxSwitchesAll', { count: goal.atMost }) : t('auto.goal.maxSwitches', { machine, count: goal.atMost })
    case 'maxResource': return t('auto.goal.maxResource', { resource: t(`auto.resource.${goal.resource}`, { defaultValue: goal.resource }), value: goal.atMost })
    case 'never': {
      const text = goal.when.map((c) => condText(t, env, c, lang)).join(t('auto.cond.and'))
      return (goal.maxSeconds ?? 0) > 0 ? t('auto.goal.neverFor', { what: text, count: goal.maxSeconds }) : t('auto.goal.never', { what: text })
    }
    case 'respondsWithin': {
      const event = env.occurrences.find((e) => e.id === goal.event)
      const a = env.actuators[env.actIndex[goal.actuator]]
      const state = goal.is === 'on' || goal.is === 'off' ? t(`auto.state.${goal.is}`) : goal.is
      return t('auto.goal.respondsWithin', { event: event?.label ?? goal.event, machine: labelOf(a, lang), state, count: goal.seconds })
    }
    case 'maxBlocks': return t('auto.goal.maxBlocks', { count: goal.atMost })
    case 'mustUseLoop': return t('auto.goal.mustUseLoop')
    case 'mustUseConditional': return t('auto.goal.mustUseConditional')
    case 'mustUseFunction': return t('auto.goal.mustUseFunction')
    case 'mustUseTimer': return t('auto.goal.mustUseTimer')
    case 'mustUseVariable': return t('auto.goal.mustUseVariable')
    case 'mustUseSensors': return t('auto.goal.mustUseSensors', { names: goal.names.map((n) => labelOf(env.sensors[env.sensorIndex[n]], lang)).join(', ') })
    default: return goal.rule
  }
}
