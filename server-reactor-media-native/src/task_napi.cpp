// task_napi.cpp and play_napi.cpp are merged into engine_napi.cpp
// All napi methods are in engine_napi.cpp since they are thin delegations
// to the Engine class. Splitting into separate files would add unnecessary
// indirection for a shim layer.
