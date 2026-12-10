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
	What's Playing identifies the music around you. It follows the What's Playing
	sample by Core Devices, with the same look and the same recognition service.

	The watch listens for up to ten seconds and shows how loud the music is while
	it does. It sends the recording to the recognition service in an HTTP request,
	and shows what the service found.

	The last ten matches are kept on the watch, each with its recording, so they
	are there without the phone. The menu lists them. A match has a page with its
	title, artist and album, a row that plays the recording on the watch's speaker,
	a row that deletes the match, and a QR code of the song's page on the web. The
	matches are a JSON file, history.json. A recording is a file named for the time
	it was made. It is deleted with its match, when the match is deleted or an
	eleventh pushes it off the list.

	Memory is small, so the app has one screen at a time: the menu, a card or a
	page. Each is made when it is shown, from Piu constructors, with its styles,
	after the last one is released. Piu keeps the styles it has used until it is
	told to purge them, which the app does between screens.

	The menu and the page are each a column in a Piu scroller. The buttons move
	from one item to the next, and the scroller is asked to reveal the item.

	The audio is Speex, a compressed format: 1,250 bytes a second, in packets of 25
	bytes. The microphone delivers it and the speaker plays it. Each buffer from the
	microphone has a level property, the RMS of its samples from 0 to 1, which
	drives the meter.

	The ring around the countdown is Pebble Draw Commands shown with SVGImage: an
	image, track.pdc, under a sequence, arc.pdc. The frames of the sequence are a
	growing arc, and the app sets its time to how long it has listened. ring.js,
	beside package.json, makes both files.

	The recording goes to its file as it arrives. From the file it goes to the
	service as the body of an HTTP request, which begins when the watch starts to
	listen. The body is a WAV file of Speex: a header, then the packets as the
	microphone delivered them. Its length is not known when the request begins, so
	the request is chunked. The watch's HTTP client makes its requests through the
	phone, and the phone has nothing else to do: src/pkjs/index.js only starts the
	proxy that makes them.

	The app needs the microphone permission, and the Internet permission for the
	service's host: see "usesPermissions" in package.json.
	While the microphone is on, the watch shows an indicator at the bottom of the
	screen. The card stays in the area above it.
*/

import {} from "piu/MC";
import AudioIn from "embedded:io/audio/in";
import AudioOut from "embedded:io/audio/out";
import Vibes from "pebble/vibes";

const audioType = 'audio/speex;rate=16000;mode="3";ptime=20';		// Speex at 16 kHz, 9.8 kbit/s, 20 ms in a packet
const packetBytes = 25;
const bytesPerSecond = 50 * packetBytes;
const listenSeconds = 10;
const maxBytes = listenSeconds * bytesPerSecond;
const minBytes = 3 * bytesPerSecond;			// the least the service can identify
const historyPath = "history.json";
const historyLength = 10;						// matches kept
const chunk = new Uint8Array(bytesPerSecond);	// for moving a recording from its file to the service and to the speaker
const FLOOR = -54;								// dB shown at the left end of the meter. 0 dB, the loudest possible, is at the right.

// The recognition service of the Core Devices sample: their proxy for AudD, which holds the API token.
// The host must match the Internet permission in package.json.
const serviceHost = "sirensong.cluster.repebble.com";
const servicePath = "/v1/recognize";

// Error codes of the service, and the text shown for them. A code not listed here means this app sent
// a request the service could not read, and is shown as it is.
const errorText = {
	rate_limited: "Busy, try again in a minute",
	bad_audio: "Could not process the audio",
	too_large: "Recording too large",
	no_audio: "No audio received",
	upstream_timeout: "Timed out",
	upstream_error: "Service unavailable",
	upstream_unavailable: "Service unavailable",
	upstream_bad_response: "Service unavailable"
};

