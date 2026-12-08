export const MASCOT_STATES = ['idle', 'greet', 'thinking', 'talking', 'alert', 'celebrate'] as const
export type MascotState = typeof MASCOT_STATES[number]
export type MascotCue = { state: MascotState; id: number }
export function responseMascotState(error: boolean, snapshot?: unknown, targetAchieved = false): MascotState {
  return error || snapshot === 'unavailable' ? 'alert' : targetAchieved ? 'celebrate' : 'talking'
}
export function activeMascotState(busy: boolean, expression: MascotState): MascotState {
  return busy ? 'thinking' : expression
}
