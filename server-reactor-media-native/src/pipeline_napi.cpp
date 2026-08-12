#include "pipeline_napi.hpp"

using namespace media_base;

// ── Helpers ──────────────────────────────────────────────────────────────

static Napi::Object NodeDataToJS(Napi::Env env, const NodeData &data) {
  auto obj = Napi::Object::New(env);
  obj.Set("type", data.type);
  obj.Set("ptsMs", Napi::Number::New(env, static_cast<double>(data.pts_ms)));
  obj.Set("sequence", Napi::Number::New(env, static_cast<double>(data.sequence)));
  if (!data.bytes.empty()) {
    // Always provide payload as a UTF-8 string for JS convenience
    obj.Set("payload", Napi::String::New(env, std::string(data.bytes.begin(), data.bytes.end())));
    // Also provide rawBuffer for binary access
    obj.Set("rawBuffer", Napi::Buffer<uint8_t>::Copy(env, data.bytes.data(), data.bytes.size()));
  } else {
    obj.Set("payload", env.Null());
    obj.Set("rawBuffer", env.Null());
  }
  if (!data.meta.empty()) {
    auto meta = Napi::Object::New(env);
    for (const auto &[k, v] : data.meta) meta.Set(k, v);
    obj.Set("meta", meta);
  }
  return obj;
}

static NodeData NodeDataFromJS(Napi::Value val) {
  NodeData d;
  if (!val.IsObject()) return d;
  auto obj = val.As<Napi::Object>();
  if (obj.Has("type")) d.type = obj.Get("type").As<Napi::String>().Utf8Value();
  if (obj.Has("ptsMs")) d.pts_ms = static_cast<int64_t>(obj.Get("ptsMs").As<Napi::Number>().DoubleValue());
  if (obj.Has("sequence")) d.sequence = static_cast<uint64_t>(obj.Get("sequence").As<Napi::Number>().DoubleValue());
  if (obj.Has("payload")) {
    auto payload = obj.Get("payload");
    if (payload.IsString()) {
      auto s = payload.As<Napi::String>().Utf8Value();
      d.bytes.assign(s.begin(), s.end());
    } else if (payload.IsBuffer()) {
      auto buf = payload.As<Napi::Buffer<uint8_t>>();
      d.bytes.assign(buf.Data(), buf.Data() + buf.Length());
    }
  }
  if (obj.Has("meta") && obj.Get("meta").IsObject()) {
    auto meta = obj.Get("meta").As<Napi::Object>();
    auto keys = meta.GetPropertyNames();
    for (uint32_t i = 0; i < keys.Length(); i++) {
      auto k = keys.Get(i).As<Napi::String>().Utf8Value();
      d.meta[k] = meta.Get(k).As<Napi::String>().Utf8Value();
    }
  }
  return d;
}

static NodeKind KindFromJS(const std::string &kind) {
  if (kind == "source") return NodeKind::Source;
  if (kind == "transform") return NodeKind::Transform;
  if (kind == "sink") return NodeKind::Sink;
  return NodeKind::Transform;
}

// ── NapiPipelineNode ─────────────────────────────────────────────────────

NapiPipelineNode::NapiPipelineNode(const Napi::CallbackInfo &info)
    : Napi::ObjectWrap<NapiPipelineNode>(info) {}

Napi::Function NapiPipelineNode::GetClass(Napi::Env env) {
  return DefineClass(env, "PipelineNode", {
    InstanceMethod("id", &NapiPipelineNode::Id),
    InstanceMethod("kind", &NapiPipelineNode::Kind),
    InstanceMethod("wireTo", &NapiPipelineNode::WireTo),
    InstanceMethod("unwireFrom", &NapiPipelineNode::UnwireFrom),
    InstanceMethod("unwireAll", &NapiPipelineNode::UnwireAll),
    InstanceMethod("queryReceivers", &NapiPipelineNode::QueryReceivers),
    InstanceMethod("querySources", &NapiPipelineNode::QuerySources),
    InstanceMethod("push", &NapiPipelineNode::Push),
    InstanceMethod("emit", &NapiPipelineNode::Emit),
  });
}

void NapiPipelineNode::Bind(PipelineGraph *graph, PipelineNode *node) {
  graph_ = graph;
  node_ = node;
}

Napi::Value NapiPipelineNode::Id(const Napi::CallbackInfo &info) {
  if (!node_) return info.Env().Undefined();
  return Napi::String::New(info.Env(), node_->id());
}

Napi::Value NapiPipelineNode::Kind(const Napi::CallbackInfo &info) {
  if (!node_) return info.Env().Undefined();
  return Napi::String::New(info.Env(), node_->kind_name());
}

Napi::Value NapiPipelineNode::WireTo(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!graph_ || !node_ || info.Length() < 1) return Napi::Boolean::New(env, false);
  std::string recv_id;
  if (info[0].IsString()) {
    recv_id = info[0].As<Napi::String>().Utf8Value();
  } else if (info[0].IsObject() && info[0].As<Napi::Object>().InstanceOf(NapiPipelineNode::GetClass(env))) {
    auto *other = NapiPipelineNode::Unwrap(info[0].As<Napi::Object>());
    if (other && other->node_) recv_id = other->node_->id();
  }
  if (recv_id.empty()) return Napi::Boolean::New(env, false);
  return Napi::Boolean::New(env, graph_->wire(node_->id(), recv_id));
}

