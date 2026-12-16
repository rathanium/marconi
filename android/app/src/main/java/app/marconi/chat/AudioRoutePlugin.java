package app.marconi.chat;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Controls where call audio plays.
 *
 * lockEarpiece({ locked: true }) is used for 1:1 calls with the admin: audio is forced to the
 * phone's earpiece (or wired headphones), and any switch to the loudspeaker or a Bluetooth
 * device is reverted within a fraction of a second, for as long as the lock is on.
 */
@CapacitorPlugin(name = "AudioRoute")
public class AudioRoutePlugin extends Plugin {
    private static final long CHECK_MS = 250;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean locked = false;

    private AudioManager am() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    private final Runnable enforcer = new Runnable() {
        @Override
        public void run() {
            if (!locked) return;
            forceEarpiece();
            handler.postDelayed(this, CHECK_MS);
        }
    };

    private static boolean isWired(int type) {
        return type == AudioDeviceInfo.TYPE_WIRED_HEADSET
            || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
            || type == AudioDeviceInfo.TYPE_USB_HEADSET;
    }

    private void forceEarpiece() {
        AudioManager am = am();
        if (am.getMode() != AudioManager.MODE_IN_COMMUNICATION) am.setMode(AudioManager.MODE_IN_COMMUNICATION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AudioDeviceInfo current = am.getCommunicationDevice();
            if (current != null && (current.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE || isWired(current.getType()))) return;
            AudioDeviceInfo earpiece = null;
            AudioDeviceInfo wired = null;
            for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                if (d.getType() == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) earpiece = d;
                if (isWired(d.getType())) wired = d;
            }
            AudioDeviceInfo target = wired != null ? wired : earpiece;
            if (target != null) am.setCommunicationDevice(target);
        } else {
            if (am.isSpeakerphoneOn()) am.setSpeakerphoneOn(false);
            if (am.isBluetoothScoOn()) {
                am.stopBluetoothSco();
                am.setBluetoothScoOn(false);
            }
        }
    }

    @PluginMethod
    public void lockEarpiece(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("locked", true));
        locked = on;
        handler.removeCallbacks(enforcer);
        if (on) {
            forceEarpiece();
            handler.postDelayed(enforcer, CHECK_MS);
        } else {
            release();
        }
        call.resolve();
    }

    @PluginMethod
    public void setSpeakerphone(PluginCall call) {
        if (locked) {
            // Never allowed while an admin call holds the lock.
            call.reject("Loudspeaker is not allowed on this call.");
            return;
        }
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        AudioManager am = am();
        am.setMode(AudioManager.MODE_IN_COMMUNICATION);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            int want = on ? AudioDeviceInfo.TYPE_BUILTIN_SPEAKER : AudioDeviceInfo.TYPE_BUILTIN_EARPIECE;
            for (AudioDeviceInfo d : am.getAvailableCommunicationDevices()) {
                if (d.getType() == want) {
                    am.setCommunicationDevice(d);
                    break;
                }
            }
        } else {
            am.setSpeakerphoneOn(on);
        }
        call.resolve();
    }

    @PluginMethod
    public void reset(PluginCall call) {
        locked = false;
        handler.removeCallbacks(enforcer);
        release();
        call.resolve();
    }

    private void release() {
        AudioManager am = am();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) am.clearCommunicationDevice();
        am.setMode(AudioManager.MODE_NORMAL);
    }

    @Override
    protected void handleOnDestroy() {
        locked = false;
        handler.removeCallbacks(enforcer);
    }
}
