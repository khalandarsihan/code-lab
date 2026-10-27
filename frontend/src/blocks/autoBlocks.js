// Registers the automation (control program) blocks with Blockly. Labels come from i18n (`blocks.auto.*`), so call
// `defineAutoBlocks(t)` again after the language changes (before a workspace is created). The shapes here must agree with
// tasks/checkers/auto/compile.js, which reads the saved JSON: block types are `auto_<name>` (the "when run" block is the grid
// robot's `robot_start`); fields NUM, NAME, VALUE, OP, SENSOR, ACT, STATE; inputs LEVEL, SECS, TIMES, COND, DO, ELSE, BODY, A, B, X, LO, HI.
//
// The names of the machine's sensors and machines are drop-downs filled from the CONTEXT: the workspace calls `setAutoContext`
// with the task's environment before it creates the editor.
import * as Blockly from 'blockly/core'
import { NAME, RESERVED } from '../tasks/checkers/auto/ast.js'

const STACK = { previousStatement: null, nextStatement: null }
const NUM = { output: 'Number' }
const BOOL = { output: 'Boolean' }
const value = (name, check = 'Number') => ({ type: 'input_value', name, check })

let context = { sensors: [], actuators: [] }
/** { sensors: [{ name, label }], actuators: [{ name, label, kind, states? }] } */
export function setAutoContext(next) {
  context = { sensors: next?.sensors ?? [], actuators: next?.actuators ?? [] }
}
export const getAutoContext = () => context

const options = (list, pick) => {
  const items = list.length ? list.map(pick) : [['—', '']]
  return items
}
const sensorOptions = () => options(context.sensors, (s) => [s.label ?? s.name, s.name])
const actuatorOptions = () => options(context.actuators, (a) => [a.label ?? a.name, a.name])
const stateOptions = () => {
  const seen = new Set()
  const out = []
  for (const a of context.actuators) for (const st of a.states ?? []) if (!seen.has(st)) { seen.add(st); out.push([st, st]) }
  return out.length ? out : [['—', '']]
}

const nameValidator = (text) => {
  const name = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '_')
  return NAME.test(name) && !RESERVED.has(name) ? name : null
}

export function autoBlockDefinitions(t) {
  const m = (key) => t(`blocks.auto.${key}`)
  const g = (key) => t(`blocks.${key}`)
  const defs = {
    robot_start: { message0: g('start'), nextStatement: null, style: 'start_blocks' },
    auto_wait: { message0: m('wait'), args0: [value('SECS')], ...STACK, style: 'motion_blocks' },
    auto_every: { message0: m('every'), args0: [value('SECS')], message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'loops_blocks' },
    auto_forever: { message0: m('forever'), message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'loops_blocks' },
    auto_repeat: { message0: m('repeat'), args0: [value('TIMES')], message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'loops_blocks' },
    auto_repeat_until: { message0: g('repeat_until'), args0: [value('COND', 'Boolean')], message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'loops_blocks' },
    auto_if: { message0: g('if'), args0: [value('COND', 'Boolean')], message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'logic_blocks' },
    auto_if_else: {
      message0: g('if'), args0: [value('COND', 'Boolean')],
      message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }],
      message2: g('else'), args2: [{ type: 'input_statement', name: 'ELSE' }],
      ...STACK, style: 'logic_blocks',
    },
    auto_define: { message0: g('define'), args0: [{ type: 'field_input', name: 'NAME', text: 'my_function' }], message1: g('do'), args1: [{ type: 'input_statement', name: 'BODY' }], style: 'functions_blocks', validateName: true },
    auto_call: { message0: g('call'), args0: [{ type: 'field_input', name: 'NAME', text: 'my_function' }], ...STACK, style: 'functions_blocks', validateName: true },
    auto_set: { message0: g('set'), args0: [{ type: 'field_input', name: 'NAME', text: 'x' }, { type: 'input_value', name: 'VALUE' }], inputsInline: true, ...STACK, style: 'variables_blocks', validateName: true },
    auto_var: { message0: '%1', args0: [{ type: 'field_input', name: 'NAME', text: 'x' }], output: null, style: 'variables_blocks', validateName: true },
    auto_number: { message0: '%1', args0: [{ type: 'field_number', name: 'NUM', value: 0, min: -100000, max: 100000, precision: 0.01 }], ...NUM, style: 'variables_blocks' },
    auto_bool: { message0: '%1', args0: [{ type: 'field_dropdown', name: 'VALUE', options: [[g('true'), 'true'], [g('false'), 'false']] }], ...BOOL, style: 'variables_blocks' },
    auto_compare: {
      message0: '%1 %2 %3',
      args0: [value('A', null), { type: 'field_dropdown', name: 'OP', options: [['=', '=='], ['≠', '!='], ['<', '<'], ['≤', '<='], ['>', '>'], ['≥', '>=']] }, value('B', null)],
      inputsInline: true, ...BOOL, style: 'variables_blocks',
    },
    auto_arith: {
      message0: '%1 %2 %3',
      args0: [value('A'), { type: 'field_dropdown', name: 'OP', options: [['+', '+'], ['−', '-'], ['×', '*'], ['÷', '/'], ['mod', '%'], ['÷ ↓', '//']] }, value('B')],
      inputsInline: true, ...NUM, style: 'variables_blocks',
    },
    auto_neg: { message0: '− %1', args0: [value('A')], ...NUM, style: 'variables_blocks' },
    auto_not: { message0: g('not'), args0: [value('A', 'Boolean')], ...BOOL, style: 'logic_blocks' },
    auto_and_or: {
      message0: '%1 %2 %3',
      args0: [value('A', 'Boolean'), { type: 'field_dropdown', name: 'OP', options: [[m('and'), 'and'], [m('or'), 'or']] }, value('B', 'Boolean')],
      inputsInline: true, ...BOOL, style: 'logic_blocks',
    },
    auto_clamp: { message0: m('clamp'), args0: [value('X'), value('LO'), value('HI')], inputsInline: true, ...NUM, style: 'variables_blocks' },
    auto_abs: { message0: m('abs'), args0: [value('X')], ...NUM, style: 'variables_blocks' },
    auto_min_max: {
      message0: m('min_max'),
      args0: [{ type: 'field_dropdown', name: 'OP', options: [[m('smaller'), 'min'], [m('bigger'), 'max']] }, value('A'), value('B')],
      inputsInline: true, ...NUM, style: 'variables_blocks',
    },
    auto_hour: { message0: m('hour'), ...NUM, style: 'sensing_blocks' },
    auto_elapsed: { message0: m('elapsed'), ...NUM, style: 'sensing_blocks' },
  }
  return defs
}