// The start of a WAV file of Speex. The format chunk says the audio is Speex and carries the 80-byte Speex
// header, which says how to decode the packets. The packets follow in the data chunk as they are: there are
// no pages and no checksums. The sizes of the file and of the data are unknown, as in a stream, so the header
// can go before the recording has been made.
function wavHeader() {
	const header = new Uint8Array(126), view = new DataView(header.buffer);
	header.set(new Uint8Array(ArrayBuffer.fromString("RIFF")), 0);
	view.setUint32(4, 0xFFFFFFFF, true);			// size of the file: unknown
	header.set(new Uint8Array(ArrayBuffer.fromString("WAVEfmt ")), 8);
	view.setUint32(16, 98, true);					// size of the format chunk
	view.setUint16(20, 0xA109, true);				// format: Speex
	view.setUint16(22, 1, true);					// channels
	view.setUint32(24, 16000, true);				// sample rate
	view.setUint32(28, bytesPerSecond, true);
	view.setUint16(32, packetBytes, true);
	view.setUint16(34, 16, true);					// bits in a sample
	view.setUint16(36, 80, true);					// size of what follows in this chunk: the Speex header
	header.set(new Uint8Array(ArrayBuffer.fromString("Speex   1.2.1")), 38);
	// version id, header size, sample rate, mode (1 is wideband), bitstream version, channels, bit rate,
	// samples in a frame, variable bit rate, frames in a packet, extra headers, two reserved
	[1, 80, 16000, 1, 4, 1, 9800, 320, 0, 1, 0, 0, 0].forEach((value, index) => view.setInt32(66 + (index * 4), value, true));
	header.set(new Uint8Array(ArrayBuffer.fromString("data")), 118);
	view.setUint32(122, 0xFFFFFFFF, true);			// size of the data: unknown
	return header;
}

// a field of the service's answer, as text no longer than max: the matches are kept, so their size has a limit
function clip(text, max) {
	text = String(text ?? "");
	return (text.length > max) ? (text.slice(0, max - 1) + "…") : text;
}

const round = screen.round;
const rowHeight = 61;
const actionHeight = 40;
const rowInset = round ? 36 : 10;
const padding = round ? 24 : 6;

// a row of the menu and of a page. state 1 is the selected row.
const rowSkin = new Skin({ fill: ["white", screen.color ? "#00AAFF" : "black"] });
const rowFont = "bold 24px Gothic";
const rowColor = ["black", "white"];

// the fonts of a card and of the text of a page
const headlineFont = "bold 24px Gothic";
const detailFont = "18px Gothic";
const hintFont = "14px Gothic";

// a line of text, or nothing when there is no text for it. its style is made with it, as all styles here are made
// with the screen that uses them.
function line(font, string) {
	if (string)
		return new Text(null, { left: padding, right: padding, top: 4, style: new Style({ font, color: "black", horizontal: "center" }), string });
}

// a scroller for a column. a round screen is narrow at its top and bottom, so there the column
// has room above and below to bring its first and last items toward the middle.
function scrolling(column, room, options) {
	return new Scroller(null, {
		left: 0, right: 0, clip: true, ...options,
		contents: [
			new Column(null, {
				left: 0, right: 0, top: 0,
				contents: [
					round ? new Content(null, { height: room }) : null,
					column,
					round ? new Content(null, { height: room }) : null
				]
			})
		]
	});
}

// state 1 draws a row as selected
function highlight(row, state) {
	row.state = state;
	for (let content = row.first; content; content = content.next)
		content.state = state;
}

// scroll the least that shows all of an item. on a round screen bring it to the middle.
function reveal(scroller, item) {
	const y = item.y - scroller.first.y;		// from the top of what scrolls
	if (round)
		scroller.scrollTo(0, y - ((scroller.height - item.height) >> 1));
	else
		scroller.reveal({ x: 0, y, width: item.width, height: item.height });
}

class WhatsPlayingBehavior extends Behavior {
	onCreate(application) {
		this.application = application;
		this.mode = "menu";			// or "listening", "identifying" or "message", which are cards, or "entry", the page of a match
		this.selection = 0;			// the selected row of the menu
		this.time = 0;				// when the recording being made or identified began: its name. 0 when there is none.
		this.length = 0;			// bytes in it
		this.sent = 0;				// bytes of it written to the request
		this.writable = 0;			// bytes the request can take now

		// the matches, newest first: { time, length, title, artist, album, released, link }
		const recordings = [];
		this.history = [];
		for (const name of device.files) {
			if (historyPath === name) {
				const file = device.files.openFile({ path: historyPath });
				this.history = JSON.parse(String.fromArrayBuffer(file.read(file.status().size, 0)));
				file.close();
			}
			else if (name.endsWith(".spx"))
				recordings.push(name);
		}

		// a recording with no match is left from a run that ended before its answer came
		for (const name of recordings) {
			if (!this.history.some(entry => name === `${entry.time}.spx`))
				device.files.delete(name);
		}

		try {
			this.out = new AudioOut({
				audioType,
				onWritable: bytes => this.onWritable(bytes)
			});
		}
		catch {
			// no speaker: there is no playback
		}

		this.showMenu();

		// opened by quick launch or from the phone, the app listens right away
		if (watch.launch.quickLaunch || (2 === watch.launch.reason))
			this.listen();
	}
	onDisplaying(application) {
		this.displayed = true;		// contents have a place on the screen from here on
		if ("menu" === this.mode)
			this.select(this.selection);
		application.interval = 100;
		application.start();
	}
	clear(mode) {
		// one screen at a time: the last one is released before the next is made, and purge releases the styles it used
		const application = this.application;
		this.mode = mode;
		delete this.rows;
		delete this.scroller;
		delete this.items;
		delete this.playRow;
		delete this.deleteRow;
		delete this.area;
		delete this.card;
		application.empty();
		application.purge();
		return application;
	}

