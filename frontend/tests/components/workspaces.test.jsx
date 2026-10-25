import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import i18n from '../../src/i18n/index.js'
import { FIXTURES } from '../unit/taskFixtures.mjs'
import { Host, answerOf, resultOf } from './harness.jsx'

const check = () => userEvent.click(screen.getByRole('button', { name: 'CHECK' }))

describe('every workspace', () => {
  for (const [key, f] of Object.entries(FIXTURES)) {
    const type = f.type ?? key
    it(`${key}: renders from the public spec only, with no links, images or scripts`, () => {
      const { container } = render(<Host type={type} spec={f.spec} />)
      expect(container.querySelector('a, img, iframe, script, object, embed, link')).toBeNull()
      const html = container.innerHTML
      for (const secret of f.secrets) expect(html).not.toContain(secret)
    })
  }
})

describe('mcq', () => {
  const { spec } = FIXTURES.mcq
  it('shuffles the options, marks the right one by position and shows the explanation after Check', async () => {
    render(<Host type="mcq" spec={spec} seed={3} />)
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(4)
    expect(radios.map((r) => r.closest('label').textContent.slice(1))).not.toEqual(spec.options) // shuffled
    expect(screen.queryByText(/brain/)).toBeNull() // no explanation before Check
    await userEvent.click(screen.getByLabelText(/Does the thinking/))
    expect(answerOf(screen)).toEqual({ selected: [1] })
    await check()
    expect(resultOf(screen).passed).toBe(true)
    expect(screen.getByText(/brain/)).toBeTruthy()
  })
  it('a multiple-answer question uses check boxes', async () => {
    const multi = { question: 'Pick the input devices', options: ['Mouse', 'Screen', 'Keyboard'], correct: [0, 2], explanation: 'Mouse and keyboard send things in.' }
    render(<Host type="mcq" spec={multi} />)
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes).toHaveLength(3)
    await userEvent.click(screen.getByLabelText(/Mouse/))
    await userEvent.click(screen.getByLabelText(/Keyboard/))
    expect(answerOf(screen).selected.sort()).toEqual([0, 2])
    await check()
    expect(resultOf(screen).passed).toBe(true)
  })
})

describe('match', () => {
  const { spec } = FIXTURES.match
  it('select an item, then its match, using only the keyboard', async () => {
    render(<Host type="match" spec={spec} />)
    const user = userEvent.setup()
    await user.tab()
    // the first focusable thing is the first item on the left
    expect(screen.getByRole('button', { name: 'Keyboard' })).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Keyboard', pressed: true })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Type letters' }))
    expect(answerOf(screen).matches).toEqual({ 0: 'Type letters' })
    expect(screen.getByRole('status').textContent).toMatch(/Matched Keyboard with Type letters/)
  })
  it('complete matching passes; a wrong pair is marked with a symbol and a word', async () => {
    render(<Host type="match" spec={spec} />)
    for (const [left, right] of [['Keyboard', 'Print on paper'], ['Printer', 'Type letters'], ['Speaker', 'Play sound']]) {
      await userEvent.click(screen.getByRole('button', { name: left }))
      await userEvent.click(screen.getByRole('button', { name: right }))
    }
    await check()
    expect(resultOf(screen).passed).toBe(false)
    expect(screen.getAllByText('not yet').length).toBe(2) // screen-reader words for the two wrong pairs
    expect(screen.getAllByText('✗').length).toBe(2)
  })
  it('choosing a match with nothing selected says what to do', async () => {
    render(<Host type="match" spec={spec} />)
    await userEvent.click(screen.getByRole('button', { name: 'Type letters' }))
    expect(screen.getByRole('status').textContent).toMatch(/first list first/)
    expect(answerOf(screen).matches).toEqual({})
  })
})

