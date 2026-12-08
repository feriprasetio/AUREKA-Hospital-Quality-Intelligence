type HorizontalBounds = { left: number; right: number }

/** Return the leftmost fully visible card; retain prior selection in transit. */
export function fullyVisibleKpiIndex(strip: HorizontalBounds, cards: readonly HorizontalBounds[]): number | null {
  if (strip.right <= strip.left) return null
  let best: number | null = null
  let distance = Infinity
  cards.forEach((card, index) => {
    if (card.right <= card.left || card.left < strip.left - 1 || card.right > strip.right + 1) return
    const next = Math.abs(card.left - strip.left)
    if (next < distance) { best = index; distance = next }
  })
  return best
}