	/*
		Menu: "Identify" and a row for each match
	*/
	showMenu() {
		const application = this.clear("menu");
		const horizontal = round ? "center" : "left";
		const style = new Style({ font: rowFont, color: rowColor, horizontal });
		const subtitleStyle = new Style({ font: "24px Gothic", color: rowColor, horizontal });
		const rows = new Column(null, { left: 0, right: 0 });
		for (let index = 0; index <= this.history.length; index++) {
			const entry = this.history[index - 1];
			rows.add(new Container(null, {
				left: 0, right: 0, height: rowHeight, skin: rowSkin,
				contents: [
					new Label(null, { left: rowInset, right: rowInset, top: 1, style, string: entry ? entry.title : "Identify" }),
					new Label(null, { left: rowInset, right: rowInset, top: 27, style: subtitleStyle, string: entry ? entry.artist : "Listen for 10 s" })
				]
			}));
		}

		// a rectangular screen has a header above the rows
		const scroller = scrolling(rows, (screen.height - rowHeight) >> 1, { top: round ? 0 : 16, bottom: 0 });
		application.add(new Container(null, {
			left: 0, right: 0, top: 0, bottom: 0,
			contents: [
				round ? null : new Label(null, { left: 2, right: 0, top: -1, height: 16, style: new Style({ font: "bold 14px Gothic", color: "black", horizontal: "left" }), string: "What's Playing" }),
				scroller
			]
		}));
		this.rows = rows;
		this.scroller = scroller;
		highlight(rows.content(this.selection = Math.min(this.selection, rows.length - 1)), 1);
		if (this.displayed)
			reveal(scroller, rows.content(this.selection));
	}
	select(index) {
		const rows = this.rows;
		highlight(rows.content(this.selection), 0);
		highlight(rows.content(index), 1);
		this.selection = index;
		reveal(this.scroller, rows.content(index));
	}

	/*
		Page: a match, with what can be done with it. The buttons move through its items: the text, the rows and the code.
	*/
	showEntry(index) {
		const application = this.clear("entry");
		const entry = this.history[index];
		const details = new Column(null, {
			left: 0, right: 0,
			contents: [
				line(headlineFont, entry.title),
				line(detailFont, entry.artist),
				line(hintFont, entry.album),
				line(hintFont, entry.released && ("Released " + entry.released)),
				new Content(null, { height: 8 })
			]
		});
		const items = [details.first];

		// the rows: play the recording, when there is a speaker, and delete the match
		const style = new Style({ font: rowFont, color: rowColor, horizontal: round ? "center" : "left" });
		for (const name of this.out ? ["Play", "Delete"] : ["Delete"]) {
			items.push(new Container(null, {
				left: 0, right: 0, height: actionHeight, skin: rowSkin,
				contents: [
					new Label(null, { left: rowInset, right: rowInset, style, string: name })
				]
			}));
			details.add(items.at(-1));
		}

		// the song's page on the web, to scan with a phone
		if (entry.link) {
			items.push(new Column(null, {
				left: 0, right: 0,
				contents: [
					new QRCode(null, { top: 10, width: 120, height: 120, string: entry.link }),
					new Label(null, { left: 0, right: 0, top: 2, bottom: 8, style: new Style({ font: hintFont, color: "black", horizontal: "center" }), string: "Scan for the song" })
				]
			}));
			details.add(items.at(-1));
		}

		const scroller = scrolling(details, 44, { top: 0, bottom: 0 });
		application.add(scroller);
		this.scroller = scroller;
		this.items = items;
		this.item = 0;
		this.deleteRow = items[this.out ? 2 : 1];
		if (this.out)
			this.playRow = items[1];
		this.selection = index + 1;		// its row of the menu
	}
	move(delta) {
		const items = this.items, index = this.item + delta;
		if ((index < 0) || (index >= items.length))
			return;
		highlight(items[this.item], 0);
		highlight(items[index], 1);
		this.item = index;
		if (index)
			reveal(this.scroller, items[index]);
		else
			this.scroller.scrollTo(0, 0);
	}
	save() {
		// a file has a fixed size, set when it is made. "w+" makes it again, at the size of this JSON.
		const data = ArrayBuffer.fromString(JSON.stringify(this.history));
		const file = device.files.openFile({ path: historyPath, mode: "w+", size: data.byteLength });
		file.write(data, 0);
		file.close();
	}

