#include "engine_napi.hpp"
#include "pipeline_napi.hpp"

using namespace media_base;

// ── Helpers ──────────────────────────────────────────────────────────────

std::string MediaEngine::TaskStateName(TaskState state) {
  switch (state) {
    case TaskState::Created:   return "created";
    case TaskState::Running:   return "running";
    case TaskState::Paused:    return "paused";
    case TaskState::Stopping:  return "stopping";
    case TaskState::Stopped:   return "stopped";
    case TaskState::Completed: return "completed";
    case TaskState::Failed:    return "failed";
    default:                   return "unknown";
  }
}

std::string MediaEngine::PlayPacketKindName(PlayPacketKind kind) {
  switch (kind) {
    case PlayPacketKind::None:         return "none";
    case PlayPacketKind::ControlJson:  return "control_json";
    case PlayPacketKind::MediaBinary:  return "media_binary";
    default:                           return "unknown";
  }
}

void MediaEngine::ThrowIfError(Napi::Env env, const Result<void> &result) {
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
  }
}

RecordTaskSpec MediaEngine::SpecFromJS(Napi::Object obj) {
  RecordTaskSpec spec;
  if (obj.Has("taskId"))            spec.task_id = obj.Get("taskId").As<Napi::String>().Utf8Value();
  if (obj.Has("providerName"))      spec.provider_name = obj.Get("providerName").As<Napi::String>().Utf8Value();
  if (obj.Has("sourceId"))          spec.source_id = obj.Get("sourceId").As<Napi::String>().Utf8Value();
  if (obj.Has("vhost"))             spec.vhost = obj.Get("vhost").As<Napi::String>().Utf8Value();
  spec.app = obj.Get("app").As<Napi::String>().Utf8Value();
  spec.stream = obj.Get("stream").As<Napi::String>().Utf8Value();
  spec.output_dir = obj.Get("outputDir").As<Napi::String>().Utf8Value();
  if (obj.Has("fileNamePrefix"))    spec.file_name_prefix = obj.Get("fileNamePrefix").As<Napi::String>().Utf8Value();
  if (obj.Has("scheduleStart"))     spec.schedule.start = obj.Get("scheduleStart").As<Napi::String>().Utf8Value();
  if (obj.Has("schedulePause"))     spec.schedule.pause = obj.Get("schedulePause").As<Napi::String>().Utf8Value();
  if (obj.Has("scheduleResume"))    spec.schedule.resume = obj.Get("scheduleResume").As<Napi::String>().Utf8Value();
  if (obj.Has("scheduleStop"))      spec.schedule.stop = obj.Get("scheduleStop").As<Napi::String>().Utf8Value();
  if (obj.Has("scheduleTimezone"))  spec.schedule.timezone = obj.Get("scheduleTimezone").As<Napi::String>().Utf8Value();
  if (obj.Has("scheduleAutoStartOnBoot")) spec.schedule.auto_start_on_boot = obj.Get("scheduleAutoStartOnBoot").As<Napi::Boolean>().Value();
  if (obj.Has("snapshotExtras"))    spec.snapshot_extras = obj.Get("snapshotExtras").As<Napi::String>().Utf8Value();
  if (obj.Has("format")) {
    auto fmt = obj.Get("format").As<Napi::String>().Utf8Value();
    spec.format = (fmt == "hls") ? RecordFormat::HLS : RecordFormat::MP4;
  }
  if (obj.Has("segmentSeconds"))    spec.segment_seconds = obj.Get("segmentSeconds").As<Napi::Number>().Int32Value();
  if (obj.Has("autoStart"))         spec.auto_start = obj.Get("autoStart").As<Napi::Boolean>().Value();
  if (obj.Has("persist"))           spec.persist = obj.Get("persist").As<Napi::Boolean>().Value();
  if (obj.Has("mp4Safe"))           spec.mp4_safe = obj.Get("mp4Safe").As<Napi::Boolean>().Value();
  return spec;
}

