package dev.orbitstudio;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.text.InputType;

public final class MainActivity extends Activity {
    private android.content.SharedPreferences prefs;
    private WebView webView;
    private String apiBase = "";
    private String apiToken = "";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("orbit_config", MODE_PRIVATE);
        apiBase = prefs.getString("api_base", "");
        apiToken = prefs.getString("api_token", "");
        if (apiBase.isEmpty()) showSetup(); else launchStudio();
    }

    private void showSetup() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        int pad = (int)(20 * getResources().getDisplayMetrics().density);
        layout.setPadding(pad, pad, pad, pad);
        TextView help = new TextView(this);
        help.setText("Conecta Orbit Studio con tu servidor REA seguro. Necesitas la URL HTTPS del servidor y su token de acceso.");
        layout.addView(help);
        EditText url = new EditText(this);
        url.setSingleLine(true);
        url.setHint("https://tu-servidor.example.com");
        url.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        url.setText(apiBase);
        layout.addView(url);
        EditText token = new EditText(this);
        token.setSingleLine(true);
        token.setHint("Token de acceso del servidor");
        token.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        token.setText(apiToken);
        layout.addView(token);
        new AlertDialog.Builder(this).setTitle("Configurar Orbit Studio").setView(layout)
            .setCancelable(false)
            .setPositiveButton("Conectar", (d, w) -> {
                String enteredUrl = url.getText().toString().trim().replaceAll("/+$", "");
                String enteredToken = token.getText().toString().trim();
                if (!enteredUrl.startsWith("https://") || enteredToken.isEmpty()) {
                    apiBase = ""; showSetup(); return;
                }
                apiBase = enteredUrl;
                apiToken = enteredToken;
                prefs.edit().putString("api_base", apiBase).putString("api_token", apiToken).apply();
                launchStudio();
            })
            .setNegativeButton("Salir", (d, w) -> finish())
            .show();
    }

    private void launchStudio() {
        webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(true);
        webView.getSettings().setAllowContentAccess(false);
        webView.setWebChromeClient(new WebChromeClient());
        webView.addJavascriptInterface(new NativeConfig(), "OrbitNative");
        webView.setWebViewClient(new WebViewClient());
        setContentView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    public final class NativeConfig {
        @JavascriptInterface public String getApiBase() { return apiBase; }
        @JavascriptInterface public String getApiToken() { return apiToken; }
        @JavascriptInterface public void reconfigure() { runOnUiThread(() -> showSetup()); }
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
