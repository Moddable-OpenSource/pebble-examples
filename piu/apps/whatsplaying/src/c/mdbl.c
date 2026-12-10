#include <pebble.h>

int main(void) {
	Window *w = window_create();
	window_stack_push(w, true);

	// More than the default machine. Measured with ten matches, the app uses up to 21 KB of slots
	// (at launch) and 18 KB of chunks (saving the history). The stack and slots together are under
	// 32 KB so that they fit in the memory the machine may take outside the app's own.
	moddable_createMachine(&(ModdableCreationRecord){
		.recordSize = sizeof(ModdableCreationRecord),
#ifdef PBL_DEBUG
		.flags = kModdableCreationFlagDebug,
#endif
		.stack = 5120,
		.slot = 24576,
		.chunk = 26624
	});

	window_destroy(w);

	return 0;
}
