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

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public final class MainActivity extends Activity {
    private static final String DEFAULT_API_BASE = "http://127.0.0.1:4173";
    private android.content.SharedPreferences prefs;
    private WebView webView;
    private String apiBase = DEFAULT_API_BASE;
    private String apiToken = "";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("orbit_config", MODE_PRIVATE);
        apiBase = prefs.getString("api_base", DEFAULT_API_BASE);
        apiToken = prefs.getString("api_token", "");
        if (apiBase.contains("onrender.com")) {
            apiBase = DEFAULT_API_BASE;
            apiToken = "";
            prefs.edit().putString("api_base", apiBase).remove("api_token").apply();
        }
        verifyAndLaunch(apiBase, apiToken);
    }

    private boolean isLocalAddress(String value) {
        return value.equals("http://127.0.0.1:4173") ||
            value.equals("http://localhost:4173");
    }

    private void showSetup() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        int pad = (int)(20 * getResources().getDisplayMetrics().density);
        layout.setPadding(pad, pad, pad, pad);
        TextView help = new TextView(this);
        help.setText("Orbit Studio se conecta al motor REA que ejecutas localmente en Termux. Primero inicia el conector REA en Termux y después verifica esta dirección. No necesitas token para la conexión local.");
        layout.addView(help);
        EditText url = new EditText(this);
        url.setSingleLine(true);
        url.setHint("http://127.0.0.1:4173");
        url.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        url.setText(apiBase);
        layout.addView(url);
        EditText token = new EditText(this);
        token.setSingleLine(true);
        token.setHint("Token (solo si tu servidor lo requiere)");
        token.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        token.setText(apiToken);
        layout.addView(token);
        new AlertDialog.Builder(this).setTitle("Conectar Orbit Studio").setView(layout)
            .setCancelable(false)
            .setPositiveButton("Verificar y conectar", (d, w) -> {
                String enteredUrl = url.getText().toString().trim().replaceAll("/+$", "");
                String enteredToken = token.getText().toString().trim();
                boolean local = isLocalAddress(enteredUrl);
                if (!local && !(enteredUrl.startsWith("https://") && !enteredToken.isEmpty())) {
                    new AlertDialog.Builder(this).setMessage("Usa http://127.0.0.1:4173 para Termux o una URL HTTPS con token para un servidor remoto.")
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
        progress.setMessage("Comprobando el servidor y el motor REA…");
        progress.setCancelable(false);
        progress.show();
        new Thread(() -> {
            String failure = null;
            HttpURLConnection connection = null;
            try {
                URL endpoint = new URL(enteredUrl + "/api/health");
                connection = (HttpURLConnection) endpoint.openConnection();
                connection.setRequestMethod("GET");
                if (!enteredToken.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + enteredToken);
                connection.setConnectTimeout(5000);
                connection.setReadTimeout(65000);
                int code = connection.getResponseCode();
                InputStream stream = code >= 200 && code < 400 ? connection.getInputStream() : connection.getErrorStream();
                StringBuilder body = new StringBuilder();
                if (stream != null) {
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream))) {
                        String line;
                        while ((line = reader.readLine()) != null) body.append(line);
                    }
                }
                if (code != HttpURLConnection.HTTP_OK) {
                    failure = code == HttpURLConnection.HTTP_UNAUTHORIZED
                        ? "El servidor rechazó el token. Revisa la configuración."
                        : "El servidor respondió con HTTP " + code + ".";
                } else {
                    JSONObject data = new JSONObject(body.toString());
                    JSONObject engine = data.optJSONObject("engine");
                    if (engine == null || !engine.optBoolean("connected", false)) {
                        failure = "El servidor responde, pero el motor REA no está conectado. Revisa Termux y sus mensajes.";
                    }
                }
            } catch (Exception error) {
                failure = "No se pudo iniciar la conexión. Abre Termux, inicia Orbit Studio REA y vuelve a intentarlo. Detalle: " + error.getMessage();
            } finally {
                if (connection != null) connection.disconnect();
            }
            final String result = failure;
            runOnUiThread(() -> {
                if (progress.isShowing()) progress.dismiss();
                if (isFinishing()) return;
                if (result != null) {
                    new AlertDialog.Builder(this).setTitle("REA todavía no está listo")
                        .setMessage(result)
                        .setPositiveButton("Reintentar", (d, w) -> verifyAndLaunch(enteredUrl, enteredToken))
                        .setNeutralButton("Configurar", (d, w) -> showSetup())
                        .setNegativeButton("Salir", (d, w) -> finish())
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
