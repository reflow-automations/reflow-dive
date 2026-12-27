/**
 * The screen the user chose to look at on the phone, also when nothing is open there. It ends when
 * a new command starts or the front window goes to another screen: then the work is what he has to see.
 */
export class Watched {
  #screen = 0
  #front = 0
  #busy = false

  choose(screen, busy) {
    this.#screen = screen
    this.#front = 0
    this.#busy = busy
  }
  /** The screen to show, or 0 for the one with the front window. */
  now(busy) {
    if (busy && !this.#busy) this.#screen = 0
    this.#busy = busy
    return this.#screen
  }
  /** Where the front window was in the picture that was made for `screen`. */
  saw(front, screen) {
    // Another one was chosen while this picture was made.
    if (!screen || screen !== this.#screen) return
    this.#front ||= front
    if (front !== this.#front) this.#screen = 0
  }
}