describe('sort', () => {
  it('order mode: up and down buttons reorder, and the order is announced', async () => {
    const { spec, solution } = FIXTURES.sortOrder
    render(<Host type="sort" spec={spec} seed={11} />)
    const user = userEvent.setup()
    // Move every item to its right place with the buttons only.
    for (let target = 0; target < solution.order.length; target++) {
      for (let guard = 0; guard < 10; guard++) {
        const current = answerOf(screen).order
        const at = current.indexOf(solution.order[target])
        if (at <= target) break
        await user.click(screen.getByRole('button', { name: `Move ${solution.order[target]} up` }))
      }
    }
    expect(answerOf(screen).order).toEqual(solution.order)
    expect(screen.getByRole('status').textContent).toMatch(/is now number/)
    await check()
    expect(resultOf(screen).passed).toBe(true)
  })
  it('bucket mode: choose an item, then press the box button', async () => {
    const { spec } = FIXTURES.sort
    render(<Host type="sort" spec={spec} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Mouse' }))
    await user.click(screen.getByRole('button', { name: 'Put the chosen item in Input' }))
    expect(answerOf(screen).placement).toEqual({ Mouse: 'Input' })
    expect(screen.getByRole('status').textContent).toMatch(/Put Mouse in Input/)
    // the pile shrinks
    expect(within(screen.getByRole('region', { name: 'Items to sort' })).queryByText('Mouse')).toBeNull()
  })
})

describe('hotspot', () => {
  const { spec } = FIXTURES.hotspot
  it('segments are toggle buttons; reasons appear only for marked parts after Check', async () => {
    render(<Host type="hotspot" spec={spec} />)
    const user = userEvent.setup()
    const from = screen.getByRole('button', { name: /Kricket Prize Team/ })
    expect(from).toHaveAttribute('aria-pressed', 'false')
    await user.click(from)
    expect(from).toHaveAttribute('aria-pressed', 'true')
    expect(from.textContent).toContain('⚑') // a symbol as well as a colour
    expect(screen.queryByText(/sender name is odd/)).toBeNull()
    await check()
    expect(screen.getByText(/sender name is odd/)).toBeTruthy()
    expect(screen.queryByText(/Shouting and a tight deadline/)).toBeNull() // not marked: not explained
    expect(screen.getByText(/still 2 warning signs/)).toBeTruthy()
    expect(screen.getByText('Pretend example - not real')).toBeTruthy()
  })
  it('marking everything right passes', async () => {
    render(<Host type="hotspot" spec={spec} />)
    for (const name of [/Kricket Prize Team/, /YOU WON/, /Send us your password/]) await userEvent.click(screen.getByRole('button', { name }))
    await check()
    expect(resultOf(screen).passed).toBe(true)
  })
})

describe('scenario', () => {
  const { spec } = FIXTURES.scenario
  it('each choice asks for its feedback; an unsafe ending can be restarted', async () => {
    render(<Host type="scenario" spec={spec} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Tell them your street' }))
    expect(answerOf(screen)).toEqual({ path: [0] })
    // the host's Check supplies the feedback
    await check()
    expect(screen.getAllByText(/Never share where you live/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/This ending was not safe/).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Start the story again' }))
    expect(answerOf(screen)).toEqual({ path: [] })
    await user.click(screen.getByRole('button', { name: 'Do not answer and tell a trusted adult' }))
    await check()
    expect(resultOf(screen).passed).toBe(true)
    expect(screen.getAllByText(/safe ending/).length).toBeGreaterThan(0)
  })
})

describe('typing', () => {
  const { spec } = FIXTURES.typing
  it('typing records the text and time; Shift alone starts nothing; paste is refused', async () => {
    render(<Host type="typing" spec={spec} />)
    const user = userEvent.setup()
    const box = screen.getByLabelText('Type here')
    await user.click(box)
    await user.keyboard('{Shift>}')
    expect(answerOf(screen).typed).toBe('')
    expect(answerOf(screen).elapsedMs).toBe(0)
    await user.keyboard('{/Shift}')
    await user.keyboard('Sara p')
    expect(answerOf(screen).typed).toBe('Sara p')
    expect(answerOf(screen).elapsedMs).toBeGreaterThan(0)
    // paste
    await user.paste('lays cricket every day.')
    expect(answerOf(screen).typed).toBe('Sara p')
    expect(screen.getAllByText(/Pasting is switched off/).length).toBeGreaterThan(0)
  })
  it('a capital typed with Shift counts as the capital', async () => {
    render(<Host type="typing" spec={spec} />)
    const box = screen.getByLabelText('Type here')
    await userEvent.type(box, '{Shift>}S{/Shift}ara')
    expect(answerOf(screen).typed).toBe('Sara')
  })
  it('an Arabic passage is laid out right to left', () => {
    render(<Host type="typing" spec={{ passage: 'اللغة العربية', language: 'ar' }} />)
    expect(screen.getByLabelText('Type here')).toHaveAttribute('dir', 'rtl')
    expect(screen.getByRole('group', { name: 'Text to type' })).toHaveAttribute('dir', 'rtl')
  })
  it('finishing the text and pressing Check shows accuracy and speed', async () => {
    render(<Host type="typing" spec={{ passage: 'ab cd', minAccuracy: 90 }} />)
    await userEvent.type(screen.getByLabelText('Type here'), 'ab cd')
    await check()
    expect(screen.getByText(/Accuracy 100%/)).toBeTruthy()
    expect(resultOf(screen).passed).toBe(true)
  })
})

describe('fileexplorer', () => {
  const { spec } = FIXTURES.fileexplorer
  it('create a folder with the keyboard and move a file by cut and paste', async () => {
    render(<Host type="fileexplorer" spec={spec} />)
    const user = userEvent.setup()
    const tree = screen.getByRole('tree')
    // select Homework, make a folder in it
    await user.click(within(tree).getByText('Homework'))
    await user.click(screen.getByRole('button', { name: 'New folder' }))
    const name = screen.getByLabelText(/Name of the new folder in Homework/)
    await user.type(name, 'Maths{Enter}')
    expect(answerOf(screen).actions).toEqual([{ op: 'create', in: 'Homework', name: 'Maths' }])
    expect(screen.getByRole('status').textContent).toMatch(/Created the folder Maths in Homework/)
    // cut photo.png, select Homework, paste
    await user.click(within(tree).getByText('photo.png'))
    await user.keyboard('{Control>}x{/Control}')
    expect(screen.getByRole('status').textContent).toMatch(/Cut photo.png/)
    await user.click(within(tree).getByText('Homework'))
    await user.keyboard('{Control>}v{/Control}')
    expect(answerOf(screen).actions.at(-1)).toEqual({ op: 'move', path: 'photo.png', to: 'Homework' })
    await check()
    expect(resultOf(screen).passed).toBe(true)
  })
  it('a bad name is refused with a message that is announced', async () => {
    render(<Host type="fileexplorer" spec={spec} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'New folder' }))
    await user.type(screen.getByLabelText(/Name of the new folder/), 'a/b{Enter}')
    expect(screen.getByRole('alert').textContent).toMatch(/cannot be used/)
    expect(answerOf(screen).actions).toEqual([])
  })
  it('delete goes to the recycle bin, and Restore brings it back', async () => {
    render(<Host type="fileexplorer" spec={spec} />)
    const user = userEvent.setup()
    await user.click(within(screen.getByRole('tree')).getByText('photo.png'))
    await user.keyboard('{Delete}')
    expect(answerOf(screen).actions).toEqual([{ op: 'delete', path: 'photo.png' }])
    const bin = screen.getByRole('region', { name: 'Recycle bin' })
    expect(within(bin).getByText('photo.png')).toBeTruthy()
    await user.click(within(bin).getByRole('button', { name: 'Restore photo.png' }))
    expect(answerOf(screen).actions.at(-1)).toEqual({ op: 'restore', path: 'photo.png' })
  })
  it('"My Files" is where a new folder goes when the top is chosen; tabbing into the tree selects nothing', async () => {
    render(<Host type="fileexplorer" spec={spec} />)
    const user = userEvent.setup()
    await user.click(within(screen.getByRole('tree')).getByText('Homework'))
    await user.click(screen.getByRole('button', { name: 'My Files' }))
    await user.click(screen.getByRole('button', { name: 'New folder' }))
    await user.type(screen.getByLabelText(/Name of the new folder in My Files/), 'Top{Enter}')
    expect(answerOf(screen).actions).toEqual([{ op: 'create', in: '', name: 'Top' }])
    const tree = screen.getAllByRole('treeitem')
    tree[0].focus()
    expect(screen.getAllByRole('treeitem').filter((i) => i.getAttribute('aria-selected') === 'true')).toHaveLength(0)
  })
  it('the tree is a tree with levels and a keyboard-reachable selected item', async () => {
    render(<Host type="fileexplorer" spec={spec} />)
    const items = screen.getAllByRole('treeitem')
    expect(items.map((i) => i.getAttribute('aria-level'))).toEqual(['1', '1'])
    expect(items.filter((i) => i.tabIndex === 0)).toHaveLength(1)
  })
})

describe('spreadsheet', () => {
  const { spec, solution } = FIXTURES.spreadsheet
  it('typing a formula shows its value, SUM works, locked cells refuse edits, and the chart appears', async () => {
    render(<Host type="spreadsheet" spec={spec} />)
    const user = userEvent.setup()
    const b6 = document.querySelector('[data-cell="B6"]')
    await user.click(b6)
    await user.keyboard('=SUM(B2:B5){Enter}')
    expect(answerOf(screen).cells.B6).toBe('=SUM(B2:B5)')
    expect(document.querySelector('[data-cell="B6"]').textContent).toBe('60')
    // a locked cell
    await user.click(document.querySelector('[data-cell="B2"]'))
    await user.keyboard('999')
    expect(screen.getByRole('status').textContent).toMatch(/locked/)
    expect(answerOf(screen).cells.B2).toBeUndefined()
    // the chart
    await user.clear(screen.getByLabelText('Range to chart'))
    await user.type(screen.getByLabelText('Range to chart'), 'b2:b5')
    await user.click(screen.getByRole('button', { name: 'Show chart' }))
    expect(answerOf(screen).chart).toEqual({ range: 'B2:B5' })
    expect(screen.getByRole('img', { name: /Bar chart of B2:B5/ })).toBeTruthy()
    await check()
    expect(resultOf(screen).passed).toBe(true)
  })
  it('an error shows as text, not a crash, and a bad range is explained', async () => {
    render(<Host type="spreadsheet" spec={spec} />)
    const user = userEvent.setup()
    await user.click(document.querySelector('[data-cell="C2"]'))
    await user.keyboard('=1/0{Enter}')
    expect(document.querySelector('[data-cell="C2"]').textContent).toBe('#DIV/0!')
    await user.type(screen.getByLabelText('Range to chart'), 'Z1:Z9')
    await user.click(screen.getByRole('button', { name: 'Show chart' }))
    expect(screen.getByRole('alert').textContent).toMatch(/inside the sheet/)
  })
  it('cells have names and the grid can be walked with the arrow keys', async () => {
    render(<Host type="spreadsheet" spec={spec} />)
    const user = userEvent.setup()
    const a1 = document.querySelector('[data-cell="A1"]')
    a1.focus()
    await user.keyboard('{ArrowDown}{ArrowRight}')
    expect(screen.getByRole('status').textContent).toMatch(/B2: 20, locked/)
    expect(screen.getByRole('grid')).toHaveAttribute('aria-rowcount', '6')
  })
  it('the grid and formula bar stay left to right inside an Arabic page', async () => {
    await i18n.changeLanguage('ar')
    document.documentElement.dir = 'rtl'
    render(<Host type="spreadsheet" spec={spec} />)
    expect(screen.getByRole('grid').closest('[dir]')).toHaveAttribute('dir', 'ltr')
    expect(document.querySelector('.task-formula-bar')).toHaveAttribute('dir', 'ltr')
    void solution
  })
})

describe('fillblanks', () => {
  const { spec } = FIXTURES.fillblanks
  it('dropdown and typed blanks; wrong ones are marked after Check', async () => {
    render(<Host type="fillblanks" spec={spec} />)
    const user = userEvent.setup()
    const select = screen.getByLabelText('Blank 1')
    expect(select.tagName).toBe('SELECT')
    expect([...select.options].map((o) => o.value).sort()).toEqual(['', 'CPU', 'Mouse', 'Screen'].sort())
    await user.selectOptions(select, 'Mouse')
    await user.type(screen.getByLabelText('Blank 2'), 'hard disk')
    expect(answerOf(screen)).toEqual({ blanks: { cpu: 'Mouse', disk: 'hard disk' } })
    await check()
    expect(resultOf(screen).passed).toBe(false)
    expect(screen.getAllByText('✗')).toHaveLength(1)
    await user.selectOptions(select, 'CPU')
    await check()
    expect(resultOf(screen).passed).toBe(true)
  })
  it('the accepted answers are not in the page', () => {
    const { container } = render(<Host type="fillblanks" spec={spec} />)
    expect(container.innerHTML).not.toContain('processor')
  })
})

describe('passwordmeter', () => {
  const { spec } = FIXTURES.passwordmeter
  it('the password stays in the page: not in the answer, not in storage, not on the network', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('no network')))
    localStorage.clear()
    sessionStorage.clear()
    render(<Host type="passwordmeter" spec={spec} />)
    const user = userEvent.setup()
    const secret = 'Tiger!Lamp7Moon-Zebra'
    await user.type(screen.getByLabelText('Make up a practice password'), secret)
    const answer = answerOf(screen)
    expect(Object.keys(answer).sort()).toEqual(['passed', 'rules'])
    expect(JSON.stringify(answer)).not.toContain('Tiger')
    expect(answer.passed).toBe(true)
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(document.cookie).toBe('')
    expect(fetchSpy).not.toHaveBeenCalled()
    await check()
    expect(resultOf(screen).passed).toBe(true)
    expect(screen.getByTestId('answer').textContent).not.toContain('Zebra')
    fetchSpy.mockRestore()
  })
  it('the field is a password field that asks not to be remembered, with a show button and live rules', async () => {
    render(<Host type="passwordmeter" spec={spec} />)
    const user = userEvent.setup()
    const field = screen.getByLabelText('Make up a practice password')
    expect(field).toHaveAttribute('type', 'password')
    expect(field).toHaveAttribute('autocomplete', 'off')
    await user.type(field, 'abc')
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', 'Weak: easy to guess')
    await user.click(screen.getByRole('button', { name: 'Show the password' }))
    expect(field).toHaveAttribute('type', 'text')
    expect(screen.getByText(/Do NOT type a password you really use/)).toBeTruthy()
    expect(screen.getByRole('list', { name: 'What makes a password strong' }).children).toHaveLength(spec.required.length)
    await check()
    expect(resultOf(screen).passed).toBe(false)
  })
})

