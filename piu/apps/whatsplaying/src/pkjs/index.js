// The watch makes its HTTP requests through the phone. The proxy here makes them: there is nothing else for the phone to do.
const moddableProxy = require("@moddable/pebbleproxy");
Pebble.addEventListener('ready', moddableProxy.readyReceived)
Pebble.addEventListener('appmessage', function (e) {
	if (moddableProxy.appMessageReceived(e))
		return;

	// This is not a Moddable proxy event. Handle the event here.
});
