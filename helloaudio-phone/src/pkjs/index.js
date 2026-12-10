/*
	Receives the microphone of the watch.

	While the watch app sends audio, PebbleKit JS gets three events:

		audiostreamstart	once, with the format: e.sampleRate is 16000 and e.format is "pcm16le"
		audiostream			about ten times a second, with e.data: an ArrayBuffer of 16-bit samples
		audiostreamstop		once, when the audio ends for any reason

	This example does nothing with the audio but log that it arrived: for each second,
	how much has been received and how loud it was.
*/

let sampleRate = 16000;
let total = 0;		// samples since the audio started
let count = 0;		// samples since the last log
let peak = 0;		// loudest sample since the last log

Pebble.addEventListener("ready", function () {
	console.log("helloaudio-phone ready");
});

Pebble.addEventListener("audiostreamstart", function (e) {
	sampleRate = e.sampleRate;
	total = 0;
	count = 0;
	peak = 0;
	console.log("audio started: " + e.sampleRate + " Hz, " + e.format);
});

Pebble.addEventListener("audiostream", function (e) {
	const samples = new Int16Array(e.data);
	for (let i = 0; i < samples.length; i++) {
		const sample = Math.abs(samples[i]);
		if (sample > peak)
			peak = sample;
	}
	total += samples.length;
	count += samples.length;
	if (count < sampleRate)
		return;

	const level = peak ? (Math.round(20 * Math.log10(peak / 32768)) + " dB") : "silence";
	console.log("audio received: " + Math.round(total / sampleRate) + " seconds, peak " + level);
	count = 0;
	peak = 0;
});

Pebble.addEventListener("audiostreamstop", function () {
	console.log("audio stopped: " + (total / sampleRate).toFixed(1) + " seconds received");
});