RuntimeConfig MediaEngine::ConfigFromJS(Napi::Object obj) {
  RuntimeConfig cfg;
  if (obj.Has("ini"))              cfg.ini = obj.Get("ini").As<Napi::String>().Utf8Value();
  if (obj.Has("iniIsPath"))        cfg.ini_is_path = obj.Get("iniIsPath").As<Napi::Boolean>().Value();
  if (obj.Has("ssl"))              cfg.ssl = obj.Get("ssl").As<Napi::String>().Utf8Value();
  if (obj.Has("sslIsPath"))        cfg.ssl_is_path = obj.Get("sslIsPath").As<Napi::Boolean>().Value();
  if (obj.Has("sslPwd"))           cfg.ssl_pwd = obj.Get("sslPwd").As<Napi::String>().Utf8Value();
  if (obj.Has("threadNum"))        cfg.thread_num = obj.Get("threadNum").As<Napi::Number>().Int32Value();
  if (obj.Has("logLevel"))         cfg.log_level = obj.Get("logLevel").As<Napi::Number>().Int32Value();
  if (obj.Has("logMask"))          cfg.log_mask = obj.Get("logMask").As<Napi::Number>().Int32Value();
  if (obj.Has("logFilePath"))      cfg.log_file_path = obj.Get("logFilePath").As<Napi::String>().Utf8Value();
  if (obj.Has("logFileDays"))      cfg.log_file_days = obj.Get("logFileDays").As<Napi::Number>().Int32Value();
  if (obj.Has("httpEnabled"))      cfg.http_enabled = obj.Get("httpEnabled").As<Napi::Boolean>().Value();
  if (obj.Has("httpPort"))         cfg.http_port = static_cast<uint16_t>(obj.Get("httpPort").As<Napi::Number>().Uint32Value());
  if (obj.Has("httpSsl"))          cfg.http_ssl = obj.Get("httpSsl").As<Napi::Boolean>().Value();
  if (obj.Has("rtspEnabled"))      cfg.rtsp_enabled = obj.Get("rtspEnabled").As<Napi::Boolean>().Value();
  if (obj.Has("rtspPort"))         cfg.rtsp_port = static_cast<uint16_t>(obj.Get("rtspPort").As<Napi::Number>().Uint32Value());
  if (obj.Has("rtspSsl"))         cfg.rtsp_ssl = obj.Get("rtspSsl").As<Napi::Boolean>().Value();
  if (obj.Has("rtmpEnabled"))      cfg.rtmp_enabled = obj.Get("rtmpEnabled").As<Napi::Boolean>().Value();
  if (obj.Has("rtmpPort"))         cfg.rtmp_port = static_cast<uint16_t>(obj.Get("rtmpPort").As<Napi::Number>().Uint32Value());
  if (obj.Has("rtmpSsl"))         cfg.rtmp_ssl = obj.Get("rtmpSsl").As<Napi::Boolean>().Value();
  return cfg;
}

Napi::Object MediaEngine::TaskInfoToJS(Napi::Env env, const RecordTaskInfo &info) {
  auto obj = Napi::Object::New(env);
  obj.Set("taskId", info.task_id);
  obj.Set("state", TaskStateName(info.state));
  obj.Set("pendingStart", info.pending_start);
  obj.Set("createdAtMs", Napi::Number::New(env, static_cast<double>(info.created_at_ms)));
  obj.Set("updatedAtMs", Napi::Number::New(env, static_cast<double>(info.updated_at_ms)));
  obj.Set("startedAtMs", Napi::Number::New(env, static_cast<double>(info.started_at_ms)));
  obj.Set("endedAtMs", Napi::Number::New(env, static_cast<double>(info.ended_at_ms)));
  obj.Set("bytesWritten", Napi::Number::New(env, static_cast<double>(info.bytes_written)));
  obj.Set("fileCount", info.file_count);
  obj.Set("lastError", static_cast<int32_t>(info.last_error));
  obj.Set("lastFileStartUnixSec", Napi::Number::New(env, static_cast<double>(info.last_file_start_unix_sec)));
  obj.Set("lastFileDurationMs", Napi::Number::New(env, static_cast<double>(info.last_file_duration_ms)));
  obj.Set("lastFileBytes", Napi::Number::New(env, static_cast<double>(info.last_file_bytes)));
  obj.Set("lastFilePath", info.last_file_path);
  obj.Set("lastFileName", info.last_file_name);
  obj.Set("lastFileFolder", info.last_file_folder);
  obj.Set("lastFileUrl", info.last_file_url);
  return obj;
}

Napi::Object MediaEngine::PlayPacketToJS(Napi::Env env, const PlayPacket &packet) {
  auto obj = Napi::Object::New(env);
  obj.Set("kind", PlayPacketKindName(packet.kind));
  obj.Set("sequence", Napi::Number::New(env, static_cast<double>(packet.sequence)));
  obj.Set("ptsMs", Napi::Number::New(env, static_cast<double>(packet.pts_ms)));
  if (packet.kind == PlayPacketKind::None || packet.payload.empty()) {
    obj.Set("payload", env.Null());
  } else {
    obj.Set("payload", Napi::Buffer<char>::Copy(env, packet.payload.data(), packet.payload.size()));
  }
  return obj;
}

// ── Constructor ──────────────────────────────────────────────────────────

MediaEngine::MediaEngine(const Napi::CallbackInfo &info)
    : Napi::ObjectWrap<MediaEngine>(info) {
  engine_ = std::make_unique<Engine>();
}

Napi::Function MediaEngine::GetClass(Napi::Env env) {
  return DefineClass(env, "MediaEngine", {
    InstanceMethod("initRuntime",       &MediaEngine::InitRuntime),
    InstanceMethod("recordAdd",         &MediaEngine::RecordAdd),
    InstanceMethod("recordStart",       &MediaEngine::RecordStart),
    InstanceMethod("recordPause",      &MediaEngine::RecordPause),
    InstanceMethod("recordResume",      &MediaEngine::RecordResume),
    InstanceMethod("recordStop",        &MediaEngine::RecordStop),
    InstanceMethod("recordRemove",      &MediaEngine::RecordRemove),
    InstanceMethod("recordGetState",    &MediaEngine::RecordGetState),
    InstanceMethod("recordGetTaskInfo", &MediaEngine::RecordGetTaskInfo),
    InstanceMethod("recordGetFileAddress", &MediaEngine::RecordGetFileAddress),
    InstanceMethod("recordImport",      &MediaEngine::RecordImport),
    InstanceMethod("recordRepair",      &MediaEngine::RecordRepair),
    InstanceMethod("playSessionCreate", &MediaEngine::PlaySessionCreate),
    InstanceMethod("playSessionRead",   &MediaEngine::PlaySessionRead),
    InstanceMethod("playSessionClose",  &MediaEngine::PlaySessionClose),
    InstanceMethod("lastError",         &MediaEngine::LastError),
  });
}