/** Blocks with a drop-down of machine names: built by hand, because the choices come from the task's machine. */
function defineMachineBlocks(t) {
  const m = (key) => t(`blocks.auto.${key}`)
  const dropdown = (gen) => new Blockly.FieldDropdown(() => gen())
  const make = (type, build, style) => {
    Blockly.Blocks[type] = {
      init() {
        build.call(this)
        this.setStyle(style)
      },
    }
  }
  make('auto_turn_on', function () { this.appendDummyInput().appendField(m('turn_on')).appendField(dropdown(actuatorOptions), 'ACT'); this.setPreviousStatement(true); this.setNextStatement(true) }, 'motion_blocks')
  make('auto_turn_off', function () { this.appendDummyInput().appendField(m('turn_off')).appendField(dropdown(actuatorOptions), 'ACT'); this.setPreviousStatement(true); this.setNextStatement(true) }, 'motion_blocks')
  make('auto_set_level', function () {
    this.appendValueInput('LEVEL').setCheck('Number').appendField(m('set_level_a')).appendField(dropdown(actuatorOptions), 'ACT').appendField(m('set_level_b'))
    this.setInputsInline(true); this.setPreviousStatement(true); this.setNextStatement(true)
  }, 'motion_blocks')
  make('auto_set_state', function () {
    this.appendDummyInput().appendField(m('set_state_a')).appendField(dropdown(actuatorOptions), 'ACT').appendField(m('set_state_b')).appendField(dropdown(stateOptions), 'STATE')
    this.setPreviousStatement(true); this.setNextStatement(true)
  }, 'motion_blocks')
  make('auto_sense', function () { this.appendDummyInput().appendField(m('sense')).appendField(dropdown(sensorOptions), 'SENSOR'); this.setOutput(true, null) }, 'sensing_blocks')
}

/** (Re)defines every automation block with labels from `t`. Safe to call again. */
export function defineAutoBlocks(t) {
  for (const [type, { validateName, ...json }] of Object.entries(autoBlockDefinitions(t))) {
    Blockly.Blocks[type] = {
      init() {
        this.jsonInit({ type, ...json })
        if (validateName) this.getField('NAME').setValidator(nameValidator)
        if (type === 'robot_start') this.setDeletable(false)
      },
    }
  }
  defineMachineBlocks(t)
}
