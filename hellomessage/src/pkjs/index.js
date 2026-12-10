console.log("hellomessage proxy running");

let counter = 0;

function send() {
  Pebble.sendAppMessage({
    RANDOM: (Math.random() * 1000000) | 0,
    DATE: Date(),
    COUNTER: ++counter
    });
}

Pebble.addEventListener('ready', function (e) {
  console.log("hellomessage ready");
  send();
});
Pebble.addEventListener('appmessage', function (e) {
	if (e.payload[15025 /* READY_MESSAGE */]) {
		console.log("appmessage ready received");
		Pebble.sendAppMessage({
			[15025 /* READY_MESSAGE */]: 0		// no PROXY_VERSION
		});
		return;
	}

	console.log("appmessage received");

	counter = e.payload.COUNTER;
	console.log("  e.payload.COUNTER = " + counter);
	send();
});
