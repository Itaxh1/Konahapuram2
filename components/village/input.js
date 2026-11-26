// Shared input state, written by the keyboard (player.jsx) and the touch joystick (the HUD),
// and read by the player every frame.

export const input = {
  forward: false,
  back: false,
  left: false,
  right: false,
  run: false,
  jump: false,
  jumpPressed: false,
}

export const KEY_ACTIONS = {
  KeyW: "forward",
  ArrowUp: "forward",
  KeyS: "back",
  ArrowDown: "back",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
  ShiftLeft: "run",
  ShiftRight: "run",
  Space: "jump",
}

export function resetInput() {
  for (const key of Object.keys(input)) input[key] = false
}

// The touch joystick reports w/a/s/d booleans.
export function setTouchDirections(directions) {
  input.forward = !!directions.w
  input.back = !!directions.s
  input.left = !!directions.a
  input.right = !!directions.d
}
