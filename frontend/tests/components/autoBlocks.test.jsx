import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Blockly from 'blockly/core'
import { describe, expect, it } from 'vitest'
import i18n from '../../src/i18n/index.js'
import { autoBlockDefinitions, defineAutoBlocks, setAutoContext } from '../../src/blocks/autoBlocks.js'
import { BLOCK_NAMES, buildAutoToolbox } from '../../src/blocks/autoCatalog.js'
import { toolboxBlockTypes } from '../../src/blocks/catalog.js'
import { compileBlocks, parseText, printProgram, programToBlocks } from '../../src/tasks/checkers/auto/index.js'
import { publicSpec } from '../../src/tasks/checkers/index.js'
import { FIXTURES } from '../unit/taskFixtures.mjs'

const t = (key) => i18n.t(key)
const CTX = { sensors: [{ name: 'temperature', label: 'temperature' }, { name: 'door', label: 'door' }], actuators: [{ name: 'heater', label: 'heater', kind: 'onoff' }, { name: 'fan', label: 'fan', kind: 'level' }, { name: 'ns_light', label: 'ns_light', kind: 'choice', states: ['red', 'green'] }] }

const PROGRAM = [
  'def warm():',
  '    turn_on("heater")',
  '',
  'heating = False',
  'while True:',
  '    t = read_sensor("temperature")',
  '    if t < 22 and not read_sensor("door"):',
  '        heating = True',
  '    elif t > 26 or hour() > 20:',
  '        heating = False',
  '    if heating:',
  '        warm()',
  '    else:',
  '        turn_off("heater")',
  '    every(60):',
  '        set_level("fan", clamp(t * 3 % 100, 0, 100))',
  '        set_state("ns_light", "green")',
  '    wait(1)',
  '',
].join('\n')

describe('the automation blocks in Blockly', () => {
  it('every block type the compiler reads is defined, with a label in the current language', () => {
    defineAutoBlocks(t)
    const defs = autoBlockDefinitions(t)
    for (const name of BLOCK_NAMES) {
      if (['turn_on', 'turn_off', 'set_level', 'set_state', 'sense'].includes(name)) expect(Blockly.Blocks[`auto_${name}`], name).toBeTruthy() // hand-built, with machine drop-downs
      else expect(defs[`auto_${name}`], name).toBeTruthy()
    }
    expect(defs.auto_neg).toBeTruthy()
    expect(JSON.stringify(defs)).not.toMatch(/blocks\.auto\./) // no missing translation shown as a key
  })

  it('a program written as text loads into a real Blockly workspace and saves back to the same program', () => {
    setAutoContext(CTX)
    defineAutoBlocks(t)
    const parsed = parseText(PROGRAM)
    expect(parsed.errors).toEqual([])
    const blocks = programToBlocks(parsed.program)
    expect(blocks).toBeTruthy()
    const ws = new Blockly.Workspace()
    Blockly.serialization.workspaces.load(blocks, ws)
    const types = ws.getAllBlocks(false).map((b) => b.type)
    for (const type of ['auto_forever', 'auto_every', 'auto_if_else', 'auto_sense', 'auto_turn_on', 'auto_set_level', 'auto_set_state', 'auto_wait', 'auto_hour', 'auto_and_or', 'auto_define']) expect(types, type).toContain(type)
    const saved = Blockly.serialization.workspaces.save(ws)
    const compiled = compileBlocks(saved)
    expect(compiled.errors).toEqual([])
    expect(printProgram(compiled.program)).toBe(printProgram(parsed.program))
    ws.dispose()
  })

  it('the machine drop-downs list the task\'s own machines and sensors, and keep a saved choice', () => {
    setAutoContext(CTX)
    defineAutoBlocks(t)
    const ws = new Blockly.Workspace()
    const on = ws.newBlock('auto_turn_on')
    expect(on.getField('ACT').getOptions().map((o) => o[1])).toEqual(['heater', 'fan', 'ns_light'])
    on.setFieldValue('fan', 'ACT')
    expect(on.getFieldValue('ACT')).toBe('fan')
    const read = ws.newBlock('auto_sense')
    expect(read.getField('SENSOR').getOptions().map((o) => o[1])).toEqual(['temperature', 'door'])
    expect(ws.newBlock('auto_set_state').getField('STATE').getOptions().map((o) => o[1])).toEqual(['red', 'green'])
    ws.dispose()
  })

  it('the toolbox holds only the allowed blocks, with ready-made numbers, and every block loads', () => {
    const toolbox = buildAutoToolbox(['turn_on', 'wait', 'sense', 'compare'])
    expect(toolboxBlockTypes(toolbox)).toEqual(['auto_turn_on', 'auto_wait', 'auto_sense', 'auto_compare', 'auto_number'])
    expect(toolbox.contents[1].inputs.SECS.shadow.type).toBe('auto_number')
    const big = buildAutoToolbox(BLOCK_NAMES)
    expect(big.kind).toBe('categoryToolbox')
    expect(toolboxBlockTypes(big)).toContain('auto_neg')
    setAutoContext(CTX)
    defineAutoBlocks(t)
    const ws = new Blockly.Workspace()
    for (const type of toolboxBlockTypes(big)) {
      const found = big.contents.flatMap((c) => c.contents).find((b) => b.type === type)
      expect(() => Blockly.serialization.blocks.append({ type, inputs: found.inputs, fields: found.fields }, ws), type).not.toThrow()
    }
    ws.dispose()
  })
})

describe("the teacher's view of an automation program", () => {
  it('shows text answers with line numbers and a replay of the run, read only', async () => {
    const { default: CodeView } = await import('../../src/teacher/CodeView.jsx')
    const f = FIXTURES.automation
    render(<CodeView runtime="activity" taskType="automation" spec={publicSpec('automation', f.spec)} code={JSON.stringify(f.solution)} />)
    expect(screen.getByText(/heating = True/)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Replay of the run' })).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '8×' }))
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/The temperature was in its safe range \d+ percent of the time/, {}, { timeout: 9000 })).toBeTruthy()
  })

  it('shows block answers as read-only blocks', async () => {
    const { default: CodeView } = await import('../../src/teacher/CodeView.jsx')
    const { convertAnswer } = await import('../../src/tasks/checkers/automation.js')
    const f = FIXTURES.automation
    render(<CodeView runtime="activity" taskType="automation" spec={publicSpec('automation', f.spec)} code={JSON.stringify(convertAnswer(f.solution, 'blocks'))} />)
    expect(await screen.findByRole('group', { name: "The student's blocks (read only)" })).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reset blocks' })).toBeNull())
  })

  it('shows a trace table answer as a plain table', async () => {
    const { default: CodeView } = await import('../../src/teacher/CodeView.jsx')
    const f = FIXTURES.trace_table
    render(<CodeView runtime="activity" taskType="trace_table" spec={publicSpec('trace_table', f.spec)} code={JSON.stringify(f.solution)} />)
    expect(screen.getByRole('table', { name: 'Trace table' })).toBeTruthy()
  })
})
