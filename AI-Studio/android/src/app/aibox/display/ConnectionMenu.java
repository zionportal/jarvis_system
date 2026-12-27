package app.aibox.display;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.TypefaceSpan;
import android.view.Gravity;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import static android.view.ViewGroup.LayoutParams.*;

/** Offline launch surface. It never needs a browser, network or a pairing grant to draw. */
final class ConnectionMenu extends ScrollView {
    private final LinearLayout choices;
    private final Button home, external;
    private final ImageView mark;
    private int previousWidth, previousHeight;

    ConnectionMenu(Context context, Runnable pair, Runnable studio) {
        super(context);
        setBackgroundResource(R.drawable.ava_glass);
        setFillViewport(true);
        LinearLayout body = new LinearLayout(context);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setGravity(Gravity.CENTER);
        body.setPadding(dp(24), dp(16), dp(24), dp(32));
        addView(body, new LayoutParams(MATCH_PARENT, WRAP_CONTENT));

        mark = new ImageView(context);
        mark.setImageResource(R.drawable.ava_mark);
        mark.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        body.addView(mark, dp(168), dp(168));

        TextView title = new TextView(context);
        title.setGravity(Gravity.CENTER);
        title.setText("Ava Display");
        title.setTextColor(0xfff2fbff);
        title.setTextSize(35);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setLetterSpacing(-0.025f);
        body.addView(title, MATCH_PARENT, WRAP_CONTENT);

        TextView prompt = new TextView(context);
        prompt.setText("Choose a connection");
        prompt.setGravity(Gravity.CENTER);
        prompt.setTextSize(17);
        prompt.setTextColor(0xffbad9e8);
        prompt.setPadding(0, dp(6), 0, dp(32));
        body.addView(prompt, MATCH_PARENT, WRAP_CONTENT);

        choices = new LinearLayout(context);
        body.addView(choices, MATCH_PARENT, WRAP_CONTENT);
        home = button("Home", "Jupiter’s extra display", R.drawable.home_display,
                0xff0a3749, 0xff0a1f32, 0xff49ccdc, pair);
        external = button("External", "Full AI Studio web app", R.drawable.external_studio,
                0xff172f53, 0xff0e1d36, 0xff88aae9, studio);
        choices.addView(home);
        choices.addView(external);
    }

    private Button button(String name, String detail, int icon, int top, int bottom, int line, Runnable action) {
        Button button = new Button(getContext());
        button.setAllCaps(false);
        button.setContentDescription(name);
        button.setTooltipText(detail);
        button.setTextSize(16);
        button.setTextColor(0xffc7dfed);
        button.setLetterSpacing(0);
        button.setLineSpacing(dp(5), 1);
        button.setTypeface(Typeface.DEFAULT);
        button.setGravity(Gravity.CENTER);
        SpannableString caption = new SpannableString(name + "\n" + detail);
        caption.setSpan(new RelativeSizeSpan(1.65f), 0, name.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        caption.setSpan(new TypefaceSpan("sans-serif-medium"), 0, name.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        caption.setSpan(new ForegroundColorSpan(0xfff2fbff), 0, name.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        button.setText(caption);
        button.setCompoundDrawablesRelativeWithIntrinsicBounds(0, icon, 0, 0);
        button.setCompoundDrawablePadding(dp(14));
        GradientDrawable surface = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{top, bottom});
        surface.setCornerRadius(dp(24));
        surface.setStroke(dp(1), line);
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x447af7ff), surface, null));
        button.setOnFocusChangeListener((v, focused) ->
                surface.setStroke(dp(focused ? 3 : 1), focused ? 0xffffffff : line));
        button.setPadding(dp(14), dp(25), dp(14), dp(25));
        button.setOnClickListener(v -> action.run());
        return button;
    }

    // The activity keeps its receiver across rotation. Reflow here instead of recreating it.
    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        int w = MeasureSpec.getSize(widthSpec), h = MeasureSpec.getSize(heightSpec);
        if (w != previousWidth || h != previousHeight) {
            previousWidth = w;
            previousHeight = h;
            boolean wide = w >= dp(660) && w > h;
            int size = dp(h < dp(540) ? 96 : 168);
            mark.getLayoutParams().width = mark.getLayoutParams().height = size;
            choices.setOrientation(wide ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
            choices.getLayoutParams().width = Math.max(1, Math.min(w - dp(48), dp(wide ? 692 : 414)));
            for (Button button : new Button[]{home, external}) {
                LinearLayout.LayoutParams params = wide
                        ? new LinearLayout.LayoutParams(0, MATCH_PARENT, 1f)
                        : new LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT);
                if (button == external) {
                    if (wide) params.setMarginStart(dp(20));
                    else params.topMargin = dp(16);
                }
                button.setLayoutParams(params);
            }
        }
        super.onMeasure(widthSpec, heightSpec);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