Napi::Value NapiPipelineNode::UnwireFrom(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!graph_ || !node_ || info.Length() < 1) return Napi::Boolean::New(env, false);
  std::string recv_id;
  if (info[0].IsString()) {
    recv_id = info[0].As<Napi::String>().Utf8Value();
  } else if (info[0].IsObject() && info[0].As<Napi::Object>().InstanceOf(NapiPipelineNode::GetClass(env))) {
    auto *other = NapiPipelineNode::Unwrap(info[0].As<Napi::Object>());
    if (other && other->node_) recv_id = other->node_->id();
  }
  if (recv_id.empty()) return Napi::Boolean::New(env, false);
  return Napi::Boolean::New(env, graph_->unwire(node_->id(), recv_id));
}

Napi::Value NapiPipelineNode::UnwireAll(const Napi::CallbackInfo &info) {
  if (!graph_ || !node_) return info.Env().Undefined();
  graph_->unwire_all_for(node_->id());
  return info.Env().Undefined();
}

Napi::Value NapiPipelineNode::QueryReceivers(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!node_) return Napi::Array::New(env);
  const auto &recvs = node_->receivers();
  auto arr = Napi::Array::New(env, recvs.size());
  for (size_t i = 0; i < recvs.size(); i++) arr.Set(i, recvs[i]);
  return arr;
}

Napi::Value NapiPipelineNode::QuerySources(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!node_) return Napi::Array::New(env);
  const auto &srcs = node_->sources();
  auto arr = Napi::Array::New(env, srcs.size());
  for (size_t i = 0; i < srcs.size(); i++) arr.Set(i, srcs[i]);
  return arr;
}

Napi::Value NapiPipelineNode::Push(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!graph_ || !node_ || info.Length() < 1) return env.Undefined();
  auto data = NodeDataFromJS(info[0]);
  graph_->push(node_->id(), data);
  return env.Undefined();
}

Napi::Value NapiPipelineNode::Emit(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (!graph_ || !node_ || info.Length() < 1) return env.Undefined();
  auto data = NodeDataFromJS(info[0]);
  graph_->emit(node_->id(), data);
  return env.Undefined();
}

// ── NapiPipelineGraph ────────────────────────────────────────────────────

NapiPipelineGraph::NapiPipelineGraph(const Napi::CallbackInfo &info)
    : Napi::ObjectWrap<NapiPipelineGraph>(info) {
  graph_ = std::make_unique<PipelineGraph>();
}

Napi::Function NapiPipelineGraph::GetClass(Napi::Env env) {
  return DefineClass(env, "PipelineGraph", {
    InstanceMethod("createNode", &NapiPipelineGraph::CreateNode),
    InstanceMethod("removeNode", &NapiPipelineGraph::RemoveNode),
    InstanceMethod("findNode", &NapiPipelineGraph::FindNode),
    InstanceMethod("allNodeIds", &NapiPipelineGraph::AllNodeIds),
    InstanceMethod("wire", &NapiPipelineGraph::Wire),
    InstanceMethod("unwire", &NapiPipelineGraph::Unwire),
    InstanceMethod("unwireAllFor", &NapiPipelineGraph::UnwireAllFor),
    InstanceMethod("allWires", &NapiPipelineGraph::AllWires),
    InstanceMethod("receiversOf", &NapiPipelineGraph::ReceiversOf),
    InstanceMethod("sourcesOf", &NapiPipelineGraph::SourcesOf),
    InstanceMethod("findByKind", &NapiPipelineGraph::FindByKind),
    InstanceMethod("push", &NapiPipelineGraph::Push),
    InstanceMethod("emit", &NapiPipelineGraph::Emit),
  });
}

Napi::Value NapiPipelineGraph::CreateNode(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 2 || !info[0].IsString() || !info[1].IsString()) {
    Napi::TypeError::New(env, "createNode(id, kind, handler?) expected").ThrowAsJavaScriptException();
    return env.Undefined();
  }
  auto id = info[0].As<Napi::String>().Utf8Value();
  auto kind_str = info[1].As<Napi::String>().Utf8Value();
  auto kind = KindFromJS(kind_str);

  // Handler: optional JS function → C++ NodeHandler that calls back into JS
  NodeHandler handler;
  NodeErrorHandler on_error;
  if (info.Length() >= 3 && info[2].IsFunction()) {
    auto js_handler = std::make_shared<Napi::FunctionReference>(Napi::Persistent(info[2].As<Napi::Function>()));
    handler = [js_handler](const NodeData &input) -> std::optional<NodeData> {
      napi_env env = js_handler->Env();
      Napi::HandleScope scope(env);
      auto js_data = NodeDataToJS(env, input);
      auto result = js_handler->Value().Call({js_data});
      if (result.IsObject()) {
        return NodeDataFromJS(result);
      }
      return std::nullopt;
    };
  }
  if (info.Length() >= 4 && info[3].IsFunction()) {
    auto js_err = std::make_shared<Napi::FunctionReference>(Napi::Persistent(info[3].As<Napi::Function>()));
    on_error = [js_err](const std::string &error) {
      napi_env env = js_err->Env();
      Napi::HandleScope scope(env);
      js_err->Value().Call({Napi::String::New(env, error)});
    };
  }

  auto *node = graph_->create_node(id, kind, std::move(handler), std::move(on_error));
  if (!node) {
    Napi::Error::New(env, "node already exists: " + id).ThrowAsJavaScriptException();
    return env.Undefined();
  }

  // Wrap in NapiPipelineNode
  auto nodeObj = NapiPipelineNode::GetClass(env).New({});
  auto *wrap = NapiPipelineNode::Unwrap(nodeObj);
  wrap->Bind(graph_.get(), node);
  return nodeObj;
}

