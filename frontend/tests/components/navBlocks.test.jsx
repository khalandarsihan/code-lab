import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Blockly from 'blockly/core'
import { describe, expect, it } from 'vitest'
import i18n from '../../src/i18n/index.js'
import { defineNavBlocks, navBlockDefinitions } from '../../src/blocks/navBlocks.js'
import { BLOCK_NAMES, buildNavToolbox } from '../../src/blocks/navCatalog.js'
import { toolboxBlockTypes } from '../../src/blocks/catalog.js'
import { compileBlocks, parseText, printProgram, programToBlocks } from '../../src/tasks/checkers/nav/index.js'
import { publicSpec } from '../../src/tasks/checkers/index.js'
import { FIXTURES } from '../unit/taskFixtures.mjs'

const t = (key) => i18n.t(key)

const PROGRAM = [
  'def avoid():',
  '    stop()',
  '    turn(-90)',
  '',
  'x = clamp(abs(heading() - 90) * -1, -50, min(10, 20))',
  'while True:',
  '    error = line_left() - line_right()',
  '    if distance() < 20 and not bumper():',
  '        avoid()',
  '    elif light() > 50 or time() > 5:',
  '        set_speed(40 + 0.5 * error, 40 - 0.5 * error)',
  '    else:',
  '        lamp(100 - light())',
  '        wait(0.25)',
  '',
].join('\n')

describe('the navigation blocks in Blockly', () => {
  it('every block type the compiler reads is defined, with a label in the current language', () => {
    const defs = navBlockDefinitions(t)
    for (const name of BLOCK_NAMES) {
      if (name === 'arith') expect(defs.nav_arith).toBeTruthy()
      else if (!['neg'].includes(name)) expect(defs[`nav_${name}`] ?? defs[`nav_${name.replace('if_else', 'if_else')}`], name).toBeTruthy()
    }
    expect(defs.nav_neg).toBeTruthy()
    expect(JSON.stringify(defs)).not.toMatch(/blocks\.nav\./) // no missing translation shown as a key
  })

  it('a program written as text loads into a real Blockly workspace and saves back to the same program', () => {
    defineNavBlocks(t)
    const parsed = parseText(PROGRAM)
    expect(parsed.errors).toEqual([])
    const blocks = programToBlocks(parsed.program)
    expect(blocks).toBeTruthy()
    const ws = new Blockly.Workspace()
    Blockly.serialization.workspaces.load(blocks, ws)
    const types = ws.getAllBlocks(false).map((b) => b.type)
    expect(types).toContain('nav_forever')
    expect(types).toContain('nav_if_else')
    expect(types).toContain('nav_clamp')
    expect(types).toContain('nav_and_or')
    const saved = Blockly.serialization.workspaces.save(ws)
    const compiled = compileBlocks(saved)
    expect(compiled.errors).toEqual([])
    expect(printProgram(compiled.program)).toBe(printProgram(parsed.program))
    ws.dispose()
  })

  it('refuses a function name that is a command word', () => {
    defineNavBlocks(t)
    const ws = new Blockly.Workspace()
    const block = ws.newBlock('nav_define')
    block.getField('NAME').setValue('turn')
    expect(block.getFieldValue('NAME')).not.toBe('turn')
    block.getField('NAME').setValue('Turn Around')
    expect(block.getFieldValue('NAME')).toBe('turn_around')
    ws.dispose()
  })

  it('the toolbox holds only the allowed blocks, with ready-made numbers', () => {
    const toolbox = buildNavToolbox(['drive', 'wait', 'distance', 'compare'])
    expect(toolboxBlockTypes(toolbox)).toEqual(['nav_drive', 'nav_wait', 'nav_distance', 'nav_compare'])
    expect(toolbox.contents[0].inputs.SPEED.shadow.type).toBe('nav_number')
    expect(toolboxBlockTypes(buildNavToolbox(['drive', 'nonsense']))).toEqual(['nav_drive'])
    const big = buildNavToolbox(BLOCK_NAMES)
    expect(big.kind).toBe('categoryToolbox')
    expect(toolboxBlockTypes(big)).toContain('nav_neg')
    // a toolbox with every block really loads in Blockly (every default input is a block that exists)
    defineNavBlocks(t)
    const ws = new Blockly.Workspace()
    for (const type of toolboxBlockTypes(big)) {
      const found = big.contents.flatMap((c) => c.contents).find((b) => b.type === type)
      expect(() => Blockly.serialization.blocks.append({ type, inputs: found.inputs, fields: found.fields }, ws), type).not.toThrow()
    }
    ws.dispose()
  })
})

describe("the teacher's view of a navigation program", () => {
  it('shows text answers with line numbers and a replay of the run, read only', async () => {
    const { default: CodeView } = await import('../../src/teacher/CodeView.jsx')
    const f = FIXTURES.robot_nav
    render(<CodeView runtime="activity" taskType="robot_nav" spec={publicSpec('robot_nav', f.spec)} code={JSON.stringify(f.solution)} />)
    expect(screen.getByText(/while distance\(\) > 24:/)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Replay of the run' })).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '4×' }))
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/The robot stopped \d+\.\d cm from the wall ahead/, {}, { timeout: 8000 })).toBeTruthy()
  })

  it('shows block answers as read-only blocks', async () => {
    const { default: CodeView } = await import('../../src/teacher/CodeView.jsx')
    const { convertAnswer } = await import('../../src/tasks/checkers/robot_nav.js')
    const f = FIXTURES.robot_nav
    render(<CodeView runtime="activity" taskType="robot_nav" spec={publicSpec('robot_nav', f.spec)} code={JSON.stringify(convertAnswer(f.solution, 'blocks'))} />)
    expect(await screen.findByRole('group', { name: "The student's blocks (read only)" })).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reset blocks' })).toBeNull())
  })
})
