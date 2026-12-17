package dev.orbitstudio;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.text.InputType;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public final class MainActivity extends Activity {
    private static final String DEFAULT_API_BASE = "https://orbit-studio-rea-uyxz.onrender.com";
    private android.content.SharedPreferences prefs;
    private WebView webView;
    private String apiBase = DEFAULT_API_BASE;
    private String apiToken = "";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("orbit_config", MODE_PRIVATE);
        apiBase = prefs.getString("api_base", DEFAULT_API_BASE);
        apiToken = prefs.getString("api_token", "");
        if (apiToken.isEmpty()) showSetup();
        else verifyAndLaunch(apiBase, apiToken);
    }

    private void showSetup() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        int pad = (int)(20 * getResources().getDisplayMetrics().density);
        layout.setPadding(pad, pad, pad, pad);
        TextView help = new TextView(this);
        help.setText("Orbit Studio ya tiene configurado su servidor seguro. Solo falta el token privado de Render. Puedes cambiar la URL si tu servidor es diferente.");
        layout.addView(help);
        EditText url = new EditText(this);
        url.setSingleLine(true);
        url.setHint("https://tu-servidor.example.com");
        url.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        url.setText(apiBase);
        layout.addView(url);
        EditText token = new EditText(this);
        token.setSingleLine(true);
        token.setHint("Pega aquí ORBIT_API_TOKEN");
        token.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        token.setText(apiToken);
        layout.addView(token);
        new AlertDialog.Builder(this).setTitle("Conectar Orbit Studio").setView(layout)
            .setCancelable(false)
            .setPositiveButton("Verificar y conectar", (d, w) -> {
                String enteredUrl = url.getText().toString().trim().replaceAll("/+$", "");
                String enteredToken = token.getText().toString().trim();
                if (!enteredUrl.startsWith("https://") || enteredToken.isEmpty()) {
                    new AlertDialog.Builder(this).setMessage("Escribe una URL HTTPS y el token privado de Render.")
                        .setPositiveButton("Volver", (dialog, which) -> showSetup()).show();
                    return;
                }
                verifyAndLaunch(enteredUrl, enteredToken);
            })
            .setNegativeButton("Salir", (d, w) -> finish())
            .show();
    }

    private void verifyAndLaunch(String enteredUrl, String enteredToken) {
        ProgressDialog progress = new ProgressDialog(this);
        progress.setMessage("Verificando el servidor y el motor REA…");
        progress.setCancelable(false);
        progress.show();
        new Thread(() -> {
            String failure = null;
            HttpURLConnection connection = null;
            try {
                URL endpoint = new URL(enteredUrl + "/api/health");
                connection = (HttpURLConnection) endpoint.openConnection();
                connection.setRequestMethod("GET");
                connection.setRequestProperty("Authorization", "Bearer " + enteredToken);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(65000);
                int code = connection.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    if (code == HttpURLConnection.HTTP_UNAUTHORIZED) {
                        failure = "El token no es válido. Revisa el valor ORBIT_API_TOKEN en Render.";
                    } else if (code == HttpURLConnection.HTTP_SERVICE_UNAVAILABLE) {
                        failure = "El servidor respondió, pero el motor REA no pudo iniciar. HTTP 503.";
                    } else {
                        failure = "El servidor respondió con HTTP " + code + ". Revisa la URL y vuelve a intentarlo.";
                    }
                }
            } catch (Exception error) {
                failure = "No se pudo contactar el servidor. Comprueba tu conexión a Internet y la URL HTTPS.";
            } finally {
                if (connection != null) connection.disconnect();
            }
            final String result = failure;
            runOnUiThread(() -> {
                if (progress.isShowing()) progress.dismiss();
                if (isFinishing()) return;
                if (result != null) {
                    new AlertDialog.Builder(this).setTitle("No se pudo conectar")
                        .setMessage(result)
                        .setPositiveButton("Reintentar", (d, w) -> verifyAndLaunch(enteredUrl, enteredToken))
                        .setNegativeButton("Editar datos", (d, w) -> showSetup())
                        .show();
                    return;
                }
                apiBase = enteredUrl;
                apiToken = enteredToken;
                prefs.edit().putString("api_base", apiBase).putString("api_token", apiToken).apply();
                launchStudio();
            });
        }).start();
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
