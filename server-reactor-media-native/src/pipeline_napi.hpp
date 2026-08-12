#pragma once

#include <napi.h>
#include "media_base/pipeline.hpp"
#include <memory>
#include <string>

// ── NapiPipelineNode ─────────────────────────────────────────────────────
// Thin JS wrapper around a PipelineNode pointer (graph-owned lifetime)

class NapiPipelineNode : public Napi::ObjectWrap<NapiPipelineNode> {
public:
  static Napi::Function GetClass(Napi::Env env);

  NapiPipelineNode(const Napi::CallbackInfo &info);

  Napi::Value Id(const Napi::CallbackInfo &info);
  Napi::Value Kind(const Napi::CallbackInfo &info);
  Napi::Value WireTo(const Napi::CallbackInfo &info);
  Napi::Value UnwireFrom(const Napi::CallbackInfo &info);
  Napi::Value UnwireAll(const Napi::CallbackInfo &info);
  Napi::Value QueryReceivers(const Napi::CallbackInfo &info);
  Napi::Value QuerySources(const Napi::CallbackInfo &info);
  Napi::Value Push(const Napi::CallbackInfo &info);
  Napi::Value Emit(const Napi::CallbackInfo &info);

  // The node is owned by the graph; we just hold a raw pointer + graph ref
  void Bind(media_base::PipelineGraph *graph, media_base::PipelineNode *node);
  media_base::PipelineNode *node() const { return node_; }

private:
  media_base::PipelineGraph *graph_ = nullptr;
  media_base::PipelineNode *node_ = nullptr;
};

// ── NapiPipelineGraph ────────────────────────────────────────────────────
// Thin JS wrapper around PipelineGraph

class NapiPipelineGraph : public Napi::ObjectWrap<NapiPipelineGraph> {
public:
  static Napi::Function GetClass(Napi::Env env);

  NapiPipelineGraph(const Napi::CallbackInfo &info);

  Napi::Value CreateNode(const Napi::CallbackInfo &info);
  Napi::Value RemoveNode(const Napi::CallbackInfo &info);
  Napi::Value FindNode(const Napi::CallbackInfo &info);
  Napi::Value AllNodeIds(const Napi::CallbackInfo &info);
  Napi::Value Wire(const Napi::CallbackInfo &info);
  Napi::Value Unwire(const Napi::CallbackInfo &info);
  Napi::Value UnwireAllFor(const Napi::CallbackInfo &info);
  Napi::Value AllWires(const Napi::CallbackInfo &info);
  Napi::Value ReceiversOf(const Napi::CallbackInfo &info);
  Napi::Value SourcesOf(const Napi::CallbackInfo &info);
  Napi::Value FindByKind(const Napi::CallbackInfo &info);
  Napi::Value Push(const Napi::CallbackInfo &info);
  Napi::Value Emit(const Napi::CallbackInfo &info);

  media_base::PipelineGraph *graph() const { return graph_.get(); }

private:
  std::unique_ptr<media_base::PipelineGraph> graph_;
};
