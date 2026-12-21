package com.xiangshan.zhuying;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * MainActivity —— Android WebView 壳（APK 端入口）
 *
 * 设计思路：
 *  1. 与 EXE 端同理，APK 不重写界面，直接承载 uni-app 的 H5 构建产物（assets/public/）。
 *  2. 页面资源不能以 file:// 加载（H5 构建产物用绝对路径 /assets/xxx），所以用
 *     shouldInterceptRequest 把 http://appassets.local/** 映射到 assets/public/**，
 *     页面拥有稳定的 http 源：localStorage、history 路由、fetch 都能正常工作。
 *  3. 后端地址由用户在「我的 → 服务器设置」里填写（见 client/src/utils/platform.js 的壳端识别），
 *     请求发往 http://<电脑IP>:8787，因此需要 usesCleartextTraffic + 混合内容放行。
 *  4. 补齐 WebView 壳最容易缺的能力：文件选择（头像上传）、定位授权、返回键回退、外链交系统浏览器。
 *  5. User-Agent 追加 "XiangshanApp/1.0"，页面据此识别自己运行在壳里（区分浏览器 H5）。
 */
public class MainActivity extends Activity {
  private static final String TAG = "XiangshanApp";
  private static final String APP_HOST = "appassets.local";
  private static final String START_URL = "http://appassets.local/index.html";
  private static final int REQ_FILE_CHOOSER = 1001;
  private static final int REQ_PERMISSION = 1002;

  private WebView webView;
  private ValueCallback<Uri[]> fileCallback;

