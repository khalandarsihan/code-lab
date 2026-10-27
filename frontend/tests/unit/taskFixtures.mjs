// One valid example of every task type: the spec, the canonical answer, a few wrong answers, and strings that must
// never appear in the public spec. Used by the checker tests; the same examples are shown in the README.
// A tiny invented fruit dataset for the machine-learning fixtures: two kinds of fruit told apart by length and roundness.
const row = (id, length, roundness, y, extra = {}) => ({ id, x: { length, roundness }, y, ...extra })
const FRUIT = () => ({
  id: 'mini-fruit',
  features: [{ name: 'length', kind: 'numeric', min: 0, max: 20 }, { name: 'roundness', kind: 'numeric', min: 0, max: 10 }],
  labels: [{ id: 'apple', name: 'Apple' }, { id: 'banana', name: 'Banana' }],
  rows: [
    row('a1', 7, 9, 'apple', { show: { shape: 'apple', colour: 'red', size: 3, caption: 'Round red fruit' } }), row('a2', 8, 8, 'apple'), row('a3', 6, 9, 'apple'), row('a4', 9, 8, 'apple'),
    row('b1', 18, 2, 'banana', { show: { shape: 'banana', colour: 'yellow', size: 4, caption: 'Long yellow fruit' } }), row('b2', 16, 3, 'banana'), row('b3', 19, 1, 'banana'), row('b4', 17, 2, 'banana'),
    row('a5', 7.5, 8.5, 'apple'), row('b5', 17.5, 2.5, 'banana'),
    row('h1', 8, 9, 'apple'), row('h2', 6.5, 8, 'apple'), row('h3', 9, 9, 'apple'), row('h4', 18, 3, 'banana'), row('h5', 16.5, 2, 'banana'), row('h6', 19, 2, 'banana'),
  ],
  splits: { train: ['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'b3', 'b4'], test: ['a5', 'b5'], hidden_test: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] },
})

export const FIXTURES = {
  mcq: {
    spec: { question: 'What does the CPU do?', options: ['Stores photos', 'Does the thinking and calculating', 'Shows the picture', 'Plays sound'], correct: [1], explanation: 'The CPU is the brain: it follows instructions and calculates.' },
    solution: { selected: [1] },
    wrong: [{ selected: [0] }, { selected: [0, 1] }, { selected: [] }, { selected: [9] }],
    secrets: ['"correct"', 'brain'],
  },
  match: {
    spec: { prompt: 'Match each device to its job.', pairs: [{ left: 'Keyboard', right: 'Type letters' }, { left: 'Printer', right: 'Print on paper' }, { left: 'Speaker', right: 'Play sound' }], distractors: ['Store power'] },
    solution: { matches: { 0: 'Type letters', 1: 'Print on paper', 2: 'Play sound' } },
    wrong: [{ matches: { 0: 'Print on paper', 1: 'Type letters', 2: 'Play sound' } }, { matches: { 0: 'Type letters' } }],
    secrets: ['pairs'],
  },
  sort: {
    spec: { prompt: 'Sort into Input, Output and Storage.', buckets: { Input: ['Mouse', 'Microphone'], Output: ['Monitor', 'Speaker'], Storage: ['Pen drive'] } },
    solution: { placement: { Mouse: 'Input', Microphone: 'Input', Monitor: 'Output', Speaker: 'Output', 'Pen drive': 'Storage' } },
    wrong: [{ placement: { Mouse: 'Output', Microphone: 'Input', Monitor: 'Output', Speaker: 'Output', 'Pen drive': 'Storage' } }, { placement: {} }],
    secrets: [],
  },
  sortOrder: {
    type: 'sort',
    spec: { prompt: 'Put the steps in order.', items: ['Plan the slides', 'Write the text', 'Add pictures', 'Practise'], order: [0, 1, 2, 3] },
    solution: { order: ['Plan the slides', 'Write the text', 'Add pictures', 'Practise'] },
    wrong: [{ order: ['Write the text', 'Plan the slides', 'Add pictures', 'Practise'] }, { order: [] }],
    secrets: [],
  },
  hotspot: {
    spec: {
      prompt: 'Tap the parts that look suspicious.',
      kind: 'email',
      segments: [
        { id: 'from', part: 'from', text: 'Kricket Prize Team <win@kricket-prize.example>', suspicious: true, reason: 'The sender name is odd and the address is not one you know.' },
        { id: 'subject', part: 'subject', text: 'YOU WON! Reply in 1 hour!', suspicious: true, reason: 'Shouting and a tight deadline are pressure tricks.' },
        { id: 'greeting', part: 'body', text: 'Dear student,', suspicious: false, reason: 'A greeting alone is not a warning sign.' },
        { id: 'ask', part: 'body', text: 'Send us your password to get your prize.', suspicious: true, reason: 'Nobody honest asks for your password.' },
        { id: 'sign', part: 'footer', text: 'From your school office', suspicious: false },
      ],
    },
    solution: { selected: ['from', 'subject', 'ask'] },
    wrong: [{ selected: ['from', 'subject'] }, { selected: ['from', 'subject', 'ask', 'sign'] }, { selected: ['greeting'] }],
    secrets: ['"suspicious"', 'pressure tricks', 'Nobody honest'],
  },
  scenario: {
    spec: {
      title: 'A stranger messages you',
      start: 'n1',
      nodes: {
        n1: { text: 'Someone you do not know asks where you live.', choices: [{ label: 'Tell them your street', next: 'n2', feedback: 'Never share where you live with strangers.', safe: false }, { label: 'Do not answer and tell a trusted adult', next: 'n3', feedback: 'Good choice: stop talking and tell an adult.', safe: true }] },
        n2: { text: 'They now know where you live. You feel worried.', end: 'unsafe' },
        n3: { text: 'Your parent helps you block them. You are safe.', end: 'safe' },
      },
    },
    solution: { path: [1] },
    wrong: [{ path: [0] }, { path: [] }],
    secrets: ['feedback', 'Good choice', '"safe"', 'unsafe', 'good', 'bad'],
  },
  typing: {
    spec: { passage: 'Sara plays cricket every day.', minAccuracy: 90, minWpm: 5 },
    solution: { typed: 'Sara plays cricket every day.', elapsedMs: 20000 },
    wrong: [{ typed: 'Sara plays', elapsedMs: 5000 }, { typed: 'Xxxx xxxxx xxxxxxx xxxxx xxx.', elapsedMs: 20000 }],
    secrets: [],
  },
  fileexplorer: {
    spec: {
      prompt: 'Make a folder called Maths inside Homework, then rename it.',
      initial: [{ name: 'Homework', type: 'folder', children: [] }, { name: 'photo.png', type: 'file' }],
      goals: [{ label: 'The folder Homework/Maths exists', type: 'exists', path: 'Homework/Maths', kind: 'folder' }, { label: 'photo.png is in Homework', type: 'moved', from: 'photo.png', to: 'Homework' }],
    },
    solution: { actions: [{ op: 'create', in: 'Homework', name: 'Maths' }, { op: 'move', path: 'photo.png', to: 'Homework' }] },
    wrong: [{ actions: [{ op: 'create', in: 'Homework', name: 'Maths' }] }, { actions: [{ op: 'move', path: 'nothing', to: 'Homework' }] }],
    secrets: ['goals', 'The folder Homework/Maths exists'],
  },
  spreadsheet: {
    spec: {
      prompt: 'Total the marks in column B.',
      rows: 6,
      cols: 3,
      cells: { A1: 'Name', B1: 'Marks', A2: 'Asha', B2: '20', A3: 'Ravi', B3: '15', A4: 'Meena', B4: '25', A5: 'Joel', B5: '0', A6: 'Total' },
      locked: ['B2'],
      chart: true,
      goals: [
        { label: 'B6 shows the total, 60', type: 'value', cell: 'B6', equals: 60 },
        { label: 'B6 uses SUM', type: 'formula', cell: 'B6', functions: ['SUM'], references: ['B2:B5'] },
        { label: 'The chart shows B2:B5', type: 'chart', range: 'B2:B5' },
      ],
    },
    solution: { cells: { B5: '0', B6: '=SUM(B2:B5)' }, chart: { range: 'B2:B5' } },
    wrong: [{ cells: { B6: '=SUM(B2:B3)' }, chart: { range: 'B2:B5' } }, { cells: { B6: '=SUM(B2:B5)' }, chart: null }],
    secrets: ['goals', 'uses SUM', '"equals"'],
  },
  fillblanks: {
    spec: { prompt: 'Complete the sentence.', text: 'The {blank:cpu} is the brain of the computer. Files are kept on the {blank:disk}.', blanks: { cpu: { answers: ['CPU', 'processor'], options: ['CPU', 'Mouse', 'Screen'] }, disk: { answers: ['hard disk', 'disk'] } } },
    solution: { blanks: { cpu: 'CPU', disk: 'hard disk' } },
    wrong: [{ blanks: { cpu: 'Mouse', disk: 'hard disk' } }, { blanks: { cpu: 'CPU' } }],
    secrets: ['processor', '"answers"', 'hard disk'],
  },
  passwordmeter: {
    spec: { prompt: 'Make a strong password for the practice meter.', minLength: 12, required: ['length', 'lower', 'upper', 'digit', 'symbol', 'notCommon'], avoid: ['Asha'] },
    solution: { rules: { length: true, lower: true, upper: true, digit: true, symbol: true, notCommon: true }, passed: true },
    wrong: [{ rules: { length: false, lower: true, upper: true, digit: true, symbol: true, notCommon: true }, passed: false }, { rules: { length: true, lower: true, upper: true, digit: true, symbol: true, notCommon: true }, passed: false }, { rules: { length: true } }],
    secrets: [],
  },
  robot_grid: {
    spec: {
      prompt: 'Help the robot follow the path to the goal.',
      world: { rows: ['S...', '###.', '...G'], stepLimit: 60 },
      hiddenWorlds: [{ rows: ['S..', '##.', '..G'], stepLimit: 60 }, { rows: ['S.', '.G'], stepLimit: 60 }],
      allowedBlocks: ['move_forward', 'turn_left', 'turn_right', 'repeat_until', 'if_else', 'front_is_clear', 'on_goal'],
      mode: 'both',
      starter: { text: 'move_forward(1)\n' },
      rules: { reachGoal: true, avoidWalls: true, mustUseLoop: true, maxBlocks: 6 },
    },
    solution: { mode: 'text', text: 'while not on_goal():\n    if front_is_clear():\n        move_forward(1)\n    else:\n        turn_right()\n' },
    wrong: [
      { mode: 'text', text: 'move_forward(3)\nturn_right()\nmove_forward(2)\n' }, // solves only the world the student can see
      { mode: 'text', text: 'move_forward(9)\n' },
      { mode: 'text', text: 'moev_forward(1)\n' },
      { mode: 'text', text: 'while not on_goal():\n    pass\n' },
      { mode: 'blocks', blocks: { blocks: { blocks: [] } } },
    ],
    secrets: ['"hiddenWorlds"', '"rows":["S..","##.","..G"]', '"rows":["S.",".G"]'],
  },
  robot_nav: {
    spec: {
      prompt: 'Drive up to the wall and stop about 20 cm from it, whatever the size of the room.',
      world: { name: 'Room', width: 240, height: 100, start: { x: 20, y: 50, heading: 90 }, robot: { sensors: { distance: ['front'] } }, maxTime: 30 },
      hiddenWorlds: [
        { name: 'Short room', width: 200, height: 100, start: { x: 30, y: 50, heading: 90 }, robot: { sensors: { distance: ['front'] } }, maxTime: 30 },
        { name: 'Long room', width: 300, height: 100, start: { x: 40, y: 50, heading: 90 }, robot: { sensors: { distance: ['front'] } }, maxTime: 30 },
      ],
      allowedBlocks: ['drive', 'stop', 'wait', 'repeat_until', 'forever', 'if', 'if_else', 'distance', 'compare', 'not'],
      mode: 'both',
      starter: { text: 'drive(60)\n' },
      graph: ['distance'],
      rules: { stopGap: { min: 15, max: 25 }, programEnds: true, noCollisions: true, mustUseSensors: ['distance'] },
    },
    solution: { mode: 'text', text: 'while distance() > 24:\n    drive(60)\nstop()\n' },
    wrong: [
      { mode: 'text', text: 'drive(60)\nwait(10.9)\nstop()\n' }, // lucky timing: right in the visible room only
      { mode: 'text', text: 'drive(100)\nwait(15)\nstop()\n' }, // hits the wall
      { mode: 'text', text: 'drive(60\n' },
      { mode: 'text', text: 'x = light()\n' },
      { mode: 'blocks', blocks: { blocks: { blocks: [] } } },
    ],
    secrets: ['"hiddenWorlds"', '"width":200', '"width":300', 'Short room', 'Long room'],
  },
  robot_sumo: {
    spec: {
      prompt: 'Push every opponent out of the ring. Stay in it yourself.',
      world: {
        name: 'Ring', arena: { shape: 'ring', r: 60 }, start: { x: 25, y: 60, heading: 90 },
        robot: { lineAhead: 2, sensors: { distance: ['front', 'left', 'right'], line: ['left', 'right'] } },
        lines: [{ circle: { x: 60, y: 60, r: 58.5 }, width: 3 }],
        opponent: { strategy: 'sparring', start: { x: 90, y: 60, heading: 270 } },
        maxTime: 20,
      },
      opponents: [
        { strategy: 'idle', start: { x: 60, y: 95, heading: 0 } },
        { strategy: 'idle', start: { x: 60, y: 25, heading: 180 } },
        { strategy: 'sparring', start: { x: 95, y: 60, heading: 270 } },
      ],
      beat: 3,
      allowedBlocks: ['forever', 'if_else', 'if', 'drive', 'turn', 'move', 'wait', 'stop', 'distance', 'line_left', 'line_right', 'compare', 'and_or', 'not', 'number'],
      mode: 'both',
      starter: { text: 'drive(100)\nwait(10)\n' },
      rules: { mustUseConditional: true },
      challenge: { metric: 'totalTime', tiers: { bronze: 40, silver: 28, gold: 20 } },
    },
    solution: { mode: 'text', text: 'while True:\n    if line_left() < 50 or line_right() < 50:\n        move(-12)\n        turn(150)\n    elif distance() < 80:\n        drive(100)\n        wait(0.25)\n    else:\n        turn(25)\n' },
    wrong: [
      { mode: 'text', text: 'drive(100)\nwait(10)\n' }, // charges straight ahead: the opponents are not there
      { mode: 'text', text: 'while True:\n    turn(20)\n' }, // only spins
      { mode: 'text', text: 'while True:\n    drive(100)\n' }, // drives out of the ring
      { mode: 'text', text: 'drive(\n' },
      { mode: 'blocks', blocks: { blocks: { blocks: [] } } },
    ],
    secrets: ['"opponents"', '"strategy":"idle"', '"strategy":"sparring","start":{"x":95', 'bronze', '"tiers"'],
  },
  circuit: {
    spec: {
      prompt: 'Light the LED with the switch, without burning it out.',
      parts: { battery: 1, resistor: 1, led: 1, switch: 1 },
      fixed: [{ id: 'battery1', type: 'battery', volts: 4.5, x: 60, y: 200 }],
      batteryVolts: [3, 4.5],
      states: [
        { label: 'Switch open', inputs: { switch1: false }, expect: [{ part: 'led', state: 'on', max: 0 }] },
        { label: 'Switch closed', inputs: { switch1: true }, expect: [{ part: 'led', state: 'on' }, { metric: 'ledMa', min: 3, max: 18 }, { metric: 'totalMa', max: 25 }] },
      ],
      rules: [{ rule: 'resistorInSeriesWithLed' }],
    },
    solution: {
      parts: [
        { id: 'battery1', type: 'battery', volts: 4.5, x: 60, y: 200 },
        { id: 'switch1', type: 'switch', x: 200, y: 60 },
        { id: 'resistor1', type: 'resistor', ohms: 220, x: 340, y: 60 },
        { id: 'led1', type: 'led', x: 480, y: 200 },
      ],
      wires: [{ a: 'battery1.+', b: 'switch1.1' }, { a: 'switch1.2', b: 'resistor1.1' }, { a: 'resistor1.2', b: 'led1.a' }, { a: 'led1.k', b: 'battery1.-' }],
    },
    wrong: [
      // no resistor: the LED burns out
      { parts: [{ id: 'battery1', type: 'battery', volts: 4.5 }, { id: 'switch1', type: 'switch' }, { id: 'led1', type: 'led' }], wires: [{ a: 'battery1.+', b: 'switch1.1' }, { a: 'switch1.2', b: 'led1.a' }, { a: 'led1.k', b: 'battery1.-' }] },
      // the LED the wrong way round: never lights
      { parts: [{ id: 'battery1', type: 'battery', volts: 4.5 }, { id: 'switch1', type: 'switch' }, { id: 'resistor1', type: 'resistor', ohms: 220 }, { id: 'led1', type: 'led' }], wires: [{ a: 'battery1.+', b: 'switch1.1' }, { a: 'switch1.2', b: 'resistor1.1' }, { a: 'resistor1.2', b: 'led1.k' }, { a: 'led1.a', b: 'battery1.-' }] },
      // the switch is not in the loop: the LED is always on
      { parts: [{ id: 'battery1', type: 'battery', volts: 4.5 }, { id: 'switch1', type: 'switch' }, { id: 'resistor1', type: 'resistor', ohms: 220 }, { id: 'led1', type: 'led' }], wires: [{ a: 'battery1.+', b: 'resistor1.1' }, { a: 'resistor1.2', b: 'led1.a' }, { a: 'led1.k', b: 'battery1.-' }] },
      // more parts than the task allows
      { parts: [{ id: 'battery1', type: 'battery', volts: 4.5 }, { id: 'led1', type: 'led' }, { id: 'led2', type: 'led' }], wires: [] },
      // the fixed battery was changed
      { parts: [{ id: 'battery1', type: 'battery', volts: 3 }], wires: [] },
    ],
    secrets: ['"expect"', '"ledMa"', '"resistorInSeriesWithLed"', '"totalMa"'],
  },
  automation: {
    spec: {
      prompt: 'Keep the room warm: the temperature must stay between 20 and 26 degrees, without the heater flickering on and off.',
      env: {
        id: 'room', title: 'Cold room', scene: 'greenhouse', dt: 60, duration: 3600, seed: 5,
        vars: { temperature: { unit: '°C', min: 0, max: 50, init: 15, safe: [20, 26] }, outside: { unit: '°C', min: -20, max: 50, init: 5 } },
        sensors: [{ name: 'temperature', var: 'temperature', noise: 0.2, round: 0.1 }],
        actuators: [{ name: 'heater', kind: 'onoff', effects: [{ var: 'temperature', perSecond: 0.02 }], cost: { energy: 2 } }],
        dynamics: [{ id: 'cooling', kind: 'drift', var: 'temperature', toward: { var: 'outside' }, rate: 0.0005 }],
        keyVars: ['temperature'],
      },
      hiddenScenarios: [
        { label: 'colder day', seed: 11, vars: { outside: { init: -5 } } },
        { label: 'cold start', seed: 12, vars: { temperature: { init: 10 } }, goals: { warm: { atLeast: 70 } } },
      ],
      allowedBlocks: ['sense', 'turn_on', 'turn_off', 'forever', 'if', 'if_else', 'compare', 'set', 'var', 'bool', 'number'],
      mode: 'both',
      starter: { text: 'while True:\n    pass\n' },
      graph: ['temperature'],
      goals: [
        { rule: 'inRange', id: 'warm', var: 'temperature', min: 20, max: 26, atLeast: 80 },
        { rule: 'maxSwitches', actuator: '*', atMost: 20 },
        { rule: 'mustUseVariable' },
      ],
    },
    solution: { mode: 'text', text: 'heating = True\nwhile True:\n    t = read_sensor("temperature")\n    if t < 21:\n        heating = True\n    elif t > 24:\n        heating = False\n    if heating:\n        turn_on("heater")\n    else:\n        turn_off("heater")\n' },
    wrong: [
      { mode: 'text', text: 'while True:\n    if read_sensor("temperature") < 22:\n        turn_on("heater")\n    else:\n        turn_off("heater")\n' }, // flickers: too many switches, and no variable
      { mode: 'text', text: 'turn_on("heater")\nwhile True:\n    pass\n' }, // far too hot
      { mode: 'text', text: 'while True:\n    turn_on("heeter")\n' },
      { mode: 'text', text: 'while True\n    pass\n' },
      { mode: 'blocks', blocks: { blocks: { blocks: [] } } },
    ],
    secrets: ['"hiddenScenarios"', 'colder day', 'cold start', '"init":-5'],
  },
  trace_table: {
    spec: { prompt: 'Fill in the table: what does each variable hold after each step?', program: 'total = 0\nfor i in range(3):\n    total = total + i * 2\n' },
    solution: { cells: { '0.total': '0', '1.total': '0', '1.i': '0', '2.total': '0', '2.i': '0', '3.total': '0', '3.i': '1', '4.total': '2', '4.i': '1', '5.total': '2', '5.i': '2', '6.total': '6', '6.i': '2' } },
    wrong: [{ cells: { '0.total': '0' } }, { cells: { '0.total': '1', '1.total': '0', '1.i': '0' } }, { cells: {} }],
    secrets: [],
  },
  ml_classify: {
    spec: {
      prompt: 'Teach the model what an apple and a banana look like, using as few examples as you can.',
      dataset: FRUIT(),
      model: { k: 1, distance: 'euclidean', scale: 'minmax' },
      plot: ['length', 'roundness'],
      goals: { minAccuracy: 0.8, maxExamples: 6, minExamples: 2, minPerClass: 1 },
    },
    solution: { taught: { a1: 'apple', a2: 'apple', b1: 'banana', b2: 'banana' } },
    wrong: [
      { taught: {} },
      { taught: { a1: 'apple', a2: 'apple', a3: 'apple', a4: 'apple' } }, // only one group taught
      { taught: { a1: 'banana', a2: 'banana', b1: 'apple', b2: 'apple' } }, // taught the wrong way round
      { taught: { a1: 'apple', a2: 'apple', a3: 'apple', b1: 'banana', b2: 'banana', b3: 'banana', b4: 'banana' } }, // too many examples
      { taught: { h1: 'apple', b1: 'banana' } }, // a hidden item is not in the pool
      { taught: { a1: 'cherry', b1: 'banana' } }, // a group that does not exist
    ],
    secrets: ['hidden_test', '"minAccuracy"', '"h1"', '"h6"'],
  },
  ml_tree: {
    spec: {
      prompt: 'Build a tree that tells apples from bananas.',
      dataset: FRUIT(),
      goals: { minAccuracy: 0.8, maxDepth: 2, minTrainAccuracy: 0.9 },
      compare: { maxDepth: 1 },
    },
    solution: { tree: { feature: 'length', threshold: 12, yes: { label: 'apple' }, no: { label: 'banana' } } },
    wrong: [
      { tree: { label: null } },
      { tree: { label: 'apple' } }, // right half the time
      { tree: { feature: 'length', threshold: 12, yes: { label: 'banana' }, no: { label: 'apple' } } }, // flipped
      { tree: { feature: 'length', threshold: 12, yes: { label: 'apple' }, no: { label: null } } }, // unfinished
      { tree: { feature: 'weight', threshold: 12, yes: { label: 'apple' }, no: { label: 'banana' } } }, // no such feature
      { tree: { feature: 'length', threshold: 12, yes: { feature: 'roundness', threshold: 5, yes: { feature: 'length', threshold: 3, yes: { label: 'apple' }, no: { label: 'apple' } }, no: { label: 'apple' } }, no: { label: 'banana' } } }, // too deep
    ],
    secrets: ['hidden_test', '"minAccuracy"', '"h4"', '"minTrainAccuracy"'],
  },
  ml_intent: {
    spec: {
      prompt: 'Help the school chatbot answer questions. First write rules, then teach it with examples.',
      intents: [
        { id: 'hours', name: 'School hours', reply: 'School starts at 8 and finishes at 2.' },
        { id: 'lunch', name: 'Lunch', reply: 'Lunch is at 12 in the hall.' },
        { id: 'lost', name: 'Lost property', reply: 'Lost things are kept in the office.' },
      ],
      fallback: 'Sorry, I do not know. Please ask your teacher.',
      practice: [
        { text: 'What time does school start?', intent: 'hours' },
        { text: 'Where do we eat lunch?', intent: 'lunch' },
        { text: 'I lost my pencil case', intent: 'lost' },
        { text: 'When does the day finish?', intent: 'hours' },
      ],
      hiddenPhrases: [
        { text: 'When does school finish today?', intent: 'hours' },
        { text: 'What time do lessons begin?', intent: 'hours' },
        { text: 'What is for lunch?', intent: 'lunch' },
        { text: 'Where can we have our lunch?', intent: 'lunch' },
        { text: 'I cannot find my water bottle, it is lost', intent: 'lost' },
        { text: 'Someone found my lost jumper', intent: 'lost' },
      ],
      goals: { rulesAccuracy: 0.3, learnAccuracy: 0.8, learnBeatsRules: true, minRules: 2, minPhrasesPerIntent: 2 },
    },
    solution: {
      rules: [{ keyword: 'lunch', intent: 'lunch' }, { keyword: 'lost', intent: 'lost' }],
      examples: {
        hours: ['what time does school start', 'when does school finish', 'when do lessons begin'],
        lunch: ['where do we eat lunch', 'what is for lunch', 'where can we have lunch'],
        lost: ['I lost my pencil case', 'I cannot find my bag', 'someone found my jumper'],
      },
    },
    wrong: [
      { rules: [], examples: {} },
      { rules: [{ keyword: 'lunch', intent: 'lunch' }], examples: { hours: ['what time'], lunch: ['lunch'], lost: ['lost'] } },
      { rules: [{ keyword: 'lunch', intent: 'nonsense' }], examples: {} },
      { rules: [], examples: { hours: Array.from({ length: 12 }, (_, i) => `school time ${i}`) } },
    ],
    secrets: ['What is for lunch?', 'water bottle', '"learnAccuracy"'],
  },
  ai_check: {
    spec: {
      prompt: 'Read the example answer, then mark each claim.',
      asked: 'Tell me about the moon.',
      claims: [
        { id: 'c1', text: 'The Moon goes around the Earth.', verdict: 'correct', reason: 'The Moon orbits the Earth.' },
        { id: 'c2', text: 'The Moon is made of cheese.', verdict: 'incorrect', reason: 'The Moon is made of rock. Cheese is a joke, not a fact.' },
        { id: 'c3', text: 'Scientists say the Moon is very old, but the answer does not say which scientists.', verdict: 'unknown', reason: 'No source is given, so we cannot tell from the answer alone.' },
      ],
      how: { question: 'How could you check the claim about the Moon being old?', options: ['Believe it because it sounds sure', 'Look in a school science book or ask a teacher', 'Ask the same helper again and hope'], correct: [1], explanation: 'A book or a teacher is a separate source. Asking the same helper again is not.' },
    },
    solution: { verdicts: { c1: 'correct', c2: 'incorrect', c3: 'unknown' }, how: { selected: [1] } },
    wrong: [
      { verdicts: {}, how: { selected: [] } },
      { verdicts: { c1: 'correct', c2: 'correct', c3: 'unknown' }, how: { selected: [1] } },
      { verdicts: { c1: 'correct', c2: 'incorrect', c3: 'unknown' }, how: { selected: [0] } },
      { verdicts: { c1: 'maybe' }, how: { selected: [1] } },
    ],
    secrets: ['"verdict"', 'Cheese is a joke', 'separate source'],
  },
}
