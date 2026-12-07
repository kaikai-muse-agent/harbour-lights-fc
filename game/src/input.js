// Keyboard + mouse: WASD/arrows to move, J/X pass, C chip pass, K shoot
// (hold to charge, release to strike), Shift sprint, Space burst, Tab switch,
// P pause, M mute, Enter confirm. Click the pitch to switch to a teammate.
export function createInput() {
  const keys = new Set();
  const pressed = new Set(); // edge-triggered keydowns, cleared each frame
  const released = new Set(); // edge-triggered keyups, cleared each frame
  const input = {
    moveX: 0, moveY: 0, sprint: false, burst: false,
    passPressed: false, chip: false, shootHeld: false, shootReleased: false,
    faceAngle: 0, click: null, confirm: false, pause: false, mute: false,
    switchPlayer: false,
    keydown(e) {
      if (e.repeat) return;
      keys.add(e.code);
      pressed.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
    },
    keyup(e) { keys.delete(e.code); released.add(e.code); },
    mouse(x, y) { input.click = { x, y }; },
    poll() {
      const k = keys;
      let mx = 0, my = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
      input.moveX = mx; input.moveY = my;
      input.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
      input.burst = pressed.has('Space');
      input.passPressed = pressed.has('KeyJ') || pressed.has('KeyX');
      input.chip = pressed.has('KeyC');
      if (input.chip) input.passPressed = true;
      input.shootHeld = k.has('KeyK') || k.has('KeyZ');
      // Release fires on keyup, after the charge has built up.
      input.shootReleased = released.has('KeyK') || released.has('KeyZ');
      input.confirm = pressed.has('Enter');
      input.pause = pressed.has('KeyP') || pressed.has('Escape');
      input.mute = pressed.has('KeyM');
      input.switchPlayer = pressed.has('Tab');
      if (mx || my) input.faceAngle = Math.atan2(my, mx);
      pressed.clear();
      released.clear();
    },
    clearClick() { input.click = null; },
  };
  return input;
}
