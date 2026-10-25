// Registers the robot blocks with Blockly. Labels come from i18n (`blocks.*`), so call `defineRobotBlocks(t)` again after the
// language changes (before a workspace is created). The shapes here must agree with tasks/checkers/robot/compile.js, which
// reads the saved JSON: block types are `robot_<name>`, the fields are N, TIMES, NAME, DIR, OP, NUM, VALUE and the inputs
// COND, DO, ELSE, BODY, VALUE, A and B.
import * as Blockly from 'blockly/core'
import { DIRECTIONS, NAME, RESERVED } from '../tasks/checkers/robot/ast.js'

const STACK = { previousStatement: null, nextStatement: null }
const BOOL = { output: 'Boolean' }

/** A text field that only accepts a valid function or variable name (anything else is refused as it is typed). */
const nameValidator = (text) => {
  const name = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '_')
  return NAME.test(name) && !RESERVED.has(name) ? name : null
}

const num = (name, value, min, max) => ({ type: 'field_number', name, value, min, max, precision: 1 })

export function robotBlockDefinitions(t) {
  const m = (key) => t(`blocks.${key}`)
  return {
    robot_start: { message0: m('start'), nextStatement: null, style: 'start_blocks' },
    robot_move_forward: { message0: m('move_forward'), args0: [num('N', 1, 1, 15)], ...STACK, style: 'motion_blocks' },
    robot_turn_left: { message0: m('turn_left'), ...STACK, style: 'motion_blocks' },
    robot_turn_right: { message0: m('turn_right'), ...STACK, style: 'motion_blocks' },
    robot_pick_up: { message0: m('pick_up'), ...STACK, style: 'motion_blocks' },
    robot_put_down: { message0: m('put_down'), ...STACK, style: 'motion_blocks' },
    robot_wait: { message0: m('wait'), ...STACK, style: 'motion_blocks' },
    robot_repeat: {
      message0: m('repeat'), args0: [num('TIMES', 2, 1, 99)],
      message1: m('do'), args1: [{ type: 'input_statement', name: 'DO' }],
      ...STACK, style: 'loops_blocks',
    },
    robot_repeat_until: {
      message0: m('repeat_until'), args0: [{ type: 'input_value', name: 'COND', check: 'Boolean' }],
      message1: m('do'), args1: [{ type: 'input_statement', name: 'DO' }],
      ...STACK, style: 'loops_blocks',
    },
    robot_if: {
      message0: m('if'), args0: [{ type: 'input_value', name: 'COND', check: 'Boolean' }],
      message1: m('do'), args1: [{ type: 'input_statement', name: 'DO' }],
      ...STACK, style: 'logic_blocks',
    },
    robot_if_else: {
      message0: m('if'), args0: [{ type: 'input_value', name: 'COND', check: 'Boolean' }],
      message1: m('do'), args1: [{ type: 'input_statement', name: 'DO' }],
      message2: m('else'), args2: [{ type: 'input_statement', name: 'ELSE' }],
      ...STACK, style: 'logic_blocks',
    },
    robot_define: {
      message0: m('define'), args0: [{ type: 'field_input', name: 'NAME', text: 'my_function' }],
      message1: m('do'), args1: [{ type: 'input_statement', name: 'BODY' }],
      style: 'functions_blocks', validateName: true,
    },
    robot_call: { message0: m('call'), args0: [{ type: 'field_input', name: 'NAME', text: 'my_function' }], ...STACK, style: 'functions_blocks', validateName: true },
    robot_front_is_clear: { message0: m('front_is_clear'), ...BOOL, style: 'sensing_blocks' },
    robot_wall_ahead: { message0: m('wall_ahead'), ...BOOL, style: 'sensing_blocks' },
    robot_on_goal: { message0: m('on_goal'), ...BOOL, style: 'sensing_blocks' },
    robot_on_item: { message0: m('on_item'), ...BOOL, style: 'sensing_blocks' },
    robot_has_item: { message0: m('has_item'), ...BOOL, style: 'sensing_blocks' },
    robot_facing: {
      message0: m('facing'),
      args0: [{ type: 'field_dropdown', name: 'DIR', options: DIRECTIONS.map((d) => [t(`blocks.dir.${d}`), d]) }],
      ...BOOL, style: 'sensing_blocks',
    },
    robot_set: {
      message0: m('set'),
      args0: [{ type: 'field_input', name: 'NAME', text: 'x' }, { type: 'input_value', name: 'VALUE' }],
      inputsInline: true, ...STACK, style: 'variables_blocks', validateName: true,
    },
    robot_var: { message0: '%1', args0: [{ type: 'field_input', name: 'NAME', text: 'x' }], output: null, style: 'variables_blocks', validateName: true },
    robot_number: { message0: '%1', args0: [num('NUM', 0, 0, 1000)], output: 'Number', style: 'variables_blocks' },
    robot_bool: {
      message0: '%1',
      args0: [{ type: 'field_dropdown', name: 'VALUE', options: [[t('blocks.true'), 'true'], [t('blocks.false'), 'false']] }],
      ...BOOL, style: 'variables_blocks',
    },
    robot_compare: {
      message0: '%1 %2 %3',
      args0: [
        { type: 'input_value', name: 'A' },
        { type: 'field_dropdown', name: 'OP', options: [['=', '=='], ['≠', '!='], ['<', '<'], ['≤', '<='], ['>', '>'], ['≥', '>=']] },
        { type: 'input_value', name: 'B' },
      ],
      inputsInline: true, ...BOOL, style: 'variables_blocks',
    },
    robot_not: { message0: m('not'), args0: [{ type: 'input_value', name: 'A', check: 'Boolean' }], ...BOOL, style: 'logic_blocks' },
    robot_add: {
      message0: '%1 %2 %3',
      args0: [
        { type: 'input_value', name: 'A', check: 'Number' },
        { type: 'field_dropdown', name: 'OP', options: [['+', '+'], ['−', '-']] },
        { type: 'input_value', name: 'B', check: 'Number' },
      ],
      inputsInline: true, output: 'Number', style: 'variables_blocks',
    },
  }
}

/** (Re)defines every robot block with labels from `t`. Safe to call again. */
export function defineRobotBlocks(t) {
  for (const [type, { validateName, ...json }] of Object.entries(robotBlockDefinitions(t))) {
    Blockly.Blocks[type] = {
      init() {
        this.jsonInit({ type, ...json })
        if (validateName) this.getField('NAME').setValidator(nameValidator)
        if (type === 'robot_start') this.setDeletable(false)
      },
    }
  }
}
