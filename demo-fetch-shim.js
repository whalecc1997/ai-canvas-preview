(function () {
  if (typeof window === "undefined" || window.__AI_CANVAS_DEMO_SHIM__) return;
  window.__AI_CANVAS_DEMO_SHIM__ = true;

  var BASE = "/ai-canvas-preview";
  var WS_KEY = "ai-canvas-online-preview-ws-v1";
  var SETTINGS_KEY = "ai-canvas-online-preview-settings-v1";
  var MEMORY_KEY = "ai-canvas-online-preview-memory-v1";
  var origFetch = window.fetch.bind(window);

  function jsonRes(data, status) {
    return new Response(JSON.stringify(data), {
      status: status || 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "X-AI-Canvas-Online-Preview": "1" }
    });
  }

  function defaultMemory() {
    return {
      version: 1,
      longTermPreferences: [],
      compactedSummary: "",
      recentMessages: [],
      engineThreads: {},
      totalTurns: 0,
      updatedAt: Date.now()
    };
  }

  function readJson(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {}
  }

  function defaultSettings() {
    return {
      version: 1,
      settings: { id: "001", baseUrl: "https://cdn.12ai.org", apiKey: "" },
      agnesSettings: { id: "002", baseUrl: "https://apihub.agnes-ai.com", apiKey: "" },
      apiConfigs: [
        { id: "001", baseUrl: "https://cdn.12ai.org", apiKey: "" },
        { id: "002", baseUrl: "https://apihub.agnes-ai.com", apiKey: "" }
      ],
      imageModels: [
        "gemini-3-pro-image",
        "gemini-3-pro-image-preview",
        "gemini-3.1-flash-image-preview",
        "gpt-image-2.6-flare",
        "gpt-image-1.5",
        "gpt-image-1",
        "agnes-image-pro"
      ],
      textModels: ["gpt-6.3-astra", "gemini-4-neon-high", "gemini-4-neon-medium", "gemini-4-neon-low"],
      videoModels: ["seedance-2.0", "sora-2", "veo-3.1"],
      savedAt: new Date().toISOString()
    };
  }

  function normalizeApiPath(rawUrl) {
    try {
      var u = new URL(rawUrl, window.location.origin);
      if (u.origin !== window.location.origin) return null;
      var p = u.pathname || "";
      if (p.indexOf(BASE + "/api/") === 0) p = p.slice(BASE.length);
      if (p.indexOf("/api/") === 0) return p;
      return null;
    } catch (e) {
      return null;
    }
  }

  async function readBodyJson(init) {
    try {
      if (!init || !init.body) return {};
      if (typeof init.body === "string") return JSON.parse(init.body);
      return {};
    } catch (e) {
      return {};
    }
  }

  window.fetch = async function (input, init) {
    var rawUrl = typeof input === "string" ? input : (input && input.url ? input.url : "");
    var apiPath = normalizeApiPath(rawUrl);
    if (!apiPath) {
      return origFetch(input, init);
    }

    var method = ((init && init.method) || (typeof input === "object" && input && input.method) || "GET").toUpperCase();

    // 1. Workspace (visitor-local localStorage, zero cross-visitor bleed)
    if (apiPath === "/api/canvas/workspace") {
      if (method === "GET") {
        var stored = readJson(WS_KEY, null);
        if (!stored || !stored.workspace) {
          return jsonRes({ workspace: null, serverVersion: 0, workspaceSessionId: "" }, 200);
        }
        return jsonRes({
          workspace: stored.workspace,
          serverVersion: stored.serverVersion || 1,
          workspaceSessionId: stored.workspaceSessionId || ""
        }, 200);
      }
      if (method === "POST") {
        var body = await readBodyJson(init);
        var prev = readJson(WS_KEY, { serverVersion: 0, workspaceSessionId: "" }) || { serverVersion: 0, workspaceSessionId: "" };
        var ws = body && body.workspace ? body.workspace : null;
        if (!ws) return jsonRes({ error: "无效的工作区数据。" }, 400);
        var nextVer = (prev.serverVersion || 0) + 1;
        var sessionId = body.projectSessionId || ws.workspaceSessionId || prev.workspaceSessionId || "preview-session";
        ws.serverVersion = nextVer;
        ws.workspaceSessionId = sessionId;
        writeJson(WS_KEY, { workspace: ws, serverVersion: nextVer, workspaceSessionId: sessionId });
        return jsonRes({ ok: true, savedAt: ws.savedAt || new Date().toISOString(), serverVersion: nextVer, workspaceSessionId: sessionId }, 200);
      }
    }

    // 2. Settings (clean defaults, zero secrets)
    if (apiPath === "/api/ai/settings") {
      if (method === "GET") {
        return jsonRes(readJson(SETTINGS_KEY, defaultSettings()), 200);
      }
      if (method === "POST") {
        var sBody = await readBodyJson(init);
        var merged = Object.assign({}, defaultSettings(), sBody || {}, { savedAt: new Date().toISOString() });
        writeJson(SETTINGS_KEY, merged);
        return jsonRes(merged, 200);
      }
    }

    // 3. Agent chat engines (static curated preview list)
    if (apiPath === "/api/ai/agent-chat/engines" && method === "GET") {
      return jsonRes({
        engines: [
          {
            id: "agy",
            label: "Antigravity",
            available: true,
            models: ["gemini-4-neon-low", "gemini-4-neon-medium", "gemini-4-neon-high"],
            defaultModel: "gemini-4-neon-high",
            detail: "在线预览版（真实调用已关闭 · Neon 低 / 中 / 高）"
          },
          {
            id: "codex",
            label: "Codex",
            available: true,
            models: ["gpt-6.3-astra::medium", "gpt-6.3-astra::high"],
            defaultModel: "gpt-6.3-astra::high",
            detail: "在线预览版（真实调用已关闭 · 6.3 Astra 中 / 高）"
          },
          {
            id: "api",
            label: "HTTP API",
            available: true,
            models: ["gpt-6.3-astra", "gemini-4-neon-low", "gemini-4-neon-medium", "gemini-4-neon-high"],
            defaultModel: "gpt-6.3-astra",
            detail: "在线预览版（外部付费接口已关闭）"
          }
        ],
        detectedAt: Date.now(),
        proxyDetected: false,
        memory: readJson(MEMORY_KEY, defaultMemory())
      }, 200);
    }

    // 4. Agent memory
    if (apiPath === "/api/ai/agent-memory") {
      var mem = readJson(MEMORY_KEY, defaultMemory());
      if (method === "GET") return jsonRes(mem, 200);
      if (method === "POST") {
        var mBody = await readBodyJson(init);
        if (mBody && mBody.action === "compact") {
          return jsonRes({ error: "在线预览版已关闭外部模型调用。" }, 403);
        }
        if (mBody && mBody.action === "add_preference" && typeof mBody.preference === "string") {
          mem.longTermPreferences = (mem.longTermPreferences || []).concat([mBody.preference]);
        } else if (mBody && mBody.action === "reset_all") {
          mem = defaultMemory();
        }
        mem.updatedAt = Date.now();
        writeJson(MEMORY_KEY, mem);
        return jsonRes(mem, 200);
      }
    }

    // 5. Task recovery
    if (apiPath === "/api/ai/recover-images") {
      if (method === "GET") {
        return jsonRes({ mode: "browser-local", pendingCount: 0, backupFailedCount: 0, totalCount: 0, tasks: [] }, 200);
      }
      return jsonRes({ images: [], mode: "browser-local", recovered: 0, tasks: [] }, 200);
    }

    // 6. Preset assets
    if (apiPath === "/api/canvas/preset-assets") {
      if (method === "GET") {
        return jsonRes({ rootDir: "online-preview", categories: ["模特底图", "质感背景", "品牌规范"], items: [] }, 200);
      }
      return jsonRes({ error: "在线预览版暂不支持写入服务端私藏库。" }, 403);
    }

    // 7. Local true-upscale models
    if (apiPath === "/api/ai/true-upscale/models" && method === "GET") {
      return jsonRes({
        available: false,
        executablePath: null,
        models: [],
        reason: "在线互动预览版不含本地 Real-ESRGAN 超分引擎（请使用桌面版体验本地超分）。"
      }, 200);
    }

    // 8. Cache generated images passthrough
    if (apiPath === "/api/canvas/cache-generated-images" && method === "POST") {
      var cBody = await readBodyJson(init);
      var imgs = Array.isArray(cBody && cBody.images) ? cBody.images : [];
      return jsonRes({
        ok: true,
        images: imgs.map(function (item) {
          return typeof item === "string" ? { url: item } : item;
        })
      }, 200);
    }

    // 9. All other paid AI / external API endpoints blocked cleanly
    return jsonRes({
      error: "当前为 AI Canvas V4 24小时在线预览版（免登录），已关闭付费生图、视频与 AI 模型接口；你可以自由体验画布、节点、连线、暗房灯箱、手绘蒙版与视频棚全部交互。",
      demoBlocked: true,
      interceptedPath: apiPath
    }, 403);
  };
})();
