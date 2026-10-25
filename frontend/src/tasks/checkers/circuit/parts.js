// The parts of the simplified circuit model, and every number the model uses. This is a LEARNING model, not a simulator of
// real electronics: see the README ("The circuit model and its limits"). Pure data and helpers; this folder is also copied
// into the marker image.

export const PART_TYPES = ['battery', 'resistor', 'led', 'switch', 'button', 'buzzer', 'bulb', 'sensor', 'fuse']

/** Terminal names of each part, in the order the part draws them (first, second). */
export const TERMINALS = {
  battery: ['+', '-'],
  resistor: ['1', '2'],
  led: ['a', 'k'], // a = anode (the + side, long leg), k = cathode (the - side, the flat bar)
  switch: ['1', '2'],
  button: ['1', '2'],
  buzzer: ['1', '2'],
  bulb: ['1', '2'],
  sensor: ['1', '2'],
  fuse: ['1', '2'],
}

export const LABELS = {
  battery: 'Battery', resistor: 'Resistor', led: 'LED', switch: 'Switch', button: 'Push button',
  buzzer: 'Buzzer', bulb: 'Bulb', sensor: 'Light sensor', fuse: 'Fuse',
}

export const BATTERY_VOLTS = [3, 4.5, 9]
export const RESISTOR_OHMS = [10, 47, 100, 150, 220, 330, 470, 680, 1000, 2200, 4700, 10000, 100000]

// The numbers of the model. Ohms, volts and amps unless the name says mA.
export const MODEL = Object.freeze({
  batteryInternalOhms: 0.2, // a real battery is not a perfect source; this also keeps a short circuit finite
  ledForwardVolts: 2.0, // an LED does not conduct below this
  ledDynamicOhms: 10, // above it, a small resistance in series (the "piecewise" model)
  ledMaxMa: 20, // more than this burns the LED out
  ledLitMa: 0.3, // below this the LED looks off
  ledBrightMa: 8, // from here it looks bright
  bulbOhms: 15, // a small torch bulb
  bulbRatedMa: 200,
  bulbLitMa: 10,
  bulbBrightMa: 150,
  bulbBurnMa: 400,
  buzzerOhms: 100,
  buzzerOnMa: 10,
  fuseOhms: 0.2,
  fuseBlowMa: 500,
  switchClosedOhms: 0.05, // a closed switch or wire is almost, not quite, perfect
  openSiemens: 1e-12, // an open switch leaks next to nothing
  floatingSiemens: 1e-12, // keeps parts that are connected to nothing from making the maths singular
  sensorBrightOhms: 150, // light sensor at full light
  sensorDarkDecades: 3.2, // ... and 10^3.2 times more in the dark (about 240 kOhm)
  shortCapAmps: 1, // results are capped here when a short circuit is found
})

/** Part ids look like "led1": letters, then a number (the workspace hands out the lowest free number). */
export const ID = /^[a-z]{2,10}[0-9]{1,3}$/
export const LIMITS = Object.freeze({ parts: 40, wires: 120 })

export const numberOf = (id) => Number(String(id).replace(/^\D+/, '')) || 0
export const compareIds = (a, b) => {
  const ta = String(a).replace(/\d+$/, '')
  const tb = String(b).replace(/\d+$/, '')
  return ta < tb ? -1 : ta > tb ? 1 : numberOf(a) - numberOf(b)
}

/** "LED 1", "Switch 2": what students and teachers read. */
export const partName = (part) => `${LABELS[part.type] ?? part.type} ${numberOf(part.id)}`

/** "+", "plus", "end 2": a terminal in words for the text description. */
export function terminalWords(type, term) {
  if (type === 'battery') return term === '+' ? 'plus (+)' : 'minus (−)'
  if (type === 'led') return term === 'a' ? 'anode (+, the longer leg)' : 'cathode (−, the flat bar)'
  return `end ${term}`
}

/** Light sensor resistance for a light level 0 (dark) to 100 (bright). */
export const sensorOhms = (light) => {
  const level = Math.max(0, Math.min(100, Number(light) || 0)) / 100
  return MODEL.sensorBrightOhms * 10 ** (MODEL.sensorDarkDecades * (1 - level))
}