	/*
		Card: what the app is doing, or a message. It is the lines that have text, then the hint.
	*/
	showCard(mode, hint, ...lines) {
		const application = this.clear(mode);
		const card = new Column(null, { left: 0, right: 0 });
		for (const content of lines) {
			if (content)
				card.add(content);
		}
		this.hint = hint;
		if (hint)
			card.add(line(hintFont, hint));

		const area = new Container(null, { left: 0, right: 0, top: 0, height: screen.height, contents: [card] });
		application.add(area);
		this.area = area;
		this.card = card;
	}
	showMessage(headline, detail, hint) {
		// the recording has no match, so it is kept only until the card is left. meanwhile it can be heard.
		this.playable = (this.length > 0) && (undefined !== this.out);
		if (this.playable)
			hint += "\nUP to play the recording";
		this.showCard("message", hint, line(headlineFont, headline), line(detailFont, detail));
	}

	/*
		Listening: the microphone to a file, with the level for the meter
	*/
	listen() {
		this.silence();
		this.discard();

		this.peak = 0;				// highest level since the meter was last drawn
		this.hold = FLOOR;

		this.showCard("listening", "Hold the watch near the music",
			// the countdown: the number of seconds left inside a ring that fills as they pass
			new Container(null, {
				width: 90, height: 90,
				contents: [
					new SVGImage(null, { path: "track.pdc" }),
					new SVGImage(null, { path: "arc.pdc" }),
					new Label(null, { left: 0, right: 0, style: new Style({ font: "42px Leco", color: "black", horizontal: "center" }), string: String(listenSeconds) })
				]
			}),
			// the meter: a track, the level in it, and a mark at the recent loudest level, which falls slowly
			new Container(null, {
				width: 120, height: 16, top: 8,
				skin: new Skin({ fill: "white", stroke: "black", borders: { left: 2, right: 2, top: 2, bottom: 2 } }),
				contents: [
					new Content(null, { left: 2, top: 2, bottom: 2, width: 0, skin: new Skin({ fill: screen.color ? "green" : "black" }) }),
					new Content(null, { left: 2, top: 2, bottom: 2, width: 3, skin: new Skin({ fill: screen.color ? "red" : "black" }) })
				]
			}));

		// the card is shown first: it takes the place of the last screen, which leaves that screen's memory for what is made here
		try {
			this.input ??= new AudioIn({
				audioType,
				onReadable: bytes => this.onReadable(bytes),
				onError: error => this.onMicrophoneStopped(error)
			});

			// a file has a fixed size, set when it is made: room for ten seconds
			this.time = Math.floor(Date.now() / 1000);
			this.file = device.files.openFile({ path: `${this.time}.spx`, mode: "w+", size: maxBytes });
			this.upload();
			this.input.start();
		}
		catch (e) {
			// no microphone, no permission to use it, it is in use, or there is no room for the file
			this.discard();
			this.showMessage("Can't listen", e.message, "SELECT to try again");
		}
	}
	onReadable(bytes) {
		const samples = this.input.read(Math.min(bytes, maxBytes - this.length));
		if (samples.level > this.peak)
			this.peak = samples.level;
		this.file.write(samples, this.length);
		this.length += samples.byteLength;

		if (this.length >= maxBytes)
			this.identify();
		else
			this.send();
	}
	onMicrophoneStopped(error) {
		// the watch took the microphone, as when a notification covers the app: identify what was heard, if it is enough
		if ("listening" !== this.mode)
			return;
		if (this.length >= minBytes)
			this.identify();
		else {
			this.discard();
			this.showMessage("Listen ended", error.message, "SELECT to try again");
		}
	}
	identify() {
		this.input.stop({flush: true});
		this.deadline = Date.now() + 45_000;		// the answer comes within this, or is not going to
		this.showCard("identifying", "Asking the music service", line(headlineFont, "Identifying…"));
		this.send();
	}
	discard() {
		// the recording that has no match, if there is one, and the request that was sending it
		this.hangUp();
		this.file?.close();
		delete this.file;
		if (this.time)
			device.files.delete(`${this.time}.spx`);
		this.time = 0;
		this.length = 0;
		this.sent = 0;
	}

