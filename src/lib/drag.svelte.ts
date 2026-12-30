import type { KeyAction } from '../rynk'

// The dragover event cannot read the live action from DataTransfer.
class DragState {
  action = $state.raw<KeyAction | null>(null)

  start(action: KeyAction) { this.action = action }
  end() { this.action = null }
}

export const drag = new DragState()
