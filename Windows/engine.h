#pragma once
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct Engine Engine;
// 16 scalar parameters and the seven appearance / motion options of nativeFrame.
Engine *mochi_start(const char *source, size_t length);
int mochi_frame(Engine *engine, const double input[23], double *out, size_t capacity);
void mochi_reset(Engine *engine);
void mochi_stop(Engine *engine);
#ifdef __cplusplus
}
#endif
