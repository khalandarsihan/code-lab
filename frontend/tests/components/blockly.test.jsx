import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as Blockly from 'blockly/core'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'
import BlocklyEditor from '../../src/components/BlocklyEditor.jsx'
import { buildToolbox, emptyWorkspace, toolboxBlockTypes } from '../../src/blocks/catalog.js'
import { defineRobotBlocks } from '../../src/blocks/robotBlocks.js'
import { compileBlocks } from '../../src/tasks/checkers/robot/compile.js'
import { printProgram } from '../../src/tasks/checkers/robot/print.js'

const t = (key) => i18n.t(key)
const program = (state) => printProgram(compileBlocks(state).program)

const SQUARE = {
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: 'robot_start', id: 'start', x: 20, y: 20, deletable: false,
        next: { block: { type: 'robot_repeat', id: 'r', fields: { TIMES: 4 }, inputs: { DO: { block: { type: 'robot_move_forward', id: 'm', fields: { N: 2 }, next: { block: { type: 'robot_turn_right', id: 't' } } } } } } },
      },
    ],
  },
}

describe('the block editor: toolbox filtering', () => {
  it('offers only the blocks the task allows', () => {
    const toolbox = buildToolbox(['move_forward', 'turn_left', { block: 'call', name: 'turn_around' }])
    expect(toolbox.kind).toBe('flyoutToolbox')
    expect(toolboxBlockTypes(toolbox)).toEqual(['robot_move_forward', 'robot_turn_left', 'robot_call'])
    expect(toolbox.contents[2].fields).toEqual({ NAME: 'turn_around' })
  })
  it('ignores names it does not know and groups bigger sets by kind', () => {
    const many = ['move_forward', 'turn_left', 'turn_right', 'pick_up', 'repeat', 'if', 'front_is_clear', 'on_item', 'wall_ahead', 'nonsense']
    const toolbox = buildToolbox(many, { move: 'Move' })
    expect(toolbox.kind).toBe('categoryToolbox')
    expect(toolbox.contents.map((c) => c.name)).toEqual(['Move', 'sensing', 'loops', 'decisions'])
    expect(toolboxBlockTypes(toolbox)).not.toContain('robot_nonsense')
    expect(toolboxBlockTypes(toolbox)).not.toContain('robot_wait')
  })
})

describe('the block editor: blocks to Python', () => {
  it('writes the blocks as Python text', () => {
    expect(program(SQUARE)).toBe('for _ in range(4):\n    move_forward(2)\n    turn_right()\n')
  })
  it('keeps unconnected blocks out of the program and says so', () => {
    const state = structuredClone(SQUARE)
    state.blocks.blocks.push({ type: 'robot_wait', id: 'w', x: 5, y: 200 })
    const out = compileBlocks(state)
    expect(out.warnings[0].code).toBe('loose_blocks')
    expect(printProgram(out.program)).not.toContain('wait')
  })
})

describe('the block editor: saving and loading', () => {
  it('round-trips a workspace through Blockly as JSON (headless)', () => {
    defineRobotBlocks(t)
    const ws = new Blockly.Workspace()
    Blockly.serialization.workspaces.load(SQUARE, ws)
    expect(ws.getAllBlocks(false).map((b) => b.type)).toEqual(['robot_start', 'robot_repeat', 'robot_move_forward', 'robot_turn_right'])
    const saved = Blockly.serialization.workspaces.save(ws)
    expect(program(saved)).toBe(program(SQUARE))
    ws.dispose()
  })
  it('refuses a function name that is a command word', () => {
    defineRobotBlocks(t)
    const ws = new Blockly.Workspace()
    const block = ws.newBlock('robot_define')
    block.getField('NAME').setValue('move_forward')
    expect(block.getFieldValue('NAME')).not.toBe('move_forward')
    block.getField('NAME').setValue('Turn Around')
    expect(block.getFieldValue('NAME')).toBe('turn_around')
    ws.dispose()
  })
})

describe('BlocklyEditor (rendered)', () => {
  it('loads the saved blocks, shows the Python panel and reports edits', async () => {
    const onChange = vi.fn()
    const toolbox = buildToolbox(['move_forward', 'turn_left'])
    render(<BlocklyEditor toolbox={toolbox} value={SQUARE} starter={emptyWorkspace()} onChange={onChange} renderText={program} />)
    const user = userEvent.setup()
    expect(screen.getByRole('group', { name: 'Block coding area' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Show as Python' }))
    await waitFor(() => expect(screen.getByLabelText(/Python text/).textContent).toContain('for _ in range(4):'))
    // Reset goes back to the starter (only the "when run" block) and tells the page.
    await user.click(screen.getByRole('button', { name: 'Reset blocks' }))
    await user.click(screen.getAllByRole('button', { name: 'Reset blocks' }).at(-1))
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const saved = onChange.mock.calls.at(-1)[0]
    expect(saved.blocks.blocks.map((b) => b.type)).toEqual(['robot_start'])
    expect(screen.getByLabelText(/Python text/).textContent).toContain('# no commands yet')
  })
})

describe("the teacher's view of a robot program", () => {
  it('shows text answers with line numbers and a replay of the run, read only', async () => {
    const { default: CodeView } = await import('../../src/teacher/CodeView.jsx')
    const { FIXTURES } = await import('../unit/taskFixtures.mjs')
    const { publicSpec } = await import('../../src/tasks/checkers/index.js')
    const spec = publicSpec('robot_grid', FIXTURES.robot_grid.spec)
    render(<CodeView runtime="activity" taskType="robot_grid" spec={spec} code={JSON.stringify(FIXTURES.robot_grid.solution)} />)
    expect(screen.getByText(/while not on_goal\(\):/)).toBeTruthy()
    expect(screen.getByText(/Used 4 blocks and 6 steps\./)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Replay of the run' })).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/Your robot reached the goal/, {}, { timeout: 5000 })).toBeTruthy()
  })
  it('shows block answers as read-only blocks (nothing to edit, no toolbar)', async () => {
    const { default: CodeView } = await import('../../src/teacher/CodeView.jsx')
    const { FIXTURES } = await import('../unit/taskFixtures.mjs')
    const { publicSpec } = await import('../../src/tasks/checkers/index.js')
    const { convertAnswer } = await import('../../src/tasks/checkers/robot_grid.js')
    const spec = publicSpec('robot_grid', FIXTURES.robot_grid.spec)
    render(<CodeView runtime="activity" taskType="robot_grid" spec={spec} code={JSON.stringify(convertAnswer(FIXTURES.robot_grid.solution, 'blocks'))} />)
    expect(await screen.findByRole('group', { name: "The student's blocks (read only)" })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reset blocks' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})
