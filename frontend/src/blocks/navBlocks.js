// Registers the navigation robot's blocks with Blockly. Labels come from i18n (`blocks.nav.*`), so call `defineNavBlocks(t)` again
// after the language changes (before a workspace is created). The shapes here must agree with tasks/checkers/nav/compile.js,
// which reads the saved JSON: block types are `nav_<name>` (the "when run" block is the grid robot's `robot_start`), the fields
// are NUM, NAME, VALUE, OP and the inputs LEFT, RIGHT, SPEED, CM, DEG, SECS, LEVEL, TIMES, COND, DO, ELSE, BODY, A, B, X, LO and HI.
import * as Blockly from 'blockly/core'
import { NAME, RESERVED, SENSES } from '../tasks/checkers/nav/ast.js'

const STACK = { previousStatement: null, nextStatement: null }
const NUM = { output: 'Number' }
const BOOL = { output: 'Boolean' }
const value = (name, check = 'Number') => ({ type: 'input_value', name, check })

const nameValidator = (text) => {
  const name = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '_')
  return NAME.test(name) && !RESERVED.has(name) ? name : null
}

export function navBlockDefinitions(t) {
  const m = (key) => t(`blocks.nav.${key}`)
  const g = (key) => t(`blocks.${key}`)
  const defs = {
    robot_start: { message0: g('start'), nextStatement: null, style: 'start_blocks' },
    nav_set_speed: { message0: m('set_speed'), args0: [value('LEFT'), value('RIGHT')], ...STACK, style: 'motion_blocks' },
    nav_drive: { message0: m('drive'), args0: [value('SPEED')], ...STACK, style: 'motion_blocks' },
    nav_move: { message0: m('move'), args0: [value('CM')], ...STACK, style: 'motion_blocks' },
    nav_turn: { message0: m('turn'), args0: [value('DEG')], ...STACK, style: 'motion_blocks' },
    nav_stop: { message0: m('stop'), ...STACK, style: 'motion_blocks' },
    nav_wait: { message0: m('wait'), args0: [value('SECS')], ...STACK, style: 'motion_blocks' },
    nav_lamp: { message0: m('lamp'), args0: [value('LEVEL')], ...STACK, style: 'motion_blocks' },
    nav_forever: { message0: m('forever'), message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'loops_blocks' },
    nav_repeat: { message0: m('repeat'), args0: [value('TIMES')], message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'loops_blocks' },
    nav_repeat_until: { message0: g('repeat_until'), args0: [value('COND', 'Boolean')], message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'loops_blocks' },
    nav_if: { message0: g('if'), args0: [value('COND', 'Boolean')], message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }], ...STACK, style: 'logic_blocks' },
    nav_if_else: {
      message0: g('if'), args0: [value('COND', 'Boolean')],
      message1: g('do'), args1: [{ type: 'input_statement', name: 'DO' }],
      message2: g('else'), args2: [{ type: 'input_statement', name: 'ELSE' }],
      ...STACK, style: 'logic_blocks',
    },
    nav_define: { message0: g('define'), args0: [{ type: 'field_input', name: 'NAME', text: 'my_function' }], message1: g('do'), args1: [{ type: 'input_statement', name: 'BODY' }], style: 'functions_blocks', validateName: true },
    nav_call: { message0: g('call'), args0: [{ type: 'field_input', name: 'NAME', text: 'my_function' }], ...STACK, style: 'functions_blocks', validateName: true },
    nav_set: { message0: g('set'), args0: [{ type: 'field_input', name: 'NAME', text: 'x' }, { type: 'input_value', name: 'VALUE' }], inputsInline: true, ...STACK, style: 'variables_blocks', validateName: true },
    nav_var: { message0: '%1', args0: [{ type: 'field_input', name: 'NAME', text: 'x' }], output: null, style: 'variables_blocks', validateName: true },
    nav_number: { message0: '%1', args0: [{ type: 'field_number', name: 'NUM', value: 0, min: -100000, max: 100000, precision: 0.01 }], ...NUM, style: 'variables_blocks' },
    nav_bool: { message0: '%1', args0: [{ type: 'field_dropdown', name: 'VALUE', options: [[g('true'), 'true'], [g('false'), 'false']] }], ...BOOL, style: 'variables_blocks' },
    nav_compare: {
      message0: '%1 %2 %3',
      args0: [value('A'), { type: 'field_dropdown', name: 'OP', options: [['=', '=='], ['≠', '!='], ['<', '<'], ['≤', '<='], ['>', '>'], ['≥', '>=']] }, value('B')],
      inputsInline: true, ...BOOL, style: 'variables_blocks',
    },
    nav_arith: {
      message0: '%1 %2 %3',
      args0: [value('A'), { type: 'field_dropdown', name: 'OP', options: [['+', '+'], ['−', '-'], ['×', '*'], ['÷', '/']] }, value('B')],
      inputsInline: true, ...NUM, style: 'variables_blocks',
    },
    nav_neg: { message0: '− %1', args0: [value('A')], ...NUM, style: 'variables_blocks' },
    nav_not: { message0: g('not'), args0: [value('A', 'Boolean')], ...BOOL, style: 'logic_blocks' },
    nav_and_or: {
      message0: '%1 %2 %3',
      args0: [value('A', 'Boolean'), { type: 'field_dropdown', name: 'OP', options: [[m('and'), 'and'], [m('or'), 'or']] }, value('B', 'Boolean')],
      inputsInline: true, ...BOOL, style: 'logic_blocks',
    },
    nav_clamp: { message0: m('clamp'), args0: [value('X'), value('LO'), value('HI')], inputsInline: true, ...NUM, style: 'variables_blocks' },
    nav_abs: { message0: m('abs'), args0: [value('X')], ...NUM, style: 'variables_blocks' },
    nav_min_max: {
      message0: m('min_max'),
      args0: [{ type: 'field_dropdown', name: 'OP', options: [[m('smaller'), 'min'], [m('bigger'), 'max']] }, value('A'), value('B')],
      inputsInline: true, ...NUM, style: 'variables_blocks',
    },
  }
  for (const name of SENSES) defs[`nav_${name}`] = { message0: m(`sense.${name}`), ...(name === 'bumper' ? BOOL : NUM), style: 'sensing_blocks' }
  return defs
}

/** (Re)defines every navigation block with labels from `t`. Safe to call again. */
export function defineNavBlocks(t) {
  for (const [type, { validateName, ...json }] of Object.entries(navBlockDefinitions(t))) {
    Blockly.Blocks[type] = {
      init() {
        this.jsonInit({ type, ...json })
        if (validateName) this.getField('NAME').setValidator(nameValidator)
        if (type === 'robot_start') this.setDeletable(false)
      },
    }
  }
}
