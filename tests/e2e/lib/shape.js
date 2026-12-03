/** Sizes in points, so that they do not depend on the scaling of the monitor, and rounded */
const round = (value, scale) => Math.round(value / scale)

function shape(w, scale) {
  if (!w) return null
  return {
    inner: [round(w.inner.width, scale), round(w.inner.height, scale)],
    outer: [round(w.outer.width, scale), round(w.outer.height, scale)],
  }
}

/** How far a window is from where it was, in points: 'same' or the differences */
function moved(from, to, scale) {
  const change = ['x', 'y', 'width', 'height']
    .map(key => [key, round(to.outer[key] - from.outer[key], scale)])
    .filter(([, difference]) => difference)
  return change.length ? Object.fromEntries(change) : 'same'
}

const isInside = (w, area) =>
  w.outer.x >= area.x &&
  w.outer.y >= area.y &&
  w.outer.x + w.outer.width <= area.x + area.width &&
  w.outer.y + w.outer.height <= area.y + area.height

const isCentered = (w, area, tolerance = 4) =>
  Math.abs(w.outer.x + w.outer.width / 2 - (area.x + area.width / 2)) <= tolerance &&
  Math.abs(w.outer.y + w.outer.height / 2 - (area.y + area.height / 2)) <= tolerance

module.exports = { shape, moved, isInside, isCentered }
