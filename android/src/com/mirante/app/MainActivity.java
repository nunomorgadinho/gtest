package com.mirante.app;

import android.accounts.AccountManager;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.InputStream;
import org.json.JSONObject;

/** Mostra a app Mirante (pasta assets/www) num WebView, servida por https para o leitor de vídeo funcionar. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private FrameLayout root;
    private View fullView;
    private WebChromeClient.CustomViewCallback fullCb;
    private static final int REQ_ACCOUNT = 7;

    /** Ponte para a página: abre o seletor de contas Google do próprio Android. */
    private class Bridge {
        @JavascriptInterface public void chooseGoogleAccount() {
            runOnUiThread(() -> {
                try {
                    @SuppressWarnings("deprecation")
                    Intent i = AccountManager.newChooseAccountIntent(null, null, new String[]{"com.google"},
                            true, "Escolhe a conta Google para usar no Mirante", null, null, null);
                    startActivityForResult(i, REQ_ACCOUNT);
                } catch (Exception e) {
                    web.evaluateJavascript("window.onGoogleCancel&&onGoogleCancel()", null);
                }
            });
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != REQ_ACCOUNT) return;
        String email = (res == RESULT_OK && data != null) ? data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME) : null;
        web.evaluateJavascript(email != null
                ? "window.onGoogleAccount&&onGoogleAccount(" + JSONObject.quote(email) + ")"
                : "window.onGoogleCancel&&onGoogleCancel()", null);
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xFF101014);
        root.setOnApplyWindowInsetsListener((v, ins) -> {
            if (fullView == null) {
                android.graphics.Insets i = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
            } else v.setPadding(0, 0, 0, 0);
            return WindowInsets.CONSUMED;
        });
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " MiranteApp/1.0");
        web.addJavascriptInterface(new Bridge(), "MiranteAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String p = u.getPath();
                if (p == null || p.equals("/") || p.isEmpty()) p = "/index.html";
                try {
                    InputStream in = getAssets().open("www" + p);
                    return new WebResourceResponse(mime(p), "utf-8", in);
                } catch (Exception e) { return null; }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!r.isForMainFrame() || HOST.equals(r.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) {}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback cb) {
                fullView = view; fullCb = cb;
                root.addView(view, new FrameLayout.LayoutParams(-1, -1));
                web.setVisibility(View.GONE);
                getWindow().getInsetsController().hide(WindowInsets.Type.systemBars());
                root.requestApplyInsets();
            }
            @Override public void onHideCustomView() { exitFull(); }
        });
        if (b != null) web.restoreState(b); else web.loadUrl("https://" + HOST + "/index.html");
    }

    private void exitFull() {
        if (fullView == null) return;
        root.removeView(fullView); fullView = null;
        web.setVisibility(View.VISIBLE);
        getWindow().getInsetsController().show(WindowInsets.Type.systemBars());
        root.requestApplyInsets();
        if (fullCb != null) fullCb.onCustomViewHidden();
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".webmanifest") || p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    // A app pede a conta sempre que volta ao ecrã.
    @Override protected void onStart() { super.onStart(); if (web != null) web.evaluateJavascript("window.appShown&&appShown()", null); }
    @Override protected void onStop() { if (web != null) web.evaluateJavascript("window.appHidden&&appHidden()", null); super.onStop(); }
    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }

    @Override public void onBackPressed() {
        if (fullView != null) { exitFull(); return; }
        web.evaluateJavascript("window.appBack?appBack():false", v -> { if (!"true".equals(v)) finish(); });
    }
}
