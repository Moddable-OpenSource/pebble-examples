import Button from "pebble/button"

console.log("hello, button - press a button");
console.log("  press and hold back to exit");

new Button({
	types: ["select", "up", "down", "back"],
	onPush(down, type, recognizer) {
		console.log(`${down ? "press" : "release"} ${type} ${recognizer}`);
	},
	raw: true,
	single: true,
//	multi: true
});

new Button({
	types: ["select"],
	onPush(down, type, recognizer) {
		if ("long" === recognizer)
			;
		else if ("single" === recognizer)
			;
	},
	single: true,
	long: true
});
