package pt.faisca.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

public class MainActivity extends Activity {
    private WebView web;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<String, HttpURLConnection> live = new ConcurrentHashMap<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        setContentView(web);
        if (state != null) web.restoreState(state);
        else web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__back&&window.__back()", v -> {
            if (!"true".equals(v)) MainActivity.super.onBackPressed();
        });
    }

    private void emit(String id, String kind, String payload) {
        String js = "window.__fx&&window.__fx(" + JSONObject.quote(id) + "," + JSONObject.quote(kind) + "," + JSONObject.quote(payload) + ")";
        ui.post(() -> web.evaluateJavascript(js, null));
    }

    private class Bridge {
        @JavascriptInterface
        public void send(String id, String apiKey, String body) {
            new Thread(() -> run(id, apiKey, body)).start();
        }

        @JavascriptInterface
        public void abort(String id) {
            HttpURLConnection c = live.remove(id);
            if (c != null) new Thread(c::disconnect).start();
        }
    }

    private void run(String id, String apiKey, String body) {
        HttpURLConnection c = null;
        StringBuilder text = new StringBuilder();
        try {
            c = (HttpURLConnection) new URL("https://api.anthropic.com/v1/messages").openConnection();
            live.put(id, c);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setConnectTimeout(20000);
            c.setReadTimeout(120000);
            c.setRequestProperty("content-type", "application/json");
            c.setRequestProperty("x-api-key", apiKey);
            c.setRequestProperty("anthropic-version", "2023-06-01");
            try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
            int code = c.getResponseCode();
            if (code != 200) {
                String msg = readAll(c.getErrorStream());
                try { msg = new JSONObject(msg).getJSONObject("error").getString("message"); } catch (Exception ignored) { }
                emit(id, "error", "HTTP " + code + ": " + msg);
                return;
            }
            BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
            String line;
            long last = 0;
            while ((line = r.readLine()) != null) {
                if (!line.startsWith("data:")) continue;
                JSONObject ev = new JSONObject(line.substring(5).trim());
                String type = ev.optString("type");
                if ("content_block_delta".equals(type)) {
                    JSONObject d = ev.optJSONObject("delta");
                    if (d != null && "text_delta".equals(d.optString("type"))) {
                        text.append(d.optString("text"));
                        long now = System.currentTimeMillis();
                        if (now - last > 60) { emit(id, "delta", text.toString()); last = now; }
                    }
                } else if ("message_delta".equals(type)) {
                    JSONObject d = ev.optJSONObject("delta");
                    if (d != null && "max_tokens".equals(d.optString("stop_reason"))) emit(id, "truncated", "");
                } else if ("error".equals(type)) {
                    emit(id, "error", ev.optJSONObject("error") != null ? ev.getJSONObject("error").optString("message") : "erro");
                    return;
                }
            }
            emit(id, "done", text.toString());
        } catch (Exception e) {
            if (live.containsKey(id)) emit(id, "error", "Sem ligação: " + e.getMessage());
            else emit(id, "aborted", text.toString());
        } finally {
            live.remove(id);
            if (c != null) c.disconnect();
        }
    }

    private static String readAll(InputStream in) {
        if (in == null) return "";
        try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            StringBuilder b = new StringBuilder();
            String l;
            while ((l = r.readLine()) != null) b.append(l);
            return b.toString();
        } catch (Exception e) { return ""; }
    }
}