// ── Runtime ──────────────────────────────────────────────────────────────

Napi::Value MediaEngine::InitRuntime(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsObject()) {
    Napi::TypeError::New(env, "config object expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto config = ConfigFromJS(info[0].As<Napi::Object>());
  auto result = engine_->init_runtime(config);
  ThrowIfError(env, result);
  return env.Undefined();
}

// ── Recording ────────────────────────────────────────────────────────────

Napi::Value MediaEngine::RecordAdd(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsObject()) {
    Napi::TypeError::New(env, "spec object expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto spec = SpecFromJS(info[0].As<Napi::Object>());
  auto result = engine_->record_add(spec);
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return Napi::String::New(env, result.value);
}

Napi::Value MediaEngine::RecordStart(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_start(info[0].As<Napi::String>().Utf8Value());
  ThrowIfError(env, result);
  return env.Undefined();
}

Napi::Value MediaEngine::RecordPause(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_pause(info[0].As<Napi::String>().Utf8Value());
  ThrowIfError(env, result);
  return env.Undefined();
}

Napi::Value MediaEngine::RecordResume(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_resume(info[0].As<Napi::String>().Utf8Value());
  ThrowIfError(env, result);
  return env.Undefined();
}

Napi::Value MediaEngine::RecordStop(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_stop(info[0].As<Napi::String>().Utf8Value());
  ThrowIfError(env, result);
  return env.Undefined();
}

Napi::Value MediaEngine::RecordRemove(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  bool removeFiles = info.Length() > 1 && info[1].IsBoolean() ? info[1].As<Napi::Boolean>().Value() : false;
  auto result = engine_->record_remove(info[0].As<Napi::String>().Utf8Value(), removeFiles);
  ThrowIfError(env, result);
  return env.Undefined();
}

Napi::Value MediaEngine::RecordGetState(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_get_state(info[0].As<Napi::String>().Utf8Value());
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return Napi::String::New(env, TaskStateName(result.value));
}

Napi::Value MediaEngine::RecordGetTaskInfo(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_get_task_info(info[0].As<Napi::String>().Utf8Value());
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return TaskInfoToJS(env, result.value);
}

Napi::Value MediaEngine::RecordGetFileAddress(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_get_file_address(info[0].As<Napi::String>().Utf8Value());
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return Napi::String::New(env, result.value);
}

Napi::Value MediaEngine::RecordImport(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "snapshotPath string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_import(info[0].As<Napi::String>().Utf8Value());
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return Napi::String::New(env, result.value);
}

Napi::Value MediaEngine::RecordRepair(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString()) {
    Napi::TypeError::New(env, "taskId string expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->record_repair(info[0].As<Napi::String>().Utf8Value());
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return TaskInfoToJS(env, result.value);
}

// ── Playback ──────────────────────────────────────────────────────────────

Napi::Value MediaEngine::PlaySessionCreate(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsString() || !info[1].IsString()) {
    Napi::TypeError::New(env, "taskId and chain strings expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->play_session_create(
      info[0].As<Napi::String>().Utf8Value(),
      info[1].As<Napi::String>().Utf8Value());
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return Napi::Number::New(env, static_cast<double>(result.value));
}

Napi::Value MediaEngine::PlaySessionRead(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsNumber()) {
    Napi::TypeError::New(env, "sessionId number expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->play_session_read(
      static_cast<uint64_t>(info[0].As<Napi::Number>().DoubleValue()));
  if (!result.ok()) {
    Napi::Error::New(env, result.message).ThrowAsJavaScriptException();
    return env.Undefined();
  }
  return PlayPacketToJS(env, result.value);
}

Napi::Value MediaEngine::PlaySessionClose(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!info[0].IsNumber()) {
    Napi::TypeError::New(env, "sessionId number expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto result = engine_->play_session_close(
      static_cast<uint64_t>(info[0].As<Napi::Number>().DoubleValue()));
  ThrowIfError(env, result);
  return env.Undefined();
}

// ── Error ────────────────────────────────────────────────────────────────

Napi::Value MediaEngine::LastError(const Napi::CallbackInfo &info) {
  return Napi::String::New(info.Env(), engine_->last_error());
}

// ── Module init ──────────────────────────────────────────────────────────

Napi::Object Init(Napi::Env env, Napi::Object exports) {
  exports.Set("MediaEngine", MediaEngine::GetClass(env));
  exports.Set("PipelineGraph", NapiPipelineGraph::GetClass(env));
  exports.Set("PipelineNode", NapiPipelineNode::GetClass(env));
  return exports;
}