describe('right to left', () => {
  it('translated labels are used and the workspaces still render in Arabic', async () => {
    await i18n.changeLanguage('ar')
    document.documentElement.dir = 'rtl'
    render(<Host type="match" spec={FIXTURES.match.spec} />)
    expect(screen.getByText(/اختر عنصراً من القائمة الأولى/)).toBeTruthy()
  })
})

describe('robot_grid', () => {
  const { spec, solution } = FIXTURES.robot_grid
  const solved = { ...solution }

  it('shows the visible world and the goals, but nothing about the hidden worlds', () => {
    const { container } = render(<Host type="robot_grid" spec={spec} initial={{ mode: 'text', text: '' }} />)
    expect(screen.getByRole('img', { name: /Robot world, 4 columns by 3 rows/ })).toBeTruthy()
    expect(screen.getByText('End on the goal square')).toBeTruthy()
    expect(screen.getByText(/also work in 2 other worlds/)).toBeTruthy()
    expect(container.innerHTML).not.toContain('"S.",".G"')
    expect(container.querySelector('a, img, iframe, script')).toBeNull()
  })

  it('runs the program for practice: Step moves one step and says it in words; Reset brings the robot back', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_grid" spec={spec} initial={{ mode: 'text', text: 'move_forward(2)\nturn_right()\n' }} />)
    await user.click(screen.getByRole('button', { name: 'Step' }))
    expect(screen.getByText('Steps: 1 of 60')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Step' }))
    expect(screen.getByText('Steps: 2 of 60')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Steps: 0 of 60')).toBeTruthy()
  })

  it('says in plain words where the robot hit a wall', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_grid" spec={spec} initial={{ mode: 'text', text: 'turn_right()\nmove_forward(2)\nturn_left()\nmove_forward(1)\n' }} />)
    // jump to the end: Instant speed is the fastest slider position; the run finishes by itself
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText(/Your robot hit a wall at step/, {}, { timeout: 4000 })).toBeTruthy()
  })

  it('shows a friendly, line-numbered error for a typo and does not run it', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_grid" spec={spec} initial={{ mode: 'text', text: 'move_forward(1)\nmoev_forward(2)\n' }} />)
    await user.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText("line 2: I don't know the word 'moev_forward'. Did you mean move_forward?")).toBeTruthy()
    expect(screen.getByText('Steps: 0 of 60')).toBeTruthy()
  })

  it('Check marks the goals and every world, hidden ones only by how they failed', async () => {
    const user = userEvent.setup()
    const lucky = { mode: 'text', text: 'for _ in range(1):\n    move_forward(3)\nturn_right()\nmove_forward(2)\n' }
    render(<Host type="robot_grid" spec={spec} initial={lucky} />)
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(false)
    expect(await screen.findByText(/This world: worked/)).toBeTruthy()
    expect(screen.getAllByText(/Hidden world \d: /).length).toBe(2)
  })

  it('a mixed-mode task can move a program from text to blocks and back', async () => {
    const user = userEvent.setup()
    render(<Host type="robot_grid" spec={spec} initial={solved} />)
    await user.click(screen.getByRole('button', { name: 'Blocks' }))
    await waitFor(() => expect(answerOf(screen).mode).toBe('blocks'))
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Python text' }))
    expect(answerOf(screen).mode).toBe('text')
    expect(answerOf(screen).text).toContain('while not on_goal():')
  })
})

