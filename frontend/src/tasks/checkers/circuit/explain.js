// Plain-language reasons for what the solver found: "LED 1 is off because Switch 1 is open." Each item has a code and its values
// (the page translates by code) and an English sentence (what the marker, the teacher view and the tests read). To find out WHY a
// part is off the solver is asked "what if?" questions (all switches closed, this LED the other way round) and the answers are compared.
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d
const fmt = (n) => String(round(n, n < 10 ? 2 : 1))
const ohms = (n) => (n >= 1000 ? `${fmt(n / 1000)} kΩ` : `${fmt(n)} Ω`)

export function explain({ parts, result, solve, shorted }) {
  const out = []
  const add = (code, part, text, params = {}, tone = 'info') => out.push({ code, part, text, params, tone })
  if (!parts.some((p) => p.type === 'battery')) {
    add('no_battery', null, 'There is no battery in the circuit, so nothing can happen.', {}, 'warn')
    return out
  }
  if (result.short) {
    add('short', null, "Short circuit! The current has a path with almost no resistance, so it is far too big. In real life never join a battery's + and − with just a wire: it gets very hot.", {}, 'bad')
  }
  const isOn = (r) => r.state !== 'off' && r.state !== 'burned' && r.state !== 'ok'
  const loadOn = (r) => r.state === 'lit' || r.state === 'bright' || r.state === 'on'
  const anyCurrent = result.batteries.some((id) => Math.abs(result.parts[id].givenAmps) > 1e-4)

  function whyOff(p, noun) {
    const r = result.parts[p.id]
    const name = r.name
    // 1. an open switch or button on the way
    const open = parts.filter((q) => (q.type === 'switch' || q.type === 'button') && ['open', 'released'].includes(result.parts[q.id].state))
    if (open.length) {
      const all = solve({ closeAll: true })
      if (isOn(all.parts[p.id]) || all.parts[p.id].state === 'burned') {
        let blockers = open.filter((q) => { const t = solve({ closeOnly: q.id }).parts[p.id]; return isOn(t) || t.state === 'burned' })
        if (!blockers.length) blockers = open
        const words = blockers.map((q) => `${result.parts[q.id].name} ${q.type === 'button' ? 'is not pressed' : 'is open'}`)
        add('off_switch_open', p.id, `${name} is off because ${words.join(' and ')}.`, { switches: blockers.map((q) => q.id), names: blockers.map((q) => result.parts[q.id].name), kinds: blockers.map((q) => q.type) })
        return
      }
    }
    // 2. an LED the wrong way round
    if (p.type === 'led') {
      const flipped = solve({ flip: new Set([p.id]) })
      if (isOn(flipped.parts[p.id]) || flipped.parts[p.id].state === 'burned') {
        add('off_reversed', p.id, `${name} is off because it is the wrong way round. Current must enter at the anode (+, the longer leg) and leave at the cathode (−, the flat bar).`)
        return
      }
    }
    const v = Math.abs(r.volts)
    // 3. a wire joins its two ends
    if (shorted(p) && anyCurrent) {
      add('off_bypassed', p.id, `${name} is off because a wire joins its two ends, so the current goes through the wire instead.`)
      return
    }
    // 3b. no loop through it at all: replace it with a wire and still nothing flows
    if (solve({ bridge: p.id }).parts[p.id].mA < 0.001) {
      add('off_no_path', p.id, `${name} is off because there is no complete loop from the battery, through it, and back to the battery.`)
      return
    }
    // 4. something gives the current an easier way round
    if (v < 0.05 && anyCurrent) {
      add('off_bypassed', p.id, `${name} is off because the current takes an easier way around it: a wire, or a part with less resistance, is joined across it.`)
      return
    }
    // 5. not enough voltage reaches it
    if (p.type === 'led') add('off_low_voltage', p.id, `${name} is off because only ${fmt(v)} V reaches it, and an LED needs about 2 V. Try a bigger battery, or fewer parts in series with it.`, { volts: round(v, 2) })
    else add('off_weak', p.id, `${name} is ${noun}off because only ${fmt(v)} V reaches it, which is not enough.`, { volts: round(v, 2) })
  }

  for (const p of parts) {
    const r = result.parts[p.id]
    const mA = round(r.mA, 1)
    if (p.type === 'led') {
      if (r.state === 'burned') add('led_burned', p.id, `${r.name} burned out! It carried ${fmt(r.peakMa)} mA, but an LED can only take about 20 mA. A resistor in series with it limits the current.`, { mA: round(r.peakMa, 1) }, 'bad')
      else if (loadOn(r)) add(r.state === 'bright' ? 'led_bright' : 'led_lit', p.id, `${r.name} is lit${r.state === 'bright' ? ' brightly' : ' (dimly)'}: ${fmt(mA)} mA flows through it.`, { mA }, 'good')
      else whyOff(p, '')
    } else if (p.type === 'bulb') {
      if (r.state === 'burned') add('bulb_burned', p.id, `${r.name} burned out! It carried ${fmt(r.peakMa)} mA, which is too much for a small bulb. Use a smaller battery.`, { mA: round(r.peakMa, 1) }, 'bad')
      else if (loadOn(r)) add(r.state === 'bright' ? 'bulb_bright' : 'bulb_lit', p.id, `${r.name} is lit${r.state === 'bright' ? ' brightly' : ' (dimly)'}: ${fmt(mA)} mA flows through it.`, { mA }, 'good')
      else whyOff(p, '')
    } else if (p.type === 'buzzer') {
      if (r.state === 'on') add('buzzer_on', p.id, `${r.name} is sounding: ${fmt(mA)} mA flows through it.`, { mA }, 'good')
      else whyOff(p, '')
    } else if (p.type === 'fuse' && r.state === 'blown') {
      add('fuse_blown', p.id, `${r.name} blew: it carried ${fmt(r.peakMa)} mA, more than the 500 mA it is made for. That is what a fuse is for: it breaks the circuit before something worse happens.`, { mA: round(r.peakMa, 1) }, 'warn')
    } else if (p.type === 'sensor') {
      add('sensor_info', p.id, `${r.name} sees light level ${Math.round(r.light)} out of 100, so its resistance is ${ohms(r.ohms)} (more light, less resistance).`, { light: Math.round(r.light), ohms: round(r.ohms, 0), ohmsText: ohms(r.ohms) })
    }
  }
  if (!out.length) add('nothing_to_show', null, 'Add a lamp, an LED or a buzzer and join everything in a loop with the battery.', {})
  return out
}
