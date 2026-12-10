/*
	Makes the countdown ring: node ring.js

	The ring is two files of Pebble Draw Commands, PebbleOS's own vector format, in
	src/embeddedjs. track.pdc is an image: a thin gray circle. arc.pdc is a sequence
	of 41 frames: a thick blue arc that starts at the top and runs clockwise, nothing
	in the first frame and the whole circle in the last. A frame lasts 250 ms, so the
	sequence is ten seconds long, and the app shows the frame for the time it has
	listened.

	Both are precise paths, with points in eighths of a pixel, because that is the
	only kind of command that Piu's SVGImage puts in the right place. The circle is a
	closed path of 40 points, the same points the arc passes through.
*/

const fs = require("fs");

const size = 90;			// the ring is drawn in a square of this many pixels
const radius = 40;
const steps = 40;			// frames after the first, each adding 9 degrees of arc
const frameMS = 250;
const lightGray = 0xEA;		// colors are 2 bits each of alpha, red, green and blue
const vividCerulean = 0xCB;
const clear = 0x00;

let bytes;
const u8 = value => bytes.push(value & 0xFF);
const u16 = value => bytes.push(value & 0xFF, (value >> 8) & 0xFF);

// a precise path through the first points of the circle: point 0 is the top, and they go clockwise
function path(color, width, open, hidden, count) {
	u8(3); u8(hidden ? 1 : 0); u8(color); u8(width); u8(clear); u16(open ? 1 : 0); u16(count);
	for (let i = 0; i < count; i++) {
		const angle = (i / steps) * 2 * Math.PI;
		u16(Math.round(((size / 2) + (radius * Math.sin(angle))) * 8));
		u16(Math.round(((size / 2) - (radius * Math.cos(angle))) * 8));
	}
}

// a file is a signature, the length of what follows, and the data
function write(name, signature) {
	const file = Buffer.from([...Buffer.from(signature), bytes.length & 0xFF, (bytes.length >> 8) & 0xFF, 0, 0, ...bytes]);
	fs.writeFileSync(`${__dirname}/src/embeddedjs/${name}`, file);
	console.log(`${name}: ${file.length} bytes`);
}

// the track, an image: version, reserved, width, height, commands
bytes = [];
u8(1); u8(0); u16(size); u16(size); u16(1);
path(lightGray, 3, false, false, steps);
write("track.pdc", "PDCI");

// the arc, a sequence: version, reserved, width, height, times to play, frames
bytes = [];
u8(1); u8(0); u16(size); u16(size); u16(1); u16(steps + 1);
for (let frame = 0; frame <= steps; frame++) {
	u16(frameMS);
	u16(1);			// commands in this frame. there must be one, so the first frame's is hidden.
	path(vividCerulean, 7, true, !frame, Math.max(frame, 1) + 1);
}
write("arc.pdc", "PDCS");