describe('circuit', () => {
  const { spec, solution } = FIXTURES.circuit
  const addPart = (name) => userEvent.click(screen.getByRole('button', { name }))
  const connect = async (user, from, to) => {
    await user.selectOptions(screen.getByLabelText('From terminal'), from)
    await user.selectOptions(screen.getByLabelText('To terminal'), to)
    await user.click(screen.getByRole('button', { name: 'Connect' }))
  }

  it('shows the parts to add and the situations to try, but not what must be true', () => {
    const { container } = render(<Host type="circuit" spec={spec} />)
    expect(screen.getByRole('button', { name: 'Add a Battery (0 left)' })).toBeDisabled() // the battery is fixed and already placed
    expect(screen.getByRole('button', { name: 'Add a LED (1 left)' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Switch open' })).toBeTruthy()
    expect(screen.getByText(/This is a simulation/)).toBeTruthy()
    expect(container.innerHTML).not.toContain('resistorInSeriesWithLed')
    expect(container.querySelector('a, img, iframe, script')).toBeNull()
  })

  it('builds a circuit with the buttons and lists only (no mouse), then Check passes', async () => {
    const user = userEvent.setup()
    render(<Host type="circuit" spec={spec} />)
    await addPart('Add a Switch (1 left)')
    await addPart('Add a Resistor (1 left)')
    await addPart('Add a LED (1 left)')
    await user.click(screen.getByText('Connect parts with lists (no dragging needed)'))
    await connect(user, 'Battery 1, plus (+)', 'Switch 1, end 1')
    await connect(user, 'Switch 1, end 2', 'Resistor 1, end 1')
    await connect(user, 'Resistor 1, end 2', 'LED 1, anode (+, longer leg)')
    await connect(user, 'LED 1, cathode (−, flat bar)', 'Battery 1, minus (−)')
    expect(answerOf(screen).wires).toHaveLength(4)
    // the live panel explains why the LED is off, then it lights when the switch is closed
    expect(screen.getByText('LED 1 is off because Switch 1 is open.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Switch 1: open/ }))
    expect(screen.getByText(/LED 1 is lit brightly: 10\.9 mA flows through it\./)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(true)
    expect(screen.getAllByText('Everything is as it should be.').length).toBe(2)
  })

  it('a missing resistor burns the LED out and says why; Undo takes the last wire back', async () => {
    const user = userEvent.setup()
    render(<Host type="circuit" spec={spec} initial={{ parts: [...solution.parts.filter((p) => p.id !== 'resistor1')], wires: [{ a: 'battery1.+', b: 'switch1.1' }, { a: 'switch1.2', b: 'led1.a' }, { a: 'led1.k', b: 'battery1.-' }] }} />)
    await user.click(screen.getByRole('button', { name: /Switch 1: open/ }))
    expect(screen.getByText(/LED 1 burned out! It carried 243\.9 mA/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'CHECK' }))
    expect(resultOf(screen).passed).toBe(false)
    expect(screen.getAllByText('Something burned out.').length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Add a Resistor (1 left)' }))
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(answerOf(screen).parts.some((p) => p.id === 'resistor1')).toBe(false)
  })

  it('the selected part can be changed or removed, a fixed part cannot', async () => {
    const user = userEvent.setup()
    render(<Host type="circuit" spec={spec} initial={{ ...solution, inputs: {} }} />)
    await user.click(screen.getByText('Connect parts with lists (no dragging needed)'))
    await user.click(screen.getByRole('button', { name: 'Resistor 1', pressed: false }))
    await user.selectOptions(screen.getByLabelText('Resistance'), '470')
    expect(answerOf(screen).parts.find((p) => p.id === 'resistor1').ohms).toBe(470)
    await user.click(screen.getByRole('button', { name: 'Remove selected' }))
    expect(answerOf(screen).parts.some((p) => p.id === 'resistor1')).toBe(false)
    expect(answerOf(screen).wires.some((w) => w.a.startsWith('resistor1') || w.b.startsWith('resistor1'))).toBe(false) // its wires went with it
    await user.click(screen.getByRole('button', { name: 'Battery 1', pressed: false }))
    expect(screen.getByRole('button', { name: 'Remove selected' })).toBeDisabled()
    expect(screen.getByText(/fixed: this part cannot be changed or removed/)).toBeTruthy()
  })

  it('a push button works while it is held: Space down and Space up', async () => {
    const user = userEvent.setup()
    const buzzer = { prompt: 'x', parts: { battery: 1, button: 1, buzzer: 1 }, fixed: [{ id: 'battery1', type: 'battery', volts: 3, x: 40, y: 40 }], states: [{ label: 'Pressed', inputs: { button1: true }, expect: [{ part: 'buzzer', state: 'on' }] }] }
    const circuit = { parts: [{ id: 'battery1', type: 'battery', volts: 3, x: 40, y: 40 }, { id: 'button1', type: 'button', x: 200, y: 40 }, { id: 'buzzer1', type: 'buzzer', x: 360, y: 40 }], wires: [{ a: 'battery1.+', b: 'button1.1' }, { a: 'button1.2', b: 'buzzer1.1' }, { a: 'buzzer1.2', b: 'battery1.-' }] }
    render(<Host type="circuit" spec={buzzer} initial={circuit} />)
    expect(screen.getByText('Buzzer 1 is off because Push button 1 is not pressed.')).toBeTruthy()
    const hold = screen.getByRole('button', { name: 'Push button 1: press and hold' })
    hold.focus()
    await user.keyboard('[Space>]') // Space down (and held)
    expect(screen.getByText(/Buzzer 1 is sounding/)).toBeTruthy()
    await user.keyboard('[/Space]')
    expect(screen.getByText('Buzzer 1 is off because Push button 1 is not pressed.')).toBeTruthy()
  })
})
