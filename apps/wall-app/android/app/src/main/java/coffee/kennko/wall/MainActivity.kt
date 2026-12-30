package coffee.kennko.wall

import android.os.Bundle
import android.view.KeyEvent
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import coffee.kennko.kit.FindPlugin
import coffee.kennko.kit.Kiosk
import coffee.kennko.kit.UpdatePlugin
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    // Android TV can consume Menu before WebView receives a ContextMenu key.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode != KeyEvent.KEYCODE_MENU) return super.dispatchKeyEvent(event)
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            bridge?.webView?.evaluateJavascript("window.dispatchEvent(new Event('kennko-settings'))", null)
        }
        return true
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(FindPlugin::class.java)
        registerPlugin(UpdatePlugin::class.java)
        super.onCreate(savedInstanceState)
        WallWakeService.ensureStarted(this)
        Kiosk.keepScreenOn(this)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        bridge?.webView?.apply {
            settings.mediaPlaybackRequiresUserGesture = false
            requestFocus()
        }
    }
}
