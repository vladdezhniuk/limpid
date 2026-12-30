// SPDX-License-Identifier: GPL-2.0-or-later

// A frame can be long, and a spring that takes it in one step flies apart.
const STEP_SECONDS = 0.002;

/** A number on its way to another one, which can change at any time. */
export class Spring {
    constructor(value = 0) {
        this.jump(value);
    }

    /** @param {number} value - to be there at once */
    jump(value) {
        this.value = value;
        this.goal = value;
        this.speed = 0;
    }

    /**
     * @param {number} seconds
     * @param {number} haste - how quickly it gets there
     * @param {number} damping - 1 goes straight to the goal, less swings around it
     */
    step(seconds, haste, damping = 1) {
        for (let left = seconds; left > 0; left -= STEP_SECONDS) {
            const time = Math.min(left, STEP_SECONDS);
            const pull = haste * haste * (this.goal - this.value);
            this.speed += (pull - 2 * damping * haste * this.speed) * time;
            this.value += this.speed * time;
        }
        if (Math.abs(this.goal - this.value) < 0.004 && Math.abs(this.speed) < 0.05)
            this.jump(this.goal);
    }

    get isStill() {
        return this.value === this.goal && this.speed === 0;
    }
}