	/*
		Service: the recording goes as the body of an HTTP request, and the answer is JSON
	*/
	upload() {
		const behavior = this;
		this.header = wavHeader();
		this.status = 0;
		this.client = new device.network.https.io({
			...device.network.https,
			host: serviceHost,
			onError: () => this.onAnswer(true)		// the phone could not make the request
		});
		this.client.request({
			method: "POST",
			path: servicePath,
			headers: new Map([
				["content-type", "audio/wav"],
				["transfer-encoding", "chunked"]		// the body ends when the app says so
			]),
			headersMask: ["content-type"],
			onWritable(count) {
				// the request can take count bytes. it calls again after they are written and delivered.
				behavior.request = this;
				behavior.writable = count;
				behavior.send();
			},
			onHeaders(status) {
				behavior.status = status;
			},
			onReadable(count) {
				const data = this.read(count);
				behavior.answer = behavior.answer ? behavior.answer.concat(data) : data;
			},
			onDone() {
				behavior.onAnswer();
			}
		});
	}
	send() {
		const count = this.writable;
		if (!count)
			return;

		const available = this.length - this.sent;
		if (this.header) {
			this.request.write(this.header);
			delete this.header;
		}
		else if ((available >= count) || (available && ("identifying" === this.mode))) {
			// all the request can take while listening, then what is left
			const data = chunk.subarray(0, Math.min(available, count));
			this.file.read(data, this.sent);
			this.request.write(data);
			this.sent += data.byteLength;
		}
		else if ("identifying" === this.mode)
			this.request.write();		// the end of the body: the phone makes the request now
		else
			return;						// wait for more of the recording

		this.writable = 0;
	}
	hangUp() {
		// closing the client ends its request, whatever it was doing
		this.client?.close();
		delete this.client;
		delete this.request;
		delete this.header;
		delete this.answer;
		this.writable = 0;
	}
	onAnswer(failed) {
		// How the answer is read follows the phone side of the Core Devices sample. The service answers
		// {"status": "match" | "no_match" | "error", ...} with every HTTP status.
		const status = this.status;
		let answer;
		try {
			answer = JSON.parse(String.fromArrayBuffer(this.answer));
		}
		catch {
			// no answer, or not JSON
		}
		this.hangUp();

		// the recording is complete: playback opens the file again to read it
		this.file.close();
		delete this.file;

		if ("match" === answer?.status) {
			// the recording now belongs to its match. the oldest match makes room, and its recording goes with it.
			const link = String(answer.songLink ?? "");
			this.history.unshift({
				time: this.time,
				length: this.length,
				title: clip(answer.title, 60) || "Unknown title",
				artist: clip(answer.artist, 44) || "Unknown artist",
				album: clip(answer.album, 44),
				released: clip(answer.releaseDate, 12),
				link: (link.length > 100) ? "" : link		// part of a link is no use
			});
			this.time = 0;
			while (this.history.length > historyLength)
				device.files.delete(`${this.history.pop().time}.spx`);
			this.save();

			this.showEntry(0);
			Vibes.shortPulse();
			watch.light();
		}
		else if ("no_match" === answer?.status)
			this.showMessage("No match", "Try again closer to the speaker", "SELECT to listen again");
		else {
			let text;
			if (failed)
				text = "Network error";
			else if ("string" !== typeof answer?.status)
				text = ((status >= 200) && (status < 300)) ? "Bad response" : ("HTTP " + status);
			else {
				const code = answer.error || ("HTTP " + status);
				text = errorText[code] ?? ("Error: " + code);
			}
			this.showMessage("Error", clip(text, 60), "SELECT to try again");
		}
	}

