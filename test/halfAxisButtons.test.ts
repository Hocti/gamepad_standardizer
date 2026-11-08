import { describe, expect, it } from 'vitest';
import { getDirection } from '../src/gamepad_standardizer';
import { DirectSource, type GamepadInfo } from '../src/types';

// A non-standard pad whose right stick is reported as two buttons per axis — a shape that
// appears in the bundled SDL database (`-rightx` on one button, `+rightx` on another).
const info: GamepadInfo = {
	name: 'half-axis pad',
	buttonNames: ['-rightx', '+rightx', '-righty', '+righty'],
	analogNames: [],
	standard: false,
};

function pad(pressed: boolean[]): Gamepad {
	return {
		id: 'test',
		index: 0,
		connected: true,
		mapping: '',
		timestamp: 0,
		axes: [],
		buttons: pressed.map((p) => ({ pressed: p, touched: p, value: p ? 1 : 0 })),
		hapticActuators: [],
		vibrationActuator: null,
	} as unknown as Gamepad;
}

describe('getDirection — buttons that each drive half an axis', () => {
	it('a press on the negative half is not erased by the unpressed positive half after it', () => {
		const right = getDirection(pad([true, false, false, false]), info)[DirectSource.rightAnalog];
		expect(right?.left).toBe(true);
		expect(right?.right).toBe(false);
	});

	it('the positive half still registers', () => {
		const right = getDirection(pad([false, true, false, false]), info)[DirectSource.rightAnalog];
		expect(right?.right).toBe(true);
	});
});
