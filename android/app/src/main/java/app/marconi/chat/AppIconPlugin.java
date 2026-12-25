package app.marconi.chat;

import android.content.ComponentName;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Switches the home-screen icon and name between the app itself and "Calculator" (calculator mode). */
@CapacitorPlugin(name = "AppIcon")
public class AppIconPlugin extends Plugin {
    private static final String DEFAULT = "app.marconi.chat.DefaultLauncher";
    private static final String CALC = "app.marconi.chat.CalculatorLauncher";

    @PluginMethod
    public void setCalculator(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        PackageManager pm = getContext().getPackageManager();
        // Enable the new entry first so the app always has a launcher icon.
        pm.setComponentEnabledSetting(new ComponentName(getContext(), on ? CALC : DEFAULT),
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        pm.setComponentEnabledSetting(new ComponentName(getContext(), on ? DEFAULT : CALC),
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        JSObject ret = new JSObject();
        ret.put("calculator", on);
        call.resolve(ret);
    }
}
