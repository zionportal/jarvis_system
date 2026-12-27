package app.aibox.display;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayInputStream;

/** Home is a display-only surface. External uses the device's separate browser session. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://jupiter-voice-studio.vercel.app";
    private static final String VIEWER = ORIGIN + "/screen.html";
    private static final int NAVY = 0xff03111f;
    private static final int CYAN = 0xff78e5f5;
    // Only return an enum. Never read codes, verification text, or displayed content.
    // 0 = loading, 1 = ready without a chip, 2 = cleared, 3 = reconnecting.
    private static final String VIEWER_STATE = "(()=>{"
            + "if(location.href!=='" + VIEWER + "'||document.readyState==='loading'"
            + "||!document.body||document.body.dataset.zone!=='tablet'"
            + "||!window.StudioScreenView||typeof window.StudioScreenView.render!=='function')return 0;"
            + "const el=id=>document.getElementById(id),screen=el('screen'),form=el('pair'),"
            + "standby=el('standby'),disconnect=el('disconnect'),status=el('status');"
            + "if(!screen||!form||!standby||!disconnect||!status||typeof form.onsubmit!=='function')return 0;"
            + "if(document.hidden||!standby.hidden||!form.hidden||disconnect.hidden||screen.hasChildNodes())return 1;"
            + "return status.textContent==='Screen connected.'?2:status.textContent==='Reconnecting.'?3:1;"
            + "})()";
    private FrameLayout root;
    private boolean home;
    private Runnable unregisterBack;
    private WebView viewer;
    private WebView retiring;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private boolean starting;
    private final Runnable startupTimeout = () -> {
        if (starting && viewer != null) failed(viewer);
    };
    private final Runnable startupProbe = this::checkStartup;
    private TextView chip;
    private int chipGeneration;
    private final Runnable chipProbe = this::checkChip;
    private final Runnable chipTimeout = this::hideChip;

    @Override protected void onCreate(Bundle ignored) {
        super.onCreate(null);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        root = new FrameLayout(this);
        root.setBackgroundColor(NAVY);
        root.setSaveFromParentEnabled(false);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(root);
        showChoices();
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) updateBars();
        else hideChip();
    }

    private void updateBars() {
        getWindow().getDecorView().setSystemUiVisibility(home
                ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                : View.SYSTEM_UI_FLAG_VISIBLE);
    }

    private void showChoices() {
        if (unregisterBack != null) {
            unregisterBack.run();
            unregisterBack = null;
        }
        home = false;
        retireViewer();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        updateBars();
        root.removeAllViews();
        root.addView(new ConnectionMenu(this, this::enterHome, this::openStudio));
    }

    private void enterHome() {
        if (home) return;
        home = true;
        if (Build.VERSION.SDK_INT >= 33) unregisterBack = ModernBack.register(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        updateBars();
        openViewer();
    }

    private void openStudio() {
        if (home) return;
        // No pairing data, account credentials, incoming intent or WebView state cross over.
        Intent studio = new Intent(Intent.ACTION_VIEW, Uri.parse(ORIGIN + "/"));
        studio.addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(studio);
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            Toast.makeText(this, "Enable a browser to open AI Studio.", Toast.LENGTH_LONG).show();
        }
    }

    @Override public void onBackPressed() {
        if (home) showChoices();
        else super.onBackPressed();
    }

    // Keep API 33 classes out of the Android 8–12 code path.
    private static final class ModernBack {
        static Runnable register(MainActivity activity) {
            android.window.OnBackInvokedDispatcher dispatcher = activity.getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback callback = activity::showChoices;
            dispatcher.registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return () -> dispatcher.unregisterOnBackInvokedCallback(callback);
        }
    }

    @Override protected void onStart() {
        super.onStart();
        if (home) openViewer();
    }

    private void openViewer() {
        if (!home || viewer != null) return;
        root.removeAllViews();
        CookieManager.getInstance().setAcceptCookie(false);
        WebView.setWebContentsDebuggingEnabled(false);
        WebView web = new WebView(this);
        viewer = web;
        web.setBackgroundColor(NAVY);
        web.setSaveEnabled(false);
        web.setSaveFromParentEnabled(false);
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setDomStorageEnabled(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setJavaScriptEnabled(true);
        web.setWebViewClient(new DisplayClient());
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        // Never load Intent data, a Studio session, or a saved navigation stack.
        starting = true;
        ui.postDelayed(startupTimeout, 25_000);
        web.loadUrl(VIEWER);
        ui.postDelayed(startupProbe, 250);
    }

    private void checkStartup() {
        WebView web = viewer;
        if (!starting || web == null) return;
        if (!VIEWER.equals(web.getUrl())) {
            ui.postDelayed(startupProbe, 250);
            return;
        }
        web.evaluateJavascript(VIEWER_STATE, state -> {
            if (!starting || viewer != web) return;
            if ("1".equals(state) || "2".equals(state) || "3".equals(state)) finishStartup();
            else ui.postDelayed(startupProbe, 250);
        });
    }

    private void finishStartup() {
        starting = false;
        ui.removeCallbacks(startupTimeout);
        ui.removeCallbacks(startupProbe);
    }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        if (event.getActionMasked() == MotionEvent.ACTION_UP) requestChip();
        return super.dispatchTouchEvent(event);
    }

    @Override public boolean dispatchGenericMotionEvent(MotionEvent event) {
        // Touch exploration with a screen reader sends hover events instead of taps.
        if (event.getActionMasked() == MotionEvent.ACTION_HOVER_ENTER) requestChip();
        return super.dispatchGenericMotionEvent(event);
    }

    private void requestChip() {
        if (starting || viewer == null || !hasWindowFocus()) return;
        hideChip();
        ui.postDelayed(chipTimeout, 2700);
        checkChip();
    }

    private void checkChip() {
        WebView web = viewer;
        int generation = chipGeneration;
        if (web == null || !web.isShown() || !VIEWER.equals(web.getUrl())) {
            hideChip();
            return;
        }
        web.evaluateJavascript(VIEWER_STATE, state -> {
            if (viewer != web || generation != chipGeneration) return;
            if (!"2".equals(state) && !"3".equals(state)) {
                hideChip();
                return;
            }
            if (chip == null) {
                chip = label("", 16, CYAN);
                chip.setPadding(dp(22), dp(12), dp(22), dp(12));
                chip.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
                chip.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
                GradientDrawable background = new GradientDrawable();
                background.setColor(0xff09293c);
                background.setStroke(dp(1), 0xff32788e);
                background.setCornerRadius(dp(30));
                chip.setBackground(background);
                root.addView(chip, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
            }
            String message = "2".equals(state) ? "Connected \u00b7 waiting for a view" : "Reconnecting\u2026";
            if (!message.contentEquals(chip.getText())) chip.setText(message);
            // Poll only while the transient chip is up. Stop on a view, pairing, or timeout.
            ui.postDelayed(chipProbe, 100);
        });
    }

    private void hideChip() {
        chipGeneration++;
        ui.removeCallbacks(chipProbe);
        ui.removeCallbacks(chipTimeout);
        if (chip != null) {
            root.removeView(chip);
            chip = null;
        }
    }

    private static boolean allowed(WebResourceRequest request) {
        String url = request.getUrl().toString();
        if (request.isRedirect()) return false;
        if (request.isForMainFrame()) {
            return "GET".equals(request.getMethod()) && VIEWER.equals(url);
        }
        if ("POST".equals(request.getMethod())) return (ORIGIN + "/api/display").equals(url);
        if (!"GET".equals(request.getMethod()) || !url.startsWith(ORIGIN + "/")) return false;
        switch (url.substring(ORIGIN.length())) {
            case "/screen-receiver.js":
            case "/screen-view.js":
            case "/screen-receiver.css":
            case "/screen-view.css":
            case "/screen.webmanifest":
            case "/screen-icon.svg":
            case "/ava-192.png":
            case "/ava-512.png":
                return true;
            default:
                return false;
        }
    }

    private final class DisplayClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest request) {
            // The only navigation is the app's own loadUrl above.
            if (request.isForMainFrame() && request.isRedirect()) failed(web);
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest request) {
            if (allowed(request)) return null;
            return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", null,
                    new ByteArrayInputStream(new byte[0]));
        }

        private void loadError(WebView web, WebResourceRequest request) {
            String path = request.getUrl().getPath();
            // The receiver handles its own API errors, expiry and reconnect limits.
            if (request.isForMainFrame() || (path != null &&
                    (path.endsWith(".js") || path.endsWith(".css")))) failed(web);
        }

        @Override public void onReceivedError(WebView web, WebResourceRequest request, WebResourceError error) {
            loadError(web, request);
        }

        @Override public void onReceivedHttpError(WebView web, WebResourceRequest request, WebResourceResponse response) {
            loadError(web, request);
        }

        @Override public boolean onRenderProcessGone(WebView web, RenderProcessGoneDetail detail) {
            if (web == retiring) disposeRetired(web);
            else failed(web);
            return true;
        }
    }

    private void failed(WebView web) {
        if (viewer != web) return;
        finishStartup();
        hideChip();
        viewer = null;
        root.removeView(web);
        web.destroy();
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        panel.setPadding(dp(24), dp(12), dp(24), dp(12));
        panel.addView(label("A I   B O X    /    D I S P L A Y", 12, CYAN));
        TextView title = label("Display unavailable", 26, 0xfff0faff);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setPadding(0, dp(16), 0, dp(8));
        panel.addView(title);
        TextView hint = label("Check your internet connection, then try again.", 16, 0xffb0c5d8);
        hint.setPadding(0, 0, 0, dp(22));
        panel.addView(hint);
        Button retry = new Button(this);
        retry.setText("Try again");
        retry.setAllCaps(false);
        retry.setTextColor(NAVY);
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(CYAN);
        shape.setCornerRadius(dp(26));
        retry.setBackground(shape);
        retry.setOnClickListener(v -> openViewer());
        panel.addView(retry, new LinearLayout.LayoutParams(dp(156), dp(52)));
        root.addView(panel, new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER));
    }

    private TextView label(String text, int size, int color) {
        TextView label = new TextView(this);
        label.setGravity(Gravity.CENTER);
        label.setText(text);
        label.setTextSize(size);
        label.setTextColor(color);
        return label;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override protected void onStop() {
        retireViewer();
        super.onStop();
    }

    private void retireViewer() {
        finishStartup();
        hideChip();
        WebView web = viewer;
        viewer = null;
        if (web != null) {
            if (retiring != null) disposeRetired(retiring);
            retiring = web;
            web.setVisibility(View.INVISIBLE);
            // Clear the in-memory session even on WebViews that delay visibilitychange.
            // Give the receiver's keepalive leave request a brief chance to finish.
            web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
            root.postDelayed(() -> disposeRetired(web), 750);
        }
    }

    private void disposeRetired(WebView web) {
        if (retiring != web) return;
        retiring = null;
        root.removeView(web);
        web.destroy();
    }

    @Override protected void onDestroy() {
        if (unregisterBack != null) unregisterBack.run();
        finishStartup();
        hideChip();
        if (retiring != null) disposeRetired(retiring);
        super.onDestroy();
    }
}
