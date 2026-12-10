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
	A level meter for the microphone.

	The microphone measures the level of the audio as it arrives. Each buffer that
	read returns has a level property: the RMS of its samples, from 0 for silence to
	1 for full scale. The app reads the buffers for their level alone, keeps the
	highest, and redraws the meter ten times a second.

	The audio is read as 8-bit samples, which halves the memory that passes through
	the app. The level is measured before the conversion, so it is as exact as ever.

	The app needs the microphone permission: see "usesPermissions" in package.json.
	The watch can take the microphone away, for example when a notification covers
	the app. Then onError is called. Press select to listen again.
*/

import {} from "piu/MC";
import AudioIn from "embedded:io/audio/in";

const FLOOR = -54;		// dB shown at the left end of the meter. 0 dB, the loudest possible, is at the right.

const whiteSkin = new Skin({ fill: "white" });
const trackSkin = new Skin({ fill: "white", stroke: "black", borders: { left: 2, right: 2, top: 2, bottom: 2 } });
const barSkin = new Skin({ fill: screen.color ? "green" : "black" });
const holdSkin = new Skin({ fill: screen.color ? "red" : "black" });
const titleStyle = new Style({ font: "bold 24px Gothic", color: "black", horizontal: "center" });
const valueStyle = new Style({ font: "bold 28px Gothic", color: "black", horizontal: "center" });
const messageStyle = new Style({ font: "18px Gothic", color: "black", horizontal: "center", left: 10, right: 10 });

class LevelBehavior extends Behavior {
	onCreate(application, $) {
		this.$ = $;
		this.peak = 0;			// highest level since the last redraw
		this.hold = FLOOR;		// the hold mark: the recent highest level, falling slowly
		this.listen();
	}
	onDisplaying(application) {
		application.interval = 100;
		application.start();
	}
	listen() {
		const $ = this.$;
		try {
			this.input ??= new AudioIn({
				bitsPerSample: 8,
				onReadable: () => this.onReadable(),
				onError: () => {
					$.MESSAGE.string = "Microphone stopped. Press select.";
				}
			});
			this.input.start();
			$.MESSAGE.string = "";
		}
		catch (e) {
			// no microphone, or no permission to use it
			$.MESSAGE.string = e.message;
		}
	}
	onReadable() {
		const level = this.input.read().level;
		if (level > this.peak)
			this.peak = level;
	}
	onTimeChanged(application) {
		const $ = this.$;
		let level = this.peak ? (20 * Math.log10(this.peak)) : FLOOR;
		if (level < FLOOR)
			level = FLOOR;
		this.peak = 0;

		this.hold -= 1;
		if (level > this.hold)
			this.hold = level;

		const width = $.TRACK.width - 4;
		$.BAR.width = Math.round((width * (level - FLOOR)) / -FLOOR);
		$.HOLD.x = $.TRACK.x + 2 + Math.round(((width - 3) * (this.hold - FLOOR)) / -FLOOR);
		$.VALUE.string = Math.round(level) + " dB";
	}
	onPressSelect(application) {
		this.listen();
		return true;
	}
}

const LevelApplication = Application.template($ => ({
	skin: whiteSkin, Behavior: LevelBehavior,
	contents: [
		Column($, {
			left: 0, right: 0,
			contents: [
				Label($, { left: 0, right: 0, style: titleStyle, string: "Audio Level" }),
				Container($, {
					anchor: "TRACK", width: 160, height: 36, top: 8, skin: trackSkin,
					contents: [
						Content($, { anchor: "BAR", left: 2, top: 2, bottom: 2, width: 0, skin: barSkin }),
						Content($, { anchor: "HOLD", left: 2, top: 2, bottom: 2, width: 3, skin: holdSkin })
					]
				}),
				Label($, { anchor: "VALUE", left: 0, right: 0, top: 4, style: valueStyle, string: "" }),
				Text($, { anchor: "MESSAGE", left: 0, right: 0, top: 4, style: messageStyle, string: "" })
			]
		})
	]
}));

export default new LevelApplication({}, { displayListLength: 2048 });
