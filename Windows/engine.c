#include "engine.h"
#include "quickjs.h"
#include <stdlib.h>
#include <string.h>

struct Engine { JSRuntime *runtime; JSContext *ctx; JSValue frame; JSValue resetFn; };

void mochi_stop(Engine *e) {
    if (!e) return;
    if (e->ctx) {
        JS_FreeValue(e->ctx, e->frame);
        JS_FreeValue(e->ctx, e->resetFn);
        JS_FreeContext(e->ctx);
    }
    if (e->runtime) JS_FreeRuntime(e->runtime);
    free(e);
}

Engine *mochi_start(const char *source, size_t length) {
    // Only the compiled-in engine is evaluated. No module loader or host I/O.
    Engine *e = calloc(1,sizeof(*e));
    if (!e) return NULL;
    e->frame = JS_UNDEFINED;
    e->resetFn = JS_UNDEFINED;
    e->runtime = JS_NewRuntime();
    if (!e->runtime) goto fail;
    JS_SetMemoryLimit(e->runtime, 32*1024*1024);
    JS_SetMaxStackSize(e->runtime, 2*1024*1024);
    JSContext *ctx = e->ctx = JS_NewContext(e->runtime);
    if (!ctx) goto fail;
    JSValue result = JS_Eval(ctx, source, length, "engine.js", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(result)) goto fail;
    JS_FreeValue(ctx, result);
    JSValue global = JS_GetGlobalObject(ctx);
    e->frame = JS_GetPropertyStr(ctx, global, "nativeFrame");
    e->resetFn = JS_GetPropertyStr(ctx, global, "resetPlayer");
    JS_FreeValue(ctx,global);
    if (JS_IsFunction(ctx,e->frame)) return e;
fail:
    mochi_stop(e);
    return NULL;
}

void mochi_reset(Engine *e) {
    if (!e || !e->ctx || !JS_IsFunction(e->ctx, e->resetFn)) return;
    JSValue result = JS_Call(e->ctx, e->resetFn, JS_UNDEFINED, 0, NULL);
    JS_FreeValue(e->ctx, result);
}

int mochi_frame(Engine *e, const double input[23], double *out, size_t capacity) {
    if (!e || !e->ctx || !out || capacity < 7) return 0;
    JSContext *ctx = e->ctx;
    JSValue args[17];
    for (int i=0; i<16; ++i) args[i] = JS_NewFloat64(ctx,input[i]);
    args[16] = JS_NewArray(ctx);
    for (int i=0; i<7; ++i)
        JS_SetPropertyUint32(ctx,args[16],i,JS_NewInt32(ctx,(int)input[16+i]));
    JSValue result = JS_Call(ctx,e->frame,JS_UNDEFINED,17,args);
    for (int i=0; i<17; ++i) JS_FreeValue(ctx,args[i]);
    int count=0;
    if (!JS_IsException(result) && JS_GetTypedArrayType(result)==JS_TYPED_ARRAY_FLOAT64) {
        size_t offset=0, bytes=0, step=0, length=0;
        JSValue buffer = JS_GetTypedArrayBuffer(ctx,result,&offset,&bytes,&step);
        const unsigned char *data = JS_GetArrayBuffer(ctx,&length,buffer);
        if (data && step==sizeof(double) && offset<=length && bytes<=length-offset &&
            bytes%step==0 && bytes/step<=capacity) {
            memcpy(out,data+offset,bytes);
            count=(int)(bytes/step);
        }
        JS_FreeValue(ctx,buffer);
    }
    JS_FreeValue(ctx,result);
    return count;
}
