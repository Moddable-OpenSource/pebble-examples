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
	Sends the microphone to the phone.

	AudioIn.Phone is a second way to capture audio. The watch sends what the
	microphone hears to the phone, where the app's PebbleKit JS receives it: see
	src/pkjs/index.js. No audio arrives in this script, so there is no onReadable
	and nothing to read. The script starts and stops the audio, and hears when it
	ends.

	Press select to start, and again to stop. The phone can refuse the audio or end
	it, and the watch stops sending when a notification covers the app. Then onError
	is called with an Error that says why. Press select to start again.

	The app needs the microphone permission: see "usesPermissions" in package.json.
	While the microphone is on, the watch shows an indicator at the bottom of the
	screen.
*/

import {} from "piu/MC";
import AudioIn from "embedded:io/audio/in";

const whiteSkin = new Skin({ fill: "white" });
const titleStyle = new Style({ font: "bold 24px Gothic", color: "black", horizontal: "center" });
const stateStyle = new Style({ font: "bold 28px Gothic", color: screen.color ? ["black", "red"] : "black", horizontal: "center" });
const messageStyle = new Style({ font: "18px Gothic", color: "black", horizontal: "center", left: 10, right: 10 });

class PhoneBehavior extends Behavior {
	onCreate(application, $) {
		this.$ = $;
		this.sending = false;
	}
	onPressSelect(application) {
		if (this.sending) {
			this.phone.stop();
			this.show(false, "Press select to start.");
			return true;
		}

		try {
			this.phone ??= new AudioIn.Phone({
				onError: error => this.show(false, `${error.message}. Press select.`)
			});
			this.phone.start();
			this.show(true, "Press select to stop.");
		}
		catch (e) {
			// no microphone, or it is in use
			this.show(false, e.message);
		}
		return true;
	}
	show(sending, message) {
		const $ = this.$;
		this.sending = sending;
		$.STATE.string = sending ? "Sending" : "Stopped";
		$.STATE.state = sending ? 1 : 0;
		$.MESSAGE.string = message;
	}
}

const PhoneApplication = Application.template($ => ({
	skin: whiteSkin, Behavior: PhoneBehavior,
	contents: [
		Column($, {
			left: 0, right: 0, top: 10,
			contents: [
				Label($, { left: 0, right: 0, style: titleStyle, string: "Audio To Phone" }),
				Label($, { anchor: "STATE", left: 0, right: 0, top: 8, style: stateStyle, string: "Stopped" }),
				Text($, { anchor: "MESSAGE", left: 0, right: 0, top: 4, style: messageStyle, string: "Press select to start." })
			]
		})
	]
}));

export default new PhoneApplication({}, { displayListLength: 2048 });
