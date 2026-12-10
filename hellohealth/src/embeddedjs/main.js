import Health from "pebble/health"

console.log("hello, health");

console.log(`Health.heartRate.samplePeriodExpiration ${Health.heartRate.samplePeriodExpiration}`);

const activities = Health.activity.get();
console.log(`Health.activities: ${activities}`);
for (let activity of ["sleep", "restfulSleep", "walk", "run", "openWorkout"]) {
	if (activities & Health.activity[activity])
		console.log(`   ${activity}`);
}

const metrics = ["step count", "active seconds", "walked distance", "sleep seconds", "sleep restful seconds", "resting calories", "active calories", "heart rate", "heart rate raw"];
console.log(`Health.metrics today`);
for (let metric of metrics)
	console.log(`   ${metric}: ${Health.metric.query({metric})}`);

watch.addEventListener("health", what => {
	if ("heart rate" === what)
		console.log(`Health event: ${what} - ${Health.metric.get("heart rate raw")} BPM`);
	else
		console.log(`Health event: ${what}`);
});
