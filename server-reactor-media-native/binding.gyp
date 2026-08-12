{
  "targets": [
    {
      "target_name": "reactor_media_native",
      "sources": [
        "src/addon.cpp",
        "src/engine_napi.cpp",
        "src/task_napi.cpp",
        "src/play_napi.cpp",
        "src/pipeline_napi.cpp"
      ],
      "include_dirs": [
        "<!@(node -p \"require('node-addon-api').include_dir\")",
        "../../../cpp/media-base/include",
        "../../../cpp/media-base/third_party/ZLMediaKit/api/include"
      ],
      "dependencies": [
        "<!(node -p \"require('node-addon-api').gyp\")"
      ],
      "cflags!": ["-fno-exceptions"],
      "cflags_cc!": ["-fno-exceptions"],
      "cflags_cc": ["-std=c++23", "-fPIC"],
      "xcode_settings": {
        "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
        "CLANG_CXX_LANGUAGE_STANDARD": "c++23",
        "MACOSX_DEPLOYMENT_TARGET": "14.0"
      },
      "conditions": [
        ["OS=='linux'", {
          "libraries": [
            "<(module_root_dir)/../../../cpp/media-base/build/libmedia_base_core.a",
            "<(module_root_dir)/../../../cpp/media-base/build/libms_record_capi.a",
            "-lpthread"
          ],
          "library_dirs": [
            "<(module_root_dir)/../../../cpp/media-base/build"
          ]
        }],
        ["OS=='mac'", {
          "libraries": [
            "<(module_root_dir)/../../../cpp/media-base/build/libmedia_base_core.a",
            "<(module_root_dir)/../../../cpp/media-base/build/libms_record_capi.a"
          ],
          "library_dirs": [
            "<(module_root_dir)/../../../cpp/media-base/build"
          ]
        }]
      ],
      "defines": ["NAPI_VERSION=9"]
    }
  ]
}
