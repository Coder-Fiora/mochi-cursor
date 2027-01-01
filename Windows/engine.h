#pragma once
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct Engine Engine;
// 16 scalar parameters and the seven appearance / motion options of nativeFrame.
Engine *mochi_start(const char *source, size_t length);
int mochi_frame(Engine *engine, const double input[23], double *out, size_t capacity);
size_t mochi_voice(Engine *engine, int cue, int coat, int variant, char *wave, size_t length, int volume);
void mochi_reset(Engine *engine);
void mochi_stop(Engine *engine);
#ifdef __cplusplus
}
#endif