	/*
		Playback: a recording's file to the speaker
	*/
	play(time, length) {
		// start from an empty output. onWritable is called when it has room, which is right away.
		this.silence();
		this.sound = { file: device.files.openFile({ path: `${time}.spx` }), length, position: 0, began: Date.now() };
		this.out.start();
		this.showPlaying(true);
	}
	silence(finished) {
		// stop the sound at once, unless the recording has finished: then the last of it plays out
		if (!finished)
			this.out?.stop({flush: true});
		if (!this.sound)
			return;
		this.sound.file.close();
		delete this.sound;
		this.showPlaying(false);
	}
	showPlaying(playing) {
		if (this.playRow)
			this.playRow.first.string = playing ? "Stop" : "Play";
		else if ("message" === this.mode)
			this.card.last.string = playing ? "Playing…" : this.hint;
	}
	onWritable(bytes) {
		const sound = this.sound;
		if (!sound)
			return;
		bytes -= bytes % packetBytes;
		if (bytes > (sound.length - sound.position))
			bytes = sound.length - sound.position;

		// fill the room there is with whole packets, a buffer at a time. after the last of it is written, it plays to the end.
		while (bytes) {
			const use = Math.min(bytes, chunk.byteLength);
			const samples = (use === chunk.byteLength) ? chunk : chunk.subarray(0, use);
			sound.file.read(samples, sound.position);
			this.out.write(samples);
			sound.position += use;
			bytes -= use;
		}
	}

	onTimeChanged(/* application */) {
		const { area, card } = this;

		if (this.sound) {
			// the output does not report what has played, so go by the time
			const played = ((Date.now() - this.sound.began) * bytesPerSecond) / 1000;
			if (played >= this.sound.length)
				this.silence(true);
		}

		if (!area)
			return;

		// keep the card above the microphone indicator
		const height = screen.unobstructed.height;
		if (height !== area.height)
			area.height = height;

		if ("listening" === this.mode) {
			const ring = card.first, count = ring.last, arc = count.previous, meter = ring.next;
			let level = this.peak ? (20 * Math.log10(this.peak)) : FLOOR;
			if (level < FLOOR)
				level = FLOOR;
			this.peak = 0;

			this.hold -= 1;
			if (level > this.hold)
				this.hold = level;

			const width = meter.width - 4;
			meter.first.width = Math.round((width * (level - FLOOR)) / -FLOOR);
			meter.last.x = meter.x + 2 + Math.round(((width - 3) * (this.hold - FLOOR)) / -FLOOR);

			// the arc's frame is chosen by its time: ten seconds for the whole circle
			arc.time = (this.length / maxBytes) * listenSeconds * 1000;
			const seconds = String(listenSeconds - Math.floor(this.length / bytesPerSecond));
			if (seconds !== count.string)
				count.string = seconds;
			if ((this.length >= minBytes) && (this.hint !== "SELECT to identify now"))
				card.last.string = this.hint = "SELECT to identify now";
		}
		else if ("identifying" === this.mode) {
			if (Date.now() > this.deadline) {
				this.hangUp();
				this.file.close();
				delete this.file;
				this.showMessage("Error", "No answer from the phone", "SELECT to try again");
			}
		}
	}

	onPressUp(/* application */) {
		if ("menu" === this.mode)
			this.select(Math.max(this.selection - 1, 0));
		else if ("entry" === this.mode)
			this.move(-1);
		else if (("message" === this.mode) && this.playable) {
			if (this.sound)
				this.silence();
			else
				this.play(this.time, this.length);
		}
		return true;
	}
	onPressDown(/* application */) {
		if ("menu" === this.mode)
			this.select(Math.min(this.selection + 1, this.rows.length - 1));
		else if ("entry" === this.mode)
			this.move(+1);
		return true;
	}
	onPressSelect(/* application */) {
		if ("menu" === this.mode) {
			if (this.selection)
				this.showEntry(this.selection - 1);
			else
				this.listen();
		}
		else if ("entry" === this.mode) {
			const row = this.items[this.item], index = this.selection - 1, entry = this.history[index];
			if (row === this.deleteRow) {
				// the match and its recording
				this.silence();
				device.files.delete(`${entry.time}.spx`);
				this.history.splice(index, 1);
				this.save();
				this.showMenu();
			}
			else if (row === this.playRow) {
				if (this.sound)
					this.silence();
				else
					this.play(entry.time, entry.length);
			}
		}
		else if ("listening" === this.mode) {
			if (this.length >= minBytes)
				this.identify();
		}
		else if ("message" === this.mode)
			this.listen();
		return true;
	}
	onPressBack(/* application */) {
		if ("menu" === this.mode)
			return false;		// leave the app

		// back to the menu. a recording that has no match is not kept.
		this.input?.stop({flush: true});
		this.silence();
		this.discard();
		this.showMenu();
		return true;
	}
}

export default new Application(null, { skin: new Skin({ fill: "white" }), Behavior: WhatsPlayingBehavior, touchCount: 0 });
