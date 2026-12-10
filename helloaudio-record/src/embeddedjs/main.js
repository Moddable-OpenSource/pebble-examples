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
	Records up to ten seconds from the microphone while select is held, then plays
	it back. Up plays it again. The recording is still there the next time the app runs.

	The audio is Speex, a compressed format made for speech. The microphone delivers
	it and the speaker plays it, so the app only moves bytes. Speex here is 1,250 bytes
	a second, where the same audio uncompressed is 32,000. It arrives in packets of
	25 bytes, each 20 ms of sound. Reads and writes are always whole packets.

	The recording goes to a file as it arrives, and is read back from the file
	a piece at a time as the speaker has room for it.

	A file on Pebble has a fixed size, set when it is created, and each byte can be
	written once. The file here is made big enough for the longest recording. Its
	first four bytes are the number of bytes recorded, written when recording ends.
	Opening the file with "w+" makes it again, ready for a new recording.

	The app needs the microphone permission: see "usesPermissions" in package.json.
*/

import {} from "piu/MC";
import AudioIn from "embedded:io/audio/in";
import AudioOut from "embedded:io/audio/out";

const audioType = 'audio/speex;rate=16000;mode="3";ptime=20';		// Speex at 16 kHz, 9.8 kbit/s, 20 ms in a packet
const packetBytes = 25;
const bytesPerSecond = 50 * packetBytes;
const maxBytes = 10 * bytesPerSecond;
const path = "recording.spx";
const headerBytes = 4;
const buffer = new Uint8Array(40 * packetBytes);		// for moving the recording from the file to the speaker

const whiteSkin = new Skin({ fill: "white" });
const trackSkin = new Skin({ fill: "white", stroke: "black", borders: { left: 2, right: 2, top: 2, bottom: 2 } });
const barSkin = new Skin({ fill: screen.color ? ["red", "green"] : "black" });		// recording, playing
const titleStyle = new Style({ font: "bold 28px Gothic", color: "black", horizontal: "center" });
const messageStyle = new Style({ font: "18px Gothic", color: "black", horizontal: "center", left: 10, right: 10 });

class RecordBehavior extends Behavior {
	onCreate(application, $) {
		this.$ = $;
		this.state = "idle";		// or "recording" or "playing"
		this.length = 0;			// bytes in the recording
		this.position = 0;			// bytes given to the speaker

		try {
			this.input = new AudioIn({
				audioType,
				onReadable: bytes => this.onReadable(bytes),
				onError: () => this.stopRecording()		// the watch took the microphone: keep what there is
			});
			this.out = new AudioOut({
				audioType,
				onWritable: bytes => this.onWritable(bytes)
			});
		}
		catch (e) {
			// no microphone, no speaker or no Speex
			$.MESSAGE.string = e.message;
			return;
		}

		// a recording from an earlier run
		try {
			this.file = device.files.openFile({path, mode: "r"});
			const length = (new Uint32Array(this.file.read(headerBytes, 0)))[0];
			if ((length <= maxBytes) && !(length % packetBytes))
				this.length = length;
		}
		catch {
		}
		this.idle();
	}
	idle() {
		this.state = "idle";
		this.$.BAR.width = 0;
		this.$.MESSAGE.string = this.length ? "Hold select to record.\nPress up to play." : "Hold select to record.";
	}
	record() {
		this.out.stop({flush: true});
		try {
			this.input.start();
		}
		catch (e) {
			// no permission to use the microphone, or it is in use. the last recording is kept.
			this.idle();
			this.$.MESSAGE.string = e.message;
			return;
		}

		this.file?.close();
		this.file = device.files.openFile({path, mode: "w+", size: headerBytes + maxBytes});
		this.length = 0;

		this.state = "recording";
		this.$.BAR.state = 0;
		this.$.MESSAGE.string = "Recording";
	}
	onReadable(bytes) {
		if (bytes > (maxBytes - this.length))
			bytes = maxBytes - this.length;
		const samples = this.input.read(bytes);
		this.file.write(samples, headerBytes + this.length);
		this.length += samples.byteLength;
		if (this.length >= maxBytes)
			this.stopRecording();
	}
	stopRecording() {
		if ("recording" !== this.state)
			return;

		this.input.stop({flush: true});
		this.file.write(Uint32Array.of(this.length).buffer, 0);
		this.play();
	}
	play() {
		if (!this.length)
			return this.idle();

		// start from an empty output. onWritable is called when it has room, which is right away.
		this.position = 0;
		this.out.stop({flush: true});
		this.out.start();

		this.state = "playing";
		this.started = Date.now();
		this.$.BAR.state = 1;
		this.$.MESSAGE.string = "Playing";
	}
	onWritable(bytes) {
		bytes -= bytes % packetBytes;
		if (bytes > (this.length - this.position))
			bytes = this.length - this.position;

		// fill the room there is with whole packets, a buffer at a time. after the last of it is written, it plays to the end.
		while (bytes) {
			const use = Math.min(bytes, buffer.byteLength);
			const samples = (use === buffer.byteLength) ? buffer : buffer.subarray(0, use);
			this.file.read(samples, headerBytes + this.position);
			this.out.write(samples);
			this.position += use;
			bytes -= use;
		}
	}
	onDisplaying(application) {
		application.interval = 100;
		application.start();
	}
	onTimeChanged(application) {
		const width = this.$.TRACK.width - 4;
		if ("recording" === this.state)
			this.$.BAR.width = Math.round((width * this.length) / maxBytes);
		else if ("playing" === this.state) {
			// the output does not report what has played, so go by the time
			const played = ((Date.now() - this.started) * bytesPerSecond) / 1000;
			if (played >= this.length)
				this.idle();
			else
				this.$.BAR.width = Math.round((width * played) / maxBytes);
		}
	}
	onPressSelect(application) {
		if (this.input)
			this.record();
		return true;
	}
	onReleaseSelect(application) {
		this.stopRecording();
		return true;
	}
	onPressUp(application) {
		if (this.out && ("recording" !== this.state))
			this.play();
		return true;
	}
}

const RecordApplication = Application.template($ => ({
	skin: whiteSkin, Behavior: RecordBehavior,
	contents: [
		Column($, {
			left: 0, right: 0,
			contents: [
				Label($, { left: 0, right: 0, style: titleStyle, string: "Audio Record" }),
				Container($, {
					anchor: "TRACK", width: 160, height: 24, top: 8, skin: trackSkin,
					contents: [
						Content($, { anchor: "BAR", left: 2, top: 2, bottom: 2, width: 0, skin: barSkin })
					]
				}),
				Text($, { anchor: "MESSAGE", left: 0, right: 0, top: 8, style: messageStyle, string: "" })
			]
		})
	]
}));

export default new RecordApplication({}, { displayListLength: 2048 });
