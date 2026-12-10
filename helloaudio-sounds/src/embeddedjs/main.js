/*
 * Copyright (c) 2026 Moddable Tech, Inc.
 *
 *   This file is part of the Moddable SDK.
 * 
 *   This work is licensed under the
 *       Creative Commons Attribution 4.0 International License.
 *   To view a copy of this license, visit
 *       <http://creativecommons.org/licenses/by/4.0>.
 *   or send a letter to Creative Commons, PO Box 1866,
 *   Mountain View, CA 94042, USA.
 *
 */

/*
	Plays a sound for each button: up, select and down. Hold a button to repeat its sound.

	Two of the sounds are calculated when the app starts. The third is a recording,
	one.wav. All are 8 kHz, 8-bit, mono, which keeps them small: 8,000 bytes for a second.

	The build converts one.wav to the format in "audioOut" in manifest.json, and puts
	the result in the app as the resource one.maud. To use another recording, replace
	one.wav: any sample rate, mono or stereo. Keep it under a second, so that it fits
	in one write.

	Each sound is short enough to give to the audio output in one write. A sound that
	is written plays after the sounds written before it, so short sounds keep the
	buttons responsive.
*/

import {} from "piu/MC";
import AudioOut from "embedded:io/audio/out";

const sampleRate = 8000;		// the same as "audioOut" in manifest.json

// 880 Hz tone that fades out
function makeBeep() {
	const samples = new Int8Array(sampleRate * 0.15);
	for (let i = 0, length = samples.length; i < length; i++)
		samples[i] = Math.sin((i * 2 * Math.PI * 880) / sampleRate) * 110 * (1 - (i / length));
	return samples;
}

// burst of noise that fades out
function makeNoise() {
	const samples = new Int8Array(sampleRate * 0.15);
	for (let i = 0, length = samples.length; i < length; i++) {
		const level = Math.idiv(110 * (length - i), length);
		samples[i] = Math.irandom(-level, level);
	}
	return samples;
}

// the recording: a 12 byte header, then signed 8-bit samples. false uses them where they are, without a copy in memory.
function getRecording() {
	const resource = new Resource("one.maud");
	return resource.slice(12, resource.byteLength, false);
}

const sounds = [
	{name: "Beep", samples: makeBeep()},
	{name: "One", samples: getRecording()},
	{name: "Noise", samples: makeNoise()}
];

const whiteSkin = new Skin({ fill: "white" });
const padSkin = new Skin({ fill: ["white", screen.color ? "blue" : "black"] });
const padStyle = new Style({ font: "bold 28px Gothic", color: ["black", "white"], horizontal: "center", vertical: "middle" });
const messageStyle = new Style({ font: "bold 18px Gothic", color: "black", horizontal: "center", vertical: "middle", left: 10, right: 10 });

class SoundsBehavior extends Behavior {
	onCreate(application) {
		this.timers = [];
		try {
			this.out = new AudioOut({sampleRate, bitsPerSample: 8});
			this.out.start();
		}
		catch (e) {
			// no speaker on this watch
			application.empty();
			application.add(new Label(null, {left: 0, right: 0, top: 0, bottom: 0, style: messageStyle, string: e.message}));
		}
	}
	write(samples) {
		try {
			this.out.write(samples);
		}
		catch {
			// the output has all it can hold (two buttons held, or another app has the speaker): skip this one
		}
	}
	onButton(application, index, down) {
		if (!this.out)
			return;

		application.first.content(index).state = down ? 1 : 0;
		if (down) {
			// play now, and again each time it ends for as long as the button is held
			const samples = sounds[index].samples;
			this.write(samples);
			this.timers[index] = setInterval(() => this.write(samples), (samples.byteLength * 1000) / sampleRate);
		}
		else {
			clearInterval(this.timers[index]);
			this.timers[index] = undefined;
		}
	}
	onPressUp(application) {
		this.onButton(application, 0, true);
		return true;
	}
	onReleaseUp(application) {
		this.onButton(application, 0, false);
		return true;
	}
	onPressSelect(application) {
		this.onButton(application, 1, true);
		return true;
	}
	onReleaseSelect(application) {
		this.onButton(application, 1, false);
		return true;
	}
	onPressDown(application) {
		this.onButton(application, 2, true);
		return true;
	}
	onReleaseDown(application) {
		this.onButton(application, 2, false);
		return true;
	}
}

// one pad for each button, in the order of the buttons on the side of the watch
const Pad = Label.template($ => ({
	left: 0, right: 0, top: 0, bottom: 0,
	skin: padSkin, style: padStyle, string: $.name
}));

const SoundsApplication = Application.template($ => ({
	skin: whiteSkin, Behavior: SoundsBehavior,
	contents: [
		Column($, {
			left: 0, right: 0, top: 0, bottom: 0,
			contents: sounds.map(sound => new Pad(sound))
		})
	]
}));

export default new SoundsApplication(null, { displayListLength: 2048 });