  /** 扩展名 → MIME 类型（静态资源托管用） */
  private static final Map<String, String> MIME = new HashMap<>();
  static {
    MIME.put("html", "text/html");
    MIME.put("js", "application/javascript");
    MIME.put("css", "text/css");
    MIME.put("json", "application/json");
    MIME.put("map", "application/json");
    MIME.put("txt", "text/plain");
    MIME.put("png", "image/png");
    MIME.put("jpg", "image/jpeg");
    MIME.put("jpeg", "image/jpeg");
    MIME.put("gif", "image/gif");
    MIME.put("webp", "image/webp");
    MIME.put("svg", "image/svg+xml");
    MIME.put("ico", "image/x-icon");
    MIME.put("woff", "font/woff");
    MIME.put("woff2", "font/woff2");
    MIME.put("ttf", "font/ttf");
  }

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    webView = new WebView(this);
    WebSettings s = webView.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(true);
    s.setAllowContentAccess(true);
    s.setLoadWithOverviewMode(true);
    s.setUseWideViewPort(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    // 页面在 http://appassets.local，后端可能是局域网 http://ip:8787，放行混合内容
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
    // 让页面能识别「我在 APK 壳里」：darkmap 代理地址、服务器设置入口都依赖它
    s.setUserAgentString(s.getUserAgentString() + " XiangshanApp/1.0");

    webView.setBackgroundColor(Color.parseColor("#f4f6f9"));
    webView.setWebViewClient(new ShellClient());
    webView.setWebChromeClient(new ShellChrome());

    setContentView(webView, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    requestLocationPermission();
    if (savedInstanceState != null) {
      webView.restoreState(savedInstanceState);
    } else {
      webView.loadUrl(START_URL);
    }
  }

  /** Android 6.0+ 定位属于危险权限，启动时先申请；拒绝也不影响其他功能（首页可手动选城市） */
  private void requestLocationPermission() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
      if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
        requestPermissions(
          new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION },
          REQ_PERMISSION
        );
      }
    }
  }

  /** 虚拟源静态资源托管：http://appassets.local/xxx → assets/public/xxx */
  private WebResourceResponse serveAsset(Uri uri) {
    if (uri == null || !APP_HOST.equals(uri.getHost())) return null;
    String path = uri.getPath();
    if (path == null || path.equals("/")) path = "/index.html";
    // 防目录穿越
    if (path.contains("..")) return null;
    String assetPath = "public" + path;
    try {
      InputStream in = getAssets().open(assetPath);
      int dot = path.lastIndexOf('.');
      String ext = dot >= 0 ? path.substring(dot + 1).toLowerCase() : "";
      String mime = MIME.get(ext);
      if (mime == null) mime = "application/octet-stream";
      boolean textLike = mime.startsWith("text/") || mime.equals("application/javascript")
          || mime.equals("application/json") || mime.equals("image/svg+xml");
      WebResourceResponse response = new WebResourceResponse(mime, textLike ? "utf-8" : null, in);
      Map<String, String> headers = new HashMap<>();
      // 带 hash 的静态资源长缓存，入口 html 不缓存，方便升级壳内资源
      headers.put("Cache-Control", ext.equals("html") ? "no-cache" : "public, max-age=31536000");
      // 关键：虚拟源同样返回 CORS 头，避免 WebView 对自定义 scheme 源的跨域拦截
      headers.put("Access-Control-Allow-Origin", "*");
      response.setResponseHeaders(headers);
      return response;
    } catch (IOException e) {
      Log.w(TAG, "serveAsset miss: " + assetPath + " -> " + e);
      return null;
    }
  }

  /** 页面导航控制：站内地址与 darkmap 留在 WebView；其他外链（资讯原文等）交系统浏览器 */
  private class ShellClient extends WebViewClient {
    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
      return serveAsset(request.getUrl());
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
      Uri uri = request.getUrl();
      if (uri == null) return false;
      String scheme = uri.getScheme();
      String host = uri.getHost() == null ? "" : uri.getHost();
      // 光污染地图 darkmap.cn：允许在 WebView 顶层打开（不依赖后端反代，返回键可回到应用）
      boolean isDarkmap = host.equals("darkmap.cn") || host.endsWith(".darkmap.cn");
      if (("http".equals(scheme) || "https".equals(scheme)) && !APP_HOST.equals(host) && !isDarkmap) {
        try {
          startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception e) {
          Log.w(TAG, "open external url failed", e);
        }
        return true;
      }
      return false;
    }
  }

  /** 补齐 WebView 能力：文件选择（头像上传）、定位授权、控制台日志 */
  private class ShellChrome extends WebChromeClient {
    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
      if (fileCallback != null) fileCallback.onReceiveValue(null);
      fileCallback = callback;
      try {
        Intent intent = params.createIntent();
        startActivityForResult(intent, REQ_FILE_CHOOSER);
        return true;
      } catch (Exception e) {
        Log.w(TAG, "open file chooser failed", e);
        fileCallback = null;
        return false;
      }
    }

    @Override
    public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
      callback.invoke(origin, true, false);
    }

    @Override
    public boolean onConsoleMessage(ConsoleMessage message) {
      Log.d(TAG, message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
      return true;
    }
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    if (requestCode == REQ_FILE_CHOOSER) {
      if (fileCallback == null) return;
      Uri[] results = null;
      if (resultCode == RESULT_OK && data != null) {
        if (data.getClipData() != null) {
          int count = data.getClipData().getItemCount();
          results = new Uri[count];
          for (int i = 0; i < count; i++) results[i] = data.getClipData().getItemAt(i).getUri();
        } else if (data.getData() != null) {
          results = new Uri[] { data.getData() };
        }
      }
      fileCallback.onReceiveValue(results);
      fileCallback = null;
      return;
    }
    super.onActivityResult(requestCode, resultCode, data);
  }

  @Override
  public void onBackPressed() {
    if (webView != null) {
      String url = webView.getUrl();
      // 当前停留在外部页面（如本机离线模式直接打开的 darkmap.cn）：返回键直接回到应用首页，
      // 避免外部站点的 history 被替换后 canGoBack()=false 导致一按返回就退出整个应用
      if (url != null && !url.startsWith("http://" + APP_HOST)) {
        webView.loadUrl(START_URL);
        return;
      }
      // 页面内可回退（uni-app H5 使用 history 路由）时优先回退，否则退出应用
      if (webView.canGoBack()) {
        webView.goBack();
        return;
      }
    }
    super.onBackPressed();
  }

  @Override
  protected void onSaveInstanceState(Bundle outState) {
    super.onSaveInstanceState(outState);
    if (webView != null) webView.saveState(outState);
  }

  @Override
  protected void onDestroy() {
    if (webView != null) {
      webView.setWebChromeClient(null);
      webView.setWebViewClient(null);
      webView.destroy();
      webView = null;
    }
    super.onDestroy();
  }
}
