#pragma once

#include <napi.h>
#include "media_base/engine.hpp"
#include "media_base/types.hpp"
#include <memory>
#include <string>

class MediaEngine : public Napi::ObjectWrap<MediaEngine> {
public:
  static Napi::Function GetClass(Napi::Env env);

  MediaEngine(const Napi::CallbackInfo &info);

private:
  std::unique_ptr<media_base::Engine> engine_;

  // ── Runtime ──────────────────────────────────
  Napi::Value InitRuntime(const Napi::CallbackInfo &info);

  // ── Recording ────────────────────────────────
  Napi::Value RecordAdd(const Napi::CallbackInfo &info);
  Napi::Value RecordStart(const Napi::CallbackInfo &info);
  Napi::Value RecordPause(const Napi::CallbackInfo &info);
  Napi::Value RecordResume(const Napi::CallbackInfo &info);
  Napi::Value RecordStop(const Napi::CallbackInfo &info);
  Napi::Value RecordRemove(const Napi::CallbackInfo &info);
  Napi::Value RecordGetState(const Napi::CallbackInfo &info);
  Napi::Value RecordGetTaskInfo(const Napi::CallbackInfo &info);
  Napi::Value RecordGetFileAddress(const Napi::CallbackInfo &info);
  Napi::Value RecordImport(const Napi::CallbackInfo &info);
  Napi::Value RecordRepair(const Napi::CallbackInfo &info);

  // ── Playback ─────────────────────────────────
  Napi::Value PlaySessionCreate(const Napi::CallbackInfo &info);
  Napi::Value PlaySessionRead(const Napi::CallbackInfo &info);
  Napi::Value PlaySessionClose(const Napi::CallbackInfo &info);

  // ── Error ────────────────────────────────────
  Napi::Value LastError(const Napi::CallbackInfo &info);

  // ── Helpers ──────────────────────────────────
  static media_base::RecordTaskSpec SpecFromJS(Napi::Object obj);
  static media_base::RuntimeConfig ConfigFromJS(Napi::Object obj);
  static Napi::Object TaskInfoToJS(Napi::Env env, const media_base::RecordTaskInfo &info);
  static Napi::Object PlayPacketToJS(Napi::Env env, const media_base::PlayPacket &packet);
  static void ThrowIfError(Napi::Env env, const media_base::Result<void> &result);
  static std::string TaskStateName(media_base::TaskState state);
  static std::string PlayPacketKindName(media_base::PlayPacketKind kind);
};
