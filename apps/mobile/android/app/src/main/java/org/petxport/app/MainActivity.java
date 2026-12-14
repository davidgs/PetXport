package org.petxport.app;

import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Android writes cookies to disk a while after they are set. Saving them whenever the app
     * leaves the screen keeps people logged in if the app is closed straight afterwards.
     */
    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }
}
