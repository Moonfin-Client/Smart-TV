import {onCleanup} from 'solid-js';

// Long enough that a normal press never trips it, short enough that the menu still
// feels like a response to holding the button rather than a delay.
export const LONG_PRESS_MS = 600;

// OK held on one target. Held for LONG_PRESS_MS it runs the long action once, and the release
// after that does nothing. Released sooner it runs the short action. Key repeats during the hold
// are dropped, and the timer stops with the component.
export const holdPress = () => {
	let held = null;
	let fired = false;
	let timer = null;
	const cancel = () => {
		clearTimeout(timer);
		held = null;
	};
	onCleanup(() => clearTimeout(timer));
	return {
		cancel,
		start: (target, onLong) => {
			if (held) return;
			held = target;
			fired = false;
			timer = setTimeout(() => {
				fired = true;
				onLong(target);
			}, LONG_PRESS_MS);
		},
		// False when nothing is held, so the release goes on to whatever handles it next.
		end: (onShort) => {
			const target = held;
			if (!target) return false;
			cancel();
			if (!fired) onShort(target);
			return true;
		}
	};
};

// Up or Down held in the guide moves a row at a time for HOLD_BEFORE_PAGING_MS, then a page at a
// time, but no faster than one page per HELD_PAGE_EVERY_MS however quickly the remote repeats.
// Older engines don't flag repeats, so a key counts as held from its press until its release.
export const HOLD_BEFORE_PAGING_MS = 1500;
export const HELD_PAGE_EVERY_MS = 350;
export const heldPaging = () => {
	let held = null;
	let pagesFrom = 0;
	let pagedAt = 0;
	return {
		// 0 moves one row, dir pages that way, and null drops a repeat while the last page settles.
		step: (e, dir, now = Date.now()) => {
			const repeat = e.repeat || held === e.keyCode;
			held = e.keyCode;
			if (!repeat) {
				pagesFrom = now + HOLD_BEFORE_PAGING_MS;
				pagedAt = 0;
				return 0;
			}
			if (now < pagesFrom) return 0;
			if (now - pagedAt < HELD_PAGE_EVERY_MS) return null;
			pagedAt = now;
			return dir;
		},
		release: (e) => {
			if (e.keyCode === held) held = null;
		}
	};
};
