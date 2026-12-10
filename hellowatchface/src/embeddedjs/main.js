import Poco from "commodetto/Poco";

console.log("Hello, Watchface.");

let render = new Poco(screen);

let font = new render.Font("Bitham-Black", 30);
let black = render.makeColor(0, 0, 0);
let white = render.makeColor(255, 255, 255);

function draw() {
	render.begin();
	render.fillRectangle(white, 0, 0, render.width, render.height);
	
	let msg = (new Date).toTimeString().slice(0, 8);
	let width = render.getTextWidth(msg, font);

	render.drawText(msg, font, black,
		(render.unobstructed.width - width) / 2, (render.unobstructed.height - font.height) / 2);
 
	render.end();
}

watch.addEventListener('secondchange', draw);
watch.addEventListener("resize", draw);