Napi::Value NapiPipelineGraph::RemoveNode(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) return Napi::Boolean::New(env, false);
  return Napi::Boolean::New(env, graph_->remove_node(info[0].As<Napi::String>().Utf8Value()));
}

Napi::Value NapiPipelineGraph::FindNode(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) return env.Null();
  auto *node = graph_->find_node(info[0].As<Napi::String>().Utf8Value());
  if (!node) return env.Null();
  auto nodeObj = NapiPipelineNode::GetClass(env).New({});
  auto *wrap = NapiPipelineNode::Unwrap(nodeObj);
  wrap->Bind(graph_.get(), node);
  return nodeObj;
}

Napi::Value NapiPipelineGraph::AllNodeIds(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  auto ids = graph_->all_node_ids();
  auto arr = Napi::Array::New(env, ids.size());
  for (size_t i = 0; i < ids.size(); i++) arr.Set(i, ids[i]);
  return arr;
}

Napi::Value NapiPipelineGraph::Wire(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 2) return Napi::Boolean::New(env, false);
  std::string from, to;
  if (info[0].IsString()) from = info[0].As<Napi::String>().Utf8Value();
  if (info[1].IsString()) to = info[1].As<Napi::String>().Utf8Value();
  return Napi::Boolean::New(env, graph_->wire(from, to));
}

Napi::Value NapiPipelineGraph::Unwire(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 2) return Napi::Boolean::New(env, false);
  std::string from, to;
  if (info[0].IsString()) from = info[0].As<Napi::String>().Utf8Value();
  if (info[1].IsString()) to = info[1].As<Napi::String>().Utf8Value();
  return Napi::Boolean::New(env, graph_->unwire(from, to));
}

Napi::Value NapiPipelineGraph::UnwireAllFor(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) return env.Undefined();
  graph_->unwire_all_for(info[0].As<Napi::String>().Utf8Value());
  return env.Undefined();
}

Napi::Value NapiPipelineGraph::AllWires(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  auto wires = graph_->all_wires();
  auto arr = Napi::Array::New(env, wires.size());
  for (size_t i = 0; i < wires.size(); i++) {
    auto obj = Napi::Object::New(env);
    obj.Set("from", wires[i].from);
    obj.Set("to", wires[i].to);
    arr.Set(i, obj);
  }
  return arr;
}

Napi::Value NapiPipelineGraph::ReceiversOf(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) return Napi::Array::New(env);
  auto recvs = graph_->receivers_of(info[0].As<Napi::String>().Utf8Value());
  auto arr = Napi::Array::New(env, recvs.size());
  for (size_t i = 0; i < recvs.size(); i++) arr.Set(i, recvs[i]);
  return arr;
}

Napi::Value NapiPipelineGraph::SourcesOf(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) return Napi::Array::New(env);
  auto srcs = graph_->sources_of(info[0].As<Napi::String>().Utf8Value());
  auto arr = Napi::Array::New(env, srcs.size());
  for (size_t i = 0; i < srcs.size(); i++) arr.Set(i, srcs[i]);
  return arr;
}

Napi::Value NapiPipelineGraph::FindByKind(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 1 || !info[0].IsString()) return Napi::Array::New(env);
  auto kind = KindFromJS(info[0].As<Napi::String>().Utf8Value());
  auto ids = graph_->find_by_kind(kind);
  auto arr = Napi::Array::New(env, ids.size());
  for (size_t i = 0; i < ids.size(); i++) arr.Set(i, ids[i]);
  return arr;
}

Napi::Value NapiPipelineGraph::Push(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 2 || !info[0].IsString()) return env.Undefined();
  auto target = info[0].As<Napi::String>().Utf8Value();
  auto data = NodeDataFromJS(info[1]);
  graph_->push(target, data);
  return env.Undefined();
}

Napi::Value NapiPipelineGraph::Emit(const Napi::CallbackInfo &info) {
  auto env = info.Env();
  if (info.Length() < 2 || !info[0].IsString()) return env.Undefined();
  auto source = info[0].As<Napi::String>().Utf8Value();
  auto data = NodeDataFromJS(info[1]);
  graph_->emit(source, data);
  return env.Undefined();
}
