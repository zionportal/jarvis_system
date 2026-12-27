package app.aibox.display;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Looper;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.webkit.WebSettings;
import android.webkit.CookieManager;
import android.widget.Button;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.time.Duration;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35, qualifiers="w1280dp-h800dp-land")
public class DisplayTest {
    private ActivityController<MainActivity> lifecycle;
    private MainActivity activity;
    private ViewGroup panel;
    private WebView web;

    @Before public void open() {
        lifecycle=Robolectric.buildActivity(MainActivity.class).setup();
        activity=lifecycle.get();
        panel=(ViewGroup)((ViewGroup)activity.findViewById(android.R.id.content)).getChildAt(0);
    }
    @After public void close() { lifecycle.close(); }

    private View find(View view, String description) {
        if (description.equals(view.getContentDescription())) return view;
        if (view instanceof ViewGroup) {
            ViewGroup group=(ViewGroup)view;
            for (int i=0; i<group.getChildCount(); i++) {
                View match=find(group.getChildAt(i), description);
                if (match!=null) return match;
            }
        }
        return null;
    }

    private View choice(String name) {
        View button=find(panel, name);
        assertNotNull(name, button);
        assertTrue(name, button.isShown() && button.isEnabled() && button.isClickable());
        return button;
    }

    private void assertNoViewer(View view) {
        assertFalse(view instanceof WebView);
        if (view instanceof ViewGroup) {
            ViewGroup group=(ViewGroup)view;
            for (int i=0; i<group.getChildCount(); i++) assertNoViewer(group.getChildAt(i));
        }
    }

    private void assertChooser() {
        assertNotSame(choice("Home"), choice("External"));
        assertNoViewer(panel);
    }

    private void openHome() {
        assertTrue(choice("Home").performClick());
        web=(WebView)panel.getChildAt(0);
    }

    @Test public void launchWaitsForAnExplicitChoice() {
        assertChooser();
        assertNull(shadowOf(activity).getNextStartedActivity());
        assertEquals(0,activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Test @GraphicsMode(GraphicsMode.Mode.NATIVE)
    public void bothButtonsFitAfterRotation() throws IOException {
        View menu=panel.getChildAt(0);
        for (int width : new int[]{1280, 800}) {
            int height=2080-width;
            menu.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                         View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
            menu.layout(0, 0, width, height);
            assertChooser();
            View home=choice("Home"), external=choice("External");
            if (width>height) assertTrue(home.getRight()<external.getLeft());
            else assertTrue(home.getBottom()<external.getTop());
            assertFalse(menu.canScrollVertically(1));
            for (View button : new View[]{home, external}) {
                assertTrue(button.getHeight()>=48);
                assertTrue(button.getWidth()>=48);
                assertTrue(((Button)button).getLineCount()>=2);
            }
            Bitmap bitmap=Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            menu.draw(new Canvas(bitmap));
            File output=new File("build/reports/chooser-" + width + ".png");
            output.getParentFile().mkdirs();
            try (FileOutputStream stream=new FileOutputStream(output)) {
                assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,stream));
            } finally {
                bitmap.recycle();
            }
        }
    }

