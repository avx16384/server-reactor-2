#include <napi.h>

// Forward declarations
class MediaEngine;
class NapiPipelineGraph;
class NapiPipelineNode;

Napi::Object Init(Napi::Env env, Napi::Object exports);

NODE_API_MODULE(reactor_media_native, Init)
