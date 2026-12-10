import Accelerometer from "embedded:sensor/Accelerometer"

console.log("hello, accelerometer started");

const accel = new Accelerometer({
	onSample() {
		const sample = this.sample();
		// meters per second squared
		console.log(`accel ${sample.x.toFixed(2)}, ${sample.y.toFixed(2)}, ${sample.z.toFixed(2)}`);
	},
	onTap(direction) {
		console.log(`single tap ${direction}`);
	},
	onDoubleTap(direction) {
		console.log(`double tap ${direction}`);
	}
});
accel.configure({hz: 10});

// rebble emu-accel tilt-left --qemu localhost:12344