    @Test public void backFromHomeReturnsToChooserAndNextHomeStartsFresh() {
        openHome();
        WebView previous=web;
        activity.onBackPressed();
        assertFalse(activity.isFinishing());
        assertEquals(0,activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        assertTrue(shadowOf(previous).getLastEvaluatedJavascript().contains("pagehide"));
        assertFalse(previous.isShown());
        advance(1000);
        assertChooser();
        assertNull(previous.getParent());
        openHome();
        assertNotSame(previous, web);
        assertEquals("https://jupiter-voice-studio.vercel.app/screen.html",shadowOf(web).getLastLoadedUrl());
    }

    @Test public void externalOpensOnlyStudioInBrowserAndKeepsChooser() {
        assertTrue(choice("External").performClick());
        Intent intent=shadowOf(activity).getNextStartedActivity();
        assertNotNull(intent);
        assertEquals(Intent.ACTION_VIEW, intent.getAction());
        assertEquals("https://jupiter-voice-studio.vercel.app/", intent.getDataString());
        assertTrue(intent.hasCategory(Intent.CATEGORY_BROWSABLE));
        assertNull(intent.getExtras());
        assertNull(shadowOf(activity).getNextStartedActivity());
        assertFalse(activity.isFinishing());
        assertChooser();
        lifecycle.pause().stop().restart().start().resume().visible();
        assertChooser();
        assertNull(shadowOf(activity).getNextStartedActivity());
    }

    @Test public void startsAtDisplayOnly() {
        openHome();
        assertEquals("https://jupiter-voice-studio.vercel.app/screen.html",shadowOf(web).getLastLoadedUrl());
        assertEquals(View.VISIBLE,web.getVisibility());
        assertFalse(web.isSaveEnabled());
    }

    @Test public void foregroundIsProtectedAndAwake() {
        openHome();
        int flags=activity.getWindow().getAttributes().flags;
        int required=WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_SECURE;
        assertEquals(required,flags & required);
        WebSettings settings=web.getSettings();
        assertFalse(settings.getAllowFileAccess());
        assertFalse(settings.getAllowContentAccess());
        assertFalse(settings.getDomStorageEnabled());
        assertEquals(WebSettings.MIXED_CONTENT_NEVER_ALLOW,settings.getMixedContentMode());
        assertFalse(CookieManager.getInstance().acceptCookie());
    }

    @Test public void backgroundHidesAndDropsOldViewer() {
        openHome();
        lifecycle.pause().stop();
        assertFalse(web.isShown());
        lifecycle.restart().start().resume().visible();
        assertTrue(panel.getChildAt(0) instanceof WebView);
        assertNotSame(web,panel.getChildAt(0));
        assertEquals("https://jupiter-voice-studio.vercel.app/screen.html",
            shadowOf((WebView)panel.getChildAt(0)).getLastLoadedUrl());
    }

    @Test public void stalledStartShowsRetryAndRebuildsViewer() {
        openHome();
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(24));
        assertSame(web, panel.getChildAt(0));
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(2));
        ViewGroup failure=(ViewGroup)panel.getChildAt(0);
        assertEquals("Display unavailable", ((TextView)failure.getChildAt(1)).getText().toString());
        Button retry=(Button)failure.getChildAt(3);
        assertTrue(retry.performClick());
        WebView next=(WebView)panel.getChildAt(0);
        assertNotSame(web, next);
        assertEquals("https://jupiter-voice-studio.vercel.app/screen.html",shadowOf(next).getLastLoadedUrl());
    }

    @Test public void stoppedActivityCannotShowRetryOverNewViewer() {
        openHome();
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(20));
        lifecycle.pause().stop();
        lifecycle.restart().start().resume().visible();
        WebView next=(WebView)panel.getChildAt(0);
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(6));
        assertSame(next, panel.getChildAt(0));
        assertEquals(1, panel.getChildCount());
    }

    private void advance(long millis) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(millis));
    }

    private void respond(String state) {
        assertNotNull(shadowOf(web).getLastEvaluatedJavascriptCallback());
        shadowOf(web).getLastEvaluatedJavascriptCallback().onReceiveValue(state);
    }

    private void tap() {
        MotionEvent event=MotionEvent.obtain(0, 1, MotionEvent.ACTION_UP, 50f, 50f, 0);
        try { activity.dispatchTouchEvent(event); }
        finally { event.recycle(); }
    }

    @Test public void tapRevealsOnlyIdleStatusAndExpires() {
        openHome();
        lifecycle.windowFocusChanged(true);
        advance(300);
        respond("1");
        advance(26000);
        assertSame(web, panel.getChildAt(0));
        tap();
        respond("2");
        assertEquals("Connected \u00b7 waiting for a view", ((TextView)panel.getChildAt(1)).getText());
        advance(110);
        respond("3");
        assertEquals("Reconnecting\u2026", ((TextView)panel.getChildAt(1)).getText());
        advance(110);
        respond("1");
        assertEquals(1, panel.getChildCount());
        tap();
        respond("2");
        assertEquals(2, panel.getChildCount());
        advance(2800);
        assertEquals(1, panel.getChildCount());
        respond("2"); // A delayed response after the timeout cannot resurrect the hint.
        assertEquals(1, panel.getChildCount());
    }
}
